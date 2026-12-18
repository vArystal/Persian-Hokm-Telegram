import { env } from "../lib/env";
import { randomInt } from "node:crypto";
import { saveMatch } from "../lib/persistence";
import {
  isShelemMode,
  nextHandShelem,
  placeShelemCard,
  startShelemBidding,
} from "./shelem";
import { quickPhrasesFor } from "../lib/quickphrases";
import { isOnline } from "../presence";
import type { BiddingState } from "./shelem";

/**
 * Server-authoritative Hokm match engine.
 *
 * One match per room. The table id equals the room id, so the existing
 * `/tables/{tableId}` routes address the room's live match directly. Card
 * hands never leave the server unredacted: `viewFor` only reveals the viewer's
 * own hand and gives card counts for everyone else.
 */

export const SUITS = [
  { name: "دل", color: "red" },
  { name: "خشت", color: "red" },
  { name: "پیک", color: "black" },
  { name: "گشنیز", color: "black" },
] as const;

export const RANKS = [
  "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹", "۱۰", "سرباز", "بی‌بی", "شاه", "آس",
] as const;

export const RANK_VALUES: Record<string, number> = {
  "۲": 2, "۳": 3, "۴": 4, "۵": 5, "۶": 6, "۷": 7, "۸": 8, "۹": 9,
  "۱۰": 10, "سرباز": 11, "بی‌بی": 12, "شاه": 13, "آس": 14,
};

export type Card = {
  id: string;
  rank: string;
  suit: string;
  color: string;
};

export type MatchPlayer = {
  playerId: string;
  name: string;
  seat: number;
  team: "blue" | "red";
  isHakem: boolean;
  /** True when this seat is played by the server bot (unranked rooms only). */
  isBot?: boolean;
  /** The human who occupied this seat when the current hand was dealt —
   *  bot replacement swaps playerId mid-hand, but per-hand credit
   *  (tricksPlayed, hand settlement) belongs to this player. */
  handStartPlayerId?: string;
  /** Since when this seat's human has been offline (grace clock, null = online). */
  disconnectedAt?: string | null;
  /** Cosmetic card back this player has equipped (null = default). */
  equippedCardBack?: string | null;
  equippedCardDeck?: string | null;
  /** Phase 26: table prop decoration this player has equipped (null = none). */
  equippedTableProp?: string | null;
  /** Phase 26: quick-phrase pack this player has equipped (null = no picker). */
  equippedPhrasePack?: string | null;
};

export type TableChatMessage = {
  playerId: string;
  playerName: string;
  text: string;
  at: string;
};

export type PlayedCard = {
  card: Card;
  playerId: string;
  playerName: string;
};

export type MatchState = {
  id: string;
  roomId: string;
  roomName: string;
  code: string;
  mode: string;
  stake: number;
  players: MatchPlayer[];
  hands: Record<string, Card[]>;
  hakemId: string | null;
  awaitingTrump: boolean;
  trumpSuit: string | null;
  currentTurn: string | null;
  leaderId: string | null;
  ledSuit: string | null;
  trick: number;
  totalTricks: number;
  teamScores: { blue: number; red: number };
  currentTrick: PlayedCard[];
  lastPlayed: PlayedCard[];
  status: string;
  winners: "blue" | "red" | null;
  handNumber: number;
  handsWon: { blue: number; red: number };
  matchWinner: "blue" | "red" | null;
  turnStartedAt: string | null;
  createdAt: string;
  chat: TableChatMessage[];
  ranked: number; // 1 = ranked quick-match, 0 = casual
  playLog: PlayLogEntry[];
  // --- Phase 18 achievement tracking (transient; safe to be absent on
  // restored pre-Phase-18 snapshots) -----------------------------------------
  /** Seat that was hakem on the previous settled hand (hakem-streak run). */
  previousHakemSeat?: number;
  /** Length of the current consecutive-hakem run by one seat. */
  hakemRun?: number;
  /** Teams that trailed 0-3 at some point and are eligible for a comeback. */
  comebackTrail?: { blue?: boolean; red?: boolean };
  /** Phase 22: Shelem auction state. Present only on mode="shelem" tables. */
  bidding?: BiddingState;
};

export type PlayLogEntry = {
  handNumber: number;
  trickNumber: number;
  seat: number;
  playerName: string;
  cardId: string;
  suit: string;
  rank: string;
};

export type MatchView = Omit<MatchState, "hands" | "chat" | "playLog"> & {
  hand: Card[];
  you: string;
  isSpectator: boolean;
  /** Phase 26: pre-approved quick phrases from the viewer's equipped pack. */
  quickPhrases: string[];
  chatMessages: TableChatMessage[];
  awaitingTrump: boolean;
  handCounts: Array<{ playerId: string; seat: number; count: number }>;
  players: Array<
    MatchPlayer & {
      connected: boolean;
      isHakem: boolean;
      cardCount: number;
    }
  >;
  bidding?: BiddingState;
};

export class PlayError extends Error {
  constructor(
    message: string,
    readonly status: number = 400,
  ) {
    super(message);
  }
}

export function isSuit(suit: string): boolean {
  return SUITS.some((candidate) => candidate.name === suit);
}

export function buildDeck(): Card[] {
  return SUITS.flatMap((suit) =>
    RANKS.map((rank) => ({
      id: `${suit.name}-${rank}`,
      rank,
      suit: suit.name,
      color: suit.color,
    })),
  );
}

export function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// REM-001 boot-time invariants, executed once at module load: RANK_VALUES must
// cover every rank and buildDeck must produce exactly one card per rank/suit
// pair. Shelem deals from this same canonical deck; a gap here would corrupt
// trick resolution in both modes, so fail fast instead of degrading to 0.
for (const rank of RANKS) {
  if (!Number.isFinite(RANK_VALUES[rank])) {
    throw new Error(`RANK_VALUES is missing an entry for rank "${rank}"`);
  }
}
const bootDeck = buildDeck();
if (bootDeck.length !== RANKS.length * SUITS.length) {
  throw new Error(`buildDeck produced ${bootDeck.length} cards, expected ${RANKS.length * SUITS.length}`);
}
for (const suit of SUITS) {
  if (!bootDeck.some((card) => card.suit === suit.name)) {
    throw new Error(`buildDeck never deals the suit "${suit.name}"`);
  }
}

const TRICKS_TO_WIN = 7;
export const HANDS_TO_WIN = env.handsToWin;

/** Create a fresh dealt match for a room with exactly four seated members. */
export function createMatch(input: {
  tableId: string;
  roomName: string;
  code: string;
  mode: string;
  stake: number;
  ranked?: number;
  members: Array<{
    playerId: string;
    displayName: string;
    seat: number;
    equippedCardBack?: string | null;
  equippedCardDeck?: string | null;
    equippedTableProp?: string | null;
    equippedPhrasePack?: string | null;
    isBot?: boolean;
  }>;
  previousHakemSeat?: number;
}): MatchState {
  if (input.members.length !== 4) {
    throw new PlayError("A match needs exactly four players", 400);
  }
  const ordered = [...input.members].sort((a, b) => a.seat - b.seat);
  // The first hakem used to be seat 0 by construction, so whoever joined first was hakem in every fresh match.
  // A real Hokm table cuts for hakem, so the opening seat is random and later hands rotate from it.
  const previousHakemSeat = input.previousHakemSeat ?? Math.floor(Math.random() * ordered.length) - 1;
  const hakemIndex = ((previousHakemSeat % 4) + 4 + 1) % 4;

  const players: MatchPlayer[] = ordered.map((member, index) => ({
    playerId: member.playerId,
    name: member.displayName,
    seat: member.seat,
    team: index % 2 === 0 ? "blue" : "red",
    isHakem: index === hakemIndex,
    isBot: member.isBot ?? false,
    handStartPlayerId: member.playerId,
    disconnectedAt: null,
    equippedCardBack: member.equippedCardBack ?? null,
    equippedCardDeck: member.equippedCardDeck ?? null,
    equippedTableProp: member.equippedTableProp ?? null,
    equippedPhrasePack: member.equippedPhrasePack ?? null,
  }));
  const hakem = players[hakemIndex];

  const deck = shuffle(buildDeck());
  const hands: Record<string, Card[]> = {};
  for (const player of players) {
    hands[player.playerId] = deck.splice(0, 13);
  }

  return {
    id: input.tableId,
    roomId: input.tableId,
    roomName: input.roomName,
    code: input.code,
    mode: input.mode,
    stake: input.stake,
    players,
    hands,
    hakemId: hakem.playerId,
    awaitingTrump: true,
    trumpSuit: null,
    currentTurn: hakem.playerId,
    leaderId: hakem.playerId,
    ledSuit: null,
    trick: 0,
    totalTricks: 13,
    teamScores: { blue: 0, red: 0 },
    currentTrick: [],
    lastPlayed: [],
    status: "در انتظار حکم",
    winners: null,
    handNumber: 1,
    handsWon: { blue: 0, red: 0 },
    matchWinner: null,
    turnStartedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    chat: [],
    ranked: input.ranked ?? 0,
    playLog: [],
  };
}

/**
 * Deal the next hand of an ongoing match. The hakem seat rotates to the next
 * player belonging to the team that won the previous hand. Match-level scores
 * (`handsWon`, `matchWinner`) are preserved.
 */
export async function nextHand(match: MatchState): Promise<MatchState> {
  if (isShelemMode(match.mode)) {
    return await nextHandShelem(match);
  }
  if (match.status !== "پایان دست" || match.matchWinner) {
    throw new PlayError("The next hand can only be dealt after a finished hand", 400);
  }
  const winnerTeam = match.winners ?? "blue";
  const ordered = [...match.players].sort((a, b) => a.seat - b.seat);
  const previousHakemSeat =
    match.players.find((player) => player.playerId === match.hakemId)?.seat ?? ordered[0].seat;
  let hakemIndex = 0;
  for (let step = 1; step <= 4; step += 1) {
    const candidate = ordered[(previousHakemSeat + step) % ordered.length];
    if (candidate.team === winnerTeam) {
      hakemIndex = ordered.findIndex((player) => player.playerId === candidate.playerId);
      break;
    }
  }
  const hakem = ordered[hakemIndex];

  const deck = shuffle(buildDeck());
  match.hands = {};
  for (const player of ordered) {
    match.hands[player.playerId] = deck.splice(0, 13);
  }
  match.players.forEach((player) => {
    player.isHakem = player.playerId === hakem.playerId;
    player.handStartPlayerId = player.playerId;
  });
  match.hakemId = hakem.playerId;
  match.awaitingTrump = true;
  match.trumpSuit = null;
  match.currentTurn = hakem.playerId;
  match.leaderId = hakem.playerId;
  match.ledSuit = null;
  match.trick = 0;
  match.teamScores = { blue: 0, red: 0 };
  match.currentTrick = [];
  match.lastPlayed = [];
  match.winners = null;
  match.status = "در انتظار حکم";
  match.handNumber += 1;
  match.turnStartedAt = new Date().toISOString();
  await saveMatch(match);
  return match;
}

/** The lowest-ranked legal card for a player (used by the turn timer). */
export function lowestLegalCardId(match: MatchState, playerId: string): string | null {
  const hand = match.hands[playerId];
  if (!hand || hand.length === 0) return null;
  const ledSuit = match.ledSuit;
  const legal =
    ledSuit && hand.some((card) => card.suit === ledSuit)
      ? hand.filter((card) => card.suit === ledSuit)
      : hand;
  const best = legal.reduce((low, card) =>
    (RANK_VALUES[card.rank] ?? 0) < (RANK_VALUES[low.rank] ?? 0) ? card : low,
  );
  return best.id;
}

export function randomTrumpSuit(): string {
  return SUITS[randomInt(SUITS.length)].name;
}

/** The hakem declares the trump suit for this hand. */
export async function chooseTrump(match: MatchState, playerId: string, suit: string): Promise<MatchState> {
  if (match.status === "پایان دست") {
    throw new PlayError("This hand is already finished", 400);
  }
  if (!match.awaitingTrump) {
    throw new PlayError("Trump has already been declared", 400);
  }
  if (playerId !== match.hakemId) {
    throw new PlayError("Only the hakem can declare trump", 403);
  }
  if (!isSuit(suit)) {
    throw new PlayError("Unknown suit", 400);
  }
  match.trumpSuit = suit;
  match.awaitingTrump = false;
  match.status = "در جریان";
  match.turnStartedAt = new Date().toISOString();
  await saveMatch(match);
  return match;
}

export function trickStrength(played: PlayedCard, ledSuit: string, trumpSuit: string | null): number {
  const value = RANK_VALUES[played.card.rank] ?? 0;
  if (trumpSuit && played.card.suit === trumpSuit) return 100 + value;
  if (played.card.suit === ledSuit) return value;
  return 0;
}

/** Play one legal card on behalf of a seated player. */
export async function playCard(match: MatchState, playerId: string, cardId: string): Promise<MatchState> {
  if (isShelemMode(match.mode)) {
    return await placeShelemCard(match, playerId, cardId);
  }
  if (match.awaitingTrump) {
    throw new PlayError("Trump has not been declared yet", 400);
  }
  if (match.status === "پایان دست") {
    throw new PlayError("This hand is already finished", 400);
  }
  if (match.currentTurn !== playerId) {
    throw new PlayError("It is not your turn", 400);
  }
  const hand = match.hands[playerId];
  if (!hand) {
    throw new PlayError("You are not seated at this table", 403);
  }
  const cardIndex = hand.findIndex((card) => card.id === cardId);
  if (cardIndex === -1) {
    throw new PlayError("That card is not in your hand", 400);
  }

  const ledSuit = match.ledSuit;
  if (ledSuit) {
    const card = hand[cardIndex];
    if (card.suit !== ledSuit && hand.some((candidate) => candidate.suit === ledSuit)) {
      throw new PlayError(`You must follow ${ledSuit}`, 400);
    }
  }

  const [card] = hand.splice(cardIndex, 1);
  match.playLog.push({
    handNumber: match.handNumber,
    trickNumber: match.trick + 1,
    seat: match.players.find((player) => player.playerId === playerId)?.seat ?? -1,
    playerName: match.players.find((player) => player.playerId === playerId)?.name ?? "",
    cardId: card.id,
    suit: card.suit,
    rank: card.rank,
  });
  if (!match.ledSuit) match.ledSuit = card.suit;
  match.currentTrick.push({
    card,
    playerId,
    playerName: match.players.find((player) => player.playerId === playerId)?.name ?? playerId,
  });

  if (match.currentTrick.length === 4) {
    const led = match.ledSuit ?? card.suit;
    const winner = match.currentTrick.reduce((best, candidate) =>
      trickStrength(candidate, led, match.trumpSuit) > trickStrength(best, led, match.trumpSuit)
        ? candidate
        : best,
    );
    const winnerSeat = match.players.find((player) => player.playerId === winner.playerId);
    if (winnerSeat) match.teamScores[winnerSeat.team] += 1;
    match.lastPlayed = [...match.currentTrick];
    match.currentTrick = [];
    match.ledSuit = null;
    match.trick = Math.min(match.totalTricks, match.trick + 1);
    match.leaderId = winner.playerId;
    match.currentTurn = winner.playerId;

    const winningTeam =
      match.teamScores.blue >= TRICKS_TO_WIN ? "blue" : match.teamScores.red >= TRICKS_TO_WIN ? "red" : null;
    if (winningTeam) {
      match.status = "پایان دست";
      match.winners = winningTeam;
      match.currentTurn = null;
    } else if (match.trick >= match.totalTricks) {
      match.status = "پایان دست";
      match.winners = match.teamScores.blue > match.teamScores.red ? "blue" : "red";
      match.currentTurn = null;
    }
    if (match.status === "پایان دست") {
      match.handsWon[match.winners!] += 1;
      match.turnStartedAt = null;
      if (match.handsWon[match.winners!] >= HANDS_TO_WIN) {
        match.status = "پایان بازی";
        match.matchWinner = match.winners;
      }
    } else {
      match.turnStartedAt = new Date().toISOString();
    }
  } else {
    const seatOrder = [...match.players].sort((a, b) => a.seat - b.seat);
    const currentIndex = seatOrder.findIndex((player) => player.playerId === playerId);
    match.currentTurn = seatOrder[(currentIndex + 1) % seatOrder.length].playerId;
    match.turnStartedAt = new Date().toISOString();
  }

  await saveMatch(match);
  return match;
}

/** Start a completely fresh match on the same table. Only after a finished game. */
export async function rematch(match: MatchState): Promise<MatchState> {
  if (match.status !== "پایان بازی" || !match.matchWinner) {
    throw new PlayError("The current game is still in progress", 400);
  }
  const members = match.players.map((player) => ({
    playerId: player.playerId,
    displayName: player.name,
    seat: player.seat,
    equippedCardBack: player.equippedCardBack ?? null,
    equippedCardDeck: player.equippedCardDeck ?? null,
    equippedTableProp: player.equippedTableProp ?? null,
    equippedPhrasePack: player.equippedPhrasePack ?? null,
  }));
  const previousHakemSeat = match.players.find((player) => player.playerId === match.hakemId)?.seat;
  const fresh = createMatch({
    tableId: match.id,
    roomName: match.roomName,
    code: match.code,
    mode: match.mode,
    stake: match.stake,
    members,
    previousHakemSeat,
  });
  Object.assign(match, fresh, {
    handsWon: { blue: 0, red: 0 },
    matchWinner: null,
    ranked: match.ranked,
    playLog: [],
  });
  if (isShelemMode(match.mode)) {
    startShelemBidding(match);
  }
  await saveMatch(match);
  return match;
}

/**
 * Build the state a specific viewer is allowed to see. Hands of other players
 * are redacted to counts; the viewer's own hand is included as `hand`.
 */
export function viewFor(
  match: MatchState,
  viewerId: string | null,
  isConnected: (playerId: string) => boolean,
): MatchView {
  // Classic Hokm begins with five visible cards. Keep the remaining cards
  // server-side until the hakem declares trump, including after reconnects.
  // Shelem's auction still uses the full hand (its rules are unchanged).
  const initialDeal = match.awaitingTrump && !isShelemMode(match.mode);
  const visibleCount = (playerId: string) =>
    initialDeal ? Math.min(match.hands[playerId]?.length ?? 0, 5) : match.hands[playerId]?.length ?? 0;
  const hand = viewerId && match.hands[viewerId]
    ? match.hands[viewerId].slice(0, visibleCount(viewerId)) : [];
  const viewer = viewerId ? match.players.find((player) => player.playerId === viewerId) : undefined;
  return {
    // Phase 26: one-tap chat phrases come from the viewer's own equipped pack.
    quickPhrases: quickPhrasesFor(viewer?.equippedPhrasePack),
    id: match.id,
    roomId: match.roomId,
    roomName: match.roomName,
    code: match.code,
    mode: match.mode,
    stake: match.stake,
    ranked: match.ranked,
    you: viewerId ?? "",
    players: match.players.map((player) => ({
      ...player,
      connected: isConnected(player.playerId),
      cardCount: visibleCount(player.playerId),
    })),
    hand,
    hakemId: match.hakemId,
    awaitingTrump: match.awaitingTrump,
    trumpSuit: match.trumpSuit,
    currentTurn: match.currentTurn,
    leaderId: match.leaderId,
    ledSuit: match.ledSuit,
    trick: match.trick,
    totalTricks: match.totalTricks,
    teamScores: { ...match.teamScores },
    currentTrick: match.currentTrick.map((played) => ({ ...played })),
    lastPlayed: match.lastPlayed.map((played) => ({ ...played })),
    status: match.status,
    handNumber: match.handNumber,
    bidding: match.bidding,
    handsWon: { ...match.handsWon },
    matchWinner: match.matchWinner,
    turnStartedAt: match.turnStartedAt,
    winners: match.winners,
    handCounts: match.players.map((player) => ({
      playerId: player.playerId,
      seat: player.seat,
      count: visibleCount(player.playerId),
    })),
    createdAt: match.createdAt,
    isSpectator: !viewerId || !match.players.some((player) => player.playerId === viewerId),
    chatMessages: match.chat.map((message) => ({ ...message })),
  };
}

/** In-memory match registry keyed by table id (= room id). */
const matches = new Map<string, MatchState>();

export function isSeated(match: MatchState, playerId: string): boolean {
  return match.players.some((player) => player.playerId === playerId);
}

const CHAT_HISTORY_LIMIT = 50;

export function pushChat(
  match: MatchState,
  playerId: string,
  playerName: string,
  text: string,
): void {
  match.chat.push({ playerId, playerName, text, at: new Date().toISOString() });
  if (match.chat.length > CHAT_HISTORY_LIMIT) {
    match.chat.splice(0, match.chat.length - CHAT_HISTORY_LIMIT);
  }
}

/** Every live match (bot/grace maintenance sweeps iterate this). */
export function allMatches(): MatchState[] {
  return [...matches.values()];
}

export function getMatch(tableId: string): MatchState | undefined {
  return matches.get(tableId);
}

export async function putMatch(match: MatchState) {
  matches.set(match.id, match);
  await saveMatch(match);
}

export function restoreMatch(match: MatchState) {
  matches.set(match.id, match);
}

export function removeMatch(tableId: string) {
  matches.delete(tableId);
}

export function liveMatchCount(): number {
  let count = 0;
  for (const match of matches.values()) {
    if (match.status === "پایان بازی") continue;
    // A table is live only while a REAL person is actually at it:
    // - zero human seats = a bot-only husk left behind when everyone left
    //   (ended + deleted by the shared sweep; not counted meanwhile);
    // - human seats but all offline = a restored/stale match nobody is
    //   playing right now. Presence is the honest signal: web clients hold
    //   an SSE stream and heartbeat, so a seated player mid-game is online.
    if (!match.players.some((player) => !player.isBot && isOnline(player.playerId))) continue;
    count += 1;
  }
  return count;
}
