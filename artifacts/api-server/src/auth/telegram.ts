import { createHmac, createPublicKey, verify as ed25519Verify } from "node:crypto";
import { timingSafeEqual } from "node:crypto";
import { logger } from "../lib/logger";

export type TelegramWebAppUser = {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  language_code?: string;
};

export type ValidatedTelegramIdentity = {
  user: TelegramWebAppUser;
  authDate: number;
  startParam?: string;
};

/**
 * Telegram's official Ed25519 public keys for validating Mini App initData
 * signatures (documented third-party validation path — does not require the
 * bot token). From https://core.telegram.org/bots/webapps.
 */
const TELEGRAM_ED25519_PUBLIC_KEYS_HEX = {
  production: "e7bf03a2fa4602af4580703d88dda5bb59f32ed8b02a56c187fe7d34caed242d",
  test: "40055058a4ee38156a06562e52eece92a771bcd8346a8c4615cb7376eddf72ec",
} as const;

/** SPKI prefix that wraps a raw 32-byte Ed25519 public key into DER. */
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

function ed25519Keys(): { production: Buffer; test: Buffer } {
  return {
    production: Buffer.concat([
      ED25519_SPKI_PREFIX,
      Buffer.from(TELEGRAM_ED25519_PUBLIC_KEYS_HEX.production, "hex"),
    ]),
    test: Buffer.concat([
      ED25519_SPKI_PREFIX,
      Buffer.from(TELEGRAM_ED25519_PUBLIC_KEYS_HEX.test, "hex"),
    ]),
  };
}

/**
 * Validate the `signature` field the way Telegram documents for third
 * parties: Ed25519 over `<bot_id>:WebAppData\n` + sorted key=value pairs
 * (excluding hash and signature). This proves the data was issued by
 * Telegram for THIS bot without needing the bot token.
 */
function verifyTelegramEd25519Signature(
  sortedPairs: string[],
  botId: string,
  signature: string,
): boolean {
  const dcs = `${botId}:WebAppData\n${sortedPairs.join("\n")}`;
  let sig: Buffer;
  try {
    sig = Buffer.from(signature, "base64url");
  } catch {
    return false;
  }
  if (sig.length !== 64) return false;
  for (const der of Object.values(ed25519Keys())) {
    const key = createPublicKey({ key: der, format: "der", type: "spki" });
    try {
      if (ed25519Verify(null, Buffer.from(dcs, "utf8"), key, sig)) return true;
    } catch {
      // try the other key
    }
  }
  return false;
}

/**
 * Telegram's documented freshness window for initData: auth_date is refreshed
 * on every Mini App open, so anything older than 24 hours is treated as a
 * replayed payload and rejected. The HMAC/Ed25519 check stays the real
 * signature boundary; this bounds how long a signed payload can be reused.
 */
const INIT_DATA_MAX_AGE_SECONDS = 24 * 60 * 60; // 1 day — Telegram's documented window
// Finding #10: auth_date is a client-supplied claim covered by the
// signature, but nothing bounded its FUTURE direction — an auth_date far
// ahead made the 24h staleness window effectively never start. Allow only
// normal clock skew in the future direction.
const INIT_DATA_FUTURE_TOLERANCE_SECONDS = 5 * 60;

/**
 * Validate Telegram WebApp `initData` exactly as documented by Telegram:
 *
 *   secret_key      = HMAC_SHA256(key = bot_token, msg = "WebAppData")
 *   data_check_str  = sorted "<k>=<v>" pairs (excluding `hash`), joined by "\n"
 *   hash            = hex(HMAC_SHA256(key = secret_key, msg = data_check_str))
 *
 * Returns the parsed identity on success, or null when the signature does not
 * match, the data is malformed, or the data is too old.
 */
/**
 * Recent validation failures (in-memory ring, latest first) for diagnosing
 * real-device login issues. Records the reason and PARAM NAMES ONLY —
 * never initData values or hashes (they contain user data / secrets).
 */
export type TelegramValidationFailure = {
  at: string;
  reason: TelegramValidationResult["reason"];
  ageSeconds?: number;
  keys: string[];
};

const recentFailures: TelegramValidationFailure[] = [];
const MAX_RECENT_FAILURES = 50;

function recordFailure(
  reason: TelegramValidationResult["reason"],
  keys: string[],
  ageSeconds?: number,
): void {
  recentFailures.unshift({ at: new Date().toISOString(), reason, keys, ...(ageSeconds !== undefined ? { ageSeconds } : {}) });
  if (recentFailures.length > MAX_RECENT_FAILURES) recentFailures.length = MAX_RECENT_FAILURES;
}

export function recentTelegramValidationFailures(): TelegramValidationFailure[] {
  return [...recentFailures];
}

export type TelegramValidationResult = {
  identity: ValidatedTelegramIdentity | null;
  /** Why validation failed (null on success) — logged and returned to clients
   * so signature/token issues can be diagnosed from a real device. */
  reason:
    | null
    | "not_configured"
    | "malformed"
    | "missing_hash"
    | "hash_mismatch"
    | "bad_user"
    | "missing_auth_date"
    | "stale"
    | "future_dated";
};

export function validateTelegramInitDataDetailed(
  initData: string,
  botToken: string,
): TelegramValidationResult {
  if (!initData || !botToken) return { identity: null, reason: "not_configured" };

  let params: URLSearchParams;
  try {
    params = new URLSearchParams(initData);
  } catch {
    return { identity: null, reason: "malformed" };
  }

  const hash = params.get("hash");
  if (!hash) return { identity: null, reason: "missing_hash" };

  const pairs: string[] = [];
  for (const [key, value] of params.entries()) {
    if (key === "hash" || key === "signature") continue;
    pairs.push(`${key}=${value}`);
  }
  pairs.sort();
  const dataCheckString = pairs.join("\n");

  const secretKey = createHmac("sha256", botToken).update("WebAppData").digest();
  const expected = createHmac("sha256", secretKey)
    .update(dataCheckString)
    .digest("hex");

  const a = Buffer.from(hash, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    // Fallback: Telegram's documented third-party validation — the Ed25519
    // `signature` over `<bot_id>:WebAppData\n` + fields, checked against
    // Telegram's published public keys. Proves Telegram issued this data for
    // this bot even when the HMAC token generation is out of sync.
    const botId = botToken.split(":")[0] ?? "";
    const signature = params.get("signature");
    if (
      botId &&
      signature &&
      verifyTelegramEd25519Signature(pairs, botId, signature)
    ) {
      logger.warn(
        { keys: [...params.keys()] },
        "Telegram initData hash mismatch but Ed25519 signature verified — accepting",
      );
    } else {
      // Keys only — never log initData values (they contain user data).
      logger.warn({ reason: "hash_mismatch", keys: [...params.keys()] }, "Telegram initData rejected");
      recordFailure("hash_mismatch", [...params.keys()]);
      return { identity: null, reason: "hash_mismatch" };
    }
  }

  let user: TelegramWebAppUser;
  try {
    user = JSON.parse(params.get("user") ?? "null") as TelegramWebAppUser;
  } catch {
    return { identity: null, reason: "bad_user" };
  }
  if (!user || typeof user.id !== "number") return { identity: null, reason: "bad_user" };

  const authDate = Number(params.get("auth_date") ?? 0);
  const now = Math.floor(Date.now() / 1000);
  if (!authDate) return { identity: null, reason: "missing_auth_date" };
  if (authDate - now > INIT_DATA_FUTURE_TOLERANCE_SECONDS) {
    logger.warn({ reason: "future_dated", ageSeconds: authDate - now }, "Telegram initData rejected");
    recordFailure("future_dated", [...params.keys()], authDate - now);
    return { identity: null, reason: "future_dated" };
  }
  if (now - authDate > INIT_DATA_MAX_AGE_SECONDS) {
    logger.warn({ reason: "stale", ageSeconds: now - authDate }, "Telegram initData rejected");
    recordFailure("stale", [...params.keys()], now - authDate);
    return { identity: null, reason: "stale" };
  }

  return {
    identity: { user, authDate, startParam: params.get("start_param") ?? undefined },
    reason: null,
  };
}

/** Back-compat wrapper. */
export function validateTelegramInitData(
  initData: string,
  botToken: string,
): ValidatedTelegramIdentity | null {
  return validateTelegramInitDataDetailed(initData, botToken).identity;
}

/** Build a valid initData string and its hash — used by tests and local dev tools. */
export function buildTelegramInitData(
  botToken: string,
  user: TelegramWebAppUser,
  authDate = Math.floor(Date.now() / 1000),
): string {
  const params = new URLSearchParams();
  params.set("auth_date", String(authDate));
  params.set("query_id", "test-query");
  params.set("user", JSON.stringify(user));
  const pairs = [...params.entries()].map(([k, v]) => `${k}=${v}`).sort();
  const secretKey = createHmac("sha256", botToken).update("WebAppData").digest();
  const hash = createHmac("sha256", secretKey)
    .update(pairs.join("\n"))
    .digest("hex");
  params.set("hash", hash);
  return params.toString();
}
