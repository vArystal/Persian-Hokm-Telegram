/**
 * Phase 22 — Shelem (شلم): bidding-based Hokm variant.
 *
 * The classic Hokm engine in matches.ts stays byte-for-byte untouched on its
 * own execution path; this module holds every Shelem-specific rule and is
 * reached only through the `mode` guards in matches.ts (createMatch /
 * playCard / nextHand) and the turn timers.
 *
 * Variant rules implemented here:
 *  - Single-round auction: each of the four seats speaks once, in seat order
 *    starting left of the dealer. A bid is an integer 7..13 and must beat the
 *    current highest; a player may pass instead.
 *  - The highest bidder becomes the hakem, declares trump (classic chooseTrump
 *    handles it), and their team takes the contract: they must win at least
 *    `bid` of the 13 tricks to win the hand.
 *  - The hand plays ALL 13 tricks (no early 7-trick stop like Hokm).
 *    Contract met → declaring team wins the hand; contract denied → the
 *    defenders win it. Match victory is still first-to-HANDS_TO_WIN hands.
 *  - If all four seats pass, the deal is thrown in: fresh cards, same dealer,
 *    fresh auction (the hand is not consumed).
 */
import { HANDS_TO_WIN, PlayError, RANK_VALUES, SUITS } from "./matches";
import { saveMatch } from "../lib/persistence";
import type { Card, MatchState, MatchPlayer, PlayedCard } from "./matches";

/** Canonical room.mode value for Shelem tables. */
export const SHELEM_MODE = "shelem";

/** Lowest and highest possible Shelem bids (13 tricks in the deal). */
export const SHELEM_MIN_BID = 7;
export const SHELEM_MAX_BID = 13;

export function isShelemMode(mode: string): boolean {
  return mode === SHELEM_MODE;
}

export type BiddingState = {
  /** Auction still accepting bids/passes ("open") or concluded. */
  status: "open" | "concluded";
  /** Seat currently allowed to bid or pass; null once concluded. */
  currentBidderId: string | null;
  /** Highest bid so far this auction, or null if everyone has passed so far. */
  highestBid: number | null;
  highestBidderId: string | null;
  /** Players who have already spoken (bid or pass) this auction. */
  spokenIds: string[];
  /** How many auctions this deal has burned through all-passes (redeal guard). */
  allPassedRedeals: number;
  /** Contract: tricks the declaring team must win. Null until concluded. */
  target: number | null;
  /** Team that won the auction. Null until concluded. */
  contractTeam: "blue" | "red" | null;
};

// --- Deck helpers (private copies so matches.ts stays untouched) ------------

function buildDeck(): Card[] {
  return SUITS.flatMap((suit) =>
    ["A", "K", "Q", "J", "10", "9", "8", "7", "6", "5", "4", "3", "2"].map((rank) => ({
      id: `${suit.name}-${rank}`,
      rank,
      suit: suit.name,
      color: suit.color,
    })),
  );
}

// matches.ts uses a crypto-safe shuffle; reuse the same idea locally.
function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function seatOrder(match: MatchState): MatchPlayer[] {
  return [...match.players].sort((a, b) => a.seat - b.seat);
}

function dealFreshHands(match: MatchState) {
  const deck = shuffle(buildDeck());
  match.hands = {};
  for (const player of match.players) {
    match.hands[player.playerId] = deck.splice(0, 13);
  }
}

function trickStrength(played: PlayedCard, ledSuit: string, trumpSuit: string | null): number {
  const value = RANK_VALUES[played.card.rank] ?? 0;
  if (trumpSuit && played.card.suit === trumpSuit) return 100 + value;
  if (played.card.suit === ledSuit) return value;
  return 0;
}

// --- Auction ---------------------------------------------------------------

/**
 * Turn a freshly created (or rematched) classic-shaped match into an open
 * Shelem auction. Pure mutation — callers persist via putMatch/saveMatch.
 * The hakem assigned by createMatch is treated as the dealer; bidding starts
 * with the seat to the dealer's left.
 */
export function startShelemBidding(match: MatchState): MatchState {
  const ordered = seatOrder(match);
  const dealerIndex = ordered.findIndex((p) => p.playerId === match.hakemId);
  const firstBidder = ordered[(dealerIndex + 1) % ordered.length];
  match.bidding = {
    status: "open",
    currentBidderId: firstBidder.playerId,
    highestBid: null,
    highestBidderId: null,
    spokenIds: [],
    allPassedRedeals: 0,
    target: null,
    contractTeam: null,
  };
  match.status = "در مزایده";
  match.awaitingTrump = true;
  match.trumpSuit = null;
  match.currentTurn = firstBidder.playerId;
  match.turnStartedAt = new Date().toISOString();
  return match;
}

export type BidInput = { pass?: boolean; amount?: number | null };

/** A seated player bids or passes during the open auction. */
export async function placeBid(match: MatchState, playerId: string, input: BidInput): Promise<MatchState> {
  if (match.mode !== SHELEM_MODE || !match.bidding) {
    throw new PlayError("This table is not in a Shelem auction", 400);
  }
  if (match.bidding.status !== "open") {
    throw new PlayError("The auction has already concluded", 400);
  }
  if (match.status !== "در مزایده") {
    throw new PlayError("Bidding is not open right now", 400);
  }
  const seat = match.players.find((p) => p.playerId === playerId);
  if (!seat) {
    throw new PlayError("You are not seated at this table", 403);
  }
  if (match.bidding.currentBidderId !== playerId) {
    throw new PlayError("It is not your turn to bid", 400);
  }

  if (input.pass) {
    match.bidding.spokenIds.push(playerId);
  } else {
    const amount = input.amount;
    if (typeof amount !== "number" || !Number.isInteger(amount)) {
      throw new PlayError("A bid must be a whole number of tricks", 400);
    }
    if (amount < SHELEM_MIN_BID || amount > SHELEM_MAX_BID) {
      throw new PlayError(`Shelem bids are between ${SHELEM_MIN_BID} and ${SHELEM_MAX_BID}`, 400);
    }
    if (match.bidding.highestBid !== null && amount <= match.bidding.highestBid) {
      throw new PlayError("Your bid must beat the current highest", 400);
    }
    match.bidding.highestBid = amount;
    match.bidding.highestBidderId = playerId;
    match.bidding.spokenIds.push(playerId);
  }

  const ordered = seatOrder(match);
  // Everyone has spoken once → the auction settles.
  if (match.bidding.spokenIds.length >= ordered.length) {
    if (match.bidding.highestBidderId) {
      concludeAuction(match);
    } else {
      redealAllPassed(match);
    }
  } else {
    const spoken = new Set(match.bidding.spokenIds);
    const currentIndex = ordered.findIndex((p) => p.playerId === playerId);
    for (let step = 1; step <= ordered.length; step += 1) {
      const next = ordered[(currentIndex + step) % ordered.length];
      if (!spoken.has(next.playerId)) {
        match.bidding.currentBidderId = next.playerId;
        match.currentTurn = next.playerId;
        break;
      }
    }
    match.turnStartedAt = new Date().toISOString();
  }
  await saveMatch(match);
  return match;
}

/** Auto-pass used by the turn timers for AFK bidders. */
export async function autoPassBid(match: MatchState): Promise<MatchState> {
  if (!match.bidding || match.bidding.status !== "open" || !match.bidding.currentBidderId) {
    return match;
  }
  return await placeBid(match, match.bidding.currentBidderId, { pass: true });
}

function concludeAuction(match: MatchState) {
  const winnerId = match.bidding!.highestBidderId!;
  const winner = match.players.find((p) => p.playerId === winnerId)!;
  match.hakemId = winnerId;
  match.players.forEach((p) => {
    p.isHakem = p.playerId === winnerId;
  });
  match.bidding!.status = "concluded";
  match.bidding!.currentBidderId = null;
  match.bidding!.target = match.bidding!.highestBid;
  match.bidding!.contractTeam = winner.team;
  match.status = "در انتظار حکم";
  match.awaitingTrump = true;
  match.currentTurn = winnerId;
  match.turnStartedAt = new Date().toISOString();
}

function redealAllPassed(match: MatchState) {
  match.players.forEach((p) => {
    p.handStartPlayerId = p.playerId;
  });
  match.bidding!.allPassedRedeals += 1;
  match.bidding!.highestBid = null;
  match.bidding!.highestBidderId = null;
  match.bidding!.spokenIds = [];
  const ordered = seatOrder(match);
  const dealerIndex = ordered.findIndex((p) => p.playerId === match.hakemId);
  const firstBidder = ordered[(dealerIndex + 1) % ordered.length];
  match.bidding!.currentBidderId = firstBidder.playerId;
  dealFreshHands(match);
  match.currentTurn = firstBidder.playerId;
  match.turnStartedAt = new Date().toISOString();
}

// --- Play ------------------------------------------------------------------

/** Play one card under Shelem rules (13 full tricks, contract settlement). */
export async function placeShelemCard(match: MatchState, playerId: string, cardId: string): Promise<MatchState> {
  if (match.bidding?.status !== "concluded" || match.bidding.target == null) {
    throw new PlayError("The auction is not finished yet", 400);
  }
  if (match.awaitingTrump) {
    throw new PlayError("Trump has not been declared yet", 400);
  }
  if (match.status === "پایان دست" || match.status === "پایان بازی") {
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
  const player = match.players.find((p) => p.playerId === playerId);
  match.playLog.push({
    handNumber: match.handNumber,
    trickNumber: match.trick + 1,
    seat: player?.seat ?? -1,
    playerName: player?.name ?? "",
    cardId: card.id,
    suit: card.suit,
    rank: card.rank,
  });
  if (!match.ledSuit) match.ledSuit = card.suit;
  match.currentTrick.push({ card, playerId, playerName: player?.name ?? playerId });

  if (match.currentTrick.length === 4) {
    const led = match.ledSuit ?? card.suit;
    const winner = match.currentTrick.reduce((best, candidate) =>
      trickStrength(candidate, led, match.trumpSuit) > trickStrength(best, led, match.trumpSuit)
        ? candidate
        : best,
    );
    const winnerSeat = match.players.find((p) => p.playerId === winner.playerId);
    if (winnerSeat) match.teamScores[winnerSeat.team] += 1;
    match.lastPlayed = [...match.currentTrick];
    match.currentTrick = [];
    match.ledSuit = null;
    match.trick = Math.min(match.totalTricks, match.trick + 1);
    match.leaderId = winner.playerId;
    match.currentTurn = winner.playerId;

    if (match.trick >= match.totalTricks) {
      const contractTeam = match.bidding!.contractTeam!;
      const target = match.bidding!.target!;
      const contractTricks = match.teamScores[contractTeam];
      const winners = contractTricks >= target ? contractTeam : contractTeam === "blue" ? "red" : "blue";
      match.status = "پایان دست";
      match.winners = winners;
      match.currentTurn = null;
      match.handsWon[winners] += 1;
      match.turnStartedAt = null;
      if (match.handsWon[winners] >= HANDS_TO_WIN) {
        match.status = "پایان بازی";
        match.matchWinner = winners;
      }
    } else {
      match.turnStartedAt = new Date().toISOString();
    }
  } else {
    const ordered = seatOrder(match);
    const currentIndex = ordered.findIndex((p) => p.playerId === playerId);
    match.currentTurn = ordered[(currentIndex + 1) % ordered.length].playerId;
    match.turnStartedAt = new Date().toISOString();
  }

  await saveMatch(match);
  return match;
}

// --- Hand rotation -----------------------------------------------------------

/**
 * Deal the next Shelem hand: the dealer rotates to the next seat (unlike
 * Hokm's winning-team rule), a fresh auction opens, and match-level scores
 * (`handsWon`, `matchWinner`) are preserved.
 */
export async function nextHandShelem(match: MatchState): Promise<MatchState> {
  if (match.status !== "پایان دست" || match.matchWinner) {
    throw new PlayError("The next hand can only be dealt after a finished hand", 400);
  }
  const ordered = seatOrder(match);
  const dealerSeat = ordered.find((p) => p.playerId === match.hakemId)?.seat ?? ordered[0].seat;
  const dealerIndex = ordered.findIndex((p) => p.seat === dealerSeat);
  const nextDealer = ordered[(dealerIndex + 1) % ordered.length];

  dealFreshHands(match);
  match.players.forEach((p) => {
    p.isHakem = p.playerId === nextDealer.playerId;
    p.handStartPlayerId = p.playerId;
  });
  match.hakemId = nextDealer.playerId;
  const firstBidder = ordered[(dealerIndex + 2) % ordered.length];
  match.bidding = {
    status: "open",
    currentBidderId: firstBidder.playerId,
    highestBid: null,
    highestBidderId: null,
    spokenIds: [],
    allPassedRedeals: 0,
    target: null,
    contractTeam: null,
  };
  match.awaitingTrump = true;
  match.trumpSuit = null;
  match.currentTurn = firstBidder.playerId;
  match.leaderId = firstBidder.playerId;
  match.ledSuit = null;
  match.trick = 0;
  match.teamScores = { blue: 0, red: 0 };
  match.currentTrick = [];
  match.lastPlayed = [];
  match.winners = null;
  match.status = "در مزایده";
  match.handNumber += 1;
  match.turnStartedAt = new Date().toISOString();
  await saveMatch(match);
  return match;
}

// --- Lowest legal card (shared shape with classic, for timers/bots) --------

export function lowestLegalShelemCardId(match: MatchState, playerId: string): string | null {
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
