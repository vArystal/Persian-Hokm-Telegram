import { randomUUID } from "node:crypto";
import { persistencePool } from "./persistence";

const MAX_TEXT = 500;
function cleanText(value: unknown): string {
  if (typeof value !== "string") throw new Error("invalid news text");
  const text = value.trim();
  if (!text || text.length > MAX_TEXT) throw new Error("invalid news text");
  return text;
}

export async function listNews(): Promise<Array<{ id: string; text: string; createdAt: string }>> {
  const pool = persistencePool();
  if (!pool) return [];
  const result = await pool.query("SELECT id, text, created_at AS \"createdAt\" FROM news_items WHERE active=1 ORDER BY created_at DESC");
  return result.rows as Array<{ id: string; text: string; createdAt: string }>;
}

export async function addNews(value: unknown) {
  const pool = persistencePool();
  if (!pool) throw new Error("database unavailable");
  const text = cleanText(value);
  const id = `news-${randomUUID()}`;
  await pool.query("INSERT INTO news_items (id,text) VALUES ($1,$2)", [id, text]);
  return { id, text };
}

export async function clearNews() {
  const pool = persistencePool();
  if (!pool) throw new Error("database unavailable");
  await pool.query("UPDATE news_items SET active=0, updated_at=now() WHERE active=1");
}

export async function setPriorityNews(value: unknown, expiresAt: Date) {
  const pool = persistencePool();
  if (!pool) throw new Error("database unavailable");
  const text = cleanText(value);
  if (!(expiresAt instanceof Date) || expiresAt.getTime() <= Date.now()) throw new Error("invalid expiry");
  const id = `priority-${randomUUID()}`;
  await pool.query("DELETE FROM priority_news");
  await pool.query("INSERT INTO priority_news (id,text,expires_at) VALUES ($1,$2,$3)", [id, text, expiresAt]);
  return { id, text, expiresAt: expiresAt.toISOString() };
}

export async function getPriorityNews() {
  const pool = persistencePool();
  if (!pool) return null;
  await pool.query("DELETE FROM priority_news WHERE expires_at <= now()");
  const result = await pool.query("SELECT id,text,expires_at AS \"expiresAt\" FROM priority_news ORDER BY created_at DESC LIMIT 1");
  return result.rows[0] ?? null;
}

export async function clearPriorityNews() {
  const pool = persistencePool();
  if (!pool) throw new Error("database unavailable");
  await pool.query("DELETE FROM priority_news");
}

export async function recordActivity(event: { category: string; action: string; playerId?: string; telegramId?: string; username?: string; ip?: string; payload?: unknown }) {
  const pool = persistencePool();
  if (!pool) return;
  await pool.query("INSERT INTO activity_events (id,category,action,player_id,telegram_id,username,ip,payload) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)", [
    `event-${randomUUID()}`, event.category, event.action, event.playerId ?? null, event.telegramId ?? null, event.username ?? null, event.ip ?? null, event.payload ?? null,
  ]);
}

export async function countRealPlayers() {
  const pool = persistencePool();
  if (!pool) return 0;
  const result = await pool.query("SELECT count(*)::int AS count FROM player_profiles WHERE is_bot=0 AND is_fake=0 AND last_seen IS NOT NULL AND last_seen >= now() - interval '30 days'");
  return result.rows[0]?.count ?? 0;
}

export async function listActivity(category?: string) {
  const pool = persistencePool();
  if (!pool) return [];
  const result = category
    ? await pool.query("SELECT * FROM activity_events WHERE category=$1 ORDER BY created_at DESC LIMIT 500", [category])
    : await pool.query("SELECT * FROM activity_events ORDER BY created_at DESC LIMIT 500");
  return result.rows;
}
