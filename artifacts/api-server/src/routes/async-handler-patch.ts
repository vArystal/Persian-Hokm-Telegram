import { Router } from "express";

/**
 * REM-002: Express 4 does NOT forward async-handler rejections to the error
 * middleware. Before this patch, a throw inside an `async (req, res)` route
 * handler became an unhandledRejection and the HTTP request hung until the
 * client gave up. Since saveProfile/saveMatch now re-throw persistence
 * failures (see lib/persistence.ts), route handlers MUST forward rejections
 * to next() so the central handler can answer with the Persian 503.
 *
 * This module patches Router.prototype's verb methods to wrap AsyncFunction
 * handlers in a rejection-forwarding shim. It must be imported BEFORE any
 * route module registers handlers (ES module imports run in order — see the
 * first line of routes/index.ts). Sync handlers (e.g. requireAuth) are left
 * untouched.
 */

type NextFn = (err?: unknown) => void;
type Handler = (req: unknown, res: unknown, next?: NextFn) => unknown;

const METHODS = ["get", "post", "put", "patch", "delete", "options", "head", "all"] as const;

const wrap = (handler: Handler) =>
  function (this: unknown, req: unknown, res: unknown, next: NextFn) {
    Promise.resolve(handler.call(this, req, res, next)).catch(next);
  };

for (const method of METHODS) {
  const original = Router.prototype[method] as (this: unknown, ...args: unknown[]) => unknown;
  (Router.prototype as unknown as Record<string, unknown>)[method] = function (...args: unknown[]) {
    const patched = args.map((arg) =>
      typeof arg === "function" && arg.constructor?.name === "AsyncFunction" ? wrap(arg as Handler) : arg,
    );
    return original.apply(this, patched);
  };
}
