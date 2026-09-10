import { createHmac } from "node:crypto";
import { timingSafeEqual } from "node:crypto";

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

/** Max age of initData before it is rejected (48 hours). */
const INIT_DATA_MAX_AGE_SECONDS = 60 * 60 * 48;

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
export function validateTelegramInitData(
  initData: string,
  botToken: string,
): ValidatedTelegramIdentity | null {
  if (!initData || !botToken) return null;

  let params: URLSearchParams;
  try {
    params = new URLSearchParams(initData);
  } catch {
    return null;
  }

  const hash = params.get("hash");
  if (!hash) return null;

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
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  let user: TelegramWebAppUser;
  try {
    user = JSON.parse(params.get("user") ?? "null") as TelegramWebAppUser;
  } catch {
    return null;
  }
  if (!user || typeof user.id !== "number") return null;

  const authDate = Number(params.get("auth_date") ?? 0);
  const now = Math.floor(Date.now() / 1000);
  if (!authDate || now - authDate > INIT_DATA_MAX_AGE_SECONDS) return null;

  return {
    user,
    authDate,
    startParam: params.get("start_param") ?? undefined,
  };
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
