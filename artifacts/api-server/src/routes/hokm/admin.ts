// OPT-1 (ARCH-004): admin routes, extracted verbatim from
// routes/hokm.ts — bodies byte-identical; the route-registry baseline
// (scripts/route-registry-test.mjs) asserts the mounted surface is unchanged.

import { Player, playerStore } from "../../auth/players";
import { recentTelegramValidationFailures } from "../../auth/telegram";
import { removeMatch } from "../../game/matches";
import { clearMatchedRoom } from "../../game/quickmatch";
import { cancelAllTimers } from "../../game/timers";
import { computeAdminAnalytics } from "../../lib/analytics";
import { recordTransaction } from "../../lib/economy";
import { isGdprDeleteFailureInjection, setGdprDeleteFailureInjection } from "../../lib/gdpr";
import { deleteRoom, isDbFailureInjectionEnabled, persistencePool, setDbFailureInjection, updateReport } from "../../lib/persistence";
import { notify } from "../../lib/progression";
import { listPurchaseRequestsAdmin } from "../../lib/purchases";
import { findStarPayment, markStarPaymentRefundFailed, refundStarsPayment, settleStarPaymentRefund } from "../../lib/star-payments";
import { grantVip, isVipActive } from "../../lib/seasonpass";
import { AuthedRequest, requireAdmin, requireAuth } from "../../middlewares/auth";
import { BanPlayerBody, BanPlayerParams, CloseRoomAsAdminParams, GetAdminAnalyticsResponse, GrantCurrencyBody, GrantCurrencyParams, GrantCurrencyResponse, GrantVipBody, GrantVipParams, GrantVipResponse, ListAbuseReportsResponse, ListAllPurchaseRequestsResponse, ListAuditLogsResponse, ResolveAbuseReportBody, ResolveAbuseReportResponse, UnbanPlayerParams } from "@workspace/api-zod";
import {
  abuseReportsStore,
  audit,
  auditTrail,
  removeRoomById,
  rooms,
} from "./shared";
import { type IRouter } from "express";

export function registerAdminRoutes(router: IRouter) {

// --- Admin gift/support grants (Phase 24) --------------------------------------

router.post("/admin/players/:playerId/vip-grant", requireAuth, requireAdmin, async (req, res) => {
  const params = GrantVipParams.parse(req.params);
  const body = GrantVipBody.parse(req.body);
  const target = await playerStore.get(params.playerId);
  if (!target) {
    res.status(404).json({ error: "Player not found" });
    return;
  }
  const vipUntil = await grantVip(target, body.days);
  await playerStore.persist(target);
  res.json(GrantVipResponse.parse({ vipActive: isVipActive(target), vipUntil }));
});

// Admin web-app views / transitions (same state machine the bot commands use).
// --- Telegram Stars refunds (2026-10-12 payment hardening) ------------------
// Admin-initiated refund by charge id: calls refundStarPayment, then settles
// the ledger row (revoke reversible grants, flag the rest for manual review).
// The refunded_payment service message Telegram pushes afterwards lands in the
// same idempotent settle path and no-ops.
router.post("/admin/stars/refund", requireAuth, requireAdmin, async (req, res) => {
  const request = req as AuthedRequest;
  const body = (req.body ?? {}) as { chargeId?: unknown };
  const chargeId = typeof body.chargeId === "string" ? body.chargeId.trim() : "";
  if (!chargeId) {
    res.status(400).json({ error: "شناسه‌ی پرداخت ستاره لازم است." });
    return;
  }
  const row = await findStarPayment(chargeId);
  if (!row) {
    res.status(404).json({ error: "پرداختی با این شناسه پیدا نشد." });
    return;
  }
  if (row.status === "refunded") {
    res.status(409).json({ error: "این پرداخت قبلاً برگشت داده شده است." });
    return;
  }
  const refund = await refundStarsPayment(row.payerTelegramId, row.chargeId);
  await audit(request.player!.id, "stars.refund", "star_payment", row.chargeId, {
    kind: row.kind,
    itemId: row.itemId ?? "",
    ok: refund.ok,
  });
  if (!refund.ok) {
    await markStarPaymentRefundFailed(row.chargeId);
    res.status(502).json({ error: "برگشت وجه به تلگرام نرسید؛ کمی بعد دوباره تلاش کن." });
    return;
  }
  await settleStarPaymentRefund(row, "admin");
  res.json({ ok: true, chargeId: row.chargeId, status: "refunded" });
});

// --- REM-002 test hook: simulate a dead database (TEST-004) ------------------
// Admin-gated. When enabled, saveProfile/saveMatch throw BEFORE touching
// Postgres, so the smoke suite can prove a failed write is visible (503,
// Persian) instead of silently swallowed. Never enabled in production.
router.post("/admin/test-tools/db-failure", requireAuth, requireAdmin, async (req, res) => {
  const body = (req.body ?? {}) as { enabled?: boolean };
  const enabled = Boolean(body.enabled);
  setDbFailureInjection(enabled);
  res.json({ ok: true, dbFailureInjection: isDbFailureInjectionEnabled() });
});

// --- REM-004 test hook: fail the GDPR delete mid-transaction (TEST-008) ------
// Admin-gated. Arms a table key at which the deletion loop throws inside the
// open transaction (earlier tables already deleted), so the smoke suite can
// prove the ROLLBACK leaves the account fully intact. Never enabled in prod.
router.post("/admin/test-tools/gdpr-delete-injection", requireAuth, requireAdmin, async (req, res) => {
  const body = (req.body ?? {}) as { table?: string | null };
  setGdprDeleteFailureInjection(typeof body.table === "string" ? body.table : null);
  res.json({ ok: true, injectAt: isGdprDeleteFailureInjection() });
});

router.get("/admin/purchase-requests", requireAuth, requireAdmin, async (_req, res) => {
  res.json(ListAllPurchaseRequestsResponse.parse(await listPurchaseRequestsAdmin()));
});

// Phase 25: retention/funnel counters computed from existing persistence data.
/** Why recent Telegram initData validations failed (latest first) — admin only. */
router.get("/admin/telegram-auth-diagnostics", requireAuth, requireAdmin, async (_req, res) => {
  res.json({ failures: recentTelegramValidationFailures() });
});

router.get("/admin/analytics", requireAuth, requireAdmin, async (_req, res) => {
  const pool = persistencePool();
  if (!pool) {
    res.status(503).json({ error: "این سرویس نیازمند پایگاه داده است." });
    return;
  }
  res.json(GetAdminAnalyticsResponse.parse(await computeAdminAnalytics(pool)));
});

router.get("/admin/reports", requireAuth, requireAdmin, async (_req, res) => {
  res.json(ListAbuseReportsResponse.parse(abuseReportsStore.slice(0, 100)));
});

router.post("/admin/reports/:reportId/resolve", requireAuth, requireAdmin, async (req, res) => {
  const request = req as AuthedRequest;
  const reportId = String(req.params["reportId"] ?? "");
  const body = ResolveAbuseReportBody.parse(req.body);
  const entry = abuseReportsStore.find((item) => item.id === reportId);
  if (!entry) {
    res.status(404).json({ error: "گزارش پیدا نشد." });
    return;
  }
  entry.status = "resolved";
  entry.resolution = body.resolution;
  entry.resolvedBy = request.player!.id;
  entry.resolvedAt = new Date().toISOString();
  await updateReport(entry);
  await audit(request.player!.id, "report.resolve", "report", entry.id, { resolution: body.resolution });
  res.json(ResolveAbuseReportResponse.parse(entry));
});

router.post("/admin/rooms/:roomId/close", requireAuth, requireAdmin, async (req, res) => {
  const request = req as AuthedRequest;
  const parsed = CloseRoomAsAdminParams.parse(req.params);
  const room = rooms.find((item) => item.id === parsed.roomId);
  if (!room) {
    res.status(404).json({ error: "میز پیدا نشد." });
    return;
  }
  const memberIds = room.members.map((member) => member.playerId);
  removeMatch(room.id);
  cancelAllTimers(room.id);
  removeRoomById(room.id);
  clearMatchedRoom(room.id); // REM-011
  await deleteRoom(room.id);
  for (const memberId of memberIds) {
    await notify(memberId, "room.closed", `میز «${room.name}» توسط مدیریت بسته شد`, "در صورت مشکل، با پشتیبانی تماس بگیرید.");
  }
  await audit(request.player!.id, "room.close", "room", room.id, { code: room.code, name: room.name });
  res.json({ closed: true });
});

router.post("/admin/players/:playerId/ban", requireAuth, requireAdmin, async (req, res) => {
  const request = req as AuthedRequest;
  const parsed = BanPlayerParams.parse(req.params);
  const body = BanPlayerBody.parse(req.body ?? {});
  const player = await playerStore.setBanned(parsed.playerId, true);
  if (!player) {
    res.status(404).json({ error: "بازیکن پیدا نشد." });
    return;
  }
  await notify(player.id, "account.banned", "حساب شما مسدود شد", body.reason ?? "");
  await audit(request.player!.id, "player.ban", "player", player.id, { reason: body.reason ?? "" });
  res.json({ banned: true });
});

router.post("/admin/players/:playerId/unban", requireAuth, requireAdmin, async (req, res) => {
  const request = req as AuthedRequest;
  const parsed = UnbanPlayerParams.parse(req.params);
  const player = await playerStore.setBanned(parsed.playerId, false);
  if (!player) {
    res.status(404).json({ error: "بازیکن پیدا نشد." });
    return;
  }
  await notify(player.id, "account.unbanned", "حساب شما بازگردانده شد", "خوش آمدی!");
  await audit(request.player!.id, "player.unban", "player", player.id);
  res.json({ banned: false });
});

router.post("/admin/players/:playerId/grant", requireAuth, requireAdmin, async (req, res) => {
  const request = req as AuthedRequest;
  const parsed = GrantCurrencyParams.parse(req.params);
  const body = GrantCurrencyBody.parse(req.body ?? {});
  let player: Player;
  try {
    player = await playerStore.touch(parsed.playerId);
  } catch {
    res.status(404).json({ error: "بازیکن پیدا نشد." });
    return;
  }
  const coins = body.coins ?? 0;
  const gems = body.gems ?? 0;
  if (coins > 0) {
    player.coins += coins;
    await recordTransaction(player, "coins", coins, body.reason ?? "هدیه مدیریت");
  }
  if (gems > 0) {
    player.gems += gems;
    await recordTransaction(player, "gems", gems, body.reason ?? "هدیه مدیریت");
  }
  await playerStore.persist(player);
  await notify(player.id, "admin.grant", "هدیه‌ای از طرف مدیریت دریافت کردی", `${coins} سکه و ${gems} الماس.`);
  await audit(request.player!.id, "player.grant", "player", player.id, { coins, gems, reason: body.reason ?? "" });
  res.json(GrantCurrencyResponse.parse({ coins: player.coins, gems: player.gems }));
});

router.get("/admin/audit", requireAuth, requireAdmin, async (_req, res) => {
  res.json(ListAuditLogsResponse.parse(auditTrail.slice(0, 100)));
});
}
