/**
 * Quick-match queue.
 *
 * Players join a single global queue; the moment four players are waiting, the
 * routes layer pops a batch and spins up an auto-started room for them. A
 * casual entrant may instead opt in to three bots after five seconds. Each
 * matched player keeps a `matchedRoom` marker so their queue status can point
 * them at the new table even after the queue slot is released.
 *
 * MEMORY-ONLY, CLEARED ON RESTART, BY DESIGN (docs/runtime-state.md §1): the
 * `queue` array and `matchedRooms` markers live only in this process. After a
 * restart every waiting player is silently dropped from the queue — the
 * user-visible consequence is a status of "not in queue" on their next poll;
 * nothing is charged, so nothing is lost but time. If a durable queue is
 * ever required, persist one row per queued player (e.g. a
 * `quickmatch_queue` table written in joinQueue/leaveQueue and drained by the
 * 4-player pop) and hydrate it on boot — the pop logic below operates on the
 * in-memory array either way.
 */

export type QuickMatchEntry = {
  playerId: string;
  playerName: string;
  joinedAt: string;
  ranked: boolean;
};

export type QuickMatchStatus = {
  inQueue: boolean;
  playersInQueue: number;
  playersNeeded: number;
  position: number | null;
  roomId: string | null;
  joinedAt: string | null;
  ranked: boolean;
};

const PLAYERS_NEEDED = 4;

let queue: QuickMatchEntry[] = [];
const matchedRooms = new Map<string, string>();

export function queueCount(): number {
  return queue.length;
}

export function isInQueue(playerId: string): boolean {
  return queue.some((entry) => entry.playerId === playerId);
}

export function joinQueue(playerId: string, playerName: string, ranked = false): void {
  if (isInQueue(playerId)) return;
  // REM-011 (REL-004): entering a fresh queue cancels a stale matched-room
  // pointer left over from a finished/closed match — a fresh entrant must
  // never be reported as still matched to a dead table.
  matchedRooms.delete(playerId);
  queue.push({ playerId, playerName, joinedAt: new Date().toISOString(), ranked });
}

export function leaveQueue(playerId: string): void {
  queue = queue.filter((entry) => entry.playerId !== playerId);
  matchedRooms.delete(playerId);
}

/** Claim an unranked queue entry only after the 5s human-match window.
 * This removes it synchronously so a fourth human cannot match it mid-start. */
export function takeBotOffer(playerId: string, waitMs = 5000): QuickMatchEntry | null {
  const index = queue.findIndex((entry) => entry.playerId === playerId);
  if (index < 0 || queue[index].ranked || Date.now() - Date.parse(queue[index].joinedAt) < waitMs) return null;
  return queue.splice(index, 1)[0];
}

/** Return a claimed entry to matchmaking if starting its bot game fails. */
export function restoreBotOffer(entry: QuickMatchEntry): void {
  if (!isInQueue(entry.playerId) && !matchedRooms.has(entry.playerId)) queue.unshift(entry);
}

export function hasFullBatch(): boolean {
  return queue.length >= PLAYERS_NEEDED;
}

/**
 * Remove and return the next four waiting players (caller checks hasFullBatch
 * first). Ranked entrants get priority as a batch of four; otherwise plain
 * FIFO. A ranked batch is marked so the routes layer can stamp the match.
 */
export function takeBatch(): QuickMatchEntry[] {
  const rankedCount = queue.filter((entry) => entry.ranked).length;
  if (rankedCount >= PLAYERS_NEEDED) {
    const ranked = queue.filter((entry) => entry.ranked).slice(0, PLAYERS_NEEDED);
    const rankedIds = new Set(ranked.map((entry) => entry.playerId));
    queue = queue.filter((entry) => !rankedIds.has(entry.playerId));
    return ranked;
  }
  return queue.splice(0, PLAYERS_NEEDED);
}

/**
 * REM-011 (REL-004): forget every matched-room marker pointing at a room
 * that is being closed/deleted, so statusFor never points players at dead
 * tables. Call from every room-removal path (host close, expiry, finished
 * cap, empty-after-leave, sweep, admin force-close).
 */
export function clearMatchedRoom(roomId: string): void {
  for (const [playerId, markedRoomId] of matchedRooms) {
    if (markedRoomId === roomId) matchedRooms.delete(playerId);
  }
}

export function markMatched(playerIds: string[], roomId: string): void {
  for (const playerId of playerIds) matchedRooms.set(playerId, roomId);
}

export function statusFor(playerId: string): QuickMatchStatus {
  const index = queue.findIndex((entry) => entry.playerId === playerId);
  const matchedRoom = matchedRooms.get(playerId) ?? null;
  return {
    inQueue: index !== -1,
    playersInQueue: queue.length,
    playersNeeded: PLAYERS_NEEDED,
    position: index === -1 ? null : index + 1,
    roomId: matchedRoom,
    joinedAt: index === -1 ? null : queue[index].joinedAt,
    ranked: index !== -1 && queue[index].ranked,
  };
}
