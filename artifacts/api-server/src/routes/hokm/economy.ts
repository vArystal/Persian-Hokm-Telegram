// OPT-1 (ARCH-004): economy routes, extracted verbatim from
// routes/hokm.ts — bodies byte-identical; the route-registry baseline
// (scripts/route-registry-test.mjs) asserts the mounted surface is unchanged.

import { playerStore, referralCodeFor } from "../../auth/players";
import { allMatches } from "../../game/matches";
import { REFERRAL_INVITEE_COINS, REFERRAL_MILESTONES, REFERRAL_REFERRER_COINS, recordTransaction, redeemReferral, spinWheel, wheelStateFor } from "../../lib/economy";
import { env } from "../../lib/env";
import { countReferralsByReferrer, findReferralByInvitee, saveInventoryItem, saveMatch, saveProfile, saveRewardState } from "../../lib/persistence";
import { isPersistenceWriteError, respondWithCaughtError } from "../../lib/persistence-error";
import { cancelOwnPurchaseRequest, createPurchaseRequest, isPurchaseState, myPurchaseRequests, transitionPurchaseRequest } from "../../lib/purchases";
import { isVipActive } from "../../lib/seasonpass";
import { allProducts, findProduct, shopItems } from "../../lib/shop";
import { AuthedRequest, requireAdmin, requireAuth } from "../../middlewares/auth";
import { rateLimit } from "../../middlewares/rate-limit";
import { CancelMyPurchaseRequestResponse, ClaimDailyRewardResponse, CreatePurchaseRequestBody, CreatePurchaseRequestResponse, EquipItemBody, EquipItemResponse, GetDailyRewardResponse, GetMyInventoryResponse, GetReferralStateResponse, GetShopCatalogResponse, GetWheelStateResponse, ListMyPurchaseRequestsResponse, PurchaseShopItemBody, PurchaseShopItemParams, PurchaseShopItemResponse, PurchaseWithStarsBody, PurchaseWithStarsResponse, RedeemReferralCodeBody, RedeemReferralCodeResponse, SpinWheelResponse, TransitionPurchaseRequestBody, TransitionPurchaseRequestResponse } from "@workspace/api-zod";
import {
  EQUIP_SLOTS,
  broadcastMatch,
  dailyRewards,
  findReferrerByCode,
  formatDayNumber,
  ownedItems,
  profileResponse,
  purchaseInFlight,
  pushActivity,
  rewardFor,
  todayKey,
} from "./shared";
import { type IRouter } from "express";

export function registerEconomyRoutes(router: IRouter) {

// --- Daily rewards ---------------------------------------------------------

router.get("/rewards/daily", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const reward = await rewardFor(request.player!.id);
  dailyRewards.set(request.player!.id, reward);
  res.json(GetDailyRewardResponse.parse(reward));
});

router.post("/rewards/daily", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const player = request.player!;
  const reward = await rewardFor(player.id);
  // REM-002: snapshot the visible effects of the claim so a failed profile
  // write can be rolled back — otherwise the player saw +coins in the 200
  // path of a previous request while Postgres silently kept the old balance.
  const priorCoins = player.coins;
  const priorReward = { ...reward };
  const hadMapEntry = dailyRewards.has(player.id);
  try {
    if (!reward.claimed) {
      reward.claimed = true;
      reward.claimedDate = todayKey();
      player.coins += reward.rewardCoins;
      await recordTransaction(player, "coins", reward.rewardCoins, "پاداش روزانه");
      dailyRewards.set(player.id, reward);
      await saveRewardState({ playerId: player.id, day: reward.day, claimedDate: reward.claimedDate });
      await saveProfile(player);
      pushActivity(`${player.displayName} پاداش روز ${formatDayNumber(reward.day)} را گرفت`);
    }
    res.json(ClaimDailyRewardResponse.parse(reward));
  } catch (error) {
    if (isPersistenceWriteError(error)) {
      // Roll the in-memory claim back so the next request (or a retry after
      // the DB recovers) sees the unclaimed state — no silent divergence.
      player.coins = priorCoins;
      Object.assign(reward, priorReward);
      if (!hadMapEntry) dailyRewards.delete(player.id);
      throw error; // central handler answers with the Persian 503
    }
    throw error;
  }
});

// --- Lucky wheel & referrals (Phase 19) -------------------------------------

router.get("/rewards/wheel", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  res.json(GetWheelStateResponse.parse(await wheelStateFor(request.player!)));
});

router.post("/rewards/wheel", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  try {
    const result = await spinWheel(request.player!);
    res.json(SpinWheelResponse.parse(result));
  } catch (error) {
    respondWithCaughtError(res, error);
  }
});

router.get("/profile/referral", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const player = request.player!;
  // Pre-phase-19 rows hydrate with an empty code — derive and persist it.
  if (!player.referralCode) {
    player.referralCode = referralCodeFor(player.id);
    await saveProfile(player);
  }
  const persisted = await findReferralByInvitee(player.id);
  const alreadyReferred = Boolean(persisted);
  res.json(
    GetReferralStateResponse.parse({
      code: player.referralCode,
      referralCount: await countReferralsByReferrer(player.id),
      alreadyReferred,
      inviteeCoins: REFERRAL_INVITEE_COINS,
      inviterCoins: REFERRAL_REFERRER_COINS,
      milestones: REFERRAL_MILESTONES,
    }),
  );
});

router.post("/profile/referral/redeem", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const body = RedeemReferralCodeBody.parse(req.body ?? {});
  try {
    const result = await redeemReferral(
      request.player!,
      body.code,
      findReferrerByCode,
      playerStore.list(),
    );
    res.json(RedeemReferralCodeResponse.parse(result));
  } catch (error) {
    respondWithCaughtError(res, error);
  }
});

// --- Shop ------------------------------------------------------------------

router.get("/shop/catalog", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const owned = await ownedItems(request.player!.id);
  // Phase 24: VIP-exclusive items are invisible to non-VIP players.
  const vip = isVipActive(request.player!);
  res.json(
    GetShopCatalogResponse.parse(
      allProducts
        .filter((item) => vip || !item.vipOnly)
        .filter((item) => vip || !(item.contents ?? []).some((contentId) => findProduct(contentId)?.vipOnly))
        .map((item) => ({ ...item, owned: item.kind === undefined || item.kind === "cosmetic" ? owned.has(item.id) : false })),
    ),
  );
});

router.post("/shop/items/:itemId/purchase", requireAuth, rateLimit({ name: "shop.purchase", message: "خریدهایت زیاد سریع است؛ کمی صبر کن." }), async (req, res) => {
  const request = req as AuthedRequest;
  const params = PurchaseShopItemParams.parse(req.params);
  const body = PurchaseShopItemBody.parse(req.body);
  const item = shopItems.find((candidate) => candidate.id === params.itemId);
  if (!item) {
    res.status(400).json({ error: "Item not found" });
    return;
  }
  const player = request.player!;
  if (purchaseInFlight.has(player.id)) {
    res.status(400).json({ error: "خرید در حال انجام است؛ کمی صبر کن." });
    return;
  }
  purchaseInFlight.add(player.id);
  try {
    // Phase 24: VIP-exclusive items cannot be bought without an active VIP.
    if (item.vipOnly && !isVipActive(player)) {
      res.status(403).json({ error: "این آیتم فقط برای اعضای VIP است." });
      return;
    }
    const owned = await ownedItems(player.id);
    if (owned.has(item.id)) {
      res.status(400).json({ error: "Item already owned" });
      return;
    }
    if (body.currency !== item.currency) {
      res.status(400).json({ error: "Use the currency shown for this item" });
      return;
    }
    if (body.currency === "coins" && player.coins < item.price) {
      res.status(400).json({ error: "Not enough coins" });
      return;
    }
    if (body.currency === "gems" && player.gems < item.price) {
      res.status(400).json({ error: "Not enough gems" });
      return;
    }
    // A failed inventory write must never charge a player without delivering
    // the item. The purchaseInFlight guard above serializes this player's buys.
    await saveInventoryItem(player.id, item.id);
    owned.add(item.id);
    if (body.currency === "coins") player.coins -= item.price;
    if (body.currency === "gems") player.gems -= item.price;
    await recordTransaction(player, item.currency === "coins" ? "coins" : "gems", -item.price, `خرید ${item.name}`);
    await saveProfile(player);
    res.json(
        PurchaseShopItemResponse.parse({
          item: { ...item, owned: true },
          coins: player.coins,
          gems: player.gems,
          message: `آیتم «${item.name}» به کلکسیون شما اضافه شد.`,
        }),
    );
  } finally {
    purchaseInFlight.delete(player.id);
  }
});

// --- Manual / admin-assisted purchases (spec §9-§12) -----------------------

router.post(
  "/purchases/requests",
  requireAuth,
  rateLimit({ name: "purchase.request", message: "درخواست‌های خرید زیاد پشت هم مجاز نیست؛ کمی صبر کن." }),
  async (req, res) => {
    const request = req as AuthedRequest;
    const body = CreatePurchaseRequestBody.parse(req.body);
    const product = findProduct(body.productKey);
    if (!product) {
      res.status(400).json({ error: "محصول ناشناخته است." });
      return;
    }
    if (!["XTR", "TON", "MANUAL"].includes(body.currency)) {
      res.status(400).json({ error: "روش پرداخت پشتیبانی نمی‌شود." });
      return;
    }
    if (product.vipOnly && !isVipActive(request.player!)) {
      res.status(403).json({ error: "این آیتم فقط برای اعضای VIP است." });
      return;
    }
    const starsPrice = product.starsPrice ?? 0;
    const created = await createPurchaseRequest({
      player: request.player!,
      productKey: product.id,
      productName: product.name,
      category: product.category,
      price: starsPrice > 0 && body.currency === "XTR" ? starsPrice : product.price,
      currency: body.currency,
    });
    res.json(CreatePurchaseRequestResponse.parse(created));
  },
);

router.get("/purchases/my", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  res.json(ListMyPurchaseRequestsResponse.parse(await myPurchaseRequests(request.player!.id)));
});

router.post("/purchases/my/:requestCode/cancel", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const code = String(req.params.requestCode ?? "");
  const result = await cancelOwnPurchaseRequest(request.player!.id, code);
  if (!result.ok) {
    res.status(400).json({ error: result.message });
    return;
  }
  res.json(CancelMyPurchaseRequestResponse.parse({ ok: result.ok, message: result.message }));
});

router.post(
  "/admin/purchase-requests/:requestCode/status",
  requireAuth,
  requireAdmin,
  async (req, res) => {
    const body = TransitionPurchaseRequestBody.parse(req.body);
    if (!isPurchaseState(body.status)) {
      res.status(400).json({ error: "وضعیت ناشناخته است." });
      return;
    }
    const result = await transitionPurchaseRequest({
      code: String(req.params.requestCode ?? ""),
      next: body.status,
      note: body.note,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.message });
      return;
    }
    res.json(TransitionPurchaseRequestResponse.parse({ ok: result.ok, message: result.message }));
  },
);

router.post(
  "/profile/equip",
  requireAuth,
  rateLimit({ name: "profile.equip", message: "زیاد سریع لباس عوض نکن؛ کمی صبر کن." }),
  async (req, res) => {
    const request = req as AuthedRequest;
    const body = EquipItemBody.parse(req.body);
    const player = request.player!;
    const item = shopItems.find((candidate) => candidate.id === body.itemId);
    if (!item) {
      res.status(400).json({ error: "Item not found" });
      return;
    }
    const slot = EQUIP_SLOTS[item.category];
    if (!slot) {
      res.status(400).json({ error: "این آیتم قابل پوشیدن نیست." });
      return;
    }
    const owned = await ownedItems(player.id);
    if (!owned.has(item.id)) {
      res.status(403).json({ error: "این آیتم مال تو نیست؛ اول آن را بخر." });
      return;
    }
    player[slot] = item.id;
    await saveProfile(player);
    if (slot === "equippedCardBack" || slot === "equippedCardDeck") {
      for (const match of allMatches()) {
        const seat = match.players.find((member) => member.playerId === player.id);
        if (!seat) continue;
        if (slot === "equippedCardBack") seat.equippedCardBack = item.id;
        else seat.equippedCardDeck = item.id;
        await saveMatch(match);
        broadcastMatch(match);
      }
    }
    res.json(EquipItemResponse.parse(await profileResponse(player)));
  },
);

router.get("/profile/inventory", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const player = request.player!;
  const owned = await ownedItems(player.id);
  res.json(
    GetMyInventoryResponse.parse({
      items: shopItems.map((item) => ({ ...item, owned: owned.has(item.id) })),
      equipped: {
        cardBack: player.equippedCardBack ?? null,
        cardDeck: player.equippedCardDeck ?? null,
        table: player.equippedTable ?? null,
        frame: player.equippedFrame ?? null,
        chatBubble: player.equippedChatBubble ?? null,
        kootEffect: player.equippedKootEffect ?? null,
        tableProp: player.equippedTableProp ?? null,
        phrasePack: player.equippedPhrasePack ?? null,
        banner: player.equippedBanner ?? null,
      },
    }),
  );
});

// --- Telegram Stars purchases (Phase 6) --------------------------------------
router.post("/shop/stars/purchase", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const body = PurchaseWithStarsBody.parse(req.body);
  const item = findProduct(body.itemId);
  if (!item || !item.starsPrice) {
    res.status(400).json({ error: "این آیتم با ستاره قابل خرید نیست." });
    return;
  }
  // Phase 24: VIP-exclusive contents cannot be bought without an active VIP.
  if (item.vipOnly && !isVipActive(request.player!)) {
    res.status(403).json({ error: "این آیتم فقط برای اعضای VIP است." });
    return;
  }
  if (item.kind === "bundle" && (item.contents ?? []).some((contentId) => findProduct(contentId)?.vipOnly) && !isVipActive(request.player!)) {
    res.status(403).json({ error: "این بسته فقط برای اعضای VIP است." });
    return;
  }
  const botToken = env.telegramBotToken;
  if (!botToken) {
    res.status(400).json({ error: "خرید با ستاره فقط درون اپلیکیشن تلگرام فعال است." });
    return;
  }
  try {
    const response = await fetch(`https://api.telegram.org/bot${botToken}/createInvoiceLink`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: item.name,
        description: item.description,
        payload: `shop:${item.id}:${request.player!.id}`,
        currency: "XTR",
        prices: [{ label: item.name, amount: item.starsPrice }],
      }),
    });
    const data = (await response.json()) as { ok: boolean; result?: string; description?: string };
    if (!data.ok || !data.result) {
      res.status(400).json({ error: data.description ?? "ساخت فاکتور ستاره ناموفق بود." });
      return;
    }
    res.json(PurchaseWithStarsResponse.parse({ invoiceLink: data.result, itemId: item.id }));
  } catch {
    res.status(400).json({ error: "ارتباط با تلگرام برقرار نشد." });
  }
});
}
