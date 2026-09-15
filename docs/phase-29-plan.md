# Phase 29 — UI/UX Visual Rebuild (frontend only)

Goal: turn the Phase 14 theme from a flat app skin into a premium game feel —
without touching backend/API code, game logic, or timing.

## Scope
1. **Typography** — add a Persian display face (Lalezar) for headlines/scores;
   keep Vazirmatn for body. Type scale as CSS utilities (12/14/16/20/28/40/64),
   tabular-nums for anything that ticks, Persian digits carried through.
2. **Color/depth** — elevation utilities (lapis-tinted shadows + top-edge
   inner highlight), suit colors as palette vars (rose-red / ink-navy, not
   #ff0000/#000000), saffron kept as currency/rarity/CTA accent.
3. **Table screen** — fanned arc hand with playable-raised affordance, felt
   vignette + breathing landing zone, pulsing turn ring, 7-slot pip tally,
   prominent hakem crown chip (other seats AND own-hand bar).
4. **Micro-interactions** — count-up numbers, button press scale, one
   consistent 0.22s reveal entrance, prefers-reduced-motion guard for every
   new animation.
5. **States** — error banner with retry on rooms/shop; keep existing
   skeletons and empty states.
6. **Icons** — no emoji in functional UI (hakem crown → lucide chip);
   currency icons already distinct lucide.
7. **Sound** — synthesized WebAudio cues (card/collect/coin/deal), no assets,
   gesture-gated, mute toggle in Settings, no music/autoplay.
8. **Layout** — safe-area insets + viewport-fit=cover; verify 375px table.

## Done when
- Before/after screenshots of Home/Table/Shop show a describable improvement.
- Full smoke suite passes 100% unchanged (no API/logic edits).
- prefers-reduced-motion verified to disable ALL new animations.
- Report re-verifies every claim; no self-graded "looks great" lines.
