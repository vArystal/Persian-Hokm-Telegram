import type { Response } from "express";
import { logger } from "./logger";

/**
 * REM-002: the error thrown by saveProfile / saveMatch when a write to
 * Postgres fails (or is refused by the test failure-injection switch).
 *
 * Callers must treat this as "the mutation was NOT durably written":
 * route contexts surface it as a 503 with a Persian message, background
 * contexts catch it and log a structured error (deliberate best-effort —
 * see docs/persistence-policy.md).
 */
export class PersistenceWriteError extends Error {
  override readonly name = "PersistenceWriteError";
  /** Which writer refused the write: "saveProfile" | "saveMatch". */
  readonly action: string;
  /** playerId (saveProfile) or tableId/matchId (saveMatch), if known. */
  readonly subjectId?: string;
  /** Postgres error code (e.g. ECONNREFUSED) or "INJECTED" for the test hook. */
  readonly code?: string;

  constructor(action: string, subjectId: string | undefined, code: string | undefined, cause?: unknown) {
    super(`${action} failed${subjectId ? ` for ${subjectId}` : ""}${code ? ` (code ${code})` : ""}`);
    this.action = action;
    this.subjectId = subjectId;
    this.code = code;
    if (cause !== undefined) (this as { cause?: unknown }).cause = cause;
  }
}

/**
 * Duck-typed check on the error NAME (not instanceof) — pnpm may load a
 * second copy of a module, which would break instanceof across copies.
 */
export const isPersistenceWriteError = (error: unknown): boolean =>
  Boolean(error) && typeof error === "object" && (error as { name?: string }).name === "PersistenceWriteError";

/** Persian message for persistence-failure responses — never leaks SQL, DSNs, or paths. */
export const PERSISTENCE_FAILURE_MESSAGE =
  "ذخیره‌ی تغییرات روی سرور الان ممکن نیست؛ لطفاً کمی بعد دوباره تلاش کن.";

/**
 * Shared catch-shape for route handlers that already wrap their body in
 * try/catch to convert business errors into 400s. A persistence failure is
 * NOT a client mistake: it re-surfaces as a 503 with a Persian message and
 * a structured log (playerId + action + code), so a swallowed write can
 * never masquerade as a 200/400 "business as usual".
 */
export function respondWithCaughtError(res: Response, error: unknown): void {
  if (isPersistenceWriteError(error)) {
    const writeError = error as PersistenceWriteError;
    // Structured log: who, which writer, which pg code — no tokens, no DSN.
    // The full cause was already logged by persistence.ts; this adds route context.
    logger.error(
      { playerId: writeError.subjectId, action: writeError.action, code: writeError.code },
      "Route mutation refused: persistence write failed",
    );
    res.status(503).json({ error: PERSISTENCE_FAILURE_MESSAGE });
    return;
  }
  res.status(400).json({ error: (error as Error).message });
}
