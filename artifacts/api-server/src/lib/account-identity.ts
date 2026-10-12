import { env } from "./env";
import { and, desc, eq, isNull } from "drizzle-orm";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { logger } from "./logger";

type DbModule = typeof import("@workspace/db");
let database: DbModule | null = null;
async function db(): Promise<DbModule | null> {
  if (!database) {
    try { database = await import("@workspace/db"); } catch { return null; }
  }
  return database;
}

export type TgUserLike = {
  id: number;
  username?: string;
  first_name?: string;
  last_name?: string;
  photo_url?: string;
};

/** Canonicalize Iranian mobile numbers to +989xxxxxxxxx. Returns null if invalid. */
export function normalizeIranPhone(raw: string): string | null {
  const digits = (raw ?? "").replace(/[\s\-()\u200c]/g, "");
  const m = /^(?:\+?98|0)(9\d{9})$/.exec(digits);
  return m ? `+98${m[1]}` : null;
}

/** Privacy: never show a full phone number in the UI. +98912 *** 4567 */
export function maskPhone(phone: string): string {
  const m = /^\+98(9\d{2})(\d{3})(\d{4})$/.exec(phone);
  if (!m) return "***";
  return `+98${m[1]} *** ${m[3]}`;
}

// OTP pepper: read SESSION_SECRET ONCE at module load. A hardcoded fallback
// pepper would let anyone who reads the source forge OTP hashes, so there is
// none. In production a missing secret is a fatal config error (fail-fast at
// import, mirroring auth/tokens.ts); in dev a random ephemeral pepper keeps
// local/test boots working, at the cost of OTP challenges not surviving a
// restart.
const otpPepper: string =
  env.sessionSecret ??
  (env.isProduction
    ? (() => {
        logger.error(
          "FATAL: SESSION_SECRET is not set; cannot derive the OTP pepper. " +
          "Refusing to start; set a strong SESSION_SECRET before deploying.",
        );
        process.exit(1);
      })()
    : (() => {
        logger.error(
          "FATAL: SESSION_SECRET not set (dev); using an ephemeral random OTP pepper. " +
          "OTP challenges will not survive a restart.",
        );
        return randomBytes(32).toString("hex");
      })());

const hashOf = (phone: string, code: string) =>
  createHash("sha256").update(`${phone}:${code}:${otpPepper}`).digest("hex");

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a, "utf8"), y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Idempotent: reflects the (mutable) Telegram profile on every login. */
export async function ensureTelegramIdentity(playerId: string, user: TgUserLike): Promise<void> {
  const d = await db(); if (!d) return;
  try {
    const key = String(user.id);
    const existing = await d.db.select().from(d.playerIdentities)
      .where(and(eq(d.playerIdentities.provider, "telegram"), eq(d.playerIdentities.providerKey, key))).limit(1);
    const meta = {
      telegramUsername: user.username ?? null,
      telegramFirstName: user.first_name ?? null,
      telegramLastName: user.last_name ?? null,
      telegramPhotoUrl: user.photo_url ?? null,
    };
    const row = existing[0];
    if (row) {
      if (row.playerId !== playerId) return; // belongs to another account
      const displayName = user.username ? `@${user.username}` : (user.first_name ?? null);
      await d.pool.query(
        "UPDATE player_identities SET meta = $1::jsonb, display_name = $2, updated_at = now() WHERE id = $3",
        [JSON.stringify(meta), displayName, row.id],
      );
      return;
    }
    await d.pool.query(
      `INSERT INTO player_identities (id, player_id, provider, provider_key, display_name, meta, verified_at)
       VALUES ($1, $2, 'telegram', $3, $4, $5::jsonb, now()) ON CONFLICT (provider, provider_key) DO NOTHING`,
      [
        `ident-tg-${Date.now()}-${randomBytes(3).toString("hex")}`,
        playerId, key,
        user.username ? `@${user.username}` : (user.first_name ?? null),
        JSON.stringify(meta),
      ],
    );
  } catch (error) { logger.warn?.(`ensureTelegramIdentity failed: ${String(error)}`); }
}

export async function linkTelegramIdentity(playerId: string, user: TgUserLike): Promise<{ ok: true } | { ok: false; conflict: boolean }> {
  const d = await db(); if (!d) return { ok: false, conflict: false };
  const key = String(user.id);
  const existing = await d.db.select().from(d.playerIdentities)
    .where(and(eq(d.playerIdentities.provider, "telegram"), eq(d.playerIdentities.providerKey, key))).limit(1);
  const row = existing[0];
  if (row && row.playerId !== playerId) return { ok: false, conflict: true };
  // take over own row or insert
  if (row) {
    await d.pool.query("UPDATE player_identities SET player_id = $1, updated_at = now() WHERE id = $2", [playerId, row.id]);
  }
  // A single call covers both cases: taking over the player's own row (insert
  // or refresh is idempotent) and refreshing the mutable profile fields.
  await ensureTelegramIdentity(playerId, user);
  return { ok: true };
}

export async function linkPhoneIdentity(playerId: string, phone: string): Promise<{ ok: true } | { ok: false; conflict: boolean }> {
  const d = await db(); if (!d) return { ok: false, conflict: false };
  const existing = await d.db.select().from(d.playerIdentities)
    .where(and(eq(d.playerIdentities.provider, "phone"), eq(d.playerIdentities.providerKey, phone))).limit(1);
  const row = existing[0];
  if (row && row.playerId !== playerId) return { ok: false, conflict: true };
  if (row) return { ok: true };
  await d.pool.query(
    `INSERT INTO player_identities (id, player_id, provider, provider_key, display_name, meta, verified_at)
     VALUES ($1, $2, 'phone', $3, $4, '{}'::jsonb, now()) ON CONFLICT (provider, provider_key) DO NOTHING`,
    [`ident-ph-${Date.now()}-${randomBytes(3).toString("hex")}`, playerId, phone, maskPhone(phone)],
  );
  return { ok: true };
}

export type PublicIdentity = {
  id: string; provider: string; display: string | null;
  username: string | null; maskedPhone: string | null;
};

export async function listIdentitiesFor(playerId: string): Promise<PublicIdentity[]> {
  const d = await db(); if (!d) return [];
  const rows = await d.db.select().from(d.playerIdentities).where(eq(d.playerIdentities.playerId, playerId));
  return rows.map((r) => ({
    id: r.id, provider: r.provider, display: r.displayName ?? null,
    username: (r.provider === "telegram" ? ((r.meta as Record<string, unknown>)?.telegramUsername as string | null) ?? null : null),
    maskedPhone: r.provider === "phone" ? maskPhone(r.providerKey) : null,
  }));
}

/** Which account a Telegram user id is linked to, or null. Payment-ownership checks. */
export async function playerIdForTelegramId(tgUserId: number): Promise<string | null> {
  const d = await db(); if (!d) return null;
  const rows = await d.db.select().from(d.playerIdentities)
    .where(and(eq(d.playerIdentities.provider, "telegram"), eq(d.playerIdentities.providerKey, String(tgUserId)))).limit(1);
  return rows[0]?.playerId ?? null;
}

export async function playerIdForPhone(phone: string): Promise<string | null> {
  const d = await db(); if (!d) return null;
  const rows = await d.db.select().from(d.playerIdentities)
    .where(and(eq(d.playerIdentities.provider, "phone"), eq(d.playerIdentities.providerKey, phone))).limit(1);
  return rows[0]?.playerId ?? null;
}

/** Unlink; returns remaining count so the UI can warn about the last method. */
export async function unlinkIdentity(playerId: string, identityId: string): Promise<{ ok: boolean; remaining: number }> {
  const d = await db(); if (!d) return { ok: false, remaining: 0 };
  const rows = await d.db.select().from(d.playerIdentities)
    .where(and(eq(d.playerIdentities.id, identityId), eq(d.playerIdentities.playerId, playerId))).limit(1);
  const row = rows[0];
  if (!row) return { ok: false, remaining: 0 };
  await d.pool.query("DELETE FROM player_identities WHERE id = $1", [row.id]);
  const left = await d.db.select().from(d.playerIdentities).where(eq(d.playerIdentities.playerId, playerId));
  return { ok: true, remaining: left.length };
}

// ---------------- OTP ----------------

const OTP_TTL_MS = 5 * 60 * 1000;

export async function createPhoneOtp(purpose: "phone_link" | "phone_recovery", phone: string, playerId: string | null): Promise<string | null> {
  const d = await db(); if (!d) return null;
  // Invalidate previous unconsumed OTPs for this phone+purpose.
  await d.pool.query(
    "UPDATE otp_challenges SET consumed_at = now() WHERE purpose = $1 AND phone = $2 AND consumed_at IS NULL",
    [purpose, phone],
  );
  // Security: Math.random is not CSPRNG — recovery codes gate full session tokens.
  const code = String(100000 + randomInt(900000));
  await d.pool.query(
    "INSERT INTO otp_challenges (id, player_id, purpose, phone, code_hash, expires_at) VALUES ($1, $2, $3, $4, $5, $6)",
    [`otp-${Date.now()}-${randomBytes(4).toString("hex")}`, playerId, purpose, phone, hashOf(phone, code), new Date(Date.now() + OTP_TTL_MS)],
  );
  return code;
}

export async function verifyPhoneOtp(purpose: "phone_link" | "phone_recovery", phone: string, code: string): Promise<boolean> {
  const d = await db(); if (!d) return false;
  const rows = await d.db.select().from(d.otpChallenges)
    .where(and(eq(d.otpChallenges.purpose, purpose), eq(d.otpChallenges.phone, phone), isNull(d.otpChallenges.consumedAt)))
    .orderBy(desc(d.otpChallenges.createdDate)).limit(1);
  const row = rows[0];
  if (!row) return false;
  if (row.expiresAt.getTime() < Date.now()) return false;
  if (row.attempts >= row.maxAttempts) {
    await d.pool.query("UPDATE otp_challenges SET consumed_at = now() WHERE id = $1", [row.id]);
    return false;
  }
  await d.pool.query("UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = $1", [row.id]);
  if (!safeEqual(row.codeHash, hashOf(phone, code))) return false;
  await d.db.update(d.otpChallenges).set({ consumedAt: new Date() }).where(eq(d.otpChallenges.id, row.id));
  return true;
}

// ---------------- SMS delivery ----------------
// Pluggable sender. Kavenegar is wired; more providers can be added without
// touching the account system (spec §10.15).
export async function sendOtpSms(phone: string, code: string): Promise<{ ok: boolean; reason?: string }> {
  const key = env.kavenegarApiKey;
  if (!key) {
    // Delivery not configured. The code is ONLY logged server-side (never in
    // API responses) so the operator can test the flow before adding a provider.
    logger.warn?.(`[otp] SMS provider not configured — code for ${phone}: ${code}`);
    return { ok: false, reason: "not_configured" };
  }
  try {
    const res = await fetch(
      `https://api.kavenegar.com/v1/${key}/sms/send.json`,
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ receptor: phone, message: `کد تأیید حکم آرنا: ${code}` }).toString(),
      },
    );
    return { ok: res.ok };
  } catch {
    return { ok: false, reason: "send_failed" };
  }
}
