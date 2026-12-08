import type { CSSProperties } from 'react';
import { HERO_MOTES } from '../constants';
import { useT } from '@/i18n';

/**
 * GameLoadingScreen — the "میدان حکم" entry moment.
 *
 * Shown while a table is being fetched after the player taps their way into a
 * game (route /table/:id while the query is in flight). A shamseh sunburst
 * breathes behind a five-card court fan (A K Q J 10) that deals itself out of
 * a stacked deck, gold motes drift up through the carpet, and the foil title
 * sits between two gold rules while the entering caption pulses.
 *
 * Everything is CSS-only (no framer here) so the global prefers-reduced-motion
 * kill plus the explicit rule at the bottom of the animation block leaves a
 * calm, fully visible static fan for reduced-motion users.
 */

// The five cards dealt into the fan: Hokm's court, A K Q J 10.
const FAN = [
  { rank: 'A', suit: '♠', red: false, a: -32, dd: 0, fd: 0 },
  { rank: 'K', suit: '♥', red: true, a: -16, dd: 0.12, fd: 0.21 },
  { rank: 'Q', suit: '♣', red: false, a: 0, dd: 0.24, fd: 0.42 },
  { rank: 'J', suit: '♦', red: true, a: 16, dd: 0.36, fd: 0.63 },
  { rank: '10', suit: '♠', red: false, a: 32, dd: 0.48, fd: 0.84 },
] as const;

export function GameLoadingScreen({ fullscreen = false }: { fullscreen?: boolean }) {
  const t = useT();
  // Boot gate renders outside the Shell, so it takes a full-bleed variant with
  // no negative-margin bleed (the Shell-embedded version keeps its -mx/-mt
  // bleed math to cancel the Shell's content padding).
  return (
    <section
      data-testid="game-loading"
      role="status"
      aria-label={t('app.entering')}
      className={`carpet-night carpet-vignette relative overflow-hidden text-[hsl(42_45%_93%)] ${
        fullscreen ? 'w-full' : '-mx-5 -mt-7 -mb-24 px-5 pb-24 pt-7 sm:-mx-8 lg:-mx-10 sm:px-8 lg:px-10'
      }`}
    >
      {HERO_MOTES.map((m, i) => (
        <span
          key={i}
          className="carpet-mote"
          style={{ left: m.l, width: m.w, height: m.w, opacity: m.o, animationDuration: `${m.d}s`, animationDelay: `${-i * 1.7}s` }}
        />
      ))}
      <div className={`relative flex flex-col items-center justify-center py-16 ${fullscreen ? 'min-h-[100dvh]' : 'min-h-[68vh]'}`}>
        {/* Shamseh sunburst breathing behind the dealing fan. */}
        <div aria-hidden className="medallion absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 scale-[.5] opacity-80" />
        <div className="relative h-[150px] w-[300px]">
          {/* The stacked deck the cards deal out of. */}
          <div aria-hidden className="absolute bottom-0 left-1/2 -ml-[29px]">
            {[6, 3, 0].map((y) => (
              <span
                key={y}
                className="absolute bottom-0 block h-[82px] w-[58px] rounded-lg border border-[hsl(42_70%_55%/.35)] shadow-[0_14px_30px_-16px_hsl(350_60%_5%/.95)]"
                style={{ translate: `0 ${y}px`, background: 'repeating-linear-gradient(45deg, hsl(42_70%_55%/.12) 0 1px, transparent 1px 5px), hsl(350_45%_13%)' }}
              />
            ))}
          </div>
          {FAN.map((c, i) => (
            <div
              key={`${c.rank}${c.suit}`}
              data-testid={`loading-card-${i}`}
              className="game-card"
              style={{ '--a': `${c.a}deg`, '--dd': `${c.dd}s`, '--fd': `${c.fd}s` } as CSSProperties}
            >
              <div className="game-card-deal flex h-full w-full flex-col items-center justify-center rounded-lg border border-[hsl(42_70%_60%/.5)] bg-[#fbf7ed] shadow-[0_18px_38px_-18px_hsl(350_60%_5%/.95),inset_0_1px_0_hsl(42_85%_70%/.35)]">
                <span className={`text-lg font-black leading-none ${c.red ? 'text-[hsl(var(--suit-red))]' : 'text-[hsl(var(--suit-black))]'}`}>{c.rank}</span>
                <span className={`mt-1 text-sm font-bold leading-none ${c.red ? 'text-[hsl(var(--suit-red))]' : 'text-[hsl(var(--suit-black))]'}`}>{c.suit}</span>
              </div>
            </div>
          ))}
        </div>
        <div className="title-rule mt-10 h-px w-40" />
        <h2 data-testid="loading-meydan-title" className="foil-text mt-5 font-display text-4xl leading-[1.25] sm:text-5xl">{t('table.loading_title')}</h2>
        <div className="title-rule mt-5 h-px w-40" />
        <p data-testid="loading-entering" className="loading-pulse mt-6 text-xs font-bold text-[hsl(42_45%_93%/.65)]">{t('app.entering')}</p>
      </div>
    </section>
  );
}
