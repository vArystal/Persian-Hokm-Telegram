/**
 * Phase 23 — "Yar": the fixed-partner system.
 *
 * Two players lock in as a standing partnership for ranked play. One row per
 * (sorted) pair: `pending` while the invite is out, `active` once accepted.
 * Active partnerships carry a shared partner rating plus wins/losses, updated
 * whenever a ranked match settles with both partners seated on the same team.
 *
 * Quick match consults `partnerIdFor` so partners in the same four-player
 * batch are seated across from each other (seats 0+2 / 1+3) — Hokm's team
 * layout — instead of the plain FIFO order.
 */

import { logger } from "./logger";
import type { MatchState } from "../game/matches";
import { deletePartnershipRow, listPartnershipRows, savePartnershipRow, type PartnershipRow } from "./persistence";

export type Partnership = PartnershipRow & {
  /** Display fields (names) are resolved lazily by the routes layer. */
};

/** Deterministic row id for a pair (order-independent). */
export function partnershipIdFor(a: string, b: string): string {
  const [x, y] = [a, b].sort();
  return `psp-${x}__${y}`;
}

const partnerships = new Map<string, Partnership>();
let hydrated = false;

export async function hydratePartnerships(): Promise<void> {
  if (hydrated) return;
  hydrated = true;
  for (const row of await listPartnershipRows()) {
    partnerships.set(row.id, { ...row });
  }
}

export function listPartnerships(): Partnership[] {
  return [...partnerships.values()];
}

export function activePartnershipFor(playerId: string): Partnership | null {
  return (
    listPartnerships().find(
      (row) => row.status === "active" && (row.playerAId === playerId || row.playerBId === playerId),
    ) ?? null
  );
}

export function pendingInvitationsFor(playerId: string): { inbound: Partnership[]; outbound: Partnership[] } {
  const pending = listPartnerships().filter((row) => row.status === "pending");
  const involved = pending.filter((row) => row.playerAId === playerId || row.playerBId === playerId);
  return {
    inbound: involved.filter((row) => row.invitedById !== playerId),
    outbound: pending.filter((row) => row.invitedById === playerId),
  };
}

/** The partner id inside an active partnership, or null. */
export function partnerIdFor(playerId: string): string | null {
  const row = activePartnershipFor(playerId);
  if (!row) return null;
  return row.playerAId === playerId ? row.playerBId : row.playerAId;
}

export type InviteResult =
  | { ok: true; partnership: Partnership }
  | { ok: false; code: "self" | "active" | "pending" };

/** Create a pending invitation between two players (no order). */
export async function invitePartnership(inviterId: string, targetId: string): Promise<InviteResult> {
  if (inviterId === targetId) return { ok: false, code: "self" };
  if (activePartnershipFor(inviterId) || activePartnershipFor(targetId)) return { ok: false, code: "active" };
  const id = partnershipIdFor(inviterId, targetId);
  if (partnerships.has(id)) return { ok: false, code: "pending" };
  const [x, y] = [inviterId, targetId].sort();
  const row: Partnership = {
    id,
    playerAId: x,
    playerBId: y,
    status: "pending",
    invitedById: inviterId,
    partnerRating: 1000,
    wins: 0,
    losses: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  partnerships.set(id, row);
  await savePartnershipRow(row);
  return { ok: true, partnership: row };
}

export type AcceptResult =
  | { ok: true; partnership: Partnership }
  | { ok: false; code: "missing" | "forbidden" | "stale" };

/** Accept a pending invitation (must be addressed to the accepter). */
export async function acceptPartnership(id: string, accepterId: string): Promise<AcceptResult> {
  const row = partnerships.get(id);
  if (!row || row.status !== "pending") return { ok: false, code: "missing" };
  const addressedTo = row.playerAId === accepterId || row.playerBId === accepterId;
  if (!addressedTo || row.invitedById === accepterId) return { ok: false, code: "forbidden" };
  // Both sides must still be free (no partnership formed in the meantime).
  if (activePartnershipFor(row.playerAId) || activePartnershipFor(row.playerBId)) return { ok: false, code: "stale" };
  row.status = "active";
  row.updatedAt = new Date().toISOString();
  partnerships.set(row.id, row);
  await savePartnershipRow(row);
  return { ok: true, partnership: row };
}

/** Dismiss a pending invitation — either side may back out. */
export async function declinePartnership(id: string, playerId: string): Promise<boolean> {
  const row = partnerships.get(id);
  if (!row || row.status !== "pending") return false;
  if (row.playerAId !== playerId && row.playerBId !== playerId) return false;
  partnerships.delete(id);
  await deletePartnershipRow(id);
  return true;
}

/** Dissolve an active partnership. Returns the freed partner id, or null. */
export async function dissolvePartnership(playerId: string): Promise<string | null> {
  const row = activePartnershipFor(playerId);
  if (!row) return null;
  partnerships.delete(row.id);
  await deletePartnershipRow(row.id);
  return row.playerAId === playerId ? row.playerBId : row.playerAId;
}

/**
 * Seat a quick-match batch so partnered players share a team.
 * Seats alternate teams (0+2 blue, 1+3 red), so a pair goes to {0,2} or {1,3}.
 */
export function seatBatchForPartnerships(playerIds: string[]): string[] {
  // Single pass: record each player at most once. A player must not end up in
  // two partnerships — the invariant says it can't happen, but the data comes
  // from partnership rows, so enforce it here instead of letting a second
  // pairing silently overwrite the first (which would strand a stale
  // partnerOf entry that the pairs loop below then consumes twice).
  const partnerOf = new Map<string, string>();
  for (const id of playerIds) {
    const partner = partnerIdFor(id);
    if (!partner || !playerIds.includes(partner)) continue;
    if (partnerOf.get(id) === partner) continue; // same pair seen from the other side
    if (partnerOf.has(id) || partnerOf.has(partner)) {
      logger.warn({ id, partner }, "duplicate partnership in batch; skipping second pair");
      continue;
    }
    partnerOf.set(id, partner);
    partnerOf.set(partner, id);
  }
  const seats: (string | null)[] = [null, null, null, null];
  const rest = [...playerIds];
  // Pairs first: first pair takes blue (0,2), a second pair takes red (1,3).
  for (const [seatA, seatB] of [[0, 2], [1, 3]] as const) {
    const lead = rest.find((id) => partnerOf.has(id));
    if (lead === undefined) break;
    const partner = partnerOf.get(lead)!;
    seats[seatA] = lead;
    seats[seatB] = partner;
    rest.splice(rest.indexOf(lead), 1);
    rest.splice(rest.indexOf(partner), 1);
    partnerOf.delete(lead);
    partnerOf.delete(partner);
  }
  for (let i = 0; i < seats.length; i++) {
    if (seats[i] === null) seats[i] = rest.shift() ?? null;
  }
  // Invariant: a 4-slot batch with unfilled seats but nobody left to fill
  // them is a bookkeeping violation (more pairs than slots). Best-effort:
  // drop the nulls rather than crashing the quick-match.
  if (seats.some((seat) => seat === null) && rest.length === 0) {
    logger.error({ playerIds, seats }, "seatBatchForPartnerships invariant violated: null seats with an empty rest pool");
  }
  return seats.filter((id): id is string => id !== null);
}

/**
 * Update partnership stats when a ranked match settles: every active
 * partnership whose two members played on the same team gets a shared
 * rating bump (mirrors the casual win/loss ladder: +12 / −8) and a
 * win/loss tick. Called from settleMatch only for ranked matches.
 */
export async function settlePartnershipsForMatch(match: MatchState): Promise<void> {
  if (match.ranked !== 1) return;
  const winnerTeam = match.matchWinner ?? match.winners;
  if (!winnerTeam) return;
  for (const row of listPartnerships()) {
    if (row.status !== "active") continue;
    const seats = match.players.filter((seat) => seat.playerId === row.playerAId || seat.playerId === row.playerBId);
    if (seats.length !== 2 || seats[0].team !== seats[1].team) continue;
    const won = seats[0].team === winnerTeam;
    if (won) {
      row.wins += 1;
      row.partnerRating += 12;
    } else {
      row.losses += 1;
      row.partnerRating = Math.max(0, row.partnerRating - 8);
    }
    row.updatedAt = new Date().toISOString();
    partnerships.set(row.id, row);
    await savePartnershipRow(row);
  }
}
