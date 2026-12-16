# Hokm Arena — 52-card deck art spec (for AI image generation)

Everything below is measured from the shipped app, not invented. Use the numbers
verbatim in your prompts and when you hand files back.

---

## 1. Where the cards actually live (measured)

| Slot | Size in the app | Ratio (w/h) | Where |
| --- | --- | --- | --- |
| Hand card, mobile | 48 × 116 px | **0.414** | `Table.tsx` hand row |
| Hand card, desktop (`sm:`) | 68 × 142 px | **0.479** | `Table.tsx` hand row |
| Trick card (on the felt) | 40 × 56 px | **0.714** | `Table.tsx` trick area |
| Sweep / fly card | 40 × 56 px | 0.714 | trick sweep animation |
| Standard poker card | 2.5 × 3.5 in | **0.714** | physical reference |

Two consequences:

- The **trick slot is exactly a standard poker card (5:7)**, so anything designed
  at 5:7 looks correct on the felt.
- The **hand slot is much taller and narrower (≈1:2.42)**. A 5:7 face dropped into
  it is either squashed or cropped. This is a UI choice, not a rule: the hand slot
  can be changed to 5:7 in one line of CSS (`h-[116px] w-[48px]` → `h-[112px] w-[80px]`
  for example). **Recommended:** design everything at 5:7 and let the hand slot
  match it.

### Canvas to generate at

| Use | Pixels | Ratio | Notes |
| --- | --- | --- | --- |
| **Master (recommended)** | **1024 × 1536** | 2:3 | what to generate — every generator offers 2:3 |
| Exact poker | 1024 × 1434 | 5:7 | for print, if your tool accepts custom ratios |
| Print quality | 1250 × 1750 | 5:7 | 300 dpi at 2.5 × 3.5 in |
| Tall variant, if the hand slot stays | 848 × 2048 | 0.414 | only if you keep the current slot |

Generators usually only offer fixed ratios (16:9, 1:1, 2:3, 3:4, 9:16 …). **2:3 is
the closest supported ratio to a real card** (0.667 vs 0.714), so use 1024 × 1536
and let the app crop 4% off the height, or design at 5:7 if your tool allows it.

### Margins (at 1024 × 1434)

- **Bleed:** 24 px on all sides (art runs off the edge; the app never shows it).
- **Safe area:** keep every symbol and letter at least **72 px** from each edge.
- **Corner radius:** the app clips with `rounded-xl` = 12 px at 48 px wide, i.e.
  about **6% of the card width**. Keep all critical art inside that radius.

---

## 2. Exact palette (from the app's CSS tokens)

| Role | Value | Use |
| --- | --- | --- |
| Card face ivory | `#FBF7ED` | face background (current `bg-[#fbf7ed]`) |
| Suit red | `#BE2D3E` (hsl 353 62% 46%) | دل hearts, خشت diamonds |
| Suit black | `#2D3B5C` (hsl 222 34% 27%) | پیک spades, گشنیز clubs |
| Gold | `#ECB73C` (hsl 42 82% 58%) | crest, frame, ornaments |
| Gold deep | `#D38E17` (hsl 38 80% 46%) | shadow side of gold |
| Rose accent | `#CB4D60` (hsl 351 55% 55%) | secondary ornament |
| Carpet dark | `#250E12` (hsl 350 44% 10%) | card **back** ground |
| Panel dark | `#31171C` (hsl 349 36% 14%) | card back pattern ground |

Suit black is a deep navy, **not pure black**, and suit red is a deep crimson,
**not bright red**. Keeping those two exact values is what makes the deck look
like part of the app.

---

## 3. The deck: 4 suits × 13 Persian ranks

The game is Persian. Ranks travel as Persian words in the API
(`artifacts/api-server/src/game/matches.ts`), and suits as Persian names.

| Rank (app) | Latin | Order |
| --- | --- | --- |
| ۲ ۳ ۴ ۵ ۶ ۷ ۸ ۹ ۱۰ | 2–10 | low |
| **سرباز** | Jack | soldier |
| **بی‌بی** | Queen | lady (note the ZWNJ: بی‌بی) |
| **شاه** | King | king |
| **آس** | Ace | highest |

| Suit (app) | Latin | Symbol | Colour |
| --- | --- | --- | --- |
| **دل** | hearts | ♥ | `#BE2D3E` |
| **خشت** | diamonds | ♦ | `#BE2D3E` |
| **پیک** | spades | ♠ | `#2D3B5C` |
| **گشنیز** | clubs | ♣ | `#2D3B5C` |

`گشنیز` literally means coriander, so the club may be drawn as a stylised
coriander/three-leaf motif instead of the European trefoil — that is the one
place where the deck can be authentically Persian.

---

## 4. Face geometry (1024 × 1536 canvas, 2:3)

(For a 1024 × 1434 / 5:7 canvas, scale every number below by 0.934.)

### Corner index (both corners, 180° rotated pair)

- Box: **150 × 300 px** at the top-left, **48 px** from the left edge and **40 px**
  from the top edge (inside the 72 px safe area).
- Content: rank glyph on top, suit symbol directly under it, both centred in the
  box. Rank cap height ≈ **110 px**, suit glyph ≈ **92 px**.
- The bottom-right index is the same block rotated 180°, **48 px** from the right
  and **40 px** from the bottom edge.

### Pip field

Pips live inside a field from **x = 150 → 874 px** and **y = 330 → 1104 px**.
Coordinates below are percentages of that field (x, y), origin top-left.

| Rank | Pip positions |
| --- | --- |
| ۲ | (50,20) (50,80) |
| ۳ | (50,20) (50,50) (50,80) |
| ۴ | (28,20) (72,20) (28,80) (72,80) |
| ۵ | 4 + (50,50) |
| ۶ | (28,20) (72,20) (28,50) (72,50) (28,80) (72,80) |
| ۷ | 6 + (50,35) |
| ۸ | 6 + (50,35) (50,65) |
| ۹ | (28,18) (72,18) (28,42) (72,42) (50,50) (28,58) (72,58) (28,82) (72,82) |
| ۱۰ | (28,18) (72,18) (28,42) (72,42) (28,58) (72,58) (50,30) (50,70) (28,82) (72,82) |

Pips below the field's vertical centre (y > 50) are **rotated 180°**, as on a
real deck. Pip size ≈ **96 px** tall for ranks ۲–۱۰.

### Court cards (سرباز / بی‌بی / شاه)

- One full-bleed figure panel with a **mirror line at y = 717 px** (the card's
  middle): the top half is the figure, the bottom half is the same figure rotated
  180°. Draw both halves in one generation and mirror, or draw only the top half
  and mirror it yourself.
- Panel inset: **96 px** from left/right, **150 px** from top/bottom.
- Style: Persian miniature / Qajar court painting. Flat colour fields, gold
  outlines, khatam (eight-point star) background panel behind the figure.
  Suggested props: شاه = crown and sceptre, بی‌بی = veil and mirror, سرباز =
  spear and shield. Faces may be drawn in miniature style; keep them calm and
  side-on, not cartoonish.
- Keep the figure's silhouette readable at **40 px wide** (the trick slot): the
  figure must read as a bright shape against the ivory face, not as fine detail.

### Ace (آس)

One large suit emblem, **≈ 420 px** tall, centred, with a thin gold ring and a
khatam star behind it. This is the only card allowed to be near-symmetric.

### Card back (one file, not 52)

`#250E12` ground, khatam/girih eight-point star weave in `#ECB73C` at 30–40%
opacity, a shamseh medallion in the centre, and a 3 px gold border. It must read
as a pattern at 40 px and must not look like any face.

---

## 5. Text policy — read this before prompting

Image models mangle Persian script (۲۳۴۵۶۷۸۹۱۰ سرباز بی‌بی شاه آس) almost every
time. Two safe ways:

- **Option A (recommended, zero risk):** generate the art **without any rank
  letters or numbers** — pips, court figure, ace emblem and frame only. The app
  already draws the Persian rank at the top-left and bottom-right of the card in
  its own font, so the printed index stays perfectly crisp at 48 px. You only
  need the 13 pip/figure designs per suit.
- **Option B:** generate the full printed face including indices, then expect to
  hand-fix or overpaint every index. Only do this if you want a fully painted look
  and are willing to review all 52.

Everything else in this document works for either option.

---

## 6. Copy-paste master style prompt

```
Design a single playing card face for a Persian Hokm deck, portrait orientation,
5:7 aspect ratio, 1024x1434, flat vector-illustration style with fine gold
linework. Background: warm ivory #FBF7ED, matte, with an extremely subtle paper
grain. Frame: thin double gold rule (#ECB73C over #D38E17), inset 72px from the
card edge, corners rounded at 6% radius. Ornament: khatam eight-point star
medallions in the corners of the frame at 35% opacity gold. Suit colour for this
card: [SUIT_COLOUR]. Motif: [MOTIF]. No text, no letters, no numbers, no
watermarks, no drop shadow outside the card. Clean symmetrical layout, crisp
edges, high contrast at small size, no photorealism, no 3D, no gradients on the
face.
```

Variables:

- `[SUIT_COLOUR]` = `deep crimson #BE2D3E` (دل، خشت) or `deep navy #2D3B5C` (پیک، گشنیز)
- `[MOTIF]` per card, for example:
  - ۲ دل → `two heart symbols, arranged as two centred pips, the lower one rotated 180 degrees`
  - ۷ خشت → `seven diamond symbols in two columns of three plus one centred between the top pair, lower pips rotated 180 degrees`
  - آس پیک → `one large spade emblem centred, 420px tall, ringed by a thin gold circle and an eight-point khatam star`
  - شاه دل → `a Qajar miniature portrait of a Persian king in the top half with crown and sceptre, mirrored 180 degrees in the bottom half, gold-outlined flat colour, khatam star panel behind the figure`
  - سرباز گشنیز → `a Persian miniature foot-soldier with spear and shield, mirrored 180 degrees, clubs drawn as stylised coriander leaves`

Negative prompt:

```
text, letters, numbers, Persian script, watermark, logo, signature, photorealism,
3D render, glossy plastic, heavy gradient, drop shadow, border bleed, cropped
symbols, off-centre layout, cluttered background, cartoon mascot, modern casino
gloss, pure black, pure red
```

---

## 7. Keeping 52 cards consistent

1. Generate **one** card you love (suggested: `آس دل`), approve it.
2. Feed that approved file back as a **style reference / image-to-image** input
   for every other card, and keep the **same seed** where the model allows it.
3. Work **suit by suit** (13 cards), because the suit colour and symbol change
   between suits but never inside one.
4. Do not regenerate an approved card for small fixes; edit it.
5. At the end, view the 52 as a **contact sheet at 48 px wide** — anything that
   stops reading at that size is a reject.

---

## 8. File naming and delivery

```
public/art/cards/<suit>/<rank>.png
public/art/cards/back.png
```

- `<suit>`: `hearts` | `diamonds` | `spades` | `clubs`
- `<rank>`: `2 3 4 5 6 7 8 9 10 jack queen king ace`
- Format: **PNG, 1024 × 1434, sRGB**, transparent **not** required (the face is
  ivory and fills the card), but keep the outer 24 px free of critical detail.
- 53 files total: 52 faces + 1 back.

Example: `public/art/cards/hearts/king.png`, `public/art/cards/clubs/ace.png`.

---

## 9. QA checklist before handing the files back

- [ ] 52 faces + 1 back, exact names from section 8.
- [ ] Every file is 1024 × 1434 (5:7) and in sRGB.
- [ ] Red suits use `#BE2D3E`, black suits use `#2D3B5C`, nothing is pure black/red.
- [ ] Gold frame identical on all 52 (same inset, same weight, same corner stars).
- [ ] Pips match the count in section 4 for each rank.
- [ ] Court figures are mirrored top/bottom on the centre line.
- [ ] Nothing important inside the outer 72 px.
- [ ] Contact sheet at 48 px wide: every card still readable.
- [ ] No stray text or numbers anywhere on the faces.

---

## 10. What I need from you to wire it in

1. Confirm the canvas: **2:3 at 1024 × 1536** (recommended) or the tall 1:2.42
   variant that matches today's hand slot.
2. Confirm Option A (no printed ranks, app draws them) or Option B (fully printed).
3. Drop the files anywhere in the repo, e.g. `artifacts/hokm-arena/public/art/cards/`,
   and say where they are. Then I replace the text faces in `Table.tsx` with the
   images, keep the colourblind badge and the arc/selection states working, and
   verify on mobile at 390 × 844 and desktop at 1280.


---

## 11. What the test generation actually produced (measured)

A sample `شاه دل` was generated at 1024 × 1536 from the prompt above and kept at
`docs/art-samples/king-hearts-sample.png`. Measured results, so you know what to
watch for:

- **Shape and frame: correct.** A gold double rule landed at y ≈ 40 px with ivory
  outside it, so the frame instruction works.
- **Palette drift: real.** The ivory came out `#F4E8CB` instead of `#FBF7ED`, and
  the crimson came out `#A00020`-ish instead of `#BE2D3E`. Models drift toward
  warmer, darker versions of a hex. Either accept the drift for all 52 (consistency
  matters more than exactness) or send the files back and I will normalise the
  ivory, red and navy to the exact tokens in one batch pass.
- **Mirror symmetry: approximate** (mean per-channel difference 34/38/28 out of 255
  between the top half and the flipped bottom half). If you need a true mirror,
  generate only the top half, or mirror the approved half in an editor.
- **No text artefacts**: because the prompt asked for no text at all (Option A).
