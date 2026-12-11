import { env } from "./lib/env";
/**
 * Player presence registry.
 *
 * A player is considered online when they have at least one live SSE
 * connection (room or table stream) or a heartbeat within the last 45 seconds.
 * The client sends a lightweight heartbeat every 15 seconds, so brief network
 * hiccups do not immediately flip the presence indicator.
 *
 * MEMORY-ONLY, CLEARED ON RESTART, BY DESIGN (docs/runtime-state.md §1): the
 * `entries` map lives only in this process. After a restart everyone shows
 * offline until their client's next ~15s heartbeat — the user-visible
 * consequence is a brief (<= presence TTL) gap in friends lists and "who is
 * online" indicators. Presence is derived from SSE connections, which cannot
 * survive a restart, so a durable presence table would only smooth this gap;
 * if ever required, persist lastSeenAt on heartbeat with a TTL sweep and
 * treat it as advisory (see docs/runtime-state.md §4).
 */

const PRESENCE_TTL_MS = env.presenceTtlMs;

type PresenceEntry = {
  lastSeenAt: number;
  connections: Set<string>;
};

const entries = new Map<string, PresenceEntry>();
const changeListeners = new Set<(playerId: string, online: boolean) => void>();

function entry(playerId: string): PresenceEntry {
  let item = entries.get(playerId);
  if (!item) {
    item = { lastSeenAt: 0, connections: new Set() };
    entries.set(playerId, item);
  }
  return item;
}

export function markSeen(playerId: string) {
  const item = entry(playerId);
  const wasOnline = isOnline(playerId);
  item.lastSeenAt = Date.now();
  const online = isOnline(playerId);
  if (online !== wasOnline) notify(playerId, online);
}

export function openConnection(playerId: string, connectionKey: string) {
  const item = entry(playerId);
  const wasOnline = item.connections.size > 0 || Date.now() - item.lastSeenAt < PRESENCE_TTL_MS;
  item.connections.add(connectionKey);
  item.lastSeenAt = Date.now();
  if (!wasOnline) notify(playerId, true);
}

export function closeConnection(playerId: string, connectionKey: string) {
  const item = entries.get(playerId);
  if (!item) return;
  item.connections.delete(connectionKey);
  if (item.connections.size === 0 && Date.now() - item.lastSeenAt > PRESENCE_TTL_MS) {
    notify(playerId, false);
  }
}

export function isOnline(playerId: string): boolean {
  const item = entries.get(playerId);
  if (!item) return false;
  // An SSE socket can survive a dead phone/network path without delivering a
  // close event. Heartbeat freshness is therefore authoritative, not socket
  // presence by itself.
  return Date.now() - item.lastSeenAt < PRESENCE_TTL_MS;
}

export function onlineCount(): number {
  let count = 0;
  for (const playerId of entries.keys()) {
    // Bot seats never authenticate, but a leaked entry must not surface as a
    // fake online player — ids are minted as `bot-…` in auth/players.ts.
    if (playerId.startsWith("bot-")) continue;
    if (isOnline(playerId)) count += 1;
  }
  return count;
}

export function onPresenceChange(listener: (playerId: string, online: boolean) => void) {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

function notify(playerId: string, online: boolean) {
  for (const listener of changeListeners) {
    try {
      listener(playerId, online);
    } catch {
      // listener errors must never break presence tracking
    }
  }
}

/** Sweep stale entries (no connection and no heartbeat). */
export function sweepPresence() {
  const now = Date.now();
  for (const [playerId, item] of entries) {
    if (item.connections.size === 0 && now - item.lastSeenAt > PRESENCE_TTL_MS * 2) {
      entries.delete(playerId);
    }
  }
}

setInterval(sweepPresence, 60_000).unref();
