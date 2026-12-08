/**
 * ui-system.tsx — the single design-system layer for hokm-arena (UI-1).
 *
 * TOKEN SCALE (the one source of truth — every screen migrates onto these
 * primitives in UI-3/UI-4; do not fork values at call sites):
 *
 *   Radii:      cards/panels  → rounded-2xl
 *               hero          → rounded-3xl
 *               small chips   → rounded-xl
 *
 *   Tracking:   eyebrows      → tracking-[.2em]   (10px / font-extrabold)
 *               tab labels    → tracking-[.15em]
 *               numerals      → tracking-normal   (+ tabular-nums where live)
 *
 *   Titles:     page title    → font-display text-4xl  (foil only on hero)
 *               section title → font-display text-2xl font-normal
 *
 *   Panels:     dark    = carpet-night ground, gold border hsl(42 82% 58%/.3),
 *                       cream text hsl(42_45%_93%), crest hairline + khatam
 *                       overlay (matches Home's pinned carpet panels)
 *               surface = theme tokens bg/border/card/foreground
 *                       (matches Shop/Rankings light surfaces)
 *               Panels on one screen are one variant.
 *
 *   Buttons:    PrimaryButton → ALWAYS gradient gold (from hsl(42 88% 62%)
 *               to hsl(36 84% 50%)) + btn-shine, ink hsl(350 55% 12%).
 *               GhostButton   → ALWAYS outline (theme border, muted hover).
 *
 *   Gold/cream: gold = hsl(42 88% 62%), gold-border = hsl(42 82% 58%/.3),
 *               cream = hsl(42_45%_93%), cream-dim = hsl(42_45%_93%/.6).
 */
import type { ReactNode } from 'react';
import { Link } from 'wouter';

/* --- shared class constants (the tokens, exactly once) -------------------- */

export const TOKENS = {
  radius: { card: 'rounded-2xl', hero: 'rounded-3xl', chip: 'rounded-xl' },
  tracking: { eyebrow: 'tracking-[.2em]', tab: 'tracking-[.15em]', numeral: 'tracking-normal' },
  color: {
    gold: 'text-[hsl(42_88%_62%)]',
    goldBorder: 'border-[hsl(42_82%_58%/.3)]',
    cream: 'text-[hsl(42_45%_93%)]',
    creamDim: 'text-[hsl(42_45%_93%/.6)]',
  },
  panel: {
    dark: 'panel-night relative overflow-hidden rounded-2xl border border-[hsl(42_82%_58%/.3)] text-[hsl(42_45%_93%)]',
    // surface cards share the SAME slab family as dark cards (owner 2026-10-17:
    // one unified design system): .panel-surface mirrors the .panel-night
    // gradient+shadow, and the same gold hairline border as TOKENS.panel.dark.
    surface: 'panel-surface relative overflow-hidden rounded-2xl border border-[hsl(42_82%_58%/.3)] text-[hsl(var(--foreground))]',
  },
  crest: 'pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[hsl(42_88%_62%/.65)] to-transparent',
  khatam: 'pattern-khatam pointer-events-none absolute inset-0 opacity-[.07]',
  gradientCta: 'btn-shine bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] text-[hsl(350_55%_12%)]',
} as const;

/* --- eyebrow ---------------------------------------------------------------- */

export function PageEyebrow({ children, dark = false, className = '' }: { children: ReactNode; dark?: boolean; className?: string }) {
  return <div className={`mb-1 text-[10px] font-extrabold tracking-[.2em] ${dark ? 'text-[hsl(42_88%_62%)]' : 'text-[hsl(var(--accent))]'} ${className}`}>{children}</div>;
}

/* --- page / section header --------------------------------------------------- */

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  action,
  dark = false,
  size = 'page',
  className = '',
  titleClassName = '',
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  action?: ReactNode;
  subtitle?: ReactNode;
  dark?: boolean;
  size?: 'page' | 'section';
  className?: string;
  titleClassName?: string;
}) {
  const titleClass = size === 'page'
    ? `font-display text-4xl ${dark ? 'text-[hsl(42_45%_93%)]' : 'text-[hsl(var(--foreground))]'}`
    : `font-display text-2xl font-normal ${dark ? 'text-[hsl(42_45%_93%)]' : 'text-[hsl(var(--foreground))]'}`;
  // A page-level header is the page's own title, so it is the document's h1;
  // section headers stay h2. Pages with a bespoke hero (Play, Pass, Profile)
  // carry their own h1 and use size="section" here, so every page has exactly
  // one h1 and the heading outline never skips a level.
  const TitleTag = size === 'page' ? 'h1' : 'h2';
  return (
    <div className={`mb-5 flex items-end justify-between gap-4 ${className}`}>
      <div>
        {eyebrow !== undefined && eyebrow !== null && <PageEyebrow dark={dark}>{eyebrow}</PageEyebrow>}
        <TitleTag className={`${titleClass} ${titleClassName}`}>{title}</TitleTag>
        {subtitle !== undefined && subtitle !== null && <p className={`mt-2 text-sm leading-7 ${dark ? 'text-[hsl(42_45%_93%/.62)]' : 'text-[hsl(var(--muted-foreground))]'}`}>{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

/* --- panel / card ------------------------------------------------------------- */

export function Panel({
  variant = 'surface',
  crest = true,
  khatam = true,
  padding = 'p-5',
  className = '',
  testid,
  children,
}: {
  variant?: 'dark' | 'surface';
  crest?: boolean;
  khatam?: boolean;
  padding?: string;
  className?: string;
  testid?: string;
  children?: ReactNode;
}) {
  return (
    <div data-testid={testid} className={`${TOKENS.panel[variant]} ${padding} ${className}`}>
      {crest && <div className={TOKENS.crest} />}
      {khatam && <div className={TOKENS.khatam} />}
      {children}
    </div>
  );
}

export function Card(props: Parameters<typeof Panel>[0]) {
  return <Panel {...props} />;
}

/* --- buttons ------------------------------------------------------------------ */

export function PrimaryButton({
  href,
  onClick,
  disabled = false,
  children,
  className = '',
  testid,
}: {
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
  testid?: string;
}) {
  const classes = `inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold shadow-[0_14px_34px_-8px_hsl(42_80%_50%/.55)] transition-transform hover:-translate-y-0.5 active:scale-95 ${disabled ? 'pointer-events-none opacity-50' : ''} ${TOKENS.gradientCta} ${className}`;
  if (href) {
    return <Link href={href} data-testid={testid} className={classes}>{children}</Link>;
  }
  return <button type="button" data-testid={testid} onClick={onClick} disabled={disabled} className={classes}>{children}</button>;
}

export function GhostButton({
  href,
  onClick,
  disabled = false,
  children,
  className = '',
  testid,
}: {
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
  testid?: string;
}) {
  const classes = `inline-flex items-center justify-center gap-2 rounded-xl border border-[hsl(var(--border))] px-4 py-2.5 text-xs font-extrabold text-[hsl(var(--foreground))] transition-colors hover:bg-[hsl(var(--muted))] ${disabled ? 'pointer-events-none opacity-50' : ''} ${className}`;
  if (href) {
    return <Link href={href} data-testid={testid} className={classes}>{children}</Link>;
  }
  return <button type="button" data-testid={testid} onClick={onClick} disabled={disabled} className={classes}>{children}</button>;
}

/* --- empty / error / skeleton --------------------------------------------------- */

export function EmptyBlock({ children, dark = false, className = '' }: { children: ReactNode; dark?: boolean; className?: string }) {
  const variant = dark
    ? 'border-[hsl(42_82%_58%/.35)] text-[hsl(42_45%_93%)]'
    : 'border-[hsl(var(--border))]';
  return <div className={`flex flex-col items-center rounded-2xl border border-dashed p-8 text-center ${variant} ${className}`}>{children}</div>;
}

// UI-6: `dark` variant so carpet-dark screens (Home/Social/PassPage panels)
// render query errors on their own surface instead of a foreign light card.
export function ErrorBlock({ children, dark = false, className = '' }: { children: ReactNode; dark?: boolean; className?: string }) {
  const variant = dark
    ? 'panel-night border-[hsl(42_82%_58%/.35)] text-[hsl(42_45%_93%)]'
    : 'border-[hsl(var(--border))] bg-[hsl(var(--card))]';
  return <div role="alert" className={`mb-4 flex items-center justify-between gap-3 rounded-2xl border p-4 text-sm ${variant} ${className}`}>{children}</div>;
}

export function SkeletonBlock({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-[hsl(var(--muted))] ${className}`} />;
}

/* --- page shell ------------------------------------------------------------------ */

/**
 * Standard page scaffold for UI-3/UI-4 migration: header block + content.
 * Screens that adopt it get the fixed eyebrow/title scale for free.
 */
export function PageShell({
  header,
  className = '',
  contentClassName = '',
  children,
}: {
  header?: ReactNode;
  className?: string;
  contentClassName?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      {header}
      <div className={contentClassName}>{children}</div>
    </div>
  );
}
