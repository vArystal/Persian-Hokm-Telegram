import { env } from "../lib/env";
import { logger } from "../lib/logger";
import { describeOpenRooms, describeRoomByToken } from "../routes/hokm";
import { playerStore } from "../auth/players";
import { VIP_DURATION_DAYS, grantVip, unlockPassPremium } from "../lib/seasonpass";
import { grantProduct } from "../lib/shop";
import { setBounded } from "../lib/bounded-map";
import {
  findStarPayment,
  markStarPaymentGranted,
  markStarPaymentRefundFailed,
  recordStarPayment,
  refundStarsPayment,
  settleStarPaymentRefund,
} from "../lib/star-payments";
import {
  appendRequestMessage,
  findRequest,
  latestOpenRequestForPlayer,
  registerPurchaseChannel,
  transitionPurchaseRequest,
  type PurchaseState,
} from "../lib/purchases";
import { playerIdForTelegramId } from "../lib/account-identity";
import { adminNotify } from "../lib/adminlog";
import { addNews, clearNews, clearPriorityNews, getPriorityNews, listNews, recordActivity, setPriorityNews, countRealPlayers, listEventsSince } from "../lib/news";

type TelegramUser = {
  id?: number;
  first_name?: string;
  username?: string;
};

type TelegramSuccessfulPayment = {
  currency: string;
  total_amount: number;
  invoice_payload: string;
  telegram_payment_charge_id: string;
};

// Service message: Telegram sends it once the Stars charge has been refunded
// (via refundStarPayment from our admin route, or merchant support).
type TelegramRefundedPayment = {
  currency: string;
  total_amount: number;
  invoice_payload: string;
  telegram_payment_charge_id: string;
};

type TelegramMessage = {
  message_id: number;
  chat: { id: number };
  text?: string;
  from?: TelegramUser;
  reply_to_message?: TelegramMessage;
  successful_payment?: TelegramSuccessfulPayment;
  refunded_payment?: TelegramRefundedPayment;
};

type TelegramCallbackQuery = {
  id: string;
  data?: string;
  message?: TelegramMessage;
};

type TelegramPreCheckoutQuery = {
  id: string;
  from: TelegramUser;
  currency: string;
  total_amount: number;
  invoice_payload: string;
};

type TelegramUpdate = {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
  pre_checkout_query?: TelegramPreCheckoutQuery;
};

type TelegramApiResponse<T> = {
  ok: boolean;
  result: T;
  description?: string;
};

type InlineButton = {
  text: string;
  callback_data?: string;
  url?: string;
  web_app?: { url: string };
};

type InlineKeyboard = {
  inline_keyboard: InlineButton[][];
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Numeric Telegram ids from ADMIN_IDS — the admins we can DM directly. */
function adminChatIds(): number[] {
  return env.adminIds
    .filter((entry) => /^\d+$/.test(entry))
    .map((entry) => Number(entry));
}

export function startTelegramBot(options: {
  token: string;
  webAppUrl?: string;
}): () => void {
  const apiUrl = `https://api.telegram.org/bot${options.token}`;
  let nextOffset = 0;
  let stopped = false;
  /** Bot username from getMe — used to build room deep links (never hard-coded). */
  let botUsername: string | undefined;

  // Purchase-request conversation state (admin<->user channel, spec §10-§11):
  //  - sent admin messages map message_id -> request code (reply threading)
  //  - admin chats can hold a pending "reply to request X" target
  //  - user messages map message_id -> request code (user reply threading)
  // Finding #9: both threading maps are capped via setBounded — they used
  // to grow by one entry per notification for the process lifetime.
  const adminMessageRequests = new Map<number, string>();
  const userMessageRequests = new Map<number, string>();
  const adminReplyTarget = new Map<number, string>();

  const call = async <T>(
    method: string,
    body: Record<string, unknown> = {},
    options?: { timeoutMs?: number },
  ): Promise<T> => {
    const response = await fetch(`${apiUrl}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      // Only new payment-path calls opt in; the 25s getUpdates long poll
      // must never carry a client-side timeout.
      ...(options?.timeoutMs ? { signal: AbortSignal.timeout(options.timeoutMs) } : {}),
    });
    const payload = (await response.json()) as TelegramApiResponse<T>;
    if (!response.ok || !payload.ok) {
      throw new Error(payload.description ?? `Telegram API ${method} failed`);
    }
    return payload.result;
  };

  const send = async (
    chatId: number,
    text: string,
    replyMarkup?: InlineKeyboard,
  ): Promise<TelegramMessage | undefined> => {
    try {
      return await call<TelegramMessage>("sendMessage", {
        chat_id: chatId,
        text,
        reply_markup: replyMarkup,
        disable_web_page_preview: true,
      });
    } catch (error) {
      logger.warn({ err: error, chatId }, "Bot sendMessage failed");
      return undefined;
    }
  };

  const mainKeyboard = (): InlineKeyboard => ({
    inline_keyboard: [
      ...(options.webAppUrl
        ? [[{ text: "ورود به میدان", web_app: { url: options.webAppUrl } }]]
        : []),
      [
        { text: "اتاق‌های باز", callback_data: "rooms" },
        { text: "پروفایل من", callback_data: "profile" },
      ],
      [{ text: "بازارچه", callback_data: "shop" }],
    ],
  });

  // Real profile stats for the /profile command — resolved from the actual
  // player account behind this Telegram chat (fake placeholder stats removed).
  const profileText = async (chatId: number): Promise<string> => {
    const player = await playerStore.get(`tg-${chatId}`).catch(() => null);
    if (!player) {
      return "هنوز در میدان حکم ثبت‌نام نکرده‌ای! با دکمه‌ی «ورود به میدان» یک حساب بساز تا آمار واقعی‌ات را همین‌جا ببینی.";
    }
    return [
      `پروفایل ${player.displayName}`,
      "",
      `سطح ${player.level} · ${player.levelTitle}`,
      `امتیاز ریتینگ ${player.rating.toLocaleString("fa-IR")}`,
      `بردها ${player.wins.toLocaleString("fa-IR")} · کوت‌ها ${player.koots.toLocaleString("fa-IR")}`,
      `${player.coins.toLocaleString("fa-IR")} سکه · ${player.gems.toLocaleString("fa-IR")} الماس سرخ`,
      "",
      "برای جزئیات کامل، وارد میدان شو.",
    ].join("\n");
  };

  // Phase 24: grant VIP / premium-track / shop unlocks when Telegram confirms
  // a Stars payment (invoice payloads minted by the api-server). Shop
  // payloads share the single grantProduct path (cosmetics, coin/gem packs,
  // bundles) — previously shop: payments were never granted.
  /** Foreign-payload refund bookkeeping: mark refunded (no grant to revoke) + notify admins. */
  const settleForeignRefund = async (chargeId: string) => {
    const row = await findStarPayment(chargeId);
    if (!row) return;
    // No grant was ever made, so nothing is revoked — only the status moves.
    await settleStarPaymentRefund(row, "update");
  };

  const adminNotifyForeignPayment = (chargeId: string, kind: string, arg: string, error?: string) => {
    adminNotify({
      action: "stars.foreign_payer_refund",
      title: "FOREIGN-PAYER STARS PAYMENT",
      icon: "security",
      level: "WARNING",
      lines: [
        ["شناسه پرداخت", chargeId],
        ["نوع", kind],
        ["آیتم", arg],
        ["وضعیت", error ? `برگشت وجه ناموفق: ${error}` : "برگشت وجه انجام شد؛ هیچ پاداشی داده نشد"],
      ],
    });
  };

  const handleSuccessfulPayment = async (message: TelegramMessage) => {
    const payment = message.successful_payment!;
    const payload = payment.invoice_payload ?? "";
    const [kind, arg, playerId] = payload.split(":") as [string, string, string | undefined];
    if (!(kind === "vip" || kind === "sp" || kind === "shop") || !playerId) {
      logger.warn({ kind }, "Stars payment with unknown payload kind ignored");
      return;
    }
    // Idempotency ledger (2026-10-12): record the charge id BEFORE granting.
    // A replayed successful_payment finds the row and stops here — no double
    // grant, no second message. Without a reachable ledger we fail open
    // (grants still work; see lib/star-payments.ts for the trade-off).
    const isNew = await recordStarPayment({
      chargeId: payment.telegram_payment_charge_id,
      payerTelegramId: String(message.from?.id ?? "unknown"),
      targetPlayerId: playerId,
      payload,
      kind,
      itemId: arg || null,
    });
    if (!isNew) {
      logger.info({ chargeId: payment.telegram_payment_charge_id, kind }, "Duplicate Stars payment ignored");
      return;
    }
    const chargeId = payment.telegram_payment_charge_id;
    // Defense in depth: pre-checkout already rejects foreign payloads, but a
    // replayed/parallel update could still arrive — re-check before granting.
    // On mismatch we refund the payer and flag the ledger row; nothing is
    // granted and admins are notified.
    const payerTelegramId = String(message.from?.id ?? "unknown");
    const payerPlayerId = message.from?.id ? await resolvePayerPlayerId(message.from.id) : null;
    if (payerPlayerId !== playerId) {
      logger.warn({ chargeId, kind, itemId: arg }, "Stars payment rejected: payer does not own target account");
      const refund = await refundStarsPayment(payerTelegramId, chargeId);
      if (refund.ok) {
        await settleForeignRefund(chargeId);
      } else {
        await markStarPaymentRefundFailed(chargeId);
        adminNotifyForeignPayment(chargeId, kind, arg, refund.error);
      }
      if (message.from?.id) {
        await send(message.from.id, "این پرداخت متعلق به حساب دیگری بود؛ مبلغ به تلگرامِ تو برگشت داده شد.");
      }
      return;
    }
    try {
      await grantStarsPurchase(message, kind, arg, playerId, payload, chargeId);
    } catch (error) {
      // The ledger row stays 'pending': replays skip it (no double grant), and
      // admins can settle it manually through POST /admin/stars/refund.
      logger.error({ err: error, chargeId: payment.telegram_payment_charge_id, kind, itemId: arg }, "Stars grant failed after ledger insert");
      return;
    }
  };

  const grantStarsPurchase = async (
    message: TelegramMessage,
    kind: string,
    arg: string,
    playerId: string,
    payload: string,
    chargeId: string,
  ) => {
    if (kind === "vip" && playerId) {
      const target = await playerStore.get(playerId);
      if (!target) {
        logger.warn({ payload }, "VIP payment for unknown player");
        return;
      }
      const days = Number(arg) || VIP_DURATION_DAYS;
      await grantVip(target, days);
      await playerStore.persist(target);
      await markStarPaymentGranted(chargeId);
      logger.info({ chargeId, playerId, days }, "VIP subscription granted via Stars");
      await send(
        message.chat.id,
        `اشتراک VIP برای ${days} روز فعال شد! پاداش چرخ شانس حالا دوبرابر است.`,
        mainKeyboard(),
      );
    } else if (kind === "sp" && playerId) {
      const target = await playerStore.get(playerId);
      if (!target) {
        logger.warn({ payload }, "Season-pass payment for unknown player");
        return;
      }
      const season = await unlockPassPremium(target, arg || undefined);
      await playerStore.persist(target);
      // Record the granted season id so a later refund can revoke exactly it.
      await markStarPaymentGranted(chargeId, season.id);
      logger.info({ chargeId, playerId, seasonId: season.id }, "Season-pass premium unlocked via Stars");
      await send(
        message.chat.id,
        `مسیر ویژه‌ی گذرنامه‌ی فصل باز شد. پاداش‌های مسیر ویژه را از میدان بگیر!`,
        mainKeyboard(),
      );
    } else if (kind === "shop" && playerId) {
      const target = await playerStore.get(playerId);
      if (!target) {
        logger.warn({ payload }, "Shop payment for unknown player");
        return;
      }
      const result = await grantProduct(target, arg);
      await playerStore.persist(target);
      await markStarPaymentGranted(chargeId);
      logger.info({ chargeId, playerId, productId: arg, granted: result.granted }, "Shop product granted via Stars");
      await send(
        message.chat.id,
        result.granted
          ? `پرداختت دریافت شد! «${result.message}» به حساب و کلکسیون تو اضافه شد.`
          : `پرداختت دریافت شد؛ این آیتم از قبل در کلکسیون تو بود.`,
        mainKeyboard(),
      );
    }
  };

  // Telegram requires the bot to answer every pre-checkout query within 10
  // seconds; without it a Stars payment aborts and successful_payment never
  // fires. We validate the payload shape and answer ok/error accordingly.
  /**
   * Which account a paying Telegram user owns: the identity row is
   * authoritative (it is what /auth/telegram logs them into); accounts that
   * predate identity rows fall back to the auto-registered tg-<id> player.
   * Null = this Telegram user owns no account at all.
   */
  const resolvePayerPlayerId = async (tgUserId: number): Promise<string | null> => {
    const linked = await playerIdForTelegramId(tgUserId);
    if (linked) return linked;
    const legacy = await playerStore.get(`tg-${tgUserId}`).catch(() => null);
    return legacy ? legacy.id : null;
  };

  const handlePreCheckoutQuery = async (query: TelegramPreCheckoutQuery) => {
    const [kind, arg, playerId] = (query.invoice_payload ?? "").split(":") as [string, string, string | undefined];
    const valid = (kind === "vip" || kind === "sp" || kind === "shop") && Boolean(arg) && Boolean(playerId);
    if (!valid) {
      logger.warn({ kind }, "Rejected pre-checkout query with unknown payload");
      await call("answerPreCheckoutQuery", {
        pre_checkout_query_id: query.id,
        ok: false,
        error_message: "این پرداخت الان ممکن نیست؛ از داخل بازی دوباره تلاش کن.",
      });
      return;
    }
    // Ownership check (2026-10-12 payment hardening, review finding #5):
    // the payer's Telegram account must own the account the purchase is
    // credited to. A payload minted for someone else (forwarded link, stale
    // invoice from another device) is refused BEFORE Telegram takes the Stars.
    const payerPlayerId = query.from?.id ? await resolvePayerPlayerId(query.from.id) : null;
    if (payerPlayerId !== playerId) {
      logger.warn({ kind, itemId: arg }, "Rejected pre-checkout: payer does not own target account");
      await call("answerPreCheckoutQuery", {
        pre_checkout_query_id: query.id,
        ok: false,
        error_message: "این فاکتور متعلق به حساب دیگری است؛ برای خرید، از خود اپلیکیشن بازی و با حساب خودت اقدام کن.",
      });
      return;
    }
    await call("answerPreCheckoutQuery", { pre_checkout_query_id: query.id, ok: true });
  };

  // --- Purchase request channel (spec §10-§12) ----------------------------

  const notifyAdmins = async (text: string, requestCode?: string) => {
    for (const chatId of adminChatIds()) {
      const keyboard: InlineKeyboard | undefined = requestCode
        ? { inline_keyboard: [[{ text: "پاسخ به کاربر", callback_data: `preq:${requestCode}` }]] }
        : undefined;
      const sent = await send(chatId, text, keyboard);
      if (sent) setBounded(adminMessageRequests, sent.message_id, requestCode ?? "");
    }
  };

  const sendToUser = async (playerId: string, text: string, requestCode: string) => {
    if (!playerId.startsWith("tg-")) return; // guests follow state in the app
    const chatId = Number(playerId.slice(3));
    if (!Number.isFinite(chatId)) return;
    const sent = await send(chatId, text, mainKeyboard());
    if (sent) setBounded(userMessageRequests, sent.message_id, requestCode);
  };

  registerPurchaseChannel({ notifyAdmins, sendToUser });

  const ADMIN_STATE_WORDS: Array<[RegExp, PurchaseState]> = [
    [/^(approve|approved|تأیید)$/i, "approved"],
    [/^(contact|contacted|تماس)$/i, "contacted"],
    [/^(complete|completed|deliver|تحویل)$/i, "completed"],
    [/^(reject|rejected|رد)$/i, "rejected"],
    [/^(cancel|cancelled|لغو)$/i, "cancelled"],
  ];

  /** "#A1842 completed" style commands, or "<status> #A1842". */
  const parseAdminCommand = (text: string): { code: string; next: PurchaseState } | null => {
    const withCode = text.match(/#([A-HJ-NP-Z]\d{3,4})/);
    if (!withCode) return null;
    const code = withCode[1];
    const word = text.replace(/#[A-HJ-NP-Z]\d{3,4}/, "").trim();
    if (!word) return null;
    for (const [pattern, next] of ADMIN_STATE_WORDS) {
      if (pattern.test(word)) return { code, next };
    }
    return null;
  };

  const isFromAdmin = (message: TelegramMessage): boolean =>
    adminChatIds().includes(message.chat.id) ||
    (message.from?.id ? adminChatIds().includes(message.from.id) : false);

  const handleAdminMessage = async (message: TelegramMessage, text: string) => {
    const chatId = message.chat.id;
    const replied = message.reply_to_message;
    const repliedCode = replied ? adminMessageRequests.get(replied.message_id) : undefined;

    // (1) explicit state command "#A1842 completed"
    const command = parseAdminCommand(text);
    if (command) {
      const result = await transitionPurchaseRequest({ code: command.code, next: command.next });
      await send(chatId, result.ok ? `✅ ${result.message}` : `❌ ${result.message}`);
      return;
    }
    // (2) reply to a request notification: bare state word = transition,
    // anything else = message to the user, threaded to the request.
    if (repliedCode) {
      const bareState = ADMIN_STATE_WORDS.find(([pattern]) => pattern.test(text.trim()));
      if (bareState) {
        const result = await transitionPurchaseRequest({ code: repliedCode, next: bareState[1] });
        await send(chatId, result.ok ? `✅ ${result.message}` : `❌ ${result.message}`);
        return;
      }
    }
    if (repliedCode) {
      const request = await findRequest(repliedCode);
      if (!request) {
        await send(chatId, "این درخواست دیگر در دسترس نیست.");
        return;
      }
      if (request.status !== "pending" && request.status !== "contacted" && request.status !== "approved") {
        // auto-advance to contacted so the thread stays honest
        await transitionPurchaseRequest({ code: request.requestCode, next: "contacted" });
      }
      await appendRequestMessage(request.id, "admin", text);
      await sendToUser(request.playerId, `پاسخ مدیریت درباره‌ی درخواست #${request.requestCode}:\n\n${text}`, request.requestCode);
      await send(chatId, `✅ پاسخ برای کاربر #${repliedCode} ارسال شد و در همان پرونده ثبت شد.`);
      return;
    }
    // (3) inline "Reply to user" button target: next plain message goes to that request
    const target = adminReplyTarget.get(chatId);
    if (target) {
      adminReplyTarget.delete(chatId);
      const request = await findRequest(target);
      if (request) {
        if (request.status === "pending") {
          await transitionPurchaseRequest({ code: request.requestCode, next: "contacted" });
        }
        await appendRequestMessage(request.id, "admin", text);
        await sendToUser(request.playerId, `پاسخ مدیریت درباره‌ی درخواست #${request.requestCode}:\n\n${text}`, request.requestCode);
        await send(chatId, `✅ پاسخ برای کاربر #${target} ارسال شد و در همان پرونده ثبت شد.`);
      }
      return;
    }
    await send(
      chatId,
      "برای پاسخ به یک درخواست خرید، روی پیام درخواست Reply کن، دکمه‌ی «پاسخ به کاربر» را بزن، یا با #کددرخواست بنویس.\n\nدستورها:\n#A1842 contacted — پیگیری شد\n#A1842 approved — تأیید شد\n#A1842 completed — پرداخت ثبت و تحویل شد\n#A1842 rejected — رد شد\n#A1842 cancelled — لغو شد",
    );
  };

  const handleUserChat = async (message: TelegramMessage, text: string) => {
    const chatId = message.chat.id;
    const playerId = `tg-${chatId}`;
    const replied = message.reply_to_message;
    const repliedCode = replied ? userMessageRequests.get(replied.message_id) : undefined;
    const request = repliedCode
      ? await findRequest(repliedCode)
      : await latestOpenRequestForPlayer(playerId);
    if (request && ["pending", "contacted", "approved"].includes(request.status)) {
      await appendRequestMessage(request.id, "user", text);
      await notifyAdmins(`👤 ${request.displayName} (#${request.requestCode}):\n\n${text}`, request.requestCode);
      await send(chatId, `پیامت برای مدیریت درباره‌ی درخواست #${request.requestCode} ارسال شد؛ به همین گفت‌وگو پاسخ می‌گیرد.`);
      return;
    }
    await send(
      chatId,
      "سلام! من دستیار میدان حکمم.\n\n/start شروع بازی\n/rooms اتاق‌های باز\n/profile پروفایل من\n/shop بازارچه\n\nبرای پیگیری خریدها، از بخش «درخواست‌های خرید» داخل میدان وضعیت را ببین.",
      mainKeyboard(),
    );
  };

  // Refunds arrive as service MESSAGES (message.refunded_payment), so the
  // existing "message" subscription already delivers them — no new
  // allowed_updates entry is needed. Settlement is idempotent: if the admin
  // route already settled this charge, this handler no-ops.
  const handleRefundedPayment = async (message: TelegramMessage) => {
    const refunded = message.refunded_payment!;
    const row = await findStarPayment(refunded.telegram_payment_charge_id);
    if (!row) {
      logger.warn({ chargeId: refunded.telegram_payment_charge_id }, "Refund update for unknown Stars payment");
      return;
    }
    await settleStarPaymentRefund(row, "update");
  };

  const handleMessage = async (message: TelegramMessage) => {
    if (message.refunded_payment) {
      await handleRefundedPayment(message);
      return;
    }
    if (message.successful_payment) {
      await handleSuccessfulPayment(message);
      return;
    }
    if (!message.text) return;
    const text = message.text.trim();
    const chatId = message.chat.id;
    const command = text.split(/\s+/, 1)[0].toLowerCase();
    const firstName = message.from?.first_name ?? "دوست حکم‌باز";
    const owner = message.from?.id === Number(env.ownerTgId);
    const ownerOnly = async () => {
      if (!owner) { await send(message.chat.id, "این دستور در دسترس نیست."); return false; }
      return true;
    };
    const parseDuration = (raw: string): Date | null => {
      const match = /^(\d+)(m|h|d)$/.exec(raw);
      if (!match) return null;
      const amount = Number(match[1]);
      const unit = match[2];
      const ms = unit === "m" ? amount * 60_000 : unit === "h" ? amount * 3_600_000 : amount * 86_400_000;
      if (!Number.isSafeInteger(amount) || ms <= 0 || ms > 30 * 86_400_000) return null;
      return new Date(Date.now() + ms);
    };

    if (command === "/setnews" || command === "/clearnews" || command === "/listnews" || command === "/setprioritynews" || command === "/clearprioritynews" || command === "/report") {
      if (!(await ownerOnly())) return;
      try {
        if (command === "/setnews") {
          const item = await addNews(text.slice(command.length).trim());
          await recordActivity({ category: "admin", action: "set_news", telegramId: String(message.from?.id ?? ""), payload: item });
          await send(chatId, "خبر ثبت شد.");
        } else if (command === "/clearnews") {
          await clearNews(); await send(chatId, "خبرها پاک شدند.");
        } else if (command === "/listnews") {
          const items = await listNews(); await send(chatId, items.length ? items.map((x, i) => `${i + 1}. ${x.text}`).join("\n") : "خبری ثبت نشده است.");
        } else if (command === "/setprioritynews") {
          const args = text.slice(command.length).trim().split(/\s+/);
          const duration = args.pop() ?? ""; const value = args.join(" "); const expires = parseDuration(duration);
          if (!expires || !value) { await send(chatId, "فرمت: /setprioritynews متن 24h"); return; }
          await setPriorityNews(value, expires); await send(chatId, `خبر فوری تا ${expires.toISOString()} فعال است.`);
        } else if (command === "/clearprioritynews") {
          await clearPriorityNews(); await send(chatId, "خبر فوری پاک شد.");
        } else {
          const rawCategory = text.slice(command.length).trim();
          const category = rawCategory ? (rawCategory.startsWith("#") ? rawCategory.slice(1) : rawCategory) : undefined;
          const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
          const rows = await listEventsSince(since, category as any);
          const safe = (value: unknown) => String(value ?? "-").replace(/[\r\n]/g, " ").slice(0, 400);
          const lines = rows.map((r: any) => `#${safe(r.category)} ${safe(r.created_at)} | ${safe(r.action)} | ${safe(r.player_id)} | ${safe(r.telegram_id)} | ${safe(r.username)} | ${safe(r.ip)} | ${safe(JSON.stringify(r.payload ?? {}))}`);
          const summary = `Real players: ${await countRealPlayers()} / 10`;
          const chunks: string[] = []; for (let i = 0; i < lines.length; i += 20) chunks.push(lines.slice(i, i + 20).join("\n"));
          for (const chunk of chunks.length ? chunks : ["گزارشی در ۲۴ ساعت گذشته ثبت نشده است."]) await send(Number(env.channelId), `${summary}\n${chunk}`);
          await send(chatId, "گزارش ۲۴ ساعت گذشته به کانال ارسال شد.");
        }
      } catch {
        await send(chatId, "اجرای دستور ممکن نشد.");
      }
      return;
    }

    if (command === "/start") {
      const startArg = text.split(/\s+/)[1];
      if (startArg && startArg.startsWith("room_")) {
        const roomToken = startArg.slice("room_".length);
        const invite = describeRoomByToken(roomToken);
        if (invite && invite.open) {
          const keyboard: InlineKeyboard = botUsername
            ? { inline_keyboard: [[{ text: "ورود به میز", url: `https://t.me/${botUsername}?startapp=room_${roomToken}` }]] }
            : mainKeyboard();
          await send(
            message.chat.id,
            botUsername
              ? `به میز «${invite.name}» دعوت شده‌ای! دکمه‌ی زیر را بزن تا مستقیم وارد میز شوی.`
              : `به میز «${invite.name}» دعوت شده‌ای! وارد میدان شو و با کد میز ${invite.code} بپیوند.`,
            keyboard,
          );
          return;
        }
        await send(
          message.chat.id,
          "این دعوت دیگر معتبر نیست؛ ممکن است میز بسته، پُر یا شروع‌شده باشد. از صاحب میز دعوت تازه بگیر.",
          mainKeyboard(),
        );
        return;
      }
      await send(
        message.chat.id,
        `سلام ${firstName}؛ به میدان حکم خوش آمدی.\n\nیک میز سریع بساز، وارد اتاق‌های باز شو و برای شروع بازی دکمه‌ی زیر را بزن.`,
        mainKeyboard(),
      );
      return;
    }

    if (command === "/rooms") {
      await send(message.chat.id, `اتاق‌های باز میدان:\n\n${describeOpenRooms()}`, mainKeyboard());
      return;
    }

    if (command === "/profile") {
      await send(message.chat.id, await profileText(message.chat.id), mainKeyboard());
      return;
    }

    if (command === "/shop") {
      await send(
        message.chat.id,
        "بازارچه‌ی میدان آماده است: میزهای فرشی، مدل‌های کارت، بسته‌های سکه و الماس سرخ، و بسته‌های ویژه با تخفیف. همه را داخل میدان ببین.",
        mainKeyboard(),
      );
      return;
    }

    // Free text: admins get the purchase-request console, users get routed
    // into their open request thread (spec §10-§11).
    if (isFromAdmin(message)) {
      await handleAdminMessage(message, text);
      return;
    }
    await handleUserChat(message, text);
  };

  const handleCallback = async (query: TelegramCallbackQuery) => {
    if (!query.message || !query.data) return;
    await call("answerCallbackQuery", { callback_query_id: query.id });
    if (query.data === "rooms") {
      await send(query.message.chat.id, `اتاق‌های باز:\n\n${describeOpenRooms()}`, mainKeyboard());
      return;
    }
    if (query.data === "profile") {
      await send(query.message.chat.id, await profileText(query.message.chat.id), mainKeyboard());
      return;
    }
    if (query.data.startsWith("preq:")) {
      const code = query.data.slice("preq:".length);
      const request = await findRequest(code);
      if (!request) {
        await send(query.message.chat.id, "این درخواست دیگر در دسترس نیست.");
        return;
      }
      adminReplyTarget.set(query.message.chat.id, code);
      await send(
        query.message.chat.id,
        `پاسخ بعدی‌ات برای درخواست #${code} (${request.productName} — ${request.displayName}) ارسال می‌شود. فقط پیامت را بنویس.`,
      );
      return;
    }
    if (query.data === "shop") {
      await send(
        query.message.chat.id,
        "بازارچه‌ی میدان آماده است. آیتم‌ها را با سکه و الماس بگیر و روی میزت تجهیز کن.",
        mainKeyboard(),
      );
    }
  };

  const poll = async () => {
    try {
      await call("setMyCommands", {
        commands: [
          { command: "start", description: "شروع بازی" },
          { command: "rooms", description: "دیدن اتاق‌های باز" },
          { command: "profile", description: "دیدن پروفایل" },
          { command: "shop", description: "باز کردن بازارچه" },
        ],
      });
      const me = await call<{ username?: string }>("getMe");
      botUsername = me.username;
      logger.info(
        { username: me.username ?? "unknown" },
        "Telegram bot polling started",
      );
    } catch (error) {
      logger.warn({ err: error }, "Telegram bot setup failed");
    }

    while (!stopped) {
      try {
        const updates = await call<TelegramUpdate[]>("getUpdates", {
          offset: nextOffset,
          timeout: 25,
          allowed_updates: ["message", "callback_query", "pre_checkout_query"],
        });
        for (const update of updates) {
          nextOffset = update.update_id + 1;
          if (update.pre_checkout_query) await handlePreCheckoutQuery(update.pre_checkout_query);
          if (update.message) await handleMessage(update.message);
          if (update.callback_query) await handleCallback(update.callback_query);
        }
      } catch (error) {
        if (!stopped) {
          logger.warn({ err: error }, "Telegram polling retry");
          await sleep(5000);
        }
      }
    }
  };

  void poll();
  return () => {
    stopped = true;
  };
}
