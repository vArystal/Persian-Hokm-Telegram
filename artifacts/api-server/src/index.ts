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

// Finding #8: the rate limiter, SSE tickets and room/match state are all
// in-process — per-process budgets would silently multiply under horizontal
// scaling, and sticky sessions do not exist here. The deployment contract is
// ONE process (see docs/deploy.md). Refuse to boot in production if a
// multi-process environment is detected; warn in development.
const processManagerHints = [
  typeof process.env.pm_id === "string" ? "pm_id (PM2)" : "",
  typeof process.env.NODE_APP_INSTANCE === "string" ? "NODE_APP_INSTANCE (PM2 cluster)" : "",
  Number(process.env.WEB_CONCURRENCY) > 1 ? "WEB_CONCURRENCY>1" : "",
].filter(Boolean);
if (processManagerHints.length > 0) {
  const detail = `multi-process environment detected: ${processManagerHints.join(", ")}`;
  if (env.nodeEnv === "production") {
    logger.fatal(
      { hints: processManagerHints },
      `Refusing to start: ${detail} — rate limits and live game state are per-process by design; the deployment must be a single instance`,
    );
    process.exit(1);
  }
  logger.warn(
    { hints: processManagerHints },
    `${detail} — per-process rate limits and in-memory game state will NOT be shared across processes`,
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
