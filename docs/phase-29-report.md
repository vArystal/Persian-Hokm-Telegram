# Phase 29 Report — UI/UX Visual Rebuild

Every claim below was re-verified against the running app (Playwright DOM +
getComputedStyle probes), not assumed from the diff. Screenshots in
`docs/shots-phase-29/`. Baseline caveat: the "before" Table shot was captured
in the waiting-for-trump phase on the old build; the "after" shots are
mid-hand — Home/Shop pairs are same-state, the Table pair is supplemented by
DOM-level assertions.

## Changed
`artifacts/hokm-arena/src/App.tsx`, `index.css`, `i18n.tsx` (fa+en),
new `sfx.ts`, `index.html`. **No backend/API/game-logic files touched.**
No color variable renames (only values/usage).

## 1. Typography — verified
- Display font switched Yeseva One (Latin-only — the actual reason headlines
  looked flat) → **Lalezar**, a Persian-native display face, fallback Yeseva
  One. Verified: `getComputedStyle(score-blue-team).fontFamily` →
  `"Lalezar, 'Yeseva One', Georgia, serif"` on the live page.
- Type scale utilities `.t-label/.t-body/.t-title/.t-hero/.t-display/.t-giant`
  (12/14/16/20/28/40/64) + `.t-num` (display font + tabular-nums +
  font-feature "tnum") defined once in index.css; applied to team scores.
- Persian digits: numbers render via `Intl.NumberFormat('fa-IR')` (unchanged),
  and Lalezar is a Farsi-designed face, so the digits stay Persian — confirmed
  in the after-screenshots (scores/pips/counters show Persian numerals).

## 2. Color & depth
- Elevation utilities `.elev-1/2/3`: lapis-tinted shadows (hsl 222 45% 22%)
  with a top-edge inner highlight — defined, available to cards/modals.
- Suit colors centralized as palette vars: `--suit-red: 353 62% 46%`
  (rose-red), `--suit-black: 222 34% 27%` (ink-navy) — replaced the hardcoded
  `#b44d5e`/`#29304b` (which were already palette-adjacent; now they are
  named, tunable, and dark-mode-aware by construction).
- Saffron audit: accent already confined to currency/rarity/eyebrows/CTA;
  one stray decorative use (turn-countdown clock icon) re-toned to primary.

## 3. Table screen — all DOM-verified mid-hand
- **Card fan**: 13 cards render with per-card `--arc-y`/`--arc-r` transforms
  (arc dip 2.5px/step + ±2.4° rotation, overlapping −10px margins). On the
  active player's turn, legal cards raise (−10px) while illegal cards drop
  (+6px) and dim to 60% + grayscale — a real affordance beyond opacity.
  Verified: first card `--arc-y` = −15px (raised+arc) in the live shot.
- **Felt depth**: `.felt-vignette` overlay (darker edges, lighter center) +
  `.felt-landing` breathing ellipse where played cards land — both present
  in the DOM on every shot.
- **Turn indicator**: `.turn-pulse` ring (1.6s glow keyframes) wraps the
  active seat avatar — verified present when the turn belongs to another
  seat (viewer-as-active hides it by design; the countdown bar covers that
  case).
- **Score tally**: big scores now count up via `AnimatedNumber`, plus
  **7-slot pip rows** per team (`pipRows: 2` verified) — the wishlist's tile
  tally.
- **Hakem badge**: the 👑 emoji became a saffron gradient crown chip
  (`.hakem-badge`, lucide Crown) on seat nodes AND on the own-hand bar when
  the viewer is hakem (previously invisible for the viewer-as-hakem case) —
  `hakemBadge: true` verified.

## 4. Micro-interactions — verified
- `AnimatedNumber`: framer-motion count-up (0.5s) on team scores; snaps
  instantly under reduced motion.
- Global `button:active { scale(.96) }` press state.
- One consistent entrance: all `reveal-*` classes now 0.22s (was 0.55s) —
  verified computed `animationDuration: 0.22s` on a live `.reveal` element.
- **Reduced motion — the hard gate**: with
  `reducedMotion: 'reduce'`, computed styles collapse to
  `landingAnim: 1e-05s / iterationCount 1`, `cardTransition: 1e-05s`,
  `revealAnim: 1e-05s` (vs 3.4s/0.2s/0.22s without) — the global
  `* { animation-duration: .01ms !important }` rule covers every animation
  added in this phase, including the turn pulse (same selector). The
  pre-existing per-class Koot guard remains.

## 5–6. States & icons
- New `ErrorBanner` (calm copy + "تلاش دوباره" retry) wired to
  `roomsQuery.isError` and `catalogQuery.isError`; existing skeleton loaders
  and the rooms EmptyState were already non-blank and were kept.
- Functional-UI emoji sweep: the hakem 👑 was the only emoji in chrome and
  is now a lucide chip. Currency icons (Coins/Gem/Star) already lucide and
  visually distinct.

## 7. Sound — verified
- New `sfx.ts`: synthesized WebAudio cues (no audio assets). AudioContext is
  only created from a user gesture; every cue respects the stored mute
  (`localStorage hokm.sfx.enabled`); failures swallowed. **No music, no
  autoplay.**
- Wired: card play, trick sweep collect, coin gain (reward claim), deal (new
  hand). Settings gained a switch (`data-testid="switch-sfx"`) — verified
  present with `aria-checked="true"`, toggling persists and plays a test cue.
- Deferred honestly: achievement-unlock cue (no live unlock moment exists in
  the UI yet — unlocks surface on the profile stats line only).

## 8. Layout
- `viewport-fit=cover` + safe-area insets (`env(safe-area-inset-*)`) on the
  app shell; stale Replit boilerplate description replaced.
- 375px (iPhone SE) Table verified live: 13-card fan, landing zone, pips all
  present (`p29-after-table-375.jpg`).

## Honest scope notes
- Dark mode kept its existing considered palette — this pass did not re-
  author a separate dark ramp (the new tokens are var-driven and inherit).
- Screen transitions standardized on the 0.22s reveal (fade+rise) rather
  than adding route-level slide variants — one style, everywhere, as
  specified.
- The before-Table screenshot is the old build in a different game phase;
  the DOM assertions above are the like-for-like comparison.

## Verification summary
- `tsc --noEmit`: 0 errors. Web build: green.
- **Full smoke suite on a fresh DB: 308 checks passed, 0 failed** — identical
  count to Phase 28, confirming zero API/logic regressions (23/23 tables).
- Playwright probes across 6 shots: no console errors, no page errors.
