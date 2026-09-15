import type { Response } from "express";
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

export function attachTableStream(
  tableId: string,
  playerId: string,
  res: Response,
  onOpen: (res: Response, playerId: string) => void,
  onClose: (playerId: string) => void,
) {
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const connectionKey = `table:${tableId}:${playerId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
  const subscriber: TableSubscriber = { res, playerId, connectionKey };
  let set = tableSubscribers.get(tableId);
  if (!set) {
    set = new Set();
    tableSubscribers.set(tableId, set);
  }
  set.add(subscriber);
  openConnection(playerId, connectionKey);
  onOpen(res, playerId);

  const heartbeat = setInterval(() => {
    try {
      res.write(": heartbeat\n\n");
    } catch {
      cleanup();
    }
  }, HEARTBEAT_MS);

  let cleanedUp = false;
  const cleanup = () => {
    // P29 fix: a heartbeat write-error and the res close event can both fire;
    // the second run used to closeConnection twice and could evict a *new*
    // subscriber set from the map, killing broadcasts for the rebuilt table.
    if (cleanedUp) return;
    cleanedUp = true;
    clearInterval(heartbeat);
    set!.delete(subscriber);
    if (set!.size === 0 && tableSubscribers.get(tableId) === set) tableSubscribers.delete(tableId);
    closeConnection(playerId, connectionKey);
    onClose(playerId);
  };

  res.on("close", cleanup);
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
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const connectionKey = `room:${roomId}:${playerId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
  const subscriber: RoomSubscriber = { res, playerId, connectionKey };
  let set = roomSubscribers.get(roomId);
  if (!set) {
    set = new Set();
    roomSubscribers.set(roomId, set);
  }
  set.add(subscriber);
  openConnection(playerId, connectionKey);
  onOpen(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(": heartbeat\n\n");
    } catch {
      cleanup();
    }
  }, HEARTBEAT_MS);

  let cleanedUp = false;
  const cleanup = () => {
    // P29 fix: same double-fire guard as the table stream.
    if (cleanedUp) return;
    cleanedUp = true;
    clearInterval(heartbeat);
    set!.delete(subscriber);
    if (set!.size === 0 && roomSubscribers.get(roomId) === set) roomSubscribers.delete(roomId);
    closeConnection(playerId, connectionKey);
  };

  res.on("close", cleanup);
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
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const connectionKey = `lobby:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
  const subscriber: LobbySubscriber = { res, connectionKey };
  lobbySubscribers.add(subscriber);
  onOpen(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(": heartbeat\n\n");
    } catch {
      cleanup();
    }
  }, HEARTBEAT_MS);

  const cleanup = () => {
    clearInterval(heartbeat);
    lobbySubscribers.delete(subscriber);
  };

  res.on("close", cleanup);
}

export function attachQuickMatchStream(
  playerId: string,
  res: Response,
  onOpen: (res: Response) => void,
) {
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const subscriber: QuickMatchSubscriber = { res, playerId };
  quickMatchSubscribers.add(subscriber);
  onOpen(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(": heartbeat\n\n");
    } catch {
      cleanup();
    }
  }, HEARTBEAT_MS);

  const cleanup = () => {
    clearInterval(heartbeat);
    quickMatchSubscribers.delete(subscriber);
  };

  res.on("close", cleanup);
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
