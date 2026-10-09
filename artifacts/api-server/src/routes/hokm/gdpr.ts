// OPT-1 (ARCH-004): gdpr routes, extracted verbatim from
// routes/hokm.ts — bodies byte-identical; the route-registry baseline
// (scripts/route-registry-test.mjs) asserts the mounted surface is unchanged.

import { playerStore } from "../../auth/players";
import { GDPR_DELETE_FAILURE_MESSAGE, deletePlayerData, exportPlayerData, isGdprDeleteError } from "../../lib/gdpr";
import { logger } from "../../lib/logger";
import { persistencePool } from "../../lib/persistence";
import { AuthedRequest, requireAuth } from "../../middlewares/auth";
import { rateLimit } from "../../middlewares/rate-limit";
import { DeleteMyAccountResponse, ExportMyDataResponse } from "@workspace/api-zod";
import {
  audit,
} from "./shared";
import { type IRouter } from "express";

export function registerGdprRoutes(router: IRouter) {

// --- GDPR data-subject requests (Phase 25) ------------------------------------

router.get(
  "/profile/export",
  requireAuth,
  rateLimit({ name: "profile.export", message: "کمی صبر کن و دوباره تلاش کن." }),
  async (req, res) => {
    const request = req as AuthedRequest;
    const pool = persistencePool();
    if (!pool) {
      res.status(503).json({ error: "این سرویس نیازمند پایگاه داده است." });
      return;
    }
    const dump = await exportPlayerData(pool, request.player!.id);
    res.json(ExportMyDataResponse.parse(dump));
  },
);

router.delete(
  "/profile/delete",
  requireAuth,
  rateLimit({ name: "profile.delete", message: "کمی صبر کن و دوباره تلاش کن." }),
  async (req, res) => {
    const request = req as AuthedRequest;
    const pool = persistencePool();
    if (!pool) {
      res.status(503).json({ error: "این سرویس نیازمند پایگاه داده است." });
      return;
    }
    const playerId = request.player!.id;
    let report;
    try {
      report = await deletePlayerData(pool, playerId);
    } catch (error) {
      // REM-004 (DB-002): the deletion transaction was rolled back — the
      // account is fully intact. Never report success, never leak SQL.
      logger.error(
        { playerId, rolledBack: isGdprDeleteError(error), action: "gdpr.delete" },
        "Account deletion rolled back; account untouched",
      );
      res.status(500).json({ error: GDPR_DELETE_FAILURE_MESSAGE });
      return;
    }
    // evict the in-memory profile so the (stateless) token can never
    // authenticate again: playerStore.get -> findProfile -> null -> 401
    playerStore.forget(playerId);
    // keep exactly one audit row: the erasure record itself (written AFTER
    // the transaction committed, outside it, so it survives)
    await audit(playerId, "profile.delete", "player", playerId, { tables: Object.keys(report.deleted).length });
    res.json(DeleteMyAccountResponse.parse(report));
  },
);
}
