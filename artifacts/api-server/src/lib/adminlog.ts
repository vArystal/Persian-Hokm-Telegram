import { env } from "./env";
/**
 * Administrative audit logging (2026-09-21 friends-room rewrite).
 *
 * Two channels, strictly separated:
 *  1. The `audit_logs` table is the authoritative audit history — every
 *     important room/match operation inserts a structured row (via the
 *     existing `audit()` helper in routes/hokm.ts, so admins can read it
 *     back through GET /admin/audit).
 *  2. The Telegram admin channel (ADMIN_LOG_CHANNEL_ID) is an async,
 *     fire-and-forget notification surface. Telegram delivery NEVER fails
 *     the room operation: notifications are queued in-memory and retried a
 *     bounded number of times before being dropped with a server log line.
 *
 * Security: never route passwords, OTP codes, session tokens, or raw
 * deep-link tokens through these messages. Room codes may be included for
 * operational visibility; tokens are never dumped.
 */
import { logger } from "./logger";

const LEVELS = ["ERROR", "WARNING", "INFO", "DEBUG"] as const;
export type AdminLogLevel = (typeof LEVELS)[number];

const configuredLevel = (): AdminLogLevel => {
  const raw = env.adminLogLevel;
  return (LEVELS as readonly string[]).includes(raw) ? (raw as AdminLogLevel) : "INFO";
};

export const adminLogChannelId = (): string | undefined => {
  const id = env.adminLogChannelId;
  return id ? id : undefined;
};

export const adminLogEnabled = (): boolean => {
  if (!env.adminLogEnabled) return false;
  return Boolean(adminLogChannelId() && env.telegramBotToken);
};

const shouldSend = (level: AdminLogLevel) =>
  adminLogEnabled() && LEVELS.indexOf(level) <= LEVELS.indexOf(configuredLevel());

/** Tehran operational timezone — never depend on the user's device time. */
const tehranStamp = (): { date: string; time: string } => {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}:${get("second")}` };
};

export const ADMIN_ICONS: Record<string, string> = {
  success: "🟢",
  info: "🔵",
  warning: "🟡",
  error: "🔴",
  security: "🟣",
};

export type AdminLogFields = {
  action: string;
  /** Telegram-friendly action title, e.g. "ROOM CREATED". */
  title: string;
  icon?: keyof typeof ADMIN_ICONS;
  level?: AdminLogLevel;
  userName?: string;
  userId?: string;
  roomName?: string;
  roomId?: string;
  gameId?: string;
  roomIdShort?: string;
  correlationId?: string;
  lines: Array<[string, string | number | undefined]>;
  footer?: string;
};

/** Compose the decorated Telegram admin message (spec §51 format). */
export function formatAdminLog(fields: AdminLogFields): string {
  const bar = "━━━━━━━━━━━━━━━━━━━━";
  const { date, time } = tehranStamp();
  const icon = ADMIN_ICONS[fields.icon ?? "info"];
  const body = fields.lines
    .filter(([, value]) => value !== undefined && value !== "")
    .map(([label, value]) => `${label}\n${value}`)
    .join("\n\n");
  return [
    bar,
    `${icon} ${fields.title}`,
    bar,
    fields.userName ? `👤 User\n${fields.userName}` : "",
    fields.userId ? `🆔 User ID\n${fields.userId}` : "",
    fields.roomName ? `🏠 Room\n${fields.roomName}` : "",
    fields.roomIdShort ? `🔑 Room ID\n${fields.roomIdShort}` : "",
    fields.gameId ? `🎮 Game ID\n${fields.gameId}` : "",
    body,
    `📅 Date\n${date}`,
    `🕒 Time\n${time}`,
    `📍 Timezone\nAsia/Tehran`,
    fields.correlationId ? `🧩 Correlation\n${fields.correlationId}` : "",
    bar,
  ].filter((chunk) => chunk !== "").join("\n\n");
}

type PendingNotification = { text: string; attempts: number };
const queue: PendingNotification[] = [];
let draining = false;

/** One message per event, paced so Telegram never rate-limits the channel. */
let lastSentAt = 0;
const pace = async () => {
  const gap = Math.max(0, env.adminLogMinIntervalMs);
  const wait = lastSentAt + gap - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastSentAt = Date.now();
};

/** Drain with bounded retries; never throws, never blocks the caller. */
const drain = async () => {
  if (draining) return;
  draining = true;
  try {
    while (queue.length > 0) {
      const entry = queue[0];
      await pace();
      try {
        const response = await fetch(
          `https://api.telegram.org/bot${env.telegramBotToken}/sendMessage`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              chat_id: adminLogChannelId(),
              text: entry.text,
              disable_web_page_preview: true,
            }),
          },
        );
        if (response.ok) {
          queue.shift();
          logger.info({ remaining: queue.length }, "Activity report delivered");
          continue;
        }
        // Only 4xx (except 429) is a permanent misconfiguration — drop, don't
        // loop. 5xx is transient Telegram trouble: treat it exactly like a
        // network error and retry below.
        if (response.status >= 400 && response.status < 500 && response.status !== 429) {
          logger.warn({ status: response.status }, "Admin Telegram log dropped (permanent error)");
          queue.shift();
          continue;
        }
      } catch {
        // network error — retried below
      }
      entry.attempts += 1;
      if (entry.attempts >= 5) {
        logger.warn({ attempts: entry.attempts }, "Admin Telegram log dropped after retries");
        queue.shift();
      } else {
        await new Promise((resolve) => setTimeout(resolve, 500 * entry.attempts));
      }
    }
  } finally {
    draining = false;
  }
};

/**
 * Queue a decorated admin notification for the Telegram audit channel.
 * Fire-and-forget: room operations must never fail because Telegram is
 * briefly unavailable (spec §57).
 */
export function adminNotify(fields: AdminLogFields): void {
  if (!shouldSend(fields.level ?? "INFO")) return;
  const max = Math.max(1, env.adminLogQueueMax);
  if (queue.length >= max) {
    // Keep the newest activity: drop the oldest so the report never lags hours
    // behind, and say how many were skipped on the next delivered message.
    queue.shift();
    dropped += 1;
  }
  const text = dropped > 0 ? `${formatAdminLog(fields)}\n\n⚠️ ${dropped} رویداد قدیمی‌تر به‌دلیل حجم، ارسال نشد.` : formatAdminLog(fields);
  if (dropped > 0) dropped = 0;
  queue.push({ text, attempts: 0 });
  void drain().catch((error) => logger.warn({ err: error }, "Admin log drain failed"));
}

/** Reports skipped because the queue was full (reported once, on the next send). */
let dropped = 0;
