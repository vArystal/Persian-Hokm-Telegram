import "./async-handler-patch";
import { Router, type IRouter } from "express";
import healthRouter from "./health";
import hokmRouter from "./hokm";
import accountRouter from "./account";
import { rateLimit } from "../middlewares/rate-limit";
import { extractToken } from "../middlewares/auth";
import { verifySessionToken } from "../auth/tokens";
import { requireMiniAppSecurity } from "../middlewares/auth";

const router: IRouter = Router();

// Phase 7: global per-player (or per-IP for anonymous) request budget.
// NOTE: this middleware runs BEFORE requireAuth, so req.player is never set
// here — resolve the player from the bearer token (or SSE access_token)
// directly, otherwise every player behind one proxy IP would share a bucket.
router.use(
  rateLimit({
    name: "global",
    key: (req) => {
      const payload = verifySessionToken(extractToken(req));
      return payload?.sub ?? req.ip ?? "anon";
    },
    message: "تعداد درخواست‌ها بیش از حد مجاز است؛ یک دقیقه صبر کن.",
  }),
);

router.use(healthRouter);
router.use(requireMiniAppSecurity);
router.use(hokmRouter);
router.use(accountRouter);

export default router;