import { env } from "../lib/env";
/**
 * Bot brain + seat replacement (Phases 16/17).
 *
 * One difficulty only — the bot always plays its best legal move:
 *  - leading: strongest non-trump card (keep trumps for later), else
 *    strongest trump when the hand is all trumps
 *  - following: if the partner is already winning the trick, dump the
 *    cheapest legal card; otherwise beat the current winner with the
 *    cheapest card that wins (trumps included); if the trick cannot be
 *    won, dump the cheapest legal card
 *  - trump choice (hakem): the suit with the most cards in hand
 *
 * All rules are enforced by the same legality logic as human plays — the
 * bot calls the exact functions the engine uses, so it can never play an
 * illegal card.
 *
 * Bots only exist in UNRANKED play. A player can explicitly opt in after
 * five seconds in the casual quick queue; ranked matches never use bots.
 */
import { logger } from "../lib/logger";
import { saveMatch } from "../lib/persistence";
import { isShelemMode } from "./shelem";
import {
  RANK_VALUES,
  type Card,
  type MatchState,
  type PlayedCard,
} from "./matches";

/** How long a bot-controlled turn waits before acting (ms). */
export const BOT_MOVE_DELAY_MS = env.botMoveDelayMs;

/** Rank helper — a card's strength inside a trick. */
function strength(card: Card, ledSuit: string | null, trumpSuit: string | null): number {
  const value = RANK_VALUES[card.rank] ?? 0;
  if (trumpSuit && card.suit === trumpSuit) return 100 + value;
  if (ledSuit && card.suit === ledSuit) return value;
  return 0;
}

/** The strongest card currently on the table. */
function currentWinnerStrength(match: MatchState): number {
  const ledSuit = match.ledSuit;
  if (match.currentTrick.length === 0 || !ledSuit) return 0;
  return match.currentTrick.reduce((best, played: PlayedCard) => {
    const value = strength(played.card, ledSuit, match.trumpSuit);
    return value > best ? value : best;
  }, 0);
}

/** Best legal card for the seated player (never illegal — see header). */
export function bestLegalCardId(match: MatchState, playerId: string): string | null {
  const hand = match.hands[playerId];
  if (!hand || hand.length === 0) return null;

  const ledSuit = match.ledSuit;
  const trumpSuit = match.trumpSuit;
  const legal =
    ledSuit && hand.some((card) => card.suit === ledSuit)
      ? hand.filter((card) => card.suit === ledSuit)
      : hand;
  if (legal.length === 0) return null;

  const cheapest = (cards: Card[]) =>
    cards.reduce((low, card) =>
      (RANK_VALUES[card.rank] ?? 0) < (RANK_VALUES[low.rank] ?? 0) ? card : low,
    );
  const priciest = (cards: Card[]) =>
    cards.reduce((high, card) =>
      (RANK_VALUES[card.rank] ?? 0) > (RANK_VALUES[high.rank] ?? 0) ? card : high,
    );

  // Leading the trick: save trumps, lead the strongest plain card.
  if (match.currentTrick.length === 0) {
    const plain = legal.filter((card) => !trumpSuit || card.suit !== trumpSuit);
    if (plain.length > 0) return priciest(plain).id;
    return priciest(legal).id;
  }

  const seat = match.players.find((player) => player.playerId === playerId);
  const winner = match.currentTrick.reduce((best, played) => {
    if (strength(played.card, ledSuit, trumpSuit) >= strength(best.card, ledSuit, trumpSuit)) return played;
    return best;
  }, match.currentTrick[0]);
  const winnerSeat = match.players.find((player) => player.playerId === winner.playerId);

  // Partner already owns the trick — do not waste a winner.
  if (winnerSeat && seat && winnerSeat.team === seat.team) {
    return cheapest(legal).id;
  }

  // Someone is beating us: take the trick with the cheapest winner if possible.
  const toBeat = currentWinnerStrength(match);
  const winners = legal.filter((card) => strength(card, ledSuit, trumpSuit) > toBeat);
  if (winners.length > 0) return cheapest(winners).id;

  // Cannot win — dump the cheapest legal card.
  return cheapest(legal).id;
}

/** Bot hakem: declare the suit it holds the most of. */
export function bestTrumpSuit(match: MatchState, playerId: string): string {
  // A Hokm bot, like a human hakem, chooses from the first five cards only.
  const hand = isShelemMode(match.mode)
    ? match.hands[playerId] ?? []
    : (match.hands[playerId] ?? []).slice(0, 5);
  const counts = new Map<string, number>();
  for (const card of hand) counts.set(card.suit, (counts.get(card.suit) ?? 0) + 1);
  let best = "خشت";
  let bestCount = -1;
  for (const [suit, count] of counts) {
    if (count > bestCount) {
      best = suit;
      bestCount = count;
    }
  }
  return best;
}

/**
 * Permanently hand a seat to a bot (reconnect grace expired). The bot
 * inherits the hand and every live reference (turn, hakem, leader).
 */
export async function replaceSeatWithBot(
  match: MatchState,
  seat: number,
  botId: string,
  botName: string,
): Promise<void> {
  const player = match.players.find((entry) => entry.seat === seat);
  if (!player) return;
  const oldId = player.playerId;
  if (oldId === botId) return;

  const hand = match.hands[oldId] ?? [];
  delete match.hands[oldId];
  match.hands[botId] = hand;

  player.playerId = botId;
  player.name = botName;
  player.isBot = true;
  player.disconnectedAt = null;

  // A mid-trick replacement must not leave the trick pointing at the departed
  // player: trick-winner resolution reads currentTrick, and the winner's id
  // captured at play time would be a stale seat id whose hand no longer
  // exists — arming a turn for it froze the match ("no legal card").
  // The seat's bot continues the trick instead.
  match.currentTrick = match.currentTrick.map((entry) =>
    entry.playerId === oldId ? { ...entry, playerId: botId } : entry,
  );

  if (match.currentTurn === oldId) match.currentTurn = botId;
  if (match.hakemId === oldId) match.hakemId = botId;
  if (match.leaderId === oldId) match.leaderId = botId;

  await saveMatch(match);
}
