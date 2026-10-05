import { env } from "./env";
import pino from "pino";

const isProduction = env.isProduction;

export const logger = pino({
  level: env.logLevel,
  redact: [
    "req.headers.authorization",
    "req.headers.cookie",
    "res.headers['set-cookie']",
    // REM-006 (SEC-002): SSE session tokens ride in ?access_token= — no log
    // line may ever carry a query string or a custom url field.
    "req.url",
    "req.originalUrl",
    "url",
  ],
  ...(isProduction
    ? {}
    : {
        transport: {
          target: "pino-pretty",
          options: { colorize: true },
        },
      }),
});
