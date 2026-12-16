import { SUIT_SYMBOLS } from '@/settings';

/**
 * One card face, rendered either as the app's text face (default) or as art from
 * an equipped deck skin.
 *
 * The deck art is the owner's Achaemenid template sheet composed into 52 faces
 * under `public/art/decks/<deck>/<suit>/<rank>.webp`. The art deliberately has no
 * printed rank glyphs, so this component keeps drawing the Persian rank in the
 * app's own font at both corners: crisp at 40px, and identical in both languages.
 */

const SUIT_SLUG: Record<string, string> = {
  'دل': 'hearts',
  'خشت': 'diamonds',
  'پیک': 'spades',
  'گشنیز': 'clubs',
};

// Wire-format data, not UI copy: these are the server's rank strings
// (matches.ts RANKS) mapped to art file names.
const RANK_SLUG: Record<string, string> = {
  '۲': '2', '2': '2',
  '۳': '3', '3': '3',
  '۴': '4', '4': '4',
  '۵': '5', '5': '5',
  '۶': '6', '6': '6',
  '۷': '7', '7': '7',
  '۸': '8', '8': '8',
  '۹': '9', '9': '9',
  '۱۰': '10', '10': '10',
  'سرباز': 'jack', 'بی‌بی': 'queen', 'شاه': 'king', 'آس': 'ace',
};

export function deckFaceSrc(deck: string | null | undefined, suit: string, rank: string): string | null {
  if (!deck) return null;
  const s = SUIT_SLUG[suit];
  const r = RANK_SLUG[rank];
  if (!s || !r) return null;
  return `/art/decks/${deck}/${s}/${r}.webp`;
}

export function CardFace({
  rank,
  suit,
  color,
  deck,
  testid,
  indexClassName = 'text-[10px] sm:text-sm',
  colorblindBadge,
}: {
  rank: string;
  suit: string;
  color: string;
  deck?: string | null;
  testid?: string;
  indexClassName?: string;
  colorblindBadge?: React.ReactNode;
}) {
  const src = deckFaceSrc(deck, suit, rank);
  const tone = color === 'red' ? 'text-[hsl(var(--suit-red))]' : 'text-[hsl(var(--suit-black))]';
  if (!src) {
    // Default text face — unchanged behaviour when no deck skin is equipped.
    return (
      <>
        <span data-testid={testid} className={`self-start font-extrabold ${indexClassName}`}>{rank}</span>
        <span className="flex flex-col items-center gap-0.5">
          {colorblindBadge}
          <span className="font-display text-base sm:text-xl">{suit}</span>
        </span>
        <span className={`self-end rotate-180 font-extrabold ${indexClassName}`}>{rank}</span>
      </>
    );
  }
  return (
    <span data-testid={testid} data-card-deck={deck ?? undefined} className="absolute inset-0 block">
      <img src={src} alt={`${rank} ${suit}`} draggable={false} className="absolute inset-0 h-full w-full object-contain" />
      <span className={`absolute left-1 top-1 flex flex-col items-center leading-none ${tone}`}>
        <span className={`font-extrabold ${indexClassName}`}>{rank}</span>
        <span className="mt-0.5 text-[8px] sm:text-[10px]">{SUIT_SYMBOLS[suit] ?? ''}</span>
      </span>
      <span className={`absolute bottom-1 right-1 flex rotate-180 flex-col items-center leading-none ${tone}`}>
        <span className={`font-extrabold ${indexClassName}`}>{rank}</span>
        <span className="mt-0.5 text-[8px] sm:text-[10px]">{SUIT_SYMBOLS[suit] ?? ''}</span>
      </span>
    </span>
  );
}
