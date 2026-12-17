import { randomUUID } from 'node:crypto';
import { persistencePool } from './persistence';
import { adminNotify, adminLogEnabled, type AdminLogFields } from './adminlog';

export const EVENT_CATEGORIES = ['signup', 'login', 'game_action', 'purchase', 'error', 'admin'] as const;
export type EventCategory = typeof EVENT_CATEGORIES[number];

export async function emitEvent(event: {
  type: EventCategory;
  action: string;
  userId?: string;
  telegramId?: string;
  username?: string;
  ip?: string;
  payload?: unknown;
}): Promise<void> {
  const pool = persistencePool();
  if (!pool) return;
  await pool.query(
    'INSERT INTO activity_events (id,category,action,player_id,telegram_id,username,ip,payload) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
    [`event-${randomUUID()}`, event.type, event.action, event.userId ?? null, event.telegramId ?? null, event.username ?? null, event.ip ?? null, event.payload ?? null],
  );
  reportEvent(event);
}

/** Categories the report channel shows in Persian, with their icon/level. */
const REPORT_STYLE: Record<EventCategory, { label: string; icon: AdminLogFields["icon"]; level: AdminLogFields["level"] }> = {
  signup: { label: "ثبت‌نام بازیکن تازه", icon: "success", level: "INFO" },
  login: { label: "ورود بازیکن", icon: "info", level: "INFO" },
  game_action: { label: "فعالیت بازی", icon: "info", level: "INFO" },
  purchase: { label: "خرید / فروشگاه", icon: "success", level: "INFO" },
  error: { label: "خطای سرور", icon: "error", level: "ERROR" },
  admin: { label: "عملیات مدیریتی", icon: "security", level: "WARNING" },
};

/** Keys that must never leave the server, even inside a report line. */
const REDACTED = /token|code|password|secret|hash|initdata|authorization|ticket|signature/i;
const SAFE_PAYLOAD_KEYS = 6;

/** Payload summary for the report: primitives only, redacted and truncated. */
function summarizePayload(payload: unknown): string | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const parts: string[] = [];
  for (const [key, value] of Object.entries(payload as Record<string, unknown>)) {
    if (parts.length >= SAFE_PAYLOAD_KEYS) break;
    if (REDACTED.test(key)) continue;
    if (value === null || value === undefined) continue;
    if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") continue;
    const text = String(value).replace(/[\r\n]+/g, " ").slice(0, 80);
    if (text === "") continue;
    parts.push(`${key}: ${text}`);
  }
  return parts.length ? parts.join(" · ") : undefined;
}

/**
 * Mirror one activity event into the Telegram report channel — one message per
 * action, 24/7, in the order it happened. Queued and paced by adminlog, so a
 * slow or unavailable Telegram can never slow a request or a game action.
 */
/** Read-only polling that would drown the real actions out of the report. */
const POLLING = /^(GET \/tables\/[^ ]+\/state|SSE )/;

function reportEvent(event: Parameters<typeof emitEvent>[0]): void {
  try {
    if (!adminLogEnabled()) return;
    if (POLLING.test(event.action)) return;
    const style = REPORT_STYLE[event.type];
    adminNotify({
      action: event.type,
      title: `${style.label} · ${event.action}`.slice(0, 120),
      icon: style.icon,
      level: style.level,
      userName: event.username ?? undefined,
      userId: event.userId ?? event.telegramId ?? undefined,
      lines: [
        ["🗂 دسته", event.type],
        ["⚡ رویداد", event.action],
        ["🌐 IP", event.ip ?? undefined],
        ["📦 جزئیات", summarizePayload(event.payload)],
      ],
      footer: "Hokm Arena · گزارش زنده",
    });
  } catch {
    // a report must never break the action it reports
  }
}

export async function listEventsSince(since: Date, category?: EventCategory) {
  const pool = persistencePool();
  if (!pool) return [];
  const result = category
    ? await pool.query('SELECT * FROM activity_events WHERE created_at >= $1 AND category = $2 ORDER BY created_at ASC LIMIT 5000', [since, category])
    : await pool.query('SELECT * FROM activity_events WHERE created_at >= $1 ORDER BY created_at ASC LIMIT 5000', [since]);
  return result.rows;
}

export function formatEventLine(row: Record<string, unknown>): string {
  const safe = (value: unknown) => String(value ?? '-').replace(/[\r\n]/g, ' ').slice(0, 400);
  return `#${safe(row.category)} ${safe(row.created_at)} | ${safe(row.action)} | ${safe(row.player_id)} | ${safe(row.telegram_id)} | ${safe(row.username)} | ${safe(row.ip)} | ${safe(JSON.stringify(row.payload ?? {}))}`;
}

export function paginateReport(lines: string[], size = 20): string[] {
  const chunks: string[] = [];
  for (let i = 0; i < lines.length; i += size) chunks.push(lines.slice(i, i + size).join('\n'));
  return chunks.length ? chunks : ['گزارشی در ۲۴ ساعت گذشته ثبت نشده است.'];
}
