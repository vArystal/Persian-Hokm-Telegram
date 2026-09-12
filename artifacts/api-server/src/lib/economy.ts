/**
 * Economy layer (Phase 6): transaction ledger, seasons with weekend events,
 * and the weekly tournament.
 *
 * State lives in memory and is mirrored to PostgreSQL when DATABASE_URL is
 * configured, following the same pattern as the rest of the persistence layer.
 */
import type { Player } from "../auth/players";
import {
  listTournamentEntries,
  listTransactions,
  saveTournamentEntry,
  saveTransaction,
  type TournamentEntrySnapshot,
  type TransactionSnapshot,
} from "./persistence";
import { notify } from "./progression";

// ---------------------------------------------------------------------------
// Transaction ledger
// ---------------------------------------------------------------------------

const ledgerCache = new Map<string, TransactionSnapshot[]>();
const ledgerHydrated = new Set<string>();

/** Record a coin/gem delta and keep the newest 100 entries per player. */
export async function recordTransaction(
  player: Player,
  kind: "coins" | "gems",
  delta: number,
  reason: string,
): Promise<void> {
  const entry: TransactionSnapshot = {
    id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    playerId: player.id,
    kind,
    delta,
    reason,
    balanceAfter: kind === "coins" ? player.coins : player.gems,
    createdAt: new Date().toISOString(),
  };
  const list = ledgerCache.get(player.id) ?? [];
  list.unshift(entry);
  if (list.length > 100) list.length = 100;
  ledgerCache.set(player.id, list);
  await saveTransaction(entry);
}

/** Newest-first ledger for a player (memory first, DB hydration fallback). */
export async function transactionsFor(playerId: string): Promise<TransactionSnapshot[]> {
  if (!ledgerHydrated.has(playerId)) {
    const persisted = await listTransactions(playerId, 100);
    const seen = new Set<string>();
    const merged = [...(ledgerCache.get(playerId) ?? []), ...persisted].filter(
      (entry) => (seen.has(entry.id) ? false : (seen.add(entry.id), true)),
    );
    merged.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    ledgerCache.set(playerId, merged);
    ledgerHydrated.add(playerId);
  }
  return ledgerCache.get(playerId) ?? [];
}

// ---------------------------------------------------------------------------
// Seasons
// ---------------------------------------------------------------------------

export type Season = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  accent: string;
  eventTitle: string | null;
  eventMultiplier: number;
};

function isoWeekKey(date: Date): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

const SEASON_ACCENTS = ["amber", "rose", "emerald", "sky"];

export function currentSeason(now = new Date()): Season {
  const key = isoWeekKey(now);
  const day = now.getUTCDay(); // 0 Sun .. 6 Sat
  const weekend = day === 4 || day === 5; // Thursday / Friday — Iranian weekend
  const accent = SEASON_ACCENTS[(Number(key.slice(-2)) || 1) % SEASON_ACCENTS.length];
  // Season boundaries = the ISO week: Monday 00:00 UTC → next Monday 00:00 UTC.
  const dayNum = now.getUTCDay() || 7; // 1..7 Mon..Sun
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (dayNum - 1)));
  const nextMonday = new Date(monday);
  nextMonday.setUTCDate(monday.getUTCDate() + 7);
  return {
    id: `season-${key}`,
    title: `فصل ${key.replace("season-", "")}`,
    startsAt: monday.toISOString(),
    endsAt: nextMonday.toISOString(),
    accent,
    eventTitle: weekend ? "رویداد آخر هفته — پاداش دوبرابر" : null,
    eventMultiplier: weekend ? 2 : 1,
  };
}

// ---------------------------------------------------------------------------
// Weekly tournament
// ---------------------------------------------------------------------------

export const TOURNAMENT_ENTRY_COINS = 200;
export const TOURNAMENT_PRIZES = [2500, 1500, 1000];

type TournamentState = {
  seasonId: string;
  entries: Map<string, number>; // playerId -> points
};

const tournamentCache = new Map<string, TournamentState>();
let tournamentHydratedSeason: string | null = null;

export type TournamentView = {
  id: string;
  title: string;
  entryCoins: number;
  prizeCoins: number;
  joined: number;
  endsAt: string;
  joinedByMe: boolean;
  myPoints: number;
  standings: Array<{ playerId: string; displayName: string; points: number }>;
};

async function tournamentState(seasonId: string): Promise<TournamentState> {
  let state = tournamentCache.get(seasonId);
  if (state) return state;
  state = { seasonId, entries: new Map() };
  if (tournamentHydratedSeason !== seasonId) {
    const persisted: TournamentEntrySnapshot[] = await listTournamentEntries(seasonId);
    for (const row of persisted) state.entries.set(row.playerId, row.points);
    tournamentHydratedSeason = seasonId;
  }
  tournamentCache.set(seasonId, state);
  return state;
}

export async function weeklyTournament(
  playerId: string,
  displayName: string,
  season = currentSeason(),
  nameOf?: (playerId: string) => string | undefined | Promise<string | undefined>,
): Promise<TournamentView> {
  const state = await tournamentState(season.id);
  const sorted = [...state.entries.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const standings = [];
  for (const [id, points] of sorted) {
    const name = nameOf ? await nameOf(id) : undefined;
    standings.push({ playerId: id, displayName: name ?? (id === playerId ? displayName : id), points });
  }
  return {
    id: `tournament-${season.id}`,
    title: `تورنمنت هفتگی ${season.title}`,
    entryCoins: TOURNAMENT_ENTRY_COINS,
    prizeCoins: TOURNAMENT_PRIZES.reduce((sum, prize) => sum + prize, 0),
    joined: state.entries.size,
    endsAt: season.endsAt,
    joinedByMe: state.entries.has(playerId),
    myPoints: state.entries.get(playerId) ?? 0,
    standings,
  };
}

export async function joinTournament(
  player: Player,
  season = currentSeason(),
  nameOf?: (playerId: string) => string | undefined | Promise<string | undefined>,
): Promise<TournamentView> {
  const state = await tournamentState(season.id);
  if (state.entries.has(player.id)) {
    throw new Error("تو از قبل در تورنمنت این هفته ثبت‌نام کرده‌ای.");
  }
  if (player.coins < TOURNAMENT_ENTRY_COINS) throw new Error("سکه کافی برای ورود به تورنمنت نداری.");
  player.coins -= TOURNAMENT_ENTRY_COINS;
  state.entries.set(player.id, 0);
  await saveTournamentEntry({ playerId: player.id, seasonId: season.id, points: 0, joinedAt: new Date().toISOString() });
  return weeklyTournament(player.id, player.displayName, season, nameOf);
}

/** Award tournament points for a finished match (entrants only). */
export async function awardTournamentPoints(
  season: Season,
  winnerIds: string[],
  points: number,
): Promise<void> {
  if (points <= 0) return;
  const state = await tournamentState(season.id);
  for (const id of winnerIds) {
    if (!state.entries.has(id)) continue;
    const next = (state.entries.get(id) ?? 0) + points;
    state.entries.set(id, next);
    await saveTournamentEntry({ playerId: id, seasonId: season.id, points: next, joinedAt: new Date().toISOString() });
  }
}

/**
 * Settle the prizes of a finished season: the top 3 entrants by points are
 * paid from the prize pool, ledgered, and notified. Idempotent per season.
 */
const settledSeasons = new Set<string>();

export async function settleSeasonPrizes(
  season: Season,
  resolvePlayer: (playerId: string) => Promise<Player | null> | Player | null,
): Promise<void> {
  if (settledSeasons.has(season.id)) return;
  settledSeasons.add(season.id);
  const state = await tournamentState(season.id);
  const ranked = [...state.entries.entries()].sort((a, b) => b[1] - a[1]).slice(0, TOURNAMENT_PRIZES.length);
  if (ranked.length === 0) return;
  for (let index = 0; index < ranked.length; index += 1) {
    const [playerId, points] = ranked[index];
    const player = await resolvePlayer(playerId);
    const prize = TOURNAMENT_PRIZES[index];
    const place = ["اول", "دوم", "سوم"][index];
    const title = `در تورنمنت ${season.title} ${place} شدی!`;
    const body = `${points} امتیاز · جایزه ${prize} سکه`;
    if (player) {
      player.coins += prize;
      await recordTransaction(player, "coins", prize, "جایزه تورنمنت هفتگی");
    }
    await notify(playerId, "tournament", title, body);
  }
}
