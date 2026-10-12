# UI Re-Audit — OPT-8 (2026-10-11)

Post-sweep re-audit of the full UI tree after UI-1..UI-6, the UI-3/5 re-verification,
and OPT-7 (achievement toast). **Audit only — no code changes were made.**

Method: static read of every screen/component + a 64-combo Playwright sweep
(9 routes × 4 viewports {375, 390, 768, 1280} × 2 locales) with per-load checks
(root overflow, console errors, sub-40px tap targets, EN raw-i18n-key scan,
weekday, help-button click), plus focused probes: reduced-motion, PassPage wheel,
welcome fresh flow (fa + reduce), CDP colorblind emulation (deuteranopia,
achromatopsia), Table deep-probe (bots match at 390/1280 fa + 390 en), SSE
kill/reconnect (instrumented EventSource), left-handed flip, /replay/unknown error
path. 89 screenshots in `artifacts/ui-shots/audit/` (untracked by convention).

---

## Bugs (BUG-UI-101+)

### BUG-UI-101 — Rankings horizontal overflow at 375px in EN (P2)
`Rankings.tsx` second-section grid `<div className="mt-7 grid gap-7 lg:grid-cols-2">`
(FestivalTournament + partner rankings + clans) has **no mobile `grid-cols-1`**, so
its mobile track sizes to max-content. Measured: track = 368px inside a 335px
container → document scrollWidth 388 > 375 at en/375 (13px overflow, bleeds left).
Only reproduces in EN where the longer strings push max-content past the container;
fa/375 is clean. Same latent pattern as the Home `eacc443` fix (UI-3 GOTCHA) — this
grid was missed. Screenshot: `rankings-overflow-en-375.png`. Probe evidence:
`GRID cls=mt-7 grid gap-7 lg:grid-cols-2 cols=368px w=335`.
Fix hint (not applied): `grid-cols-1 lg:grid-cols-2`. The sibling grid
(`lg:grid-cols-[1.25fr_1fr]`) measures 335px and is safe today but has the same
latent risk; both `grid gap-*` containers with breakpoint-only `grid-cols-*` in
every screen deserve a one-line sweep when this is fixed.

### BUG-UI-102 — PassPage wheel spin not gated by prefers-reduced-motion (P2)
The lucky wheel's framer animation
(`motion.div animate={{ rotate: spinning ? 1080 : 0 }} transition={{ duration: 1 }}`)
is **not** wrapped in `useReducedMotion`, and the global CSS reduce-motion kill
cannot reach framer transforms. Empirically confirmed: computed transform CHANGES
under `reducedMotion: 'reduce'` after clicking the wheel (1s, 1080° — a
vestibular trigger). Everywhere else is gated correctly (welcome `useReducedMotion`
line 279, Table line 111, AchievementToast `reducedMotion()` helper + CSS-gated
`toast-drop`), which makes this the one ungated motion in the app. Screenshot:
`reduced-motion-pass-390.png`.
Minor sibling (fold into the same fix): `account-security.tsx` `motion.div`
fade/6px-rise transitions (lines 125, 188) are also ungated framer — same class of
issue, much smaller amplitude (same finding, listed for completeness).

### BUG-UI-103 — Tap targets below WCAG 2.5.8 AA minimum (P3)
Measured across the 64-combo sweep; these controls fall below the 24×24px
**AA minimum** (not just the 44px best practice):
- `button-close-feedback` **16×16** on every screen (feedback toast close)
- text links rendered at **16px height**: `link-empty-*` (Create room / ساخت اتاق),
  `link-view-all-rooms`, `link-view-rankings`, `link-profile-play` (39×16)
- `switch-colorblind` / `switch-left-handed` **36×20**, `switch-sfx` **44×24**
  (the switch *pill*; the touchable row around them is larger — check tap area)
- `button-delete-start` **72×17** (dangerous action, smallest effective target on
  Profile)
The 33-39px-tall CTAs (quick-match, pass buttons, shop rows, ladder/festival tabs)
are a separate, deliberate systemic choice — see CONS-106.

---

## Inconsistencies / minor findings (CONS-101+)

### CONS-101 — Notification bell is the only unlabeled icon-only Shell control
`button-help` has `aria-label={t('shell.help_aria')}`; `button-notifications`
(icon-only, badge-bearing) has no accessible name. One-line fix when convenient.

### CONS-102 — AchievementToast is not announced to screen readers
The OPT-7 toast has no `role="status"` / `aria-live` on its container, and the
dismiss button's accessible name is the generic eyebrow («دستاورد باز شد») without
the achievement title or reward. Sighted users get title + reward; screen readers
get neither. Suggest `role="status"` + aria-label composition
(`eyebrow: title (+reward)`).

### CONS-103 — /replay/unknown shows a degenerate replay frame for ~9s
During the refetch-retry backoff the replay viewer chrome renders with zero data
(«بازی تمام‌شده · یک برگ · پخش خودکار») before the UI-6 ErrorBanner
(«دریافت این بخش ناموفق بود» + «تلاش دوباره») lands after ~9s. The end state is
correct; the mid-retry frame reads as a broken replay rather than a loading state.
By-design per UI-6's retry-then-banner; noting because it is the only screen whose
error path first renders populated-looking chrome.

### CONS-104 — NotFound dead-ends
The router 404 page (reachable by typing a bare `/replay`, since Replay is only
ever linked as `/replay/:id` from Profile match history) has no bottom-nav and no
back affordance — only the 404 message. In-app navigation never hits it.

### CONS-105 — Weekday hidden below sm
`shell-weekday` is `hidden ... sm:block`: on 375/390 the Shell shows no weekday
(matching UI-1's design). Listed so the audit record reflects that phone viewports
were not checked for weekday correctness (impossible by design), not skipped.

### CONS-106 — Systemic 36px CTA height (informational)
Most PrimaryButton/CTA rows render at h≈36px (quick-match 293×36, pass buttons,
shop buy/pay rows 59×33/93×33, ladder tabs 32-33px). This passes WCAG 2.5.8 (≥24px)
and is consistent app-wide (uniform by design after UI-3/4), but sits under the
44px Apple/Android recommendation. If touch-miss complaints ever arrive, this is
the dial to turn — one place, not per-screen.

---

## Verified clean (no findings)

- **Zero console errors** across all 64 audited screen-loads (fa + en, all 4
  viewports), including zero 401/auth noise on any screen.
- **i18n**: guard PASS (572 keys, both catalogs); e2e raw-key scan on every EN
  screen found **0 raw keys**; EN screens' Persian residue is server data only
  (player names, shop catalog, festival calendar, formatNumber digits) as documented.
- **Overflow**: no horizontal overflow on any other screen/locale/viewport
  (all 63 remaining combos clean at root `scrollWidth`).
- **Weekday**: «یکشنبه» / Sunday correct on all 36 visible checks (≥768px).
- **Help button**: present and click-functional on all 9 routes × 4 viewports × 2
  locales, no errors, toast fires locally.
- **Reduced motion**: 11 sampled CSS-animated elements (carpet-mote, medallion,
  play-aura, btn-shine, mode-card, festival-panel, toast-drop…) all collapse to
  0/1-iteration under `reduce`; welcome flow renders identically under reduce.
- **Welcome flow** (fresh device, fa + reduced-motion): landing → ورود به بازی →
  typed intro → name step → security step, no pageerrors, bottom-nav correctly
  absent until flow completes. «کآ» on the replay page is the Shell avatar's
  initials for «کاوه آزمون…» — by design, not a bug.
- **Table**: hand-fan renders (5-card first deal pre-trump, then full), pips + team
  scores + hakem crown chip markup present, exactly 1 turn-pulse ring on the
  current-turn bot seat (own turn correctly uses the gold indicator chip instead —
  verified against Table.tsx:378 design), quick-phrase chips correctly absent
  without an equipped pack, `button-leave-table` / `link-back-rooms` present.
- **SSE-lost banner (UX-005)**: with an instrumented EventSource the banner
  appears **503ms** after SIGKILL of the server and clears after reconnect +
  first table-state. (An earlier un-instrumented run misread this as a failure —
  probe artifact, disproven by the instrumented probe.)
- **Left-handed mode**: `hokm.accessibility.settings` → `data-left-handed="true"`
  + `flex-row-reverse` on the fan, screenshot captured.
- **Colorblind**: `switch-colorblind` drives the Phase-21 shape+pattern suit
  badges (code-verified); CDP deuteranopia/achromatopsia screenshots captured for
  Home/Play. Win/loss rows pair color with distinct arrows (shape redundancy).
- **Replay error path (BUG-UI-006 regression)**: ErrorBanner + retry lands after
  backoff exhaustion — intact.

## Unverified / out of scope this pass

- **Deal SFX on hand N→N+1** — needs a completed second hand in a live match; not
  re-probed here. Covered by the timers suite (23/23) and UI-5's 18/18 probe.
- **Interactive colorblind badge check on a live table** — code-verified only.
- **Full WCAG contrast matrix** — pinned cream/gold-on-carpet-night combos were
  verified in earlier phases; no automated contrast scan this pass.
- **Bottom-nav PLAY orb** excluded from tap-target stats (overflowing raised
  button; measured fine).

## Raw data

- Sweep findings JSON: `tmp/opt8-sweep-findings.json` (1159 entries; 8 replay
  404s = expected bare-route artifact, 1 overflow = BUG-UI-101, 1150 tap-target
  rows = BUG-UI-103 evidence, deduped analysis in this report).
- Table/SSE/replay probe findings: `tmp/opt8-table-findings.json`,
  `tmp/opt8-motion-findings.json`.
- Screenshots (89): `artifacts/ui-shots/audit/` — `fa|en/{375,390,768,1280}/
  {home,rankings,shop,social,play,rooms,pass,profile,replay}.png` (64),
  welcome walk (fa landing/intro/onboarding/final + rm variants), reduced-motion
  Home/Pass, colorblind ×2 deficiencies ×2 screens, table 390/1280 ×2 locales +
  left-handed + SSE banner/reconnect, replay error path.

---

## Remediation addendum — OPT-9 (2026-10-11/12)

All three audit bugs fixed and pushed to `github main`. No CONS items were
in scope; none were touched.

### BUG-UI-101 — Rankings mobile overflow (cdc3a40)
Both Rankings grids (`mt-7 grid gap-7 lg:grid-cols-2` and the sibling
`1.25fr` grid) gained a `grid-cols-1` base, same pattern as eacc443.
Probe: 375px + 320px clean in fa and en; ≥1024px track definitions
byte-identical.

### BUG-UI-102 — framer motion not reduce-gated (ba84567)
The global reduce-motion CSS kill cannot reach framer JS transforms.
- PassPage WheelCard: `useReducedMotion()` gate — wheel jumps 0→360 with
  duration 0 under reduce; busy state and result banner unchanged.
- account-security: confirm-panel and protected-badge fades pass
  `initial={false}` under reduce (code-verified — needs a Telegram
  identity, unreachable for sandbox guests).
Probe: 10 transform samples under reduce = identity only, no
intermediate rotation; normal mode still animates (4/4).

### BUG-UI-103 — sub-24px tap targets (8833d20)
Padding-only, no visual change: `button-close-feedback` p-1 -m-1 → 24×24,
`button-delete-start` py-1 → 72×25, 16px text links (link-view-all-rooms,
link-view-rankings, link-profile-play, link-empty-*) → inline-flex
min-h-[24px]. ui/switch.tsx: invisible `::after` hit area
(after:-inset-1) keeps the 36×20 pill, effective 40×24; proven by a real
click 1px beyond the pill toggling aria-checked. switch-sfx was already
44×24. Probe: 9/9.

### Verification battery (all green)
- i18n guard: PASS (648 fa / 654 en keys, 0 hardcoded Persian).
- Root `pnpm run typecheck`: clean (api-server, mockup-sandbox, hokm-arena).
- Full smoke, fresh DB: **411/411** (`scripts/run-smoke.sh --fresh-db`).
- OPT-7 achievement-toast battery: **15/15** (`scripts/achievement-toast-probe.mjs`).
- UI-5 SSE-lost banner: appears 503ms after server SIGKILL, clears on
  reconnect (`tmp/opt8-sse-probe.mjs`).
- UI-6 replay error path: ErrorBanner + working «تلاش دوباره» on
  /replay/unknown (`tmp/opt8-replay2.mjs`).
- Known-open (unchanged, by design / audit CONS): bell missing aria-label,
  AchievementToast without role=status, replay-unknown ~9s pre-banner,
  NotFound dead-end.
