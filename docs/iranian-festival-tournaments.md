# Calendar-driven Iranian tournament presentation

Replaces the hard-coded, year-round Yalda lobby advertisement without removing Yalda content, table skins, bundles or the existing tournament engine.

## Civil calendar and windows

ICU `Intl.DateTimeFormat` with the Persian calendar and `Asia/Tehran` is the source of truth. No fixed Gregorian annual dates and no client-timezone scheduling. Inclusive start, exclusive end, at Tehran midnight:

- Nowruz cup: 1–12 Farvardin, Haft-sin and blossoms.
- Sizdah Bedar cup: 13 Farvardin, sabzeh and garden.
- Tirgan cup: 13 Tir, water and Arash's bow.
- Yalda cup: 30 Azar, pomegranate and watermelon identity. The day-long game window includes the celebration evening, and ends at the start of 1 Dey.
- Sadeh cup: 10 Bahman, amber fire and a light ring.
- Chaharshanbe Suri cup: the Tuesday preceding the final Wednesday in Esfand, fire and sparks. The game window covers that Tuesday, including the celebration evening.

Festival game windows are product choices anchored to ceremony dates, not claims that every festival ritual lasts the entire game window. Gregorian translations depend on the Solar Hijri year and leap day. The week between ceremonies remains the existing ISO-week tournament, displayed with Iranian dates. The Battle Pass season and game rules are unchanged.

## UI and play

Rankings hosts the ceremony hub, six previews and a regular weekly tab. Upcoming/past previews cannot register or show a fake live standings list. The server always registers the currently active competition. Home links to the real hub instead of returning a fabricated registration-success message. Each ceremony has its own palette, SVG motif, background treatment and reward presentation.

An entrant during an active ceremony gets a non-interactive decorative border/motif in the game table. Purchased felt/card skins and legal-card input remain intact. This is a themed version of the existing score-based competition, not a new knockout or Swiss bracket engine.

## Real rewards and retained data

The real existing prices/prizes are retained: entry 200 coins, top three 2500/1500/1000 coins. Previews disclose that these are the current reward amounts, not new collectible grants. Winning entrants earn two tournament points per winning-team hand in the completed match, using the existing settlement hook.

Migration 0014 changes the tournament-entry key from player-only to player + period, preserving rows and allowing weekly/festival histories to coexist. Expired festival prizes are recovered when tournament GET/join is accessed; weekly settlement retains the existing season lifecycle. There is no new unattended payout scheduler in this change. New payout ledger reasons include period/rank and are checked against persistent history on replay. Existing limitations of the broader economy's concurrent write architecture are not claimed to be solved here.

## Focused verification

- Calendar regression: 6 ceremonies across years 1403–1406, exclusive end boundaries, Tehran midnight, leap Esfand, Tuesday calculation, and no Yalda on September 30.
- Browser/API: true registration and debit, duplicate registration rejected without another debit, all six distinct previews disabled outside their date, active-Yalda API fixture, mobile/desktop, no JavaScript page errors.
- In-game active-Yalda fixture: decorative overlay rendered with pointer-events none, original felt retained.
- Persistent engine: separate weekly/festival point balances and stored rows, no early payout, actual first-place 2500-coin payout, repeated settlement does not pay twice.

Future-clock UI fixtures stay in local tests. There is no production date override.
