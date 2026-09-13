import app from "./app";
import { logger } from "./lib/logger";
import { startTelegramBot } from "./telegram/bot";
import { hydratePersistentState } from "./routes/hokm";

// --- Boot diagnostics: these lines must appear in any log stream ---
console.error(
  `[boot] api-server starting — pid=${process.pid} node=${process.version} NODE_ENV=${process.env.NODE_ENV ?? "unset"}`,
);
console.error(
  `[boot] env check — PORT=${process.env.PORT ?? "MISSING"} DATABASE_URL=${process.env.DATABASE_URL ? "set" : "MISSING"} TELEGRAM_BOT_TOKEN=${process.env.TELEGRAM_BOT_TOKEN ? "set" : "MISSING"} SESSION_SECRET=${process.env.SESSION_SECRET ? "set" : "MISSING"}`,
);

process.on("unhandledRejection", (reason) => {
  console.error("[boot] UNHANDLED REJECTION:", reason);
  process.exit(1);
});
process.on("uncaughtException", (err) => {
  console.error("[boot] UNCAUGHT EXCEPTION:", err);
  process.exit(1);
});

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

await hydratePersistentState();

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");

  const token = process.env["TELEGRAM_BOT_TOKEN"];
  if (token && process.env["TELEGRAM_BOT_MODE"] !== "off") {
    startTelegramBot({
      token,
      webAppUrl: process.env["TELEGRAM_WEB_APP_URL"],
    });
  } else {
    logger.info(
      "Telegram bot disabled; set TELEGRAM_BOT_TOKEN to enable polling",
    );
  }
});
