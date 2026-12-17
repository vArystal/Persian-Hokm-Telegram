/**
 * Centralized environment access (fail-fast in production).
 *
 * Every runtime environment variable the API server reads is declared in the
 * zod schema below and validated ONCE at module load. Consumers import the
 * typed `env` object instead of touching process.env directly.
 *
 * Policy:
 * - Invalid values (e.g. a non-numeric PORT) fail the zod parse in any mode,
 *   with an error naming the offending key.
 * - production: missing required keys (DATABASE_URL, SESSION_SECRET) throw a
 *   plain error naming the key, aborting boot with a non-zero exit code.
 * - development: missing required keys log a console.warn and the typed
 *   fields stay undefined so callers keep their existing fallback behavior
 *   (in-memory persistence, derived/dev session secrets).
 *
 * This module deliberately depends on nothing but zod (and console) so it can
 * sit at the bottom of the import graph — lib/logger.ts imports it, not the
 * other way around. It never reads process.env outside the single parse call.
 */
import { z } from "zod";

const rawEnvSchema = z.object({
  NODE_ENV: z.string().optional(),
  PORT: z.coerce
    .number()
    .int()
    .positive("PORT must be a positive integer")
    .optional(),
  DATABASE_URL: z.string().optional(),
  SESSION_SECRET: z.string().optional(),

  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_BOT_MODE: z.string().optional(),
  TELEGRAM_WEB_APP_URL: z.string().optional(),
  ALLOWED_ORIGINS: z.string().optional(),
  TELEGRAM_BOT_USERNAME: z.string().optional(),
  OWNER_TG_ID: z.string().regex(/^\d+$/).optional(),
  CHANNEL_ID: z.string().regex(/^-?\d+$/).optional(),
  CHANNEL_INVITE_LINK: z.string().url().optional(),
  SECRET_CODE_HASH: z.string().startsWith("$argon2id$").optional(),

  ADMIN_IDS: z.string().optional(),
  ADMIN_LOG_CHANNEL_ID: z.string().optional(),
  ADMIN_LOG_ENABLED: z.string().optional(),
  ADMIN_LOG_LEVEL: z.string().optional(),

  RATE_LIMIT_PROFILE: z.string().optional(),
  RATE_LIMIT_GLOBAL_MAX: z.coerce.number().optional(),
  RATE_LIMIT_SSE_CONNECT_MAX: z.coerce.number().optional(),

  HANDS_TO_WIN: z.coerce.number().optional(),
  TURN_TIMEOUT_MS: z.coerce.number().optional(),
  HAND_BREAK_MS: z.coerce.number().optional(),
  BOT_MOVE_DELAY_MS: z.coerce.number().optional(),
  SMOKE_TURN_TIMEOUT_MS: z.coerce.number().optional(),

  BOT_FILL_WAIT_SECONDS: z.coerce.number().optional(),
  RECONNECT_GRACE_SECONDS: z.coerce.number().optional(),
  PRESENCE_TTL_MS: z.coerce.number().optional(),
  BOT_SWEEP_INTERVAL_MS: z.coerce.number().optional(),

  ALLOW_GUEST_AUTH: z.string().optional(),
  KAVENEGAR_API_KEY: z.string().optional(),
  LOG_LEVEL: z.string().optional(),

  ROOM_WAITING_EXPIRY_MS: z.coerce.number().optional(),
  ROOM_EMPTY_EXPIRY_MS: z.coerce.number().optional(),
  ROOM_FINISHED_CLOSE_MS: z.coerce.number().optional(),
  ROOM_HOST_GRACE_MS: z.coerce.number().optional(),
  ROOM_MAX_ACTIVE_PER_HOST: z.coerce.number().optional(),

  LADDER_WEEKLY_TOP5_COINS: z.string().optional(),
  LADDER_MONTHLY_TOP5_COINS: z.string().optional(),
  LADDER_MONTHLY_TOP5_GEMS: z.string().optional(),
});

type RawEnv = z.infer<typeof rawEnvSchema> & Record<string, unknown>;

const parsed = rawEnvSchema.safeParse(process.env);
if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
    .join("\n");
  throw new Error(
    `[env] Invalid environment variables:\n${details}\n` +
      "[env] Refusing to start. Fix the variables above and redeploy.",
  );
}
const raw: RawEnv = parsed.data as RawEnv;

const isProduction = raw.NODE_ENV === "production";

/** Typed getter helpers over the validated raw record. */
const STRING = (key: string): string | undefined => {
  const value = raw[key];
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

const NUMBER = (key: string, defaultValue: number): number => {
  const value = raw[key];
  const numeric = Number(value);
  return value !== undefined && Number.isFinite(numeric) ? numeric : defaultValue;
};

const BOOL = (key: string, defaultValue: boolean): boolean => {
  const value = raw[key];
  if (typeof value !== "string") return defaultValue;
  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  return defaultValue;
};

const LIST = (key: string): string[] =>
  typeof raw[key] === "string"
    ? (raw[key] as string)
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean)
    : [];

const REQUIRED = (key: string): string => {
  const value = STRING(key);
  if (value === undefined) {
    throw new Error(`[env] ${key} is required but was not provided.`);
  }
  return value;
};

export const env = {
  // getter helpers (typed access for any schema key)
  STRING,
  NUMBER,
  BOOL,
  LIST,
  REQUIRED,

  // typed fields
  nodeEnv: raw.NODE_ENV ?? "development",
  isProduction,
  /** 0 = PORT not provided (index.ts enforces it before listening). */
  port: NUMBER("PORT", 0),
  /** REM-002 test hook: refuse profile/match writes from boot (smoke toggles at runtime). */
  dbFailureInjection: BOOL("HOKM_FORCE_DB_FAILURE", false),
  databaseUrl: STRING("DATABASE_URL"),
  sessionSecret: STRING("SESSION_SECRET"),
  telegramBotToken: STRING("TELEGRAM_BOT_TOKEN"),
  telegramBotMode: STRING("TELEGRAM_BOT_MODE"),
  telegramWebAppUrl: STRING("TELEGRAM_WEB_APP_URL"),
  /** REM-007 (SEC-001): exact-match CORS allow-list, comma-separated. */
  allowedOrigins: LIST("ALLOWED_ORIGINS"),
  telegramBotUsername: STRING("TELEGRAM_BOT_USERNAME"),
  adminIds: LIST("ADMIN_IDS"),
  adminLogChannelId: STRING("ADMIN_LOG_CHANNEL_ID"),
  ownerTgId: STRING("OWNER_TG_ID"),
  channelId: STRING("CHANNEL_ID"),
  channelInviteLink: STRING("CHANNEL_INVITE_LINK"),
  secretCodeHash: STRING("SECRET_CODE_HASH"),
  /** ADMIN_LOG_ENABLED is only disabled by the exact string "false". */
  adminLogEnabled: (raw.ADMIN_LOG_ENABLED ?? "true").toLowerCase() !== "false",
  adminLogLevel: (STRING("ADMIN_LOG_LEVEL") ?? "INFO").toUpperCase(),
  /** Minimum gap between two report messages (Telegram floods at ~1/s per chat). */
  adminLogMinIntervalMs: NUMBER("ADMIN_LOG_MIN_INTERVAL_MS", 1100),
  /** Bounded queue: reports never grow memory without limit. */
  adminLogQueueMax: NUMBER("ADMIN_LOG_QUEUE_MAX", 300),
  rateLimitProfile: raw.RATE_LIMIT_PROFILE === "test" ? ("test" as const) : ("production" as const),
  /** 0 = not set; the global budget then keeps its profile default. */
  rateLimitGlobalMax: NUMBER("RATE_LIMIT_GLOBAL_MAX", 0),
  /** REM-006: >0 overrides the sse.connect budget (smoke sets 20 to prove the limiter fires). */
  rateLimitSseConnectMax: NUMBER("RATE_LIMIT_SSE_CONNECT_MAX", 0),
  handsToWin: NUMBER("HANDS_TO_WIN", 7),
  turnTimeoutMs: NUMBER("TURN_TIMEOUT_MS", 30_000),
  handBreakMs: NUMBER("HAND_BREAK_MS", 5_000),
  botMoveDelayMs: NUMBER("BOT_MOVE_DELAY_MS", 2_500),
  smokeTurnTimeoutMs: NUMBER("SMOKE_TURN_TIMEOUT_MS", 0),
  botFillWaitSeconds: NUMBER("BOT_FILL_WAIT_SECONDS", 30),
  reconnectGraceSeconds: NUMBER("RECONNECT_GRACE_SECONDS", 120),
  presenceTtlMs: NUMBER("PRESENCE_TTL_MS", 45_000),
  botSweepIntervalMs: NUMBER("BOT_SWEEP_INTERVAL_MS", 2_000),
  /** OPT-2 / DB-004: read-time cap on replay play_log entries (WARN once per
   * match, truncate to the LAST N — endgame matters more than the opening). */
  playLogCap: NUMBER("PLAY_LOG_CAP", 1_000),
  /** OPT-2 / DB-001: match_records older than this with no play_log are
   * swept as unreachable (history serves the top-200 window by played_at). */
  matchLogRetentionDays: NUMBER("MATCH_LOG_RETENTION_DAYS", 90),
  /** OPT-2: orphan DB sweeps run inside botMaintenanceTick, throttled to
   * once per this many ms (the tick itself is 2s game-state work). */
  orphanSweepIntervalMs: NUMBER("ORPHAN_SWEEP_INTERVAL_MS", 60 * 60_000),
  /** ALLOW_GUEST_AUTH is only disabled by the exact string "false". */
  allowGuestAuth: raw.ALLOW_GUEST_AUTH !== "false",
  kavenegarApiKey: STRING("KAVENEGAR_API_KEY"),
  logLevel: STRING("LOG_LEVEL") ?? "info",
  roomWaitingExpiryMs: NUMBER("ROOM_WAITING_EXPIRY_MS", 30 * 60_000),
  roomEmptyExpiryMs: NUMBER("ROOM_EMPTY_EXPIRY_MS", 5 * 60_000),
  roomFinishedCloseMs: NUMBER("ROOM_FINISHED_CLOSE_MS", 10 * 60_000),
  roomHostGraceMs: NUMBER("ROOM_HOST_GRACE_MS", 90_000),
  roomMaxActivePerHost: NUMBER("ROOM_MAX_ACTIVE_PER_HOST", 5),
  /** Raw comma lists — ladderRewardConfig() parses them with its defaults. */
  ladderWeeklyTop5Coins: STRING("LADDER_WEEKLY_TOP5_COINS"),
  ladderMonthlyTop5Coins: STRING("LADDER_MONTHLY_TOP5_COINS"),
  ladderMonthlyTop5Gems: STRING("LADDER_MONTHLY_TOP5_GEMS"),
};

// Fail fast: production MUST carry these keys. Thrown at module load so the
// process exits non-zero before serving a single request.
if (isProduction) {
  const missing: string[] = [];
  if (!env.databaseUrl) missing.push("DATABASE_URL");
  if (!env.sessionSecret || env.sessionSecret.length < 16) missing.push("SESSION_SECRET");
  for (const [key, value] of [["TELEGRAM_BOT_TOKEN", env.telegramBotToken], ["OWNER_TG_ID", env.ownerTgId], ["CHANNEL_ID", env.channelId], ["CHANNEL_INVITE_LINK", env.channelInviteLink], ["SECRET_CODE_HASH", env.secretCodeHash]] as const) {
    if (!value) missing.push(key);
  }
  if (missing.length > 0) {
    throw new Error(
      `[env] Missing required environment variables in production: ${missing.join(", ")}. ` +
        "Refusing to start; set them before deploying.",
    );
  }
} else {
  for (const key of ["DATABASE_URL", "SESSION_SECRET"]) {
    if (!raw[key]) console.warn(`[env] ${key} is not set — using a development fallback.`);
  }
}

export type Env = typeof env;
