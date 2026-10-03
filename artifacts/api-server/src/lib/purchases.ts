/**
 * Manual / admin-assisted purchase requests (2026-09-21, spec §9-§12).
 *
 * Flow: the user picks "TON" or "تماس با مدیریت" in the payment sheet (or
 * Stars via manual agreement) -> a purchase_requests row is created (state
 * PENDING) -> admins are notified through the bot (admin DMs + the audit
 * channel). Admins reply via the bot; the reply is delivered to the user's
 * private chat and stays threaded to the request. Item is granted ONLY on
 * the admin's COMPLETED transition (after real payment confirmation) —
 * never on request creation.
 *
 * States: pending -> contacted -> approved -> completed | rejected | cancelled.
 * The Telegram side is a notification surface; purchase_requests /
 * purchase_request_messages tables are the authoritative history.
 */
import { randomInt } from "node:crypto";
import { playerStore, type Player } from "../auth/players";
import { adminNotify } from "./adminlog";
import { grantProduct } from "./shop";
import {
  findPurchaseRequestByCode,
  hasPurchaseRequestCompleted,
  listPurchaseRequestsAll,
  listPurchaseRequestsByPlayer,
  savePurchaseRequest,
  savePurchaseRequestMessage,
  listPurchaseRequestMessages,
  type PurchaseRequestSnapshot,
} from "./persistence";
import { logger } from "./logger";

export const PURCHASE_STATES = ["pending", "contacted", "approved", "completed", "rejected", "cancelled"] as const;
export type PurchaseState = (typeof PURCHASE_STATES)[number];

/** Allowed transitions (deterministic — spec §12). */
const TRANSITIONS: Record<PurchaseState, PurchaseState[]> = {
  pending: ["contacted", "approved", "completed", "rejected", "cancelled"],
  contacted: ["approved", "completed", "rejected", "cancelled"],
  approved: ["completed", "rejected", "cancelled"],
  completed: [],
  rejected: [],
  cancelled: [],
};

export function isPurchaseState(raw: string): raw is PurchaseState {
  return (PURCHASE_STATES as readonly string[]).includes(raw);
}

const PERSIAN_STATE: Record<PurchaseState, string> = {
  pending: "در انتظار بررسی",
  contacted: "در گفت‌وگو با مدیریت",
  approved: "تأیید شد — در انتظار پرداخت",
  completed: "تحویل شد",
  rejected: "رد شد",
  cancelled: "لغو شد",
};

export const persianPurchaseState = (state: string) => PERSIAN_STATE[state as PurchaseState] ?? state;

/** Human request code like A1842 (spec §9) — never the DB id. */
function newRequestCode(): string {
  const letter = "ABCDEFGHJKMNPQRSTUVWXYZ"[randomInt(23)];
  const digits = String(randomInt(1000, 10000));
  return `${letter}${digits}`;
}

// ---------------------------------------------------------------------------
// Bot channel hooks — registered by telegram/bot.ts at startup. Keeps this
// module free of Telegram plumbing while the bot stays the delivery surface.
// ---------------------------------------------------------------------------

export type PurchaseChannel = {
  /** Fan out an admin notification (DMs); returns sent message ids per admin. */
  notifyAdmins?: (text: string, replyButtonCode?: string) => Promise<void>;
  /** Deliver a message to the requesting user's private chat. */
  sendToUser?: (playerId: string, text: string, requestCode: string) => Promise<void>;
};

let channel: PurchaseChannel = {};
export function registerPurchaseChannel(next: PurchaseChannel): void {
  channel = next;
}

// ---------------------------------------------------------------------------
// Creation + listing
// ---------------------------------------------------------------------------

export async function createPurchaseRequest(params: {
  player: Player;
  productKey: string;
  productName: string;
  category: string;
  price: number;
  currency: string;
}): Promise<PurchaseRequestSnapshot> {
  const now = new Date().toISOString();
  let requestCode = newRequestCode();
  // Codes are human-friendly and 4-digit spaced; a rare collision is retried.
  for (let attempt = 0; attempt < 5 && (await findPurchaseRequestByCode(requestCode)); attempt += 1) {
    requestCode = newRequestCode();
  }
  const request: PurchaseRequestSnapshot = {
    id: `pr-${Date.now()}-${randomInt(1e6).toString(36)}`,
    requestCode,
    playerId: params.player.id,
    telegramId: params.player.id.startsWith("tg-") ? params.player.id.slice(3) : null,
    displayName: params.player.displayName,
    username: params.player.handle?.replace(/^@/, "") ?? "",
    productKey: params.productKey,
    productName: params.productName,
    category: params.category,
    price: params.price,
    currency: params.currency,
    status: "pending",
    note: "",
    createdAt: now,
    updatedAt: now,
  };
  await savePurchaseRequest(request);
  await savePurchaseRequestMessage({
    id: `pm-${Date.now()}-${randomInt(1e6).toString(36)}`,
    requestId: request.id,
    sender: "user",
    text: `درخواست خرید «${params.productName}» — پرداخت ${params.currency}`,
    createdAt: now,
  });

  // Admin notification (spec §9 format) — async, never blocks the request.
  adminNotify({
    action: "purchase.request_created",
    title: "PURCHASE REQUEST",
    icon: "info",
    userName: request.displayName,
    userId: request.playerId,
    lines: [
      ["📋 Request ID", `#${request.requestCode}`],
      ["🛍 Product", request.productName],
      ["🆔 Product ID", request.productKey],
      ["🗂 Category", request.category],
      ["💰 Price", request.price],
      ["💱 Currency", request.currency],
      ["📍 Status", PERSIAN_STATE.pending],
    ],
  });
  await channel.notifyAdmins?.(
    formatAdminRequestMessage(request),
    request.requestCode,
  ).catch((error) => logger.warn({ err: error }, "Purchase admin DM failed"));

  return request;
}

/** Full admin-facing message body (spec §9). */
function formatAdminRequestMessage(request: PurchaseRequestSnapshot): string {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  });
  const parts = fmt.formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return [
    "━━━━━━━━━━━━━━━━━━━━",
    "🛍 PURCHASE REQUEST",
    "━━━━━━━━━━━━━━━━━━━━",
    "",
    `👤 User\n${request.displayName}`,
    "",
    `🔗 Username\n${request.username ? `@${request.username}` : "—"}`,
    "",
    `🆔 Hokm User ID\n${request.playerId}`,
    "",
    `☎️ Telegram ID\n${request.telegramId ?? "—"}`,
    "",
    `🛍 Product\n${request.productName}`,
    "",
    `📑 Product ID\n${request.productKey}`,
    "",
    `🗂 Category\n${request.category}`,
    "",
    `💰 Price\n${request.price}`,
    "",
    `💱 Currency\n${request.currency}`,
    "",
    `📋 Request ID\n#${request.requestCode}`,
    "",
    `📅 Date\n${get("year")}-${get("month")}-${get("day")}`,
    "",
    `🕒 Time\n${get("hour")}:${get("minute")}:${get("second")}`,
    "",
    `📍 Timezone\nAsia/Tehran`,
    "",
    "━━━━━━━━━━━━━━━━━━━━",
    `برای پاسخ، روی این پیام Reply کن یا #${request.requestCode} را ذکر کن.`,
  ].join("\n");
}

export async function myPurchaseRequests(playerId: string): Promise<PurchaseRequestSnapshot[]> {
  return listPurchaseRequestsByPlayer(playerId);
}

export async function requestThread(requestId: string) {
  return listPurchaseRequestMessages(requestId);
}

/** Admin-facing list of recent purchase requests (all players, all states). */
export async function listPurchaseRequestsAdmin(limit = 200): Promise<PurchaseRequestSnapshot[]> {
  return listPurchaseRequestsAll(limit);
}

export async function findRequest(code: string): Promise<PurchaseRequestSnapshot | null> {
  return findPurchaseRequestByCode(code);
}

/** Resolve a user's most relevant open request (for bot reply threading). */
export async function latestOpenRequestForPlayer(playerId: string): Promise<PurchaseRequestSnapshot | null> {
  const all = await listPurchaseRequestsByPlayer(playerId);
  return all.find((request) => ["pending", "contacted", "approved"].includes(request.status)) ?? null;
}

// ---------------------------------------------------------------------------
// State machine + messaging
// ---------------------------------------------------------------------------

async function notifyUserOfState(request: PurchaseRequestSnapshot, extra?: string): Promise<void> {
  const lines = [
    `درخواست خرید #${request.requestCode}`,
    `محصول: ${request.productName}`,
    `وضعیت: ${persianPurchaseState(request.status)}`,
  ];
  if (extra) lines.push(extra);
  await channel.sendToUser?.(request.playerId, lines.join("\n"), request.requestCode)
    .catch((error) => logger.warn({ err: error }, "Purchase user DM failed"));
  await savePurchaseRequestMessage({
    id: `pm-${Date.now()}-${randomInt(1e6).toString(36)}`,
    requestId: request.id,
    sender: "admin",
    text: `وضعیت به «${persianPurchaseState(request.status)}» تغییر کرد${extra ? ` — ${extra}` : ""}`,
    createdAt: new Date().toISOString(),
  });
}

/**
 * Apply an admin state transition. COMPLETED grants the product (single
 * shared grant path) — the only place a manual purchase delivers goods.
 */
export async function transitionPurchaseRequest(params: {
  code: string;
  next: PurchaseState;
  note?: string;
}): Promise<{ ok: boolean; message: string; request?: PurchaseRequestSnapshot }> {
  const request = await findPurchaseRequestByCode(params.code);
  if (!request) return { ok: false, message: "درخواستی با این کد پیدا نشد." };
  // Idempotency guard: a request that has already been completed (committed
  // in the DB, or still marked completed in memory) never re-grants its
  // product. A retried admin action is a clean no-op, not a double delivery.
  if (
    params.next === "completed" &&
    (request.status === "completed" || (await hasPurchaseRequestCompleted(params.code)))
  ) {
    return { ok: true, message: "already completed", request };
  }
  if (!TRANSITIONS[request.status as PurchaseState].includes(params.next)) {
    return { ok: false, message: `از وضعیت «${persianPurchaseState(request.status)}» به «${persianPurchaseState(params.next)}» نمی‌توان رفت.` };
  }
  if (request.status === params.next) {
    return { ok: false, message: "این درخواست همین حالا در این وضعیت است." };
  }
  // Order of operations (economy correctness):
  //   (a) validate the transition - done above;
  //   (b) commit status = next to the DB FIRST - a crash between here and
  //       the grant leaves an auditable row, and the guard above turns any
  //       retry into "already completed" instead of a second grant;
  //   (c) only then grant the product;
  //   (d) if the grant fails, roll the status back to 'approved' so the
  //       admin can retry delivery - "completed" must never be visible
  //       without the product actually being delivered.
  request.status = params.next;
  request.note = params.note ?? request.note;
  request.updatedAt = new Date().toISOString();
  await savePurchaseRequest(request);
  if (params.next === "completed") {
    const player = await playerStore.get(request.playerId).catch(() => null);
    const grant = player
      ? await grantProduct(player, request.productKey)
      : { granted: false, message: "بازیکن پیدا نشد؛ کالید را تحویل نمی‌دهیم." };
    if (grant.granted && player) {
      await playerStore.persist(player);
    } else {
      request.status = "approved";
      request.updatedAt = new Date().toISOString();
      await savePurchaseRequest(request);
      return { ok: false, message: `تحویل ناموفق: ${grant.message}` };
    }
  }
  await notifyUserOfState(request, params.note);
  adminNotify({
    action: `purchase.request_${params.next}`,
    title: `PURCHASE REQUEST ${params.next.toUpperCase()}`,
    icon: params.next === "completed" ? "success" : params.next === "rejected" ? "error" : "info",
    userName: request.displayName,
    userId: request.playerId,
    lines: [
      ["📋 Request ID", `#${request.requestCode}`],
      ["🛍 Product", request.productName],
      ["📍 Status", persianPurchaseState(request.status)],
      ...(params.note ? [["📝 Note", params.note] as [string, string]] : []),
    ],
  });
  return { ok: true, message: `درخواست #${request.requestCode} → ${persianPurchaseState(request.status)}`, request };
}

/** User cancels their own open request (PENDING/CONTACTED only). */
export async function cancelOwnPurchaseRequest(playerId: string, requestCode: string): Promise<{ ok: boolean; message: string }> {
  const request = await findPurchaseRequestByCode(requestCode);
  if (!request || request.playerId !== playerId) {
    return { ok: false, message: "این درخواست برای تو نیست." };
  }
  if (!["pending", "contacted"].includes(request.status)) {
    return { ok: false, message: "این درخواست دیگر قابل لغو نیست." };
  }
  request.status = "cancelled";
  request.updatedAt = new Date().toISOString();
  await savePurchaseRequest(request);
  adminNotify({
    action: "purchase.request_cancelled",
    title: "PURCHASE REQUEST CANCELLED",
    icon: "warning",
    userName: request.displayName,
    userId: request.playerId,
    lines: [["📋 Request ID", `#${request.requestCode}`], ["🛍 Product", request.productName]],
  });
  return { ok: true, message: `درخواست #${request.requestCode} لغو شد.` };
}

/** Relay a chat message into the request thread (user or admin side). */
export async function appendRequestMessage(requestId: string, sender: "user" | "admin", text: string): Promise<void> {
  await savePurchaseRequestMessage({
    id: `pm-${Date.now()}-${randomInt(1e6).toString(36)}`,
    requestId,
    sender,
    text,
    createdAt: new Date().toISOString(),
  });
}
