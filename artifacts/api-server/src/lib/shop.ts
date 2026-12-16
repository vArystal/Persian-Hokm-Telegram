/**
 * Unified product catalog + grants (2026-09-21 Store expansion).
 *
 * Sections (spec §5): tables / card models / currency packs / bundles —
 * everything else keeps its existing category under "more". Existing
 * cosmetic items and their prices are UNCHANGED; new products follow the
 * same economy conventions (coins ~750/win, gems from wheel & pass,
 * VIP = 99... wait — VIP_STARS_PRICE lives in seasonpass; keep prices in
 * the same magnitude).
 *
 * grantProduct() is the single shared grant path used by:
 *  - the bot's Telegram Stars successful_payment handler (shop: payloads)
 *  - the admin purchase-request COMPLETED transition
 *  - bundle content grants
 */
import type { Player } from "../auth/players";
import { recordTransaction } from "./economy";
import { saveInventoryItem, listInventory } from "./persistence";
import { notify } from "./progression";

export type ShopSection = "tables" | "card_models" | "currency" | "bundles" | "more";
export type ProductKind = "cosmetic" | "coin_pack" | "gem_pack" | "bundle";

export type ShopProductDef = {
  id: string;
  name: string;
  /** Persian display category (kept — equip slots map from these). */
  category: string;
  section: ShopSection;
  rarity: string;
  /** Coins/gems price for cosmetics. */
  price: number;
  currency: "coins" | "gems" | "xtr";
  description: string;
  /** Product artwork served by the web build (/shop/<id>.svg). */
  image?: string;
  kind?: ProductKind;
  featured?: boolean;
  starsPrice?: number;
  vipOnly?: boolean;
  /** coin packs: coins granted. */
  coinsAmount?: number;
  /** gem packs: gems granted. */
  gemsAmount?: number;
  /** bundles: member product ids granted alongside coinsAmount/gemsAmount. */
  contents?: string[];
  /** bundles: sum of parts' Stars price, for the strike-through. */
  originalStarsPrice?: number;
};

/** Existing cosmetic catalog (prices/ids preserved exactly) + section/image. */
export const shopItems: ShopProductDef[] = [
  // Card models (پشت کارت)
  // Card FACES (a full 52-card deck skin) — the art is the owner's Achaemenid
  // template sheet, composed into 52 faces under public/art/decks/achaemenid.
  { id: "deck-achaemenid", name: "دستهٔ ورق هخامنشی", category: "دستهٔ ورق", section: "card_models", rarity: "افسانه‌ای", price: 85, currency: "gems", featured: true, description: "۵۲ ورق کامل با نگاره‌های هخامنشی: شاه و بی‌بی و سرباز، نشان‌های دل و خشت و پیک و گشنیز، و قاب طلایی اسلیمی.", starsPrice: 40, image: "/art/decks/deck-achaemenid/spades/ace.webp" },
  { id: "back-sheikh-lotfollah", name: "گنبد شیخ لطف‌الله", category: "پشت کارت", section: "card_models", rarity: "افسانه‌ای", price: 70, currency: "gems", featured: true, description: "نقش کاشی‌کاری برای دستی که مثل موزه می‌درخشد.", starsPrice: 25, image: "/shop/back-sheikh-lotfollah.svg" },
  { id: "back-hafez", name: "پشت کارت حافظ", category: "پشت کارت", section: "card_models", rarity: "کمیاب", price: 40, currency: "gems", featured: true, description: "نگارگری مینیاتوری با سرو و گل، الهام از دیوان حافظ.", starsPrice: 20, image: "/shop/back-hafez.svg" },
  { id: "back-kilim", name: "قالیچه‌ی ترکمن", category: "پشت کارت", section: "card_models", rarity: "کمیاب", price: 1500, currency: "coins", featured: false, description: "نقش‌های هندسی ترکمن؛ هر برگه مثل یک قالیه‌چه‌ی دست‌باف.", starsPrice: 35, image: "/shop/back-kilim.svg" },
  { id: "back-shamseh", name: "شمسه‌ی طلایی", category: "پشت کارت", section: "card_models", rarity: "حماسی", price: 2800, currency: "coins", featured: true, description: "شمسه‌ی کاشی کاشان که با هر باز شدن دست می‌درخشد.", starsPrice: 55, image: "/shop/back-shamseh.svg" },
  // Tables (میز)
  { id: "table-kashan", name: "فرش کاشان", category: "میز", section: "tables", rarity: "کمیاب", price: 2200, currency: "coins", featured: true, description: "رنگ‌های گرم و حاشیه‌های اسلیمی برای میز شبانه.", starsPrice: 50, image: "/shop/table-kashan.svg" },
  { id: "table-persian-garden", name: "باغ ایرانی", category: "میز", section: "tables", rarity: "افسانه‌ای", price: 90, currency: "gems", featured: true, vipOnly: true, description: "میز ویژه‌ی VIP با چشمه‌وسط و پرچم‌های چهارباغ.", image: "/shop/table-persian-garden.svg" },
  { id: "table-tabriz", name: "فرش تبریز", category: "میز", section: "tables", rarity: "حماسی", price: 2600, currency: "coins", featured: false, description: "ترنج لچک‌دار تبریز با سرمه‌ای عمیق؛ میز چشم‌نواز برای بازی‌های جدی.", starsPrice: 60, image: "/shop/table-tabriz.svg" },
  { id: "table-qajar-royal", name: "میز قاجار سلطنتی", category: "میز", section: "tables", rarity: "کمیاب", price: 3200, currency: "coins", featured: true, description: "نگارگری‌های قصر قاجار با قاب‌های طلایی روی مخمل سرخ.", starsPrice: 70, image: "/shop/table-qajar-royal.svg" },
  { id: "table-ganjifeh", name: "میز گنجفه‌ی ایرانی", category: "میز", section: "tables", rarity: "حماسی", price: 3200, currency: "coins", featured: true, description: "ورق‌های میراثی حکم روی پارچه‌ی لاژوردی؛ میزی از یادگار کارت‌بازی ایرانی.", starsPrice: 75, image: "/shop/table-ganjifeh.svg" },
  { id: "table-yalda", name: "میز شب یلدا", category: "میز", section: "tables", rarity: "افسانه‌ای", price: 110, currency: "gems", featured: true, description: "انار و هندوانه و شال ارغوانی؛ میز ویژه‌ی بلندترین شب سال.", starsPrice: 45, image: "/shop/table-yalda.svg" },
  // Player styling — everything else keeps its existing category
  { id: "frame-eslimi", name: "قاب اسلیمی طلایی", category: "قاب آواتار", section: "more", rarity: "کمیاب", price: 45, currency: "gems", featured: false, description: "حاشیه‌ی طلایی دور نامت در میدان.", image: "/shop/frame-eslimi.svg" },
  { id: "effect-simorgh", name: "پرواز سیمرغ", category: "جشن کوت", section: "more", rarity: "افسانه‌ای", price: 120, currency: "gems", featured: true, description: "پس از کوت، بال‌های سیمرغ روی میز باز می‌شود.", starsPrice: 50, image: "/shop/effect-simorgh.svg" },
  { id: "avatar-gordafarid", name: "گردآفرید", category: "آواتار", section: "more", rarity: "حماسی", price: 3800, currency: "coins", featured: false, description: "یک قهرمان برای هر دست سخت.", image: "/shop/avatar-gordafarid.svg" },
  { id: "chat-tea", name: "چایخانه‌ی رفیقانه", category: "حباب گفتگو", section: "more", rarity: "معمولی", price: 500, currency: "coins", featured: false, description: "حبابی با حال‌وهوای استکان چای تازه‌دم.", image: "/shop/chat-tea.svg" },
  { id: "frame-peacock", name: "قاب طاووس سلطنتی", category: "قاب آواتار", section: "more", rarity: "حماسی", price: 3000, currency: "coins", featured: true, vipOnly: true, description: "قاب ویژه‌ی VIP با نقش طاووس و رنگ‌های لاک‌ورنی.", image: "/shop/frame-peacock.svg" },
  { id: "prop-samovar", name: "سماور و قوری", category: "لوازم میز", section: "more", rarity: "معمولی", price: 600, currency: "coins", featured: false, description: "سماوری بر سر میز که عطر چای تازه سرایت می‌کند.", image: "/shop/prop-samovar.svg" },
  { id: "prop-tea-glass", name: "استکان چای", category: "لوازم میز", section: "more", rarity: "معمولی", price: 450, currency: "coins", featured: false, description: "یک استکان کمرباری برای دست‌های خسته‌ی حکم.", image: "/shop/prop-tea-glass.svg" },
  { id: "phrases-friendly", name: "جمله‌های رفیقانه", category: "بسته‌ی جمله‌ها", section: "more", rarity: "معمولی", price: 800, currency: "coins", featured: true, description: "شش جمله‌ی کوتاه و گرم برای سر میز، بدون نیاز به تایپ.", image: "/shop/phrases-friendly.svg" },
  { id: "phrases-competitive", name: "جمله‌های میدانی", category: "بسته‌ی جمله‌ها", section: "more", rarity: "کمیاب", price: 1200, currency: "coins", featured: false, description: "جمله‌های هیجانی برای بازی‌های نفس‌گیر.", image: "/shop/phrases-competitive.svg" },
  { id: "banner-takht", name: "بنر تخت جمشید", category: "بنر پروفایل", section: "more", rarity: "کمیاب", price: 30, currency: "gems", featured: false, description: "ستون‌های تخت جمشید، پس‌زمینه‌ی نام تو.", image: "/shop/banner-takht.svg" },
  { id: "banner-naqsh", name: "بنر نقش جهان", category: "بنر پروفایل", section: "more", rarity: "افسانه‌ای", price: 85, currency: "gems", featured: true, starsPrice: 35, description: "نقش جهان اصفهان برای پروفایلی که می‌درخشد.", image: "/shop/banner-naqsh.svg" },
];

/** Currency packages (spec §5) — Telegram Stars only, real payments. */
export const currencyPacks: ShopProductDef[] = [
  { id: "coins-5k", name: "کیف سکه", category: "بسته‌ی سکه", section: "currency", rarity: "معمولی", price: 0, currency: "xtr", kind: "coin_pack", coinsAmount: 5000, starsPrice: 25, featured: false, description: "۵٬۰۰۰ سکه برای شرط‌های ریز و دکور میدان.", image: "/shop/coins-5k.svg" },
  { id: "coins-12k", name: "خوان سکه", category: "بسته‌ی سکه", section: "currency", rarity: "کمیاب", price: 0, currency: "xtr", kind: "coin_pack", coinsAmount: 12000, starsPrice: 50, featured: true, description: "۱۲٬۰۰۰ سکه؛ محبوب‌ترین بسته‌ی میدان.", image: "/shop/coins-12k.svg" },
  { id: "coins-30k", name: "گنجینه‌ی سکه", category: "بسته‌ی سکه", section: "currency", rarity: "حماسی", price: 0, currency: "xtr", kind: "coin_pack", coinsAmount: 30000, starsPrice: 100, featured: false, description: "۳۰٬۰۰۰ سکه برای میزهای شرطی بزرگ.", image: "/shop/coins-30k.svg" },
  { id: "coins-80k", name: "خزانه‌ی سلطنتی", category: "بسته‌ی سکه", section: "currency", rarity: "افسانه‌ای", price: 0, currency: "xtr", kind: "coin_pack", coinsAmount: 80000, starsPrice: 200, featured: false, description: "۸۰٬۰۰۰ سکه؛ ارزش یک فصل بازی در یک کیف.", image: "/shop/coins-80k.svg" },
  { id: "gems-40", name: "سه‌چاووش الماس", category: "بسته‌ی الماس", section: "currency", rarity: "معمولی", price: 0, currency: "xtr", kind: "gem_pack", gemsAmount: 40, starsPrice: 50, featured: false, description: "۴۰ الماس سرخ برای آیتم‌های کمیاب بازارچه.", image: "/shop/gems-40.svg" },
  { id: "gems-100", name: "ترنج الماس", category: "بسته‌ی الماس", section: "currency", rarity: "کمیاب", price: 0, currency: "xtr", kind: "gem_pack", gemsAmount: 100, starsPrice: 100, featured: true, description: "۱۰۰ الماس سرخ؛ پرطرفدارترین بسته‌ی الماس.", image: "/shop/gems-100.svg" },
  { id: "gems-220", name: "تاج الماس", category: "بسته‌ی الماس", section: "currency", rarity: "افسانه‌ای", price: 0, currency: "xtr", kind: "gem_pack", gemsAmount: 220, starsPrice: 200, featured: false, description: "۲۲۰ الماس سرخ برای کلکسیونرهای واقعی.", image: "/shop/gems-220.svg" },
];

/** Bundles (spec §5) — real products combined, discounted vs buying separately. */
export const bundles: ShopProductDef[] = [
  {
    id: "bundle-royal-table", name: "میز سلطنتی", category: "بسته‌ی ویژه", section: "bundles", rarity: "حماسی", price: 0, currency: "xtr", kind: "bundle",
    contents: ["table-tabriz", "back-shamseh"], coinsAmount: 5000,
    starsPrice: 99, originalStarsPrice: 130, featured: true,
    description: "فرش تبریز + شمسه‌ی طلایی + ۵٬۰۰۰ سکه — با ۲۴٪ تخفیف.",
    image: "/shop/bundle-royal-table.svg",
  },
  {
    id: "bundle-golden-night", name: "شب طلایی", category: "بسته‌ی ویژه", section: "bundles", rarity: "افسانه‌ای", price: 0, currency: "xtr", kind: "bundle",
    contents: ["table-yalda", "back-hafez"], gemsAmount: 40,
    starsPrice: 105, originalStarsPrice: 135, featured: true,
    description: "میز شب یلدا + پشت کارت حافظ + ۴۰ الماس سرخ — با ۲۲٪ تخفیف.",
    image: "/shop/bundle-golden-night.svg",
  },
  {
    id: "bundle-legend", name: "لژیون افسانه", category: "بسته‌ی ویژه", section: "bundles", rarity: "افسانه‌ای", price: 0, currency: "xtr", kind: "bundle",
    contents: ["table-qajar-royal", "back-kilim"], gemsAmount: 100,
    starsPrice: 159, originalStarsPrice: 205, featured: false,
    description: "میز قاجار سلطنتی + قالیچه‌ی ترکمن + ۱۰۰ الماس سرخ — با ۲۲٪ تخفیف.",
    image: "/shop/bundle-legend.svg",
  },
];

export const allProducts: ShopProductDef[] = [...shopItems, ...currencyPacks, ...bundles];

export function findProduct(id: string): ShopProductDef | undefined {
  return allProducts.find((candidate) => candidate.id === id);
}

export type GrantResult = { granted: boolean; message: string };

/**
 * Grant any product to a player — the single shared path. Safe to re-run:
 * cosmetics already in the inventory are skipped (no double grant). Returns
 * a human-readable Persian summary for notifications.
 */
export async function grantProduct(player: Player, id: string): Promise<GrantResult> {
  const product = findProduct(id);
  if (!product) return { granted: false, message: "محصول ناشناخته است." };
  let summary = product.name;
  if (product.kind === "coin_pack" && product.coinsAmount) {
    player.coins += product.coinsAmount;
    await recordTransaction(player, "coins", product.coinsAmount, `خرید ${product.name}`);
    summary = `${product.name} (${product.coinsAmount.toLocaleString("fa-IR")} سکه)`;
  } else if (product.kind === "gem_pack" && product.gemsAmount) {
    player.gems += product.gemsAmount;
    await recordTransaction(player, "gems", product.gemsAmount, `خرید ${product.name}`);
    summary = `${product.name} (${product.gemsAmount.toLocaleString("fa-IR")} الماس)`;
  } else if (product.kind === "bundle") {
    const owned = new Set(await listInventory(player.id));
    const grantedNames: string[] = [];
    for (const contentId of product.contents ?? []) {
      const content = findProduct(contentId);
      if (!content) continue;
      if (content.kind === "cosmetic" && !owned.has(contentId)) {
        await saveInventoryItem(player.id, contentId);
        owned.add(contentId);
        grantedNames.push(content.name);
      }
    }
    if (product.coinsAmount) {
      player.coins += product.coinsAmount;
      await recordTransaction(player, "coins", product.coinsAmount, `خرید ${product.name}`);
    }
    if (product.gemsAmount) {
      player.gems += product.gemsAmount;
      await recordTransaction(player, "gems", product.gemsAmount, `خرید ${product.name}`);
    }
    summary = `${product.name} (${[...grantedNames, ...product.coinsAmount ? [`${product.coinsAmount.toLocaleString("fa-IR")} سکه`] : [], ...product.gemsAmount ? [`${product.gemsAmount.toLocaleString("fa-IR")} الماس`] : []].join(" + ")})`;
  } else {
    // cosmetic
    const owned = new Set(await listInventory(player.id));
    if (owned.has(product.id)) return { granted: false, message: "این آیتم از قبل در کلکسیون تو هست." };
    await saveInventoryItem(player.id, product.id);
  }
  await notify(
    player.id,
    "shop.grant",
    "خریدت تحویل شد",
    `«${summary}» به حساب و کلکسیون تو اضافه شد.`,
  );
  return { granted: true, message: summary };
}
