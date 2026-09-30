# Code-generated shop artwork and default backgrounds

Visual-only replacement. Product IDs, prices, rarity, currencies, bundle contents, ownership, VIP checks, purchase requests and equip logic are unchanged. Shop cards, tabs, payment-sheet layout and navigation are retained.

## Original vector assets

`scripts/generate-vector-art.py` deterministically builds 30 original shop SVGs and three shared background SVGs. Run it from the repository root with `python3 scripts/generate-vector-art.py`. No stock/third-party art license, remote image dependency, embedded raster, script, event handler or foreignObject is required. The designs are Persian-inspired illustrations, not reproductions of authenticated historical textiles.

- Five table surfaces: Kashan floral border, Tabriz geometric medallion, chaharbagh garden, Qajar arches, Yalda pomegranate details. Quiet centers preserve card readability.
- Four card backs: turquoise dome geometry, Hafez floral vines, kilim diamonds, gold shamseh.
- Coins and ruby gems, three bundles composed from their actual included table/card designs, plus artwork for the existing frames, props, phrase packs, banners, Simorgh and Gordafarid catalogue slots that previously had no image.
- Default turquoise game felt, eight-point geometric weave for carpet/panel surfaces, and a lower-opacity weave for the theme-aware default shell background.

Table and card-back shop previews and equipped game skins reference the SAME SVG files. Other cosmetics keep their existing in-game presentation; supplying a shop illustration does not claim that previously unfinished cosmetic animation/equipment systems have been rebuilt.

The original PNG files remain in the repository for rollback but the updated catalogue and table/card-back CSS no longer request them. The old 19 PNGs total about 6265 KiB; all 30 SVGs total about 1479 KiB before transport compression. SVGs scale with the screen instead of depending on a raster resolution. Decorative patterns are static, keeping the existing reduced-motion behavior.

## Checks

- Structural catalogue comparison: image fields are the only catalogue changes. Prices/IDs/contents unchanged.
- XML parsing, internal reference resolution and script/remote-raster safety checks for all 30 shop images.
- Browser: all five sections and 28 non-VIP product thumbnails decode, no broken art or horizontal overflow.
- Real local 450-coin tea-glass purchase and equip, payment-sheet artwork and existing controls.
- Mobile/desktop shop screenshots, coded Home/carpet backgrounds, default game table and a paid skin's shared SVG URL.
- Type checks and API/web builds pass. Existing guest admin-purchase-query 403 responses are excluded from art-loading assertions; that unrelated behavior is not changed here.

## Richer material/detail pass

The second visual pass retains the same 30 product identities and 3 backgrounds. New layers include subtle woven-silk textures and directional material sheen, enriched eight-point interlace, raised border rails and palmette embroidery. Garden cypresses and fountain ripples, Qajar palmettes, Yalda pomegranate cross-sections and detailed card-back motifs remain quieter in the central playing field than at the edges.

Currency artwork now uses engraved reusable gold coin faces, distinct bags/coffers by tier, multi-tone ruby facets and a crown motif on the existing crown pack. Samovar art includes a teapot, the tea glass has reflective waisted geometry, and existing cosmetic illustrations have additional feather, floral, etched-metal and portrait details. No extra purchasable product, reward, equip slot or price has been invented.

Repeated SVG coin details use internal `use` references, not remote assets. Safety/ref-resolution and deterministic regeneration checks pass. All five shop sections, real local purchase/equip, the payment sheet, mobile/desktop layouts, default game felt and matching equipped-skin paths were checked again. No UI or economy implementation file changed in this second pass.
