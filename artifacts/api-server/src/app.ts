import express, { type Express, type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import router from "./routes";
import { logger } from "./lib/logger";
import { countError, countRequest } from "./lib/stats";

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
app.use(cors());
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
  // Validation errors are client mistakes → 400, not 500.
  // Duck-type: pnpm may load a second zod copy, so instanceof can miss.
  const isZodError = Boolean(error) && typeof error === "object" && (error as { name?: string }).name === "ZodError";
  if (isZodError) {
    if (res.headersSent) return;
    res.status(400).json({ error: "درخواست نامعتبر است." });
    return;
  }
  logger.error({ err: error, method: req.method, url: req.url }, "Unhandled request error");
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
