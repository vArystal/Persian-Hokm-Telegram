/**
 * Quick-match queue.
 *
 * Players join a single global queue; the moment four players are waiting, the
 * routes layer pops a batch and spins up an auto-started room for them. Each
 * matched player keeps a `matchedRoom` marker so their queue status can point
 * them at the new table even after the queue slot is released.
 */

export type QuickMatchEntry = {
  playerId: string;
  playerName: string;
  joinedAt: string;
};

export type QuickMatchStatus = {
  inQueue: boolean;
  playersInQueue: number;
  playersNeeded: number;
  position: number | null;
  roomId: string | null;
  joinedAt: string | null;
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

export function joinQueue(playerId: string, playerName: string): void {
  if (isInQueue(playerId)) return;
  queue.push({ playerId, playerName, joinedAt: new Date().toISOString() });
}

export function leaveQueue(playerId: string): void {
  queue = queue.filter((entry) => entry.playerId !== playerId);
  matchedRooms.delete(playerId);
}

export function hasFullBatch(): boolean {
  return queue.length >= PLAYERS_NEEDED;
}

/** Remove and return the next four waiting players (caller checks hasFullBatch first). */
export function takeBatch(): QuickMatchEntry[] {
  return queue.splice(0, PLAYERS_NEEDED);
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
  };
}
