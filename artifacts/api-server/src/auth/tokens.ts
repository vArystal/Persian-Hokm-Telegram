import { env } from "../lib/env";
import { createHmac, randomBytes, timingSafeEqual, createHash } from "node:crypto";
import { logger } from "../lib/logger";

export type SessionPayload = {
  /** player id */
  sub: string;
  /** issued at (epoch seconds) */
  iat: number;
  /** expires at (epoch seconds) */
  exp: number;
  /** unique session id */
  jti: string;
  /** true when the session came from a guest (non-Telegram) login */
  gst?: boolean;
  /** Player's sessionVersion at mint (#6). Tokens minted before this change
   *  carry no ver and are treated as 0, so pre-migration sessions survive
   *  until the first bump. */
  ver?: number;
};

export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

let cachedSecret: Buffer | null = null;

/**
 * Session signing secret. Prefer an explicit SESSION_SECRET; fall back to a
 * secret derived from the Telegram bot token; finally a random secret (warned
 * about, because sessions will not survive a restart). The bot-token and
 * random fallbacks are for NON-PRODUCTION only — in production a missing
 * SESSION_SECRET is fatal (fail-fast above).
 */
function sessionSecret(): Buffer {
  if (cachedSecret) return cachedSecret;
  const explicit = env.sessionSecret;
  if (explicit && explicit.length >= 16) {
    cachedSecret = createHash("sha256").update(explicit).digest();
    return cachedSecret;
  }
  // Prod fail-fast: never silently derive or randomize the session signing
  // secret in production — a degraded secret would either invalidate every
  // session (restart) or let forged tokens pass. Refuse to run instead.
  if (env.isProduction) {
    logger.error(
      "FATAL: SESSION_SECRET is not set (or shorter than 16 chars) while NODE_ENV=production. " +
      "Refusing to start; set a strong SESSION_SECRET before deploying.",
    );
    process.exit(1);
  }
  const botToken = env.telegramBotToken;
  if (botToken) {
    logger.warn("SESSION_SECRET not set; deriving session secret from TELEGRAM_BOT_TOKEN");
    cachedSecret = createHash("sha256").update(`hokm-session:${botToken}`).digest();
    return cachedSecret;
  }
  logger.warn(
    "SESSION_SECRET and TELEGRAM_BOT_TOKEN not set; using a random session secret. " +
      "All sessions will be invalidated on every server restart.",
  );
  cachedSecret = randomBytes(32);
  return cachedSecret;
}

const b64url = (input: Buffer | string) =>
  Buffer.from(input).toString("base64url");

function sign(data: string): string {
  return createHmac("sha256", sessionSecret()).update(data).digest("base64url");
}

/** Issue a signed session token for a player. */
export function createSessionToken(playerId: string, isGuest: boolean, sessionVersion = 0): {
  token: string;
  payload: SessionPayload;
} {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    sub: playerId,
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
    jti: randomBytes(12).toString("hex"),
    ...(isGuest ? { gst: true } : {}),
    ver: sessionVersion,
  };
  const encoded = b64url(JSON.stringify(payload));
  const token = `${encoded}.${sign(encoded)}`;
  return { token, payload };
}

/** Verify a session token signature and expiry. Returns null when invalid. */
export function verifySessionToken(token: string | undefined | null): SessionPayload | null {
  if (!token) return null;
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const encoded = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  let expected: string;
  try {
    expected = sign(encoded);
  } catch {
    return null;
  }
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  let payload: SessionPayload;
  try {
    payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SessionPayload;
  } catch {
    return null;
  }
  if (typeof payload.sub !== "string" || typeof payload.exp !== "number") return null;
  if (payload.exp < Math.floor(Date.now() / 1000)) return null;
  return payload;
}
