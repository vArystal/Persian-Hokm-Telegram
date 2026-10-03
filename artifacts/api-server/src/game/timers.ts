/**
 * Server-side turn timers.
 *
 * Two kinds of scheduled work per table:
 *  - turn timer: if the active player does not act within TURN_TIMEOUT_MS the
 *    server plays for them (auto-trump for the hakem, lowest legal card
 *    otherwise) and broadcasts a system chat note. A hand or match finished by
 *    an auto-play goes through the SAME settlement hooks as a manual play
 *    (economy, rewards, next-hand scheduling) so AFK-completed hands are
 *    never silently dropped.
 *  - hand timer: after a finished hand the next hand is auto-dealt after
 *    HAND_BREAK_MS so the match keeps flowing.
 *
 * Determinism for tests:
 *  - TURN_TIMEOUT_MS <= 0 disables turn timers entirely (armTurnTimer no-ops).
 *  - TURN_TIMEOUT_MS > 0 arms exactly one timer per (turn, turnStartedAt)
 *    token; stale timers that fire after the state moved on are ignored.
 *
 * The acting token (currentTurn + turnStartedAt) guards against stale timers
 * firing after the state has already moved on.
 */
import { trackMission } from "../lib/progression";
import { logger } from "../lib/logger";
import {
  chooseTrump,
  getMatch,
  lowestLegalCardId,
  nextHand,
  playCard,
  pushChat,
  randomTrumpSuit,
  type MatchState,
} from "./matches";
import { bestLegalCardId, bestTrumpSuit, BOT_MOVE_DELAY_MS } from "./bot";
import { autoPassBid, isShelemMode, placeBid, SHELEM_MIN_BID } from "./shelem";

export const TURN_TIMEOUT_MS = Number(process.env.TURN_TIMEOUT_MS ?? 30000);
export const HAND_BREAK_MS = Number(process.env.HAND_BREAK_MS ?? 5000);
/** Turn timers only run when TURN_TIMEOUT_MS is a positive number. */
export const TURN_TIMERS_ENABLED = TURN_TIMEOUT_MS > 0;

type Hooks = {
  onMatchChange: (match: MatchState) => void;
  /** A hand was completed by an auto-play: settle economy + schedule the next hand. */
  onHandComplete?: (match: MatchState) => void | Promise<void>;
  /** The match was completed by an auto-play: settle hand + match, tear down timers. */
  onGameComplete?: (match: MatchState) => void | Promise<void>;
};

let hooks: Hooks | null = null;

const turnTimers = new Map<string, { token: string; timeout: NodeJS.Timeout }>();
const handTimers = new Map<string, NodeJS.Timeout>();

export function initTimers(callbacks: Hooks) {
  hooks = callbacks;
}

/** Live timer counts for /health/stats — used by the timer tests to verify cleanup. */
export function activeTimerCounts() {
  return { turnTimers: turnTimers.size, handTimers: handTimers.size };
}

function turnToken(match: MatchState): string {
  return `${match.currentTurn ?? "-"}@${match.turnStartedAt ?? "-"}`;
}

/**
 * Is the current turn controlled by the bot? True for filled bot seats and
 * for humans who are offline inside the reconnect grace window — those
 * turns are auto-played with the bot's BEST move on a short delay, even
 * when human turn timers (TURN_TIMEOUT_MS) are disabled.
 */
export function isBotControlledTurn(match: MatchState): boolean {
  if (!match.currentTurn) return false;
  const seat = match.players.find((player) => player.playerId === match.currentTurn);
  return !!seat && (seat.isBot === true || seat.disconnectedAt != null);
}

/** Arm (or re-arm) the turn timer for a match's current turn. */
export function armTurnTimer(match: MatchState) {
  if (!match.currentTurn || match.status === "پایان بازی") {
    cancelTurnTimer(match.id);
    return;
  }
  const botControlled = isBotControlledTurn(match);
  if (!botControlled && !TURN_TIMERS_ENABLED) {
    cancelTurnTimer(match.id);
    return;
  }
  cancelTurnTimer(match.id);
  const token = turnToken(match);
  const timeout = setTimeout(async () => {
    turnTimers.delete(match.id);
    const live = getMatch(match.id);
    if (!live || turnToken(live) !== token || !hooks) return;
    try {
      if (isShelemMode(live.mode) && live.bidding?.status === "open" && live.bidding.currentBidderId) {
        if (botControlled) {
          // Bot bidding: keep tables flowing — if everyone before it passed,
          // claim the minimum contract instead of burning endless redeals.
          const allOthersPassed =
            live.bidding.highestBid === null && live.bidding.spokenIds.length >= 3;
          await placeBid(live, live.bidding.currentBidderId, allOthersPassed ? { amount: SHELEM_MIN_BID } : { pass: true });
        } else {
          await autoPassBid(live);
        }
      } else if (live.awaitingTrump) {
        if (botControlled) {
          await botChooseTrump(live);
        } else {
          await autoChooseTrump(live);
        }
      } else if (botControlled) {
        await botPlayCard(live);
      } else {
        await autoPlayCard(live);
      }
      hooks.onMatchChange(live);
    } catch (error) {
      // The state moved on between the check and the action. Log it — a
      // silent drop here previously left AFK matches stalled forever.
      logger.warn(
        { err: error, tableId: live.id, turn: live.currentTurn },
        "Turn timer auto-action failed; the acting player may need to move manually",
      );
    }
  }, botControlled ? BOT_MOVE_DELAY_MS : TURN_TIMEOUT_MS);
  turnTimers.set(match.id, { token, timeout });
}

/** Bot-controlled hakem: declare the suit it holds the most of. */
async function botChooseTrump(live: MatchState) {
  const suit = bestTrumpSuit(live, live.hakemId!);
  await chooseTrump(live, live.hakemId!, suit);
  armTurnTimer(live);
}

/** Bot-controlled turn: play the best legal card (no chat spam). */
async function botPlayCard(live: MatchState) {
  const cardId = bestLegalCardId(live, live.currentTurn!);
  if (!cardId) {
    logger.error(
      { tableId: live.id, turn: live.currentTurn },
      "Bot found no legal card — timer disarmed; match paused",
    );
    return;
  }
  // The actor may be a real bot OR a disconnected human the bot proxies for
  // (isBotControlledTurn). Only humans feed the tricks-30 daily mission —
  // real bot seats are never credited. Capture the seat before playCard:
  // playCard advances currentTurn.
  const seat = live.players.find((player) => player.playerId === live.currentTurn);
  await playCard(live, live.currentTurn!, cardId);
  if (seat && !seat.isBot) await trackMission(seat.playerId, "trickPlayed");

  if (live.status === "پایان بازی" || live.matchWinner) {
    cancelTurnTimer(live.id);
    void hooks?.onGameComplete?.(live);
  } else if (live.status === "پایان دست") {
    void hooks?.onHandComplete?.(live);
  } else {
    armTurnTimer(live);
  }
}

/** Timeout on the hakem's trump choice: pick a suit for them and continue. */
async function autoChooseTrump(live: MatchState) {
  const suit = randomTrumpSuit();
  await chooseTrump(live, live.hakemId!, suit);
  pushChat(live, "system", "سیستم", "حاکم وقتش تمام شد؛ حکم خودکار انتخاب شد.");
  armTurnTimer(live);
}

/** Timeout on a player's turn: play their lowest legal card and settle. */
async function autoPlayCard(live: MatchState) {
  const cardId = lowestLegalCardId(live, live.currentTurn!);
  if (!cardId) {
    logger.error(
      { tableId: live.id, turn: live.currentTurn },
      "Turn timer found no legal card for the active player — turn timer disarmed; match paused",
    );
    return;
  }
  const seat = live.players.find((player) => player.playerId === live.currentTurn);
  await playCard(live, live.currentTurn!, cardId);
  // AFK auto-play must still feed the tricks-30 daily mission for humans —
  // otherwise an AFK player's daily mission never progresses. Bot seats are
  // never credited. NB: seat (captured before playCard) is the actor —
  // live.currentTurn has already advanced past the play.
  if (seat && !seat.isBot) await trackMission(seat.playerId, "trickPlayed");
  pushChat(live, "system", "سیستم", `${seat?.name ?? "بازیکن"} وقتش تمام شد و برگه‌ی خودکار بازی شد.`);

  if (live.status === "پایان بازی" || live.matchWinner) {
    cancelTurnTimer(live.id);
    void hooks?.onGameComplete?.(live);
  } else if (live.status === "پایان دست") {
    void hooks?.onHandComplete?.(live);
  } else {
    armTurnTimer(live);
  }
}

export function cancelTurnTimer(tableId: string) {
  const entry = turnTimers.get(tableId);
  if (entry) {
    clearTimeout(entry.timeout);
    turnTimers.delete(tableId);
  }
}

/** Schedule the automatic next-hand deal after a finished hand. */
export function scheduleNextHand(tableId: string) {
  cancelHandTimer(tableId);
  if (HAND_BREAK_MS <= 0) return;
  const timeout = setTimeout(async () => {
    handTimers.delete(tableId);
    const live = getMatch(tableId);
    if (!live || !hooks) return;
    if (live.status !== "پایان دست" || live.matchWinner) return;
    try {
      await nextHand(live);
      pushChat(live, "system", "سیستم", `دست ${live.handNumber} شروع شد؛ حاکم جدید حکم را انتخاب می‌کند.`);
      armTurnTimer(live);
      hooks.onMatchChange(live);
    } catch (error) {
      logger.warn(
        { err: error, tableId },
        "Next-hand auto-deal failed (players may have left during the break)",
      );
    }
  }, HAND_BREAK_MS);
  handTimers.set(tableId, timeout);
}

export function cancelHandTimer(tableId: string) {
  const timeout = handTimers.get(tableId);
  if (timeout) {
    clearTimeout(timeout);
    handTimers.delete(tableId);
  }
}

export function cancelAllTimers(tableId: string) {
  cancelTurnTimer(tableId);
  cancelHandTimer(tableId);
}
