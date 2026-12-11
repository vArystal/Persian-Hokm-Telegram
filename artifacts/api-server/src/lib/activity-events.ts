import { randomUUID } from 'node:crypto';
import { persistencePool } from './persistence';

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
