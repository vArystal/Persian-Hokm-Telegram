/**
 * REM-003 (BUG-003): simultaneous Elo update for ranked match settlement.
 *
 * Model: every seat's expected score is computed against the opponent
 * ratings as they were BEFORE the settlement (a snapshot taken before any
 * seat is mutated), and the resulting deltas are applied afterwards. This
 * is a SIMULTANEOUS Elo update, not a sequential one: the final deltas are
 * identical as a set regardless of the order in which seats are processed.
 *
 * The old code read opponent ratings from the live player objects while the
 * settlement loop was mutating them, so later seats saw already-updated
 * ratings and deltas depended on seat order.
 *
 * applyWin (+12) / applyLoss (−8) and the rating floor of 0 are applied by
 * the caller (settleMatch) on top of the delta computed here; this module is
 * a pure function of pre-settlement ratings.
 */

/** Elo K factor. Changing this requires explicit owner authorization. */
export const ELO_K_FACTOR = 32;

/** Expected score of `ownRating` against a single opponent rating (0..1). */
export function expectedScore(ownRating: number, opponentRating: number): number {
  return 1 / (1 + 10 ** ((opponentRating - ownRating) / 400));
}

/**
 * Rating delta for one seat of a settled ranked match, computed purely from
 * PRE-settlement ratings. `opponentRatings` are the ratings of the two seats
 * on the opposing team, snapshotted before the settlement began. With no
 * opponents the seat's expected score is 0.5 against its own rating (the
 * historical fallback), i.e. the delta mirrors the result alone.
 */
export function eloDelta(ownRating: number, opponentRatings: number[], won: boolean): number {
  const averageOpponent = opponentRatings.length
    ? opponentRatings.reduce((sum, rating) => sum + rating, 0) / opponentRatings.length
    : ownRating;
  const expected = expectedScore(ownRating, averageOpponent);
  return Math.round(ELO_K_FACTOR * ((won ? 1 : 0) - expected));
}
