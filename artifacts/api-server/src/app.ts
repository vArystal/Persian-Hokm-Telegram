import { env } from "./lib/env";
import { isPersistenceWriteError, PERSISTENCE_FAILURE_MESSAGE, PersistenceWriteError } from "./lib/persistence-error";
import express, { type Express, type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import router from "./routes";
import { logger } from "./lib/logger";
import { countError, countRequest } from "./lib/stats";
import { emitEvent } from "./lib/activity-events";

const app: Express = express();
// Behind Render's proxy, req.ip must be the real client IP, not the proxy.
app.set("trust proxy", 1);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
// --- CORS allow-list (REM-007 / SEC-001) ------------------------------------
// cors() with no options reflects any origin. Tokens live in localStorage
// (no cookies cross-origin), but an open policy on authenticated endpoints
// is not an intentional one. Exact-match allow-list:
//   • no Origin header (same-origin / non-browser client) → allowed
//   • TELEGRAM_WEB_APP_URL (the Mini App's home) → allowed
//   • every entry of ALLOWED_ORIGINS (comma-separated env) → allowed
//   • development (NODE_ENV !== "production") → localhost/127.0.0.1, any port
//   • anything else → no Access-Control-Allow-Origin header (browser blocks)
// Credentials remain disabled (the cors default) — unchanged from before.
const corsAllowList = new Set<string>([
  ...env.allowedOrigins,
  ...(env.telegramWebAppUrl ? [env.telegramWebAppUrl] : []),
]);
const DEV_LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (corsAllowList.has(origin)) return callback(null, true);
      if (!env.isProduction && DEV_LOCAL_ORIGIN.test(origin)) return callback(null, true);
      callback(null, false);
    },
  }),
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use((req, _res, next) => {
  countRequest();
  next();
});

app.use("/api", router);

// --- Global error handler (Phase 7 monitoring) -------------------------------
app.use((error: unknown, req: Request, res: Response, _next: NextFunction) => {
  countError();
  void emitEvent({ type: "error", action: `${req.method} ${req.path}`, ip: req.ip, payload: { status: 500 } });
  // REM-002: persistence failures are a distinct, retryable condition — a
  // failed profile/match write must answer 503 with a Persian message, never
  // a generic 500 and never internal SQL/DSN details. Duck-typed on the name
  // (module-copy-proof, same convention as the ZodError check below).
  if (isPersistenceWriteError(error)) {
    const writeError = error as PersistenceWriteError;
    logger.error(
      // REM-006 (SEC-002): req.path carries no query string — req.url would leak ?ticket=.
      { playerId: writeError.subjectId, action: writeError.action, code: writeError.code, method: req.method, path: req.path },
      "Mutation refused: persistence write failed",
    );
    if (res.headersSent) return;
    res.status(503).json({ error: PERSISTENCE_FAILURE_MESSAGE });
    return;
  }
  // Validation errors are client mistakes → 400, not 500.
  // Duck-type: pnpm may load a second zod copy, so instanceof can miss.
  const isZodError = Boolean(error) && typeof error === "object" && (error as { name?: string }).name === "ZodError";
  if (isZodError) {
    if (res.headersSent) return;
    res.status(400).json({ error: "درخواست نامعتبر است." });
    return;
  }
  // REM-006 (SEC-002): log the path only — the query string may hold the SSE ticket.
  logger.error({ err: error, method: req.method, path: req.path }, "Unhandled request error");
  if (res.headersSent) return;
  res.status(500).json({ error: "خطای غیرمنتظره در سرور؛ کمی بعد دوباره تلاش کن." });
});

// --- Optional SPA hosting ---------------------------------------------------
// When the hokm-arena frontend has been built (vite build → dist/public), the
// API server can host it directly, so one process serves the whole app.
const here = path.dirname(fileURLToPath(import.meta.url));
const spaCandidates = [
  path.resolve(here, "../../hokm-arena/dist/public"), // running from dist/
  path.resolve(here, "../../../hokm-arena/dist/public"), // running from src/ (tsx)
];
const spaDir = spaCandidates.find((candidate) => existsSync(candidate));

if (spaDir) {
  app.use(express.static(spaDir));
  // SPA fallback: unknown non-API paths render the client app.
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "GET" || req.path.startsWith("/api")) {
      next();
      return;
    }
    res.sendFile(path.join(spaDir, "index.html"));
  });
  logger.info({ spaDir }, "Serving hokm-arena frontend from the API server");
}

export default app;
