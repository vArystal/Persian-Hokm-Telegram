import { logger } from "../lib/logger";
import { describeOpenRooms } from "../routes/hokm";
import { playerStore } from "../auth/players";
import { VIP_DURATION_DAYS, grantVip, unlockPassPremium } from "../lib/seasonpass";

type TelegramUser = {
  first_name?: string;
  username?: string;
};

type TelegramSuccessfulPayment = {
  currency: string;
  total_amount: number;
  invoice_payload: string;
};

type TelegramMessage = {
  chat: { id: number };
  text?: string;
  from?: TelegramUser;
  successful_payment?: TelegramSuccessfulPayment;
};

type TelegramCallbackQuery = {
  id: string;
  data?: string;
  message?: TelegramMessage;
};

type TelegramUpdate = {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
};

type TelegramApiResponse<T> = {
  ok: boolean;
  result: T;
  description?: string;
};

type InlineButton = {
  text: string;
  callback_data?: string;
  web_app?: { url: string };
};

type InlineKeyboard = {
  inline_keyboard: InlineButton[][];
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function startTelegramBot(options: {
  token: string;
  webAppUrl?: string;
}): () => void {
  const apiUrl = `https://api.telegram.org/bot${options.token}`;
  let nextOffset = 0;
  let stopped = false;

  const call = async <T>(
    method: string,
    body: Record<string, unknown> = {},
  ): Promise<T> => {
    const response = await fetch(`${apiUrl}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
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
  ) => {
    await call("sendMessage", {
      chat_id: chatId,
      text,
      reply_markup: replyMarkup,
      disable_web_page_preview: true,
    });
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

  // Phase 24: grant VIP / premium-track unlocks when Telegram confirms a
  // Stars payment (invoice payloads minted by the api-server).
  const handleSuccessfulPayment = async (message: TelegramMessage) => {
    const payment = message.successful_payment!;
    const payload = payment.invoice_payload ?? "";
    const [kind, arg, playerId] = payload.split(":");
    if (kind === "vip" && playerId) {
      const target = await playerStore.get(playerId);
      if (!target) {
        logger.warn({ payload }, "VIP payment for unknown player");
        return;
      }
      const days = Number(arg) || VIP_DURATION_DAYS;
      await grantVip(target, days);
      await playerStore.persist(target);
      logger.info({ playerId, days }, "VIP subscription granted via Stars");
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
      logger.info({ playerId, seasonId: season.id }, "Season-pass premium unlocked via Stars");
      await send(
        message.chat.id,
        `مسیر ویژه‌ی گذرنامه‌ی فصل باز شد. پاداش‌های مسیر ویژه را از میدان بگیر!`,
        mainKeyboard(),
      );
    }
  };

  const handleMessage = async (message: TelegramMessage) => {
    if (message.successful_payment) {
      await handleSuccessfulPayment(message);
      return;
    }
    if (!message.text) return;
    const command = message.text.trim().split(/\s+/, 1)[0].toLowerCase();
    const firstName = message.from?.first_name ?? "دوست حکم‌باز";

    if (command === "/start") {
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
      await send(
        message.chat.id,
        `پروفایل ${firstName}\n\nسطح ۲۷ · امتیاز ۱۴۸۲\n۱۲٬۴۵۰ سکه · ۸۶ جم\n\nبرای دیدن جزئیات، وارد میدان شو.`,
        mainKeyboard(),
      );
      return;
    }

    if (command === "/shop") {
      await send(
        message.chat.id,
        "بازارچه‌ی امروز آماده است: پشت‌کارت‌ها، میزهای ویژه و جلوه‌های کوت.",
        mainKeyboard(),
      );
      return;
    }

    await send(
      message.chat.id,
      "دستورهای قابل استفاده:\n/start شروع بازی\n/rooms اتاق‌های باز\n/profile پروفایل\n/shop بازارچه",
      mainKeyboard(),
    );
  };

  const handleCallback = async (query: TelegramCallbackQuery) => {
    if (!query.message || !query.data) return;
    await call("answerCallbackQuery", { callback_query_id: query.id });
    if (query.data === "rooms") {
      await send(query.message.chat.id, `اتاق‌های باز:\n\n${describeOpenRooms()}`, mainKeyboard());
      return;
    }
    if (query.data === "profile") {
      await send(
        query.message.chat.id,
        "سطح ۲۷ · بازی‌خوان\nامتیاز ۱۴۸۲ · بردها ۱۲۸\n\nبرای ورود به پروفایل کامل، دکمه‌ی ورود به میدان را بزن.",
        mainKeyboard(),
      );
      return;
    }
    if (query.data === "shop") {
      await send(
        query.message.chat.id,
        "بازارچه‌ی میدان آماده است. آیتم‌ها را با سکه و جم بگیر و روی میزت تجهیز کن.",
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
          allowed_updates: ["message", "callback_query"],
        });
        for (const update of updates) {
          nextOffset = update.update_id + 1;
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