import app from "./app";
import { logger } from "./lib/logger";
import { startTelegramBot } from "./telegram/bot";
import { hydratePersistentState } from "./routes/hokm";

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
