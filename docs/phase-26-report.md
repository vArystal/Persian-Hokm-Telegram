# Phase 26 — Table Props, Quick-Phrase Packs & Profile Banners

**Date:** 2026-09-15 · **Status:** ✅ Complete — 299/299 smoke checks green on a fresh DB; web UI verified in a real browser

Phase 26 extended the cosmetic system with three content-only categories that
follow the exact Phase 13 buy → equip → persist pattern: table prop
decorations (سماور/استکان چای), pre-approved quick-phrase chat packs, and
profile banners — all server-authored content, no new tables, no migration.

## Shop & inventory

Six new items in `shopItems` (hokm.ts):

| id | category | rarity | price |
|---|---|---|---|
| `prop-samovar` | لوازم میز | معمولی | 600 coins |
| `prop-tea-glass` | لوازم میز | معمولی | 450 coins |
| `phrases-friendly` | بسته‌ی جمله‌ها | معمولی | 800 coins (featured) |
| `phrases-competitive` | بسته‌ی جمله‌ها | کمیاب | 1200 coins |
| `banner-takht` | بنر پروفایل | کمیاب | 30 gems |
| `banner-naqsh` | بنر پروفایل | افسانه‌ای | 85 gems (stars 35, featured) |

Three new equip slots (`equippedTableProp`, `equippedPhrasePack`,
`equippedBanner`) wired into `EQUIP_SLOTS`, `profileResponse`, the inventory
`equipped` block, and `/auth/me` — spec-first in `openapi.yaml` (Profile,
InventoryResponse, TablePlayer, GameTableState) then codegen.

## Quick phrases (one-tap canned chat)

- `lib/quickphrases.ts`: two packs of six moderated Persian phrases
  (رفیقانه / میدانی). `quickPhrasesFor(packId)` → the viewer's phrases;
  `resolveQuickPhrase("packId:index", packId)` → the canned text, only if the
  pack matches and the index is in range (else `null`).
- Seat snapshots: `createMatch` / rematch copy `equippedTableProp` +
  `equippedPhrasePack` onto match players (same snapshot semantics as card
  backs — the live table keeps what was equipped at match start).
- `viewFor` returns `quickPhrases` computed from the **viewer's own** pack.
- `POST /tables/:id/chat` accepts `{ phraseId }` instead of `{ text }`:
  phrase resolves against the **sender's seat snapshot** pack — a foreign
  pack id, out-of-range index, or a seat with no pack all 400. Resolved
  phrases bypass the profanity filter (server-authored text); the chat
  rate limit still applies.

## Web UI

- Shop: the three new categories appear automatically (generic preview),
  equip button shows for owned items.
- Table page: a `table-prop` chip (Flame/Coffee icon + Persian label) on the
  felt for the viewer's own prop; a `quick-phrases` chip row above the chat
  input that posts `phraseId` on tap (only for seated players with a pack).
- Profile: a `profile-banner` gradient strip above the hero when a banner
  is equipped (takht = amber/orange, naqsh = sky/indigo).
- i18n: `table.quick_phrases` + `shop.banner_title` (fa/en).

## Verification

- Smoke Phase 26 section (25 checks): inventory slots, catalog entry, unowned
  equip 403, buy + equip + reload persistence, table-state snapshot, viewer
  vs no-pack-seat `quickPhrases`, canned chat 200 + feed text, foreign pack /
  bad index / no-pack-seat 400, banner gem buy + equip + persistence, and
  mid-match prop switch keeping the live snapshot while inventory updates.
- Full suite **299/299 green** on a fresh Postgres DB
  (`scripts/run-smoke.sh --fresh-db`).
- Browser check: all six new shop items render on /shop.

## Notes

- No migration, no new tables (`EXPECTED_TABLES` unchanged at 23).
- Snapshot semantics are intentional and match card backs: cosmetics are
  fixed for the duration of a match, so a mid-match equip never changes what
  opponents already see in that game.
