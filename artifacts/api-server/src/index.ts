import { env } from "./lib/env";
import app from "./app";
import { logger } from "./lib/logger";
import { startTelegramBot } from "./telegram/bot";
import { hydratePersistentState } from "./routes/hokm";

// --- Boot diagnostics: these lines must appear in any log stream ---
console.error(
  `[boot] api-server starting — pid=${process.pid} node=${process.version} NODE_ENV=${env.nodeEnv}`,
);
console.error(
  `[boot] env check — PORT=${env.port || "MISSING"} DATABASE_URL=${env.databaseUrl ? "set" : "MISSING"} TELEGRAM_BOT_TOKEN=${env.telegramBotToken ? "set" : "MISSING"} SESSION_SECRET=${env.sessionSecret ? "set" : "MISSING"}`,
);

process.on("unhandledRejection", (reason) => {
  console.error("[boot] UNHANDLED REJECTION:", reason);
  process.exit(1);
});
process.on("uncaughtException", (err) => {
  console.error("[boot] UNCAUGHT EXCEPTION:", err);
  process.exit(1);
});

// PORT value/shape is validated by lib/env.ts at load; only presence is
// enforced here so plain `migrate` runs do not require a listen port.
const port = env.port;

if (!port) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

await hydratePersistentState();

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");

  const token = env.telegramBotToken;
  if (token && env.telegramBotMode !== "off") {
    startTelegramBot({
      token,
      webAppUrl: env.telegramWebAppUrl,
    });
  } else {
    logger.info(
      "Telegram bot disabled; set TELEGRAM_BOT_TOKEN to enable polling",
    );
  }
});
