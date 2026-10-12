/**
 * Telegram Stars payment ledger (2026-10-12 payment hardening).
 *
 * One row per confirmed Stars charge, keyed by Telegram's
 * telegram_payment_charge_id:
 *   - idempotency: a replayed successful_payment update finds the row and is
 *     refused before granting anything;
 *   - refunds: refunded_payment service messages and the admin refund route
 *     settle through the same idempotent path (atomic status transition),
 *     revoking entitlements where reversible (VIP days, season-pass premium)
 *     and flagging non-reversible grants (cosmetics, spent coins) for admins.
 *
 * Lifecycle: 'pending' (charge id recorded, grant in flight) -> 'granted'.
 * A crash between the two leaves 'pending': replays skip it (no double grant)
 * and admins can refund manually through POST /admin/stars/refund.
 * Refunds move granted/pending rows to 'refunded'; a failed refundStarPayment
 * attempt is recorded as 'refund_failed' (retryable).
 *
 * Security: never log full payment objects or payer personal data — the charge
 * id, kind and item id are the allowed log fields.
 */
import { env } from "./env";
import { logger } from "./logger";
import { adminNotify } from "./adminlog";
import { playerStore } from "../auth/players";
import { revokePassPremium } from "./seasonpass";

type DbModule = typeof import("@workspace/db");
let database: DbModule | null = null;
async function db(): Promise<DbModule | null> {
  if (!database) {
    try { database = await import("@workspace/db"); } catch { return null; }
  }
  return database;
}

export type StarPaymentStatus = "pending" | "granted" | "refunded" | "refund_failed";

export type StarPaymentRow = {
  chargeId: string;
  payerTelegramId: string;
  targetPlayerId: string;
  payload: string;
  kind: string;
  itemId: string | null;
  status: StarPaymentStatus;
  createdDate: Date;
  refundedAt: Date | null;
};

const ROW_SQL = `telegram_payment_charge_id AS "chargeId", payer_telegram_id AS "payerTelegramId",
  target_player_id AS "targetPlayerId", payload, kind, item_id AS "itemId",
  status, created_date AS "createdDate", refunded_at AS "refundedAt"`;

/**
 * Record a new charge id. Returns true when the charge was unseen (caller may
 * grant); false when it was already recorded (duplicate — do not grant or
 * message the user again).
 *
 * Fail-open: without a reachable ledger (in-memory dev mode, transient DB
 * error) the payment is treated as new — a missed dedupe window beats taking a
 * player's Stars and granting nothing.
 */
export async function recordStarPayment(entry: {
  chargeId: string;
  payerTelegramId: string;
  targetPlayerId: string;
  payload: string;
  kind: string;
  itemId: string | null;
}): Promise<boolean> {
  const d = await db();
  if (!d) {
    logger.warn({ kind: entry.kind, itemId: entry.itemId }, "star_payments ledger unavailable; dedupe skipped");
    return true;
  }
  try {
    // Raw SQL on purpose: drizzle insert overloads misbehave on freshly added
    // tables (same decision as account-identity.ts, spec §10).
    const result = await d.pool.query(
      `INSERT INTO star_payments (telegram_payment_charge_id, payer_telegram_id, target_player_id, payload, kind, item_id, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'pending')
       ON CONFLICT (telegram_payment_charge_id) DO NOTHING`,
      [entry.chargeId, entry.payerTelegramId, entry.targetPlayerId, entry.payload, entry.kind, entry.itemId],
    );
    return (result.rowCount ?? 0) > 0;
  } catch (error) {
    logger.warn({ err: error, chargeId: entry.chargeId, kind: entry.kind }, "star payment ledger insert failed");
    return true;
  }
}

/** Mark a pending charge as granted (optionally filling item_id, e.g. the resolved season id). */
export async function markStarPaymentGranted(chargeId: string, itemId?: string): Promise<void> {
  const d = await db();
  if (!d) return;
  try {
    await d.pool.query(
      `UPDATE star_payments SET status = 'granted', item_id = COALESCE($2, item_id)
       WHERE telegram_payment_charge_id = $1 AND status = 'pending'`,
      [chargeId, itemId ?? null],
    );
  } catch (error) {
    logger.warn({ err: error, chargeId }, "star payment granted-mark failed");
  }
}

/** Atomic pending/granted -> refunded transition. False = already refunded (idempotent). */
export async function markStarPaymentRefunded(chargeId: string): Promise<boolean> {
  const d = await db();
  if (!d) return true; // fail-open: let the caller proceed with revocation
  try {
    const result = await d.pool.query(
      `UPDATE star_payments SET status = 'refunded', refunded_at = now()
       WHERE telegram_payment_charge_id = $1 AND status <> 'refunded'`,
      [chargeId],
    );
    return (result.rowCount ?? 0) > 0;
  } catch (error) {
    logger.warn({ err: error, chargeId }, "star payment refunded-mark failed");
    return true;
  }
}

/** Record a failed refundStarPayment attempt (informational; retries stay allowed). */
export async function markStarPaymentRefundFailed(chargeId: string): Promise<void> {
  const d = await db();
  if (!d) return;
  try {
    await d.pool.query(
      `UPDATE star_payments SET status = 'refund_failed'
       WHERE telegram_payment_charge_id = $1 AND status <> 'refunded'`,
      [chargeId],
    );
  } catch (error) {
    logger.warn({ err: error, chargeId }, "star payment refund_failed-mark failed");
  }
}

export async function findStarPayment(chargeId: string): Promise<StarPaymentRow | null> {
  const d = await db();
  if (!d) return null;
  try {
    const result = await d.pool.query(
      `SELECT ${ROW_SQL} FROM star_payments WHERE telegram_payment_charge_id = $1`,
      [chargeId],
    );
    const row = result.rows[0] as StarPaymentRow | undefined;
    return row ?? null;
  } catch (error) {
    logger.warn({ err: error, chargeId }, "star payment lookup failed");
    return null;
  }
}

/** Call the Bot API refundStarPayment for a stored payer + charge. */
export async function refundStarsPayment(userTelegramId: string, chargeId: string): Promise<{ ok: boolean; error?: string }> {
  const botToken = env.telegramBotToken;
  if (!botToken) return { ok: false, error: "bot token not configured" };
  try {
    const response = await fetch(`https://api.telegram.org/bot${botToken}/refundStarPayment`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ user_id: Number(userTelegramId), telegram_payment_charge_id: chargeId }),
      signal: AbortSignal.timeout(5000),
    });
    const data = (await response.json()) as { ok: boolean; description?: string };
    if (!data.ok) return { ok: false, error: data.description ?? "refund failed" };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "network error" };
  }
}

/**
 * Revoke a granted purchase after a refund, where reversible.
 * - vip: subtract the granted days from a still-active vipUntil (a later
 *   renewal can overlap, so the subtraction is best-effort and clamped).
 * - sp: remove the season-pass premium unlock (DB row + warm cache).
 * - shop: NOT reversible here — cosmetics stay owned and coins may already be
 *   spent. We never silently remove items; admins handle these case by case.
 */
export async function revokeStarPaymentGrant(row: StarPaymentRow): Promise<{ reversible: boolean; revoked: boolean }> {
  if (row.kind === "vip") {
    const target = await playerStore.get(row.targetPlayerId).catch(() => null);
    if (!target) return { reversible: true, revoked: false };
    const days = Number(row.payload.split(":")[1]) || 0;
    const until = new Date(target.vipUntil ?? 0).getTime();
    if (days <= 0 || until <= Date.now()) return { reversible: true, revoked: false };
    target.vipUntil = new Date(Math.max(Date.now(), until - days * 86_400_000)).toISOString();
    await playerStore.persist(target);
    return { reversible: true, revoked: true };
  }
  if (row.kind === "sp") {
    if (!row.itemId) return { reversible: true, revoked: false };
    await revokePassPremium(row.targetPlayerId, row.itemId);
    return { reversible: true, revoked: true };
  }
  return { reversible: false, revoked: false };
}

/**
 * Idempotently settle a refund from either arrival path (refunded_payment
 * service message or the admin route). The atomic status transition decides
 * the winner, so double application (both paths firing for one refund)
 * revokes at most once.
 */
export async function settleStarPaymentRefund(row: StarPaymentRow, via: "update" | "admin"): Promise<void> {
  const marked = await markStarPaymentRefunded(row.chargeId);
  if (!marked) return; // already settled by a concurrent path
  const outcome = await revokeStarPaymentGrant(row);
  adminNotify({
    action: "stars.payment_refunded",
    title: "STARS REFUND",
    icon: outcome.reversible ? "info" : "warning",
    level: outcome.reversible ? "INFO" : "WARNING",
    lines: [
      ["شناسه پرداخت", row.chargeId],
      ["نوع", row.kind],
      ["آیتم", row.itemId ?? undefined],
      ["مسیر", via === "admin" ? "مسیر مدیریت" : "پیام تلگرام"],
      outcome.reversible
        ? ["وضعیت", outcome.revoked ? "پاداش برگشت داده شد" : "پاداش منقضی/غیرفعال بود"]
        : ["وضعیت", "غیرقابل برگشت خودکار — بررسی دستی لازم است"],
    ],
  });
  logger.info({ chargeId: row.chargeId, kind: row.kind, via }, "Stars payment refund settled");
}
