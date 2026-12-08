import { useT } from '@/i18n';

/**
 * GameLoadingScreen — the «میدان حکم» entry moment.
 *
 * The dealing area shows exactly FOUR cards — the four Aces (A♠ A♥ A♦ A♣) —
 * dealt one at a time in order: each Ace enters face-down from its own
 * direction, flips on its vertical axis to reveal its face, and then lands
 * precisely on the same central stacking position as the previous one, so the
 * sequence ends as ONE neat stack of four cards that stays visible. The cycle
 * then fades the finished stack together and repeats seamlessly.
 *
 * Timing is explicit and synchronized in CSS keyframes (one block per Ace,
 * 13% of the cycle apart, identical final transform coordinates, explicit
 * z-index order); no random positioning, no per-card drift, no animation
 * library, and nothing outside the dealing area is affected.
 *
 * Progress stays honest: a percentage is shown only when the caller passes
 * real initialisation milestones (`progress` 0..1). Without them the bar is
 * indeterminate and the caption carries the status — the screen never claims
 * the game is ready before the caller unmounts it.
 */

type Ace = { rank: 'A'; glyph: string; red: boolean };

// The four Aces, in the order they are dealt. Nothing else is ever rendered.
const ACES: Ace[] = [
  { rank: 'A', glyph: '♠', red: false },
  { rank: 'A', glyph: '♥', red: true },
  { rank: 'A', glyph: '♦', red: true },
  { rank: 'A', glyph: '♣', red: false },
];

// One shared cycle for all four Aces (matches the keyframes in index.css).
const CYCLE_MS = 5200;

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
          <span key={i} style={{ '--i': i } as React.CSSProperties} />
        ))}
      </div>

      <div className={`relative flex flex-col items-center justify-center py-14 ${fullscreen ? 'min-h-[100dvh]' : 'min-h-[68vh]'}`}>
        {/* the dealing stage: four Aces land on one central stacking position */}
        <div className="hk-stage" data-testid="loading-stage">
          {ACES.map((ace, i) => (
            <div
              key={ace.glyph}
              data-testid={`loading-card-${i}`}
              data-suit={ace.glyph}
              data-rank={ace.rank}
              className="hk-card"
              style={{ animation: `hk-ace-${i + 1} ${CYCLE_MS}ms linear infinite`, zIndex: i + 1 }}
            >
              <div className={`hk-face hk-front ${ace.red ? 'hk-red' : 'hk-black'}`}>
                <span className="hk-corner">{ace.rank}<br />{ace.glyph}</span>
                <span className="hk-pip">{ace.glyph}</span>
                <span className="hk-corner hk-corner-b">{ace.rank}<br />{ace.glyph}</span>
              </div>
              <div className="hk-face hk-back" />
            </div>
          ))}
        </div>

        <div className="title-rule mt-9 h-px w-40" />
        <h2 data-testid="loading-meydan-title" className="foil-text mt-5 font-display text-4xl leading-[1.25] sm:text-5xl">{t('table.loading_title')}</h2>

        {/* progress: gold hairline, glow, honest percentage — position/appearance unchanged */}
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
