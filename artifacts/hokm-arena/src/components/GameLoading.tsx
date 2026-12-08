import type { CSSProperties } from 'react';
import { useT } from '@/i18n';

/**
 * GameLoadingScreen — the premium «میدان حکم» entry moment (2026-12-08 rebuild).
 *
 * A full 52-card deck (4 suits × 13 ranks, every card exactly once) deals
 * itself into the centre of the screen: each card flies in from one of four
 * directions face-down, flips on its vertical axis, settles, floats; once all
 * 52 have landed they gather back into one neat deck, dissolve, and the cycle
 * repeats seamlessly. Everything is CSS keyframe animation (one generated
 * @keyframes block per card, GPU-composited transform/opacity only — no rAF
 * loop, no animation library, no game-engine imports).
 *
 * Progress is honest: the bar only shows a percentage when the caller passes
 * real initialisation milestones (`progress` 0..1). Without them the bar is
 * indeterminate and the caption carries the status — the screen never claims
 * the game is ready before the caller unmounts it.
 */

const SUITS = [
  { glyph: '♠', red: false },
  { glyph: '♥', red: true },
  { glyph: '♦', red: true },
  { glyph: '♣', red: false },
] as const;
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;

type Card = { rank: string; glyph: string; red: boolean; index: number };

// Suit-major order: 13 spades, 13 hearts, 13 diamonds, 13 clubs — 52 unique cards.
const DECK: Card[] = SUITS.flatMap((suit) =>
  RANKS.map((rank) => ({ rank, glyph: suit.glyph, red: suit.red, index: 0 })),
).map((card, index) => ({ ...card, index }));

/* --- animation timeline ------------------------------------------------------ */
// One shared cycle; each card's entrance is expressed as keyframe percentages so
// the final gather-into-deck moment is perfectly simultaneous for all 52 cards.
const CYCLE_MS = 6800;
const DEAL_END = 66; // % of the cycle by which the last card has landed
const HOLD_END = 82; // % the revealed stack rests
const COLLECT_END = 93; // % all cards have gathered into one neat deck
const STEP = DEAL_END / DECK.length; // entrance offset per card (%)

// Four entrance directions, cycled — controlled, not chaotic.
const ENTRY = [
  { x: '-190px', y: '40px', rz: '-14deg' },
  { x: '190px', y: '40px', rz: '14deg' },
  { x: '0px', y: '-170px', rz: '8deg' },
  { x: '0px', y: '170px', rz: '-8deg' },
] as const;

const f = (n: number) => `${n.toFixed(2)}%`;

function cardKeyframes(i: number): string {
  const p = i * STEP; // entrance start
  const arrive = p + 0.7; // at centre, still face-down
  const flipped = p + 1.9; // face-up, slight overshoot
  const settled = p + 3.1; // settled, floating from here on
  const e = ENTRY[i % ENTRY.length];
  const stackX = ((i % 3) - 1) * 0.7; // sub-pixel stack offsets: one neat deck
  const stackY = (i % 2) * -0.5;
  return `@keyframes hk-deal-${i}{
    0%,${f(Math.max(0, p - 0.01))}{opacity:0;transform:translate3d(${e.x},${e.y},0) rotateZ(${e.rz}) rotateY(180deg) scale(.9)}
    ${f(p)}{opacity:1;transform:translate3d(${e.x},${e.y},0) rotateZ(${e.rz}) rotateY(180deg) scale(.94)}
    ${f(arrive)}{opacity:1;transform:translate3d(0,0,0) rotateZ(0deg) rotateY(180deg) scale(.98)}
    ${f(flipped)}{opacity:1;transform:translate3d(0,0,0) rotateZ(0deg) rotateY(0deg) scale(1.05)}
    ${f(settled)}{opacity:1;transform:translate3d(0,0,0) rotateZ(0deg) rotateY(0deg) scale(1)}
    ${f(HOLD_END)}{opacity:1;transform:translate3d(0,0,0) rotateZ(0deg) rotateY(0deg) scale(1)}
    ${f(COLLECT_END)}{opacity:.92;transform:translate3d(${stackX}px,${stackY}px,0) rotateZ(0deg) rotateY(0deg) scale(.62)}
    100%{opacity:0;transform:translate3d(${stackX}px,${stackY}px,0) rotateZ(0deg) rotateY(0deg) scale(.58)}
  }`;
}

let keyframesInjected = false;
function ensureKeyframes() {
  if (keyframesInjected || typeof document === 'undefined') return;
  keyframesInjected = true;
  const style = document.createElement('style');
  style.id = 'hk-deal-keyframes';
  style.textContent = DECK.map((c) => cardKeyframes(c.index)).join('\n');
  document.head.appendChild(style);
}

export function GameLoadingScreen({
  fullscreen = false,
  progress,
  label,
}: {
  fullscreen?: boolean;
  /** Real initialisation progress 0..1. Omit for an honest indeterminate bar. */
  progress?: number;
  /** Status caption override (defaults to the entering caption). */
  label?: string;
}) {
  const t = useT();
  ensureKeyframes();
  const pct = progress === undefined ? null : Math.max(0, Math.min(100, Math.round(progress * 100)));
  const status = label ?? t('app.entering');

  return (
    <section
      data-testid="game-loading"
      role="status"
      aria-label={t('app.entering')}
      aria-live="polite"
      className={`hk-screen relative overflow-hidden text-[hsl(42_45%_93%)] ${
        fullscreen ? 'w-full' : '-mx-5 -mt-7 -mb-24 px-5 pb-24 pt-7 sm:-mx-8 lg:-mx-10 sm:px-8 lg:px-10'
      }`}
    >
      {/* ambient light: deep emerald felt fading to charcoal, gold vignette */}
      <div aria-hidden className="hk-ambient" />
      {/* drifting gold dust — a handful of CSS-only particles */}
      <div aria-hidden className="hk-dust">
        {Array.from({ length: 10 }, (_, i) => (
          <span key={i} style={{ '--i': i } as CSSProperties} />
        ))}
      </div>

      <div className={`relative flex flex-col items-center justify-center py-14 ${fullscreen ? 'min-h-[100dvh]' : 'min-h-[68vh]'}`}>
        {/* the dealing stage */}
        <div className="hk-stage" data-testid="loading-stage">
          {/* the deck the cards gather back into */}
          <div aria-hidden className="hk-deck" />
          {DECK.map((card) => (
            <div
              key={`${card.rank}${card.glyph}`}
              data-testid={`loading-card-${card.index}`}
              data-suit={card.glyph}
              data-rank={card.rank}
              className="hk-card"
              style={{ animation: `hk-deal-${card.index} ${CYCLE_MS}ms linear infinite` }}
            >
              <div className="hk-card-float" style={{ animationDelay: `${(card.index % 9) * 0.23}s` }}>
                <div className={`hk-face hk-front ${card.red ? 'hk-red' : 'hk-black'}`}>
                  <span className="hk-corner">{card.rank}<br />{card.glyph}</span>
                  <span className="hk-pip">{card.glyph}</span>
                  <span className="hk-corner hk-corner-b">{card.rank}<br />{card.glyph}</span>
                </div>
                <div className="hk-face hk-back" />
              </div>
            </div>
          ))}
        </div>

        <div className="title-rule mt-9 h-px w-40" />
        <h2 data-testid="loading-meydan-title" className="foil-text mt-5 font-display text-4xl leading-[1.25] sm:text-5xl">{t('table.loading_title')}</h2>

        {/* progress: gold hairline, glow, honest percentage */}
        <div className="mt-7 w-64 max-w-[76vw]">
          <div className="hk-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined} data-testid="loading-progress">
            <div
              className={`hk-bar-fill ${pct === null ? 'hk-bar-indeterminate' : ''}`}
              style={pct === null ? undefined : { width: `${pct}%` }}
            />
          </div>
          <div className="mt-2.5 flex items-center justify-between text-[11px] font-bold text-[hsl(42_45%_93%/.62)]">
            <span data-testid="loading-entering">{status}</span>
            {pct !== null && <span data-testid="loading-percent" className="tabular-nums text-[hsl(42_88%_62%)]">{pct}%</span>}
          </div>
        </div>
      </div>
    </section>
  );
}
