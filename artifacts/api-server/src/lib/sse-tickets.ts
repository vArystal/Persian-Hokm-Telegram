import { randomBytes } from "node:crypto";

/**
 * Finding #7: short-lived single-use tickets for SSE connections.
 * EventSource cannot send Authorization headers, so the live endpoints used
 * to accept the 30-day session token as ?access_token= in the URL — leaking a
 * long-lived credential into server/proxy logs. An authenticated POST now
 * mints an opaque ticket that is single-use and expires within a minute: a
 * leaked URL is worthless almost immediately and cannot be replayed.
 *
 * In-memory on purpose: the deployment is single-process, and a restart
 * only drops tickets that were about to expire anyway (clients re-mint on
 * their next connect attempt).
 */

const TICKET_TTL_MS = 60_000;
/** Bound per player so a burst of mints cannot grow the map unbounded. */
const MAX_OUTSTANDING_PER_PLAYER = 5;

type Entry = { playerId: string; expiresAt: number };

const tickets = new Map<string, Entry>();
const outstanding = new Map<string, number>();

function release(entry: Entry) {
  const count = outstanding.get(entry.playerId) ?? 1;
  if (count <= 1) outstanding.delete(entry.playerId);
  else outstanding.set(entry.playerId, count - 1);
}

/** Mint a ticket for a player (caller must already be authenticated). */
export function issueSseTicket(playerId: string): {
  ticket: string;
  expiresInSec: number;
} {
  const now = Date.now();
  // Lazy sweep: expired tickets free their per-player slot.
  for (const [ticket, entry] of tickets) {
    if (entry.expiresAt <= now) {
      tickets.delete(ticket);
      release(entry);
    }
  }
  if ((outstanding.get(playerId) ?? 0) >= MAX_OUTSTANDING_PER_PLAYER) {
    // Defensive only: the rate limiter already bounds minting. Reuse of an
    // outstanding slot is not allowed — callers simply retry after their
    // current tickets expire or are consumed.
    return { ticket: "", expiresInSec: 0 };
  }
  const ticket = randomBytes(32).toString("hex");
  const expiresAt = now + TICKET_TTL_MS;
  tickets.set(ticket, { playerId, expiresAt });
  outstanding.set(playerId, (outstanding.get(playerId) ?? 0) + 1);
  return { ticket, expiresInSec: Math.floor(TICKET_TTL_MS / 1000) };
}

/**
 * Redeem a ticket: single-use (deleted on read) and TTL-checked. Returns the
 * owning playerId, or null when the ticket is unknown/expired/already used.
 */
export function consumeSseTicket(ticket: string): string | null {
  const entry = tickets.get(ticket);
  if (!entry) return null;
  tickets.delete(ticket);
  release(entry);
  if (entry.expiresAt <= Date.now()) return null;
  return entry.playerId;
}
