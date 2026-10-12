import { env } from "../lib/env";
import { Router, type IRouter } from "express";
import { requireAuth, type AuthedRequest } from "../middlewares/auth";
import { rateLimit } from "../middlewares/rate-limit";
import { validateTelegramInitDataDetailed } from "../auth/telegram";
import { createSessionToken } from "../auth/tokens";
import { playerStore } from "../auth/players";
import {
  ensureTelegramIdentity,
  linkPhoneIdentity,
  linkTelegramIdentity,
  listIdentitiesFor,
  normalizeIranPhone,
  playerIdForPhone,
  unlinkIdentity,
  createPhoneOtp,
  verifyPhoneOtp,
  sendOtpSms,
  maskPhone,
} from "../lib/account-identity";
import { logger } from "../lib/logger";

const router: IRouter = Router();

/**
 * OPT-3/API-004: every OTP send outcome leaves exactly one structured log
 * line — { purpose, outcome, maskedPhone, reason? } — with outcome one of
 * sent | not_configured | send_failed (plus not_linked on the anonymous
 * recovery route, where no code is ever created for unknown phones). The
 * OTP code itself and the full phone number never appear here; the phone
 * is masked via maskPhone.
 */
function logOtpSend(purpose: string, phone: string, outcome: string, reason?: string) {
  const fields: Record<string, unknown> = {
    purpose,
    outcome,
    maskedPhone: maskPhone(phone),
  };
  if (reason) fields.reason = reason;
  if (outcome === "sent") logger.info?.(fields, "OTP send");
  else logger.warn?.(fields, "OTP send");
}

/** Private account-identity views. Never returns raw provider keys. */
router.get("/account/identities", requireAuth, async (req, res) => {
  const identities = await listIdentitiesFor((req as AuthedRequest).player!.id);
  res.json({ identities });
});

/** Explicit Telegram linking — consent happens in the UI (spec §10.3). */
router.post(
  "/account/telegram/link",
  requireAuth,
  rateLimit({ name: "account.telegram_link", message: "چند لحظه صبر کن و دوباره امتحان کن." }),
  async (req, res) => {
    const initData = (req.body as { initData?: unknown })?.initData;
    const botToken = env.telegramBotToken;
    if (!botToken || typeof initData !== "string") {
      res.status(400).json({ error: "اتصال تلگرام ممکن نیست؛ دوباره از داخل تلگرام باز کن." });
      return;
    }
    const validation = validateTelegramInitDataDetailed(initData, botToken);
    const identity = validation.identity;
    if (!identity) {
      res.status(401).json({ error: `هویت تلگرام معتبر نیست. (کد: ${validation.reason})`, reason: validation.reason });
      return;
    }
    const result = await linkTelegramIdentity((req as AuthedRequest).player!.id, identity.user);
    if (!result.ok) {
      // Never reveal whether the identity belongs to another account.
      res.status(409).json({ error: "امکان اتصال این هویت نیست." });
      return;
    }
    await ensureTelegramIdentity((req as AuthedRequest).player!.id, identity.user);
    res.json({ identities: await listIdentitiesFor((req as AuthedRequest).player!.id) });
  },
);

/** Request a phone OTP for linking (auth required). */
router.post(
  "/account/phone/request-otp",
  requireAuth,
  rateLimit({ name: "account.phone_otp", message: "درخواست کد زیاد فرستادی؛ کمی صبر کن." }),
  async (req, res) => {
    const raw = (req.body as { phone?: unknown })?.phone;
    const phone = typeof raw === "string" ? normalizeIranPhone(raw) : null;
    if (!phone) {
      res.status(400).json({ error: "شماره معتبر ایرانی نیست. مثال: ۰۹۱۲۱۲۳۴۵۶۷" });
      return;
    }
    const code = await createPhoneOtp("phone_link", phone, (req as AuthedRequest).player!.id);
    if (!code) {
      logOtpSend("phone_link", phone, "send_failed", "otp_challenge_unavailable");
      res.status(503).json({ error: "سرویس حساب در دسترس نیست." });
      return;
    }
    const sent = await sendOtpSms(phone, code);
    if (!sent.ok) {
      logOtpSend("phone_link", phone, sent.reason === "not_configured" ? "not_configured" : "send_failed", sent.reason);
      res.status(503).json({ error: "سرویس پیامک فعال نیست؛ بعداً تلاش کن." });
      return;
    }
    logOtpSend("phone_link", phone, "sent");
    res.json({ ok: true, expiresInSec: 300, masked: maskPhone(phone) });
  },
);

/** Verify OTP and link the phone to the current account. */
router.post(
  "/account/phone/verify",
  requireAuth,
  rateLimit({ name: "account.phone_verify", message: "کمی صبر کن و دوباره امتحان کن." }),
  async (req, res) => {
    const raw = (req.body as { phone?: unknown })?.phone;
    const code = (req.body as { code?: unknown })?.code;
    const phone = typeof raw === "string" ? normalizeIranPhone(raw) : null;
    if (!phone || typeof code !== "string" || !/^\d{6}$/.test(code)) {
      res.status(400).json({ error: "شماره یا کد واردشده درست نیست." });
      return;
    }
    if (!(await verifyPhoneOtp("phone_link", phone, code))) {
      res.status(400).json({ error: "کد واردشده درست نیست یا منقضی شده است." });
      return;
    }
    const linked = await linkPhoneIdentity((req as AuthedRequest).player!.id, phone);
    if (!linked.ok) {
      res.status(409).json({ error: "امکان اتصال این شماره نیست." });
      return;
    }
    res.json({ identities: await listIdentitiesFor((req as AuthedRequest).player!.id) });
  },
);

/** Unlink an identity. The UI warns when it is the last recovery method (§10.13). */
router.delete("/account/identities/:identityId", requireAuth, async (req, res) => {
  const result = await unlinkIdentity((req as AuthedRequest).player!.id, String(req.params["identityId"] ?? ""));
  if (!result.ok) { res.status(404).json({ error: "این اتصال برای حسابت پیدا نشد." }); return; }
  res.json({ ok: true, remainingIdentities: result.remaining });
});

/** ---- Anonymous recovery via verified phone (spec §10.9) ---- */

router.post(
  "/auth/phone/request-otp",
  rateLimit({ name: "auth.phone_otp", key: (req) => req.ip ?? "unknown", message: "درخواست کد زیاد فرستادی؛ کمی صبر کن." }),
  async (req, res) => {
    const raw = (req.body as { phone?: unknown })?.phone;
    const phone = typeof raw === "string" ? normalizeIranPhone(raw) : null;
    if (!phone) { res.status(400).json({ error: "شماره معتبر ایرانی نیست." }); return; }
    const owner = await playerIdForPhone(phone);
    // Anti-enumeration: identical response whether or not the phone is linked.
    if (owner) {
      const code = await createPhoneOtp("phone_recovery", phone, owner);
      if (!code) {
        logOtpSend("phone_recovery", phone, "send_failed", "otp_challenge_unavailable");
      } else {
        const sent = await sendOtpSms(phone, code);
        logOtpSend("phone_recovery", phone, sent.ok ? "sent" : sent.reason === "not_configured" ? "not_configured" : "send_failed", sent.reason);
      }
    } else {
      // Server-side observability only — the HTTP response is identical to
      // the linked-phone path, so nothing is enumerable from the outside.
      logOtpSend("phone_recovery", phone, "not_linked");
    }
    res.json({ ok: true, expiresInSec: 300 });
  },
);

router.post(
  "/auth/phone/verify",
  rateLimit({ name: "auth.phone_verify", key: (req) => req.ip ?? "unknown", message: "کمی صبر کن و دوباره امتحان کن." }),
  async (req, res) => {
    const raw = (req.body as { phone?: unknown })?.phone;
    const code = (req.body as { code?: unknown })?.code;
    const phone = typeof raw === "string" ? normalizeIranPhone(raw) : null;
    if (!phone || typeof code !== "string" || !/^\d{6}$/.test(code)) {
      res.status(400).json({ error: "شماره یا کد واردشده درست نیست." });
      return;
    }
    const owner = await playerIdForPhone(phone);
    if (!owner || !(await verifyPhoneOtp("phone_recovery", phone, code))) {
      res.status(400).json({ error: "کد واردشده درست نیست یا منقضی شده است." });
      return;
    }
    const player = await playerStore.get(owner);
    if (!player) {
      res.status(400).json({ error: "کد واردشده درست نیست یا منقضی شده است." });
      return;
    }
    // #6: recovery proves the phone owner controls the account — revoke every
    // previously issued session, then mint a fresh one at the new version.
    player.sessionVersion = (player.sessionVersion ?? 0) + 1;
    await playerStore.persist(player);
    const { token } = createSessionToken(owner, false, player.sessionVersion);
    res.json({ ok: true, token });
  },
);

export default router;
