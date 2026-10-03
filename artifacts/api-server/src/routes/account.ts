import { env } from "../lib/env";
import { Router, type IRouter } from "express";
import { requireAuth, type AuthedRequest } from "../middlewares/auth";
import { rateLimit } from "../middlewares/rate-limit";
import { validateTelegramInitDataDetailed } from "../auth/telegram";
import { createSessionToken } from "../auth/tokens";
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

const router: IRouter = Router();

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
    if (!code) { res.status(503).json({ error: "سرویس حساب در دسترس نیست." }); return; }
    const sent = await sendOtpSms(phone, code);
    if (!sent.ok) {
      res.status(503).json({ error: "سرویس پیامک فعال نیست؛ بعداً تلاش کن." });
      return;
    }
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
  rateLimit({ name: "auth.phone_otp", message: "درخواست کد زیاد فرستادی؛ کمی صبر کن." }),
  async (req, res) => {
    const raw = (req.body as { phone?: unknown })?.phone;
    const phone = typeof raw === "string" ? normalizeIranPhone(raw) : null;
    if (!phone) { res.status(400).json({ error: "شماره معتبر ایرانی نیست." }); return; }
    const owner = await playerIdForPhone(phone);
    // Anti-enumeration: identical response whether or not the phone is linked.
    if (owner) {
      const code = await createPhoneOtp("phone_recovery", phone, owner);
      if (code) await sendOtpSms(phone, code);
    }
    res.json({ ok: true, expiresInSec: 300 });
  },
);

router.post(
  "/auth/phone/verify",
  rateLimit({ name: "auth.phone_verify", message: "کمی صبر کن و دوباره امتحان کن." }),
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
    const { token } = createSessionToken(owner, false);
    res.json({ ok: true, token });
  },
);

export default router;
