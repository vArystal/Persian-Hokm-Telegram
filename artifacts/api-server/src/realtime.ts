import type { Response } from "express";
import { logger } from "./lib/logger";
import { closeConnection, openConnection } from "./presence";

/**
 * SSE hubs for tables (per-viewer redacted state), rooms, and the lobby room
 * list. Each subscriber connection is also a presence signal: opening the
 * stream marks the player connected, closing it releases the signal.
 */

type TableSubscriber = {
  res: Response;
  playerId: string;
  connectionKey: string;
};

type RoomSubscriber = {
  res: Response;
  playerId: string;
  connectionKey: string;
};

type LobbySubscriber = {
  res: Response;
  connectionKey: string;
};

const tableSubscribers = new Map<string, Set<TableSubscriber>>();
const roomSubscribers = new Map<string, Set<RoomSubscriber>>();
const lobbySubscribers = new Set<LobbySubscriber>();

type QuickMatchSubscriber = {
  res: Response;
  playerId: string;
};

const quickMatchSubscribers = new Set<QuickMatchSubscriber>();

const HEARTBEAT_MS = 20_000;

/**
 * Shared SSE attach pipeline for all four hubs. Order of operations is
 * load-bearing and fixes two long-standing bugs:
 *
 *   1. SSE headers are set and flushed.
 *   2. res.on("close", cleanup) is registered BEFORE onOpen, and onOpen is
 *      wrapped in try/catch — a throwing onOpen used to strand the subscriber
 *      in its Set forever (unbounded growth, broadcasts writing to a dead
 *      response) with its presence signal leaked and no heartbeat or close
 *      handler ever registered.
 *   3. The heartbeat is started only AFTER onOpen succeeds, and it references
 *      the `heartbeat` binding declared before `cleanup` — the old table/room
 *      streams referenced `cleanup` above its const declaration (TDZ
 *      ReferenceError hazard).
 *
 * `cleanedUp` keeps double-fires (heartbeat write-error plus res close event)
 * from removing a *new* subscriber set (Phase 29 hardening).
 *
 * Hub wrappers register their subscriber inside onOpen: headers are flushed
 * and cleanup is armed by then, so a presence flip (openConnection notifies
 * synchronously and broadcasts back into this very stream) can safely write.
 */
function attachSseStream(
  res: Response,
  opts: {
    /** hub identity of this stream, for diagnostics */
    key: string;
    /** unique connection identity, for diagnostics */
    connectionKey: string;
    /** passed straight back to onClose; absent for presence-less hubs */
    playerId?: string;
    onOpen: (res: Response) => void;
    onClose: (playerId?: string) => void;
    onRemove: () => void;
  },
): void {
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
  // REM-006 (REL-003): EventSource reconnection hint — clients that honor
  // it back off 5s instead of hammering on a flap. Written before any
  // snapshot so it is always the first thing the client parses.
  res.write("retry: 5000\n\n");

  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let cleanedUp = false;
  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    if (heartbeat) clearInterval(heartbeat);
    opts.onRemove();
    opts.onClose(opts.playerId);
  };

  res.on("close", cleanup);

  try {
    opts.onOpen(res);
  } catch (err) {
    logger.error(
      { err, key: opts.key, connectionKey: opts.connectionKey },
      "SSE onOpen failed; subscriber cleaned up",
    );
    cleanup();
    return;
  }

  heartbeat = setInterval(() => {
    try {
      res.write(": heartbeat\n\n");
    } catch {
      cleanup();
    }
  }, HEARTBEAT_MS);
}

export function attachTableStream(
  tableId: string,
  playerId: string,
  res: Response,
  onOpen: (res: Response, playerId: string) => void,
  onClose: (playerId: string) => void,
) {
  const connectionKey = `table:${tableId}:${playerId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
  const subscriber: TableSubscriber = { res, playerId, connectionKey };
  let set = tableSubscribers.get(tableId);
  if (!set) {
    set = new Set();
    tableSubscribers.set(tableId, set);
  }
  attachSseStream(res, {
    key: `table:${tableId}`,
    connectionKey,
    playerId,
    // Registration happens inside onOpen: SSE headers are flushed by then, so
    // the presence flip from openConnection (which synchronously broadcasts to
    // this very stream via onPresenceChange) can safely write to this res.
    onOpen: (stream) => {
      set!.add(subscriber);
      openConnection(playerId, connectionKey);
      onOpen(stream, playerId);
    },
    onClose: (pid) => {
      closeConnection(pid ?? playerId, connectionKey);
      onClose(pid ?? playerId);
    },
    onRemove: () => {
      // Identity check (P29 fix): a stale cleanup must never evict a
      // subscriber set rebuilt after this one went dead.
      set!.delete(subscriber);
      if (set!.size === 0 && tableSubscribers.get(tableId) === set) tableSubscribers.delete(tableId);
    },
  });
}

export function broadcastTable(
  tableId: string,
  makeView: (playerId: string) => unknown,
) {
  const set = tableSubscribers.get(tableId);
  if (!set) return;
  for (const subscriber of set) {
    try {
      const payload = `event: table-state\ndata: ${JSON.stringify(makeView(subscriber.playerId))}\n\n`;
      subscriber.res.write(payload);
    } catch {
      // dead streams are removed by their close handler
    }
  }
}

export function attachRoomStream(
  roomId: string,
  playerId: string,
  res: Response,
  onOpen: (res: Response) => void,
) {
  const connectionKey = `room:${roomId}:${playerId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
  const subscriber: RoomSubscriber = { res, playerId, connectionKey };
  let set = roomSubscribers.get(roomId);
  if (!set) {
    set = new Set();
    roomSubscribers.set(roomId, set);
  }
  attachSseStream(res, {
    key: `room:${roomId}`,
    connectionKey,
    playerId,
    // Same ordering constraint as the table stream — see comment there.
    onOpen: (stream) => {
      set!.add(subscriber);
      openConnection(playerId, connectionKey);
      onOpen(stream);
    },
    onClose: (pid) => {
      closeConnection(pid ?? playerId, connectionKey);
    },
    onRemove: () => {
      // Identity check (P29 fix): same protection as the table stream.
      set!.delete(subscriber);
      if (set!.size === 0 && roomSubscribers.get(roomId) === set) roomSubscribers.delete(roomId);
    },
  });
}

export function broadcastRoom(roomId: string, makeSnapshot: () => unknown) {
  const set = roomSubscribers.get(roomId);
  if (!set) return;
  const payload = `event: room-state\ndata: ${JSON.stringify(makeSnapshot())}\n\n`;
  for (const subscriber of set) {
    try {
      subscriber.res.write(payload);
    } catch {
      // dead streams clean themselves up
    }
  }
}

export function attachLobbyStream(res: Response, onOpen: (res: Response) => void) {
  const connectionKey = `lobby:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
  const subscriber: LobbySubscriber = { res, connectionKey };
  attachSseStream(res, {
    key: "lobby",
    connectionKey,
    onOpen: (stream) => {
      lobbySubscribers.add(subscriber);
      onOpen(stream);
    },
    onClose: () => {},
    onRemove: () => {
      lobbySubscribers.delete(subscriber);
    },
  });
}

export function attachQuickMatchStream(
  playerId: string,
  res: Response,
  onOpen: (res: Response) => void,
) {
  const subscriber: QuickMatchSubscriber = { res, playerId };
  attachSseStream(res, {
    key: `quick-match:${playerId}`,
    connectionKey: `quick-match:${playerId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
    onOpen: (stream) => {
      quickMatchSubscribers.add(subscriber);
      onOpen(stream);
    },
    onClose: () => {},
    onRemove: () => {
      quickMatchSubscribers.delete(subscriber);
    },
  });
}

export function broadcastQuickMatch(makeStatus: (playerId: string) => unknown) {
  if (quickMatchSubscribers.size === 0) return;
  for (const subscriber of quickMatchSubscribers) {
    try {
      const payload = `event: quick-match\ndata: ${JSON.stringify(makeStatus(subscriber.playerId))}\n\n`;
      subscriber.res.write(payload);
    } catch {
      // dead streams clean themselves up
    }
  }
}

export function broadcastLobby(makeSnapshot: () => unknown) {
  if (lobbySubscribers.size === 0) return;
  const payload = `event: rooms-state\ndata: ${JSON.stringify(makeSnapshot())}\n\n`;
  for (const subscriber of lobbySubscribers) {
    try {
      subscriber.res.write(payload);
    } catch {
      // dead streams clean themselves up
    }
  }
}
