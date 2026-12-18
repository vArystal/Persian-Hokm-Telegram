/**
 * Hand order for display: suits alternate red, black, red, black, and every suit runs high to low.
 *
 * Before this the fan rendered whatever order the server dealt, which mixed colours and ranks and made the hand
 * hard to read. Sorting is presentation only: the deal and the rules are untouched.
 */
const SUIT_ORDER = ['hearts', 'spades', 'diamonds', 'clubs'] as const
const RANK_ORDER = ['A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3', '2'] as const

type Face = { suit: string; rank: string }

const suitRank = (suit: string) => {
  const at = SUIT_ORDER.indexOf(suit as (typeof SUIT_ORDER)[number])
  return at === -1 ? SUIT_ORDER.length : at
}
const cardRank = (rank: string) => {
  const at = RANK_ORDER.indexOf(rank as (typeof RANK_ORDER)[number])
  return at === -1 ? RANK_ORDER.length : at
}

export function sortHand<T extends Face>(hand: readonly T[]): T[] {
  return [...hand].sort((a, b) => suitRank(a.suit) - suitRank(b.suit) || cardRank(a.rank) - cardRank(b.rank))
}
