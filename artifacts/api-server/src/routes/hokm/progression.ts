// OPT-1 (ARCH-004): progression routes, extracted verbatim from
// routes/hokm.ts — bodies byte-identical; the route-registry baseline
// (scripts/route-registry-test.mjs) asserts the mounted surface is unchanged.

import { playerStore } from "../../auth/players";
import { TOURNAMENT_ENTRY_COINS, currentSeason, currentTournamentSeason, joinTournament, recordTransaction, resolveTournamentSeason, settleEndedTournaments, settleSeasonPrizes, transactionsFor, weeklyTournament } from "../../lib/economy";
import { computeLadder, ladderRewardConfig, parseLadderPeriod } from "../../lib/ladder";
import { saveProfile } from "../../lib/persistence";
import { respondWithCaughtError } from "../../lib/persistence-error";
import { achievementsFor, claimMission, claimWeeklyMission, dailyMissions, matchHistoryPage, matchSummaryFor, HISTORY_PAGE_SIZE, MAX_HISTORY_OFFSET, weeklyMissions } from "../../lib/progression";
import { PASS_PREMIUM_STARS_PRICE, VIP_DURATION_DAYS, VIP_STARS_PRICE, claimPassTier, passStateFor, unlockPassPremium } from "../../lib/seasonpass";
import { AuthedRequest, requireAdmin, requireAuth } from "../../middlewares/auth";
import { rateLimit } from "../../middlewares/rate-limit";
import { ClaimDailyMissionParams, ClaimDailyMissionResponse, ClaimSeasonPassTierBody, ClaimSeasonPassTierResponse, ClaimWeeklyMissionParams, ClaimWeeklyMissionResponse, GetCurrentSeasonResponse, GetLadderRewardsResponse, GetSeasonPassResponse, GetWeeklyTournamentResponse, GrantSeasonPassPremiumParams, GrantSeasonPassPremiumResponse, JoinWeeklyTournamentResponse, ListDailyMissionsResponse, ListMyAchievementsResponse, ListMyMatchHistoryResponse, ListMyTransactionsResponse, ListRankingsResponse, ListWeeklyMissionsResponse, PurchaseSeasonPassPremiumResponse, SubscribeVipResponse } from "@workspace/api-zod";
import {
  activeSeasonId,
  createStarsInvoice,
  nameResolver,
  seasonSettlementInFlight,
  setActiveSeasonId,
  setSeasonSettlementInFlight,
} from "./shared";
import { type IRouter } from "express";

export function registerProgressionRoutes(router: IRouter) {

// --- Rankings --------------------------------------------------------------

router.get("/rankings", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const me = request.player!;
  const period = parseLadderPeriod((req.query.period as string | undefined) ?? "all");
  // REAL data only: period boards aggregate the existing match_records; the
  // all-time board is the existing profile ranking. Fixtures are gone.
  const board = await computeLadder(period);
  // OPT-3/API-001: the board stays the clean top 12; the caller's own row
  // travels separately in `me` instead of being appended as a synthetic
  // board entry (which blurred "top N" with "my row" and could show a
  // rank-1 ghost row on an empty ladder).
  const entries = board.slice(0, 12).map((entry, index) => ({
    rank: index + 1,
    player: entry.displayName,
    title: entry.levelTitle,
    rating: entry.rating,
    wins: entry.wins,
    trend: entry.trend,
    playerId: entry.playerId,
    periodWins: entry.periodWins,
    handsWon: entry.handsWon,
  }));
  const myIndex = board.findIndex((entry) => entry.playerId === me.id);
  let mine: (typeof entries)[number] | null = null;
  if (entries.length > 0) {
    if (myIndex >= 0) {
      // Ranked inside the (full) ladder: my real row, at my real rank —
      // whether or not that row is inside the top-12 board.
      const entry = board[myIndex];
      mine = {
        rank: myIndex + 1,
        player: entry.displayName,
        title: entry.levelTitle,
        rating: entry.rating,
        wins: entry.wins,
        trend: entry.trend,
        playerId: entry.playerId,
        periodWins: entry.periodWins,
        handsWon: entry.handsWon,
      };
    } else {
      // Unranked but the ladder exists: a synthetic profile row.
      mine = {
        rank: board.length + 1,
        player: me.displayName,
        title: me.levelTitle,
        rating: me.rating,
        wins: me.wins,
        trend: "",
        playerId: me.id,
        periodWins: 0,
        handsWon: 0,
      };
    }
  }
  res.json(ListRankingsResponse.parse({ board: entries, me: mine }));
});

// Top-5 weekly/monthly reward tiers (spec §3) — server-side config, never
// scattered through the frontend.
router.get("/rankings/rewards", requireAuth, async (_req, res) => {
  const { weekly, monthly } = ladderRewardConfig();
  res.json(GetLadderRewardsResponse.parse({ weekly, monthly }));
});

// --- Season Pass + VIP subscription (Phase 24) ---------------------------------

router.get("/season-pass", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  res.json(GetSeasonPassResponse.parse(await passStateFor(request.player!)));
});

router.post(
  "/season-pass/claim",
  requireAuth,
  rateLimit({ name: "pass.claim", message: "زیاد سریع پاداش نگیر؛ کمی صبر کن." }),
  async (req, res) => {
    const request = req as AuthedRequest;
    const body = ClaimSeasonPassTierBody.parse(req.body);
    const player = request.player!;
    try {
      const claimed = await claimPassTier(player, body.tier, body.track);
      const trackLabel = body.track === "free" ? "آزاد" : "ویژه";
      if (claimed.reward.coins) {
        await recordTransaction(player, "coins", claimed.reward.coins, `پاداش پله ${claimed.tier} گذرنامه‌ی فصل (${trackLabel})`);
      }
      if (claimed.reward.gems) {
        await recordTransaction(player, "gems", claimed.reward.gems, `پاداش پله ${claimed.tier} گذرنامه‌ی فصل (${trackLabel})`);
      }
      await playerStore.persist(player);
      res.json(
        ClaimSeasonPassTierResponse.parse({
          tier: claimed.tier,
          track: claimed.track,
          points: claimed.points,
          reward: claimed.reward,
          coins: player.coins,
          gems: player.gems,
          message: `پاداش پله ${claimed.tier} از مسیر ${trackLabel} گرفته شد.`,
        }),
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "خطا در گرفتن پاداش.";
      // Premium track without an unlock is a permission problem (403);
      // unknown tier / not enough points / duplicate claim are 400s.
      if (message.includes("مسیر ویژه")) {
        res.status(403).json({ error: message });
      } else {
        res.status(400).json({ error: message });
      }
    }
  },
);

router.post(
  "/vip/subscribe",
  requireAuth,
  rateLimit({ name: "pass.purchase", message: "کمی صبر کن و دوباره امتحان کن." }),
  async (req, res) => {
    const request = req as AuthedRequest;
    try {
      const invoiceLink = await createStarsInvoice({
        title: `اشتراک VIP میدان حکم (${VIP_DURATION_DAYS} روز)`,
        description: "پاداش دوبرابر چرخ شانس و آیتم‌های ویژه‌ی بازارچه",
        payload: `vip:${VIP_DURATION_DAYS}:${request.player!.id}`,
        amount: VIP_STARS_PRICE,
      });
      if (!invoiceLink) {
        res.status(400).json({ error: "خرید با ستاره فقط درون اپلیکیشن تلگرام فعال است." });
        return;
      }
      res.json(SubscribeVipResponse.parse({ invoiceLink, itemId: `vip-${VIP_DURATION_DAYS}` }));
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : "ارتباط با تلگرام برقرار نشد.",
      });
    }
  },
);

router.post(
  "/season-pass/premium/purchase",
  requireAuth,
  rateLimit({ name: "pass.purchase", message: "کمی صبر کن و دوباره امتحان کن." }),
  async (req, res) => {
    const request = req as AuthedRequest;
    try {
      const season = currentSeason();
      const invoiceLink = await createStarsInvoice({
        title: `گذرنامه‌ی ویژه‌ی ${season.title}`,
        description: "باز شدن مسیر ویژه‌ی گذرنامه‌ی فصل برای این هفته",
        payload: `sp:${season.id}:${request.player!.id}`,
        amount: PASS_PREMIUM_STARS_PRICE,
      });
      if (!invoiceLink) {
        res.status(400).json({ error: "خرید با ستاره فقط درون اپلیکیشن تلگرام فعال است." });
        return;
      }
      res.json(PurchaseSeasonPassPremiumResponse.parse({ invoiceLink, itemId: "pass-premium" }));
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : "ارتباط با تلگرام برقرار نشد.",
      });
    }
  },
);

router.post(
  "/admin/players/:playerId/pass-premium-grant",
  requireAuth,
  requireAdmin,
  async (req, res) => {
    const params = GrantSeasonPassPremiumParams.parse(req.params);
    const target = await playerStore.get(params.playerId);
    if (!target) {
      res.status(404).json({ error: "Player not found" });
      return;
    }
    const season = await unlockPassPremium(target);
    await playerStore.persist(target);
    res.json(
      GrantSeasonPassPremiumResponse.parse({ premiumUnlocked: true, seasonId: season.id }),
    );
  },
);

// --- Progression: history, achievements, missions ---------------------------

router.get("/matches/history", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  // OPT-2 / DB-005: pagination is additive — first page is byte-identical to
  // the old response, plus hasMore/offset/limit fields old clients ignore.
  // offset is bounded server-side to MAX_HISTORY_OFFSET.
  const requested = Math.trunc(Number(req.query.offset));
  const offset = Math.max(0, Math.min(Number.isFinite(requested) ? requested : 0, MAX_HISTORY_OFFSET));
  const page = await matchHistoryPage(request.player!.id, offset);
  const summary = await matchSummaryFor(request.player!.id);
  res.json(
    ListMyMatchHistoryResponse.parse({
      matches: page.entries,
      summary,
      hasMore: page.hasMore,
      offset: page.offset,
      limit: HISTORY_PAGE_SIZE,
    }),
  );
});

router.get("/profile/achievements", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  res.json(ListMyAchievementsResponse.parse(await achievementsFor(request.player!)));
});

router.get("/missions/daily", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const state = await dailyMissions(request.player!.id);
  res.json(
    ListDailyMissionsResponse.parse({
      date: state.date,
      missions: state.defs.map((def) => ({
        id: def.id,
        title: def.title,
        description: def.description,
        target: def.target,
        progress: state.progress[def.id] ?? 0,
        rewardCoins: def.rewardCoins,
        claimed: state.claimed.includes(def.id),
        done: (state.progress[def.id] ?? 0) >= def.target,
      })),
    }),
  );
});

router.post("/missions/daily/:missionId/claim", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const params = ClaimDailyMissionParams.parse(req.params);
  try {
    const entry = await claimMission(request.player!, params.missionId);
    res.json(ClaimDailyMissionResponse.parse(entry));
  } catch (error) {
    respondWithCaughtError(res, error);
  }
});

// --- Transactions ledger (Phase 6) -----------------------------------------
router.get("/profile/transactions", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const entries = await transactionsFor(request.player!.id);
  res.json(ListMyTransactionsResponse.parse(entries));
});

router.get("/seasons/current", requireAuth, async (req, res) => {
  const season = currentSeason();
  if (activeSeasonId !== season.id) {
    if (activeSeasonId) {
      const previous = resolveTournamentSeason(activeSeasonId);
      if (previous) {
        // Check-then-set raced under concurrency: two callers crossing a
        // season boundary together would settle the previous season twice.
        // If a settlement is already in-flight, await it instead of starting
        // a second one.
        if (!seasonSettlementInFlight) {
          const settle = (async () => {
            await settleSeasonPrizes(previous, (playerId) => playerStore.get(playerId));
          })();
          setSeasonSettlementInFlight(
            settle.finally(() => {
              if (seasonSettlementInFlight === settle) setSeasonSettlementInFlight(null);
            }),
          );
        }
        await seasonSettlementInFlight;
      }
    }
    setActiveSeasonId(season.id);
  }
  res.json(GetCurrentSeasonResponse.parse({
    id: season.id,
    title: season.title,
    startsAt: season.startsAt,
    endsAt: season.endsAt,
    accent: season.accent,
    eventTitle: season.eventTitle ?? undefined,
    eventMultiplier: season.eventMultiplier,
  }));
});

// --- Weekly missions (Phase 6) -----------------------------------------------
router.get("/missions/weekly", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const state = await weeklyMissions(request.player!.id);
  res.json(ListWeeklyMissionsResponse.parse({
    weekStart: state.week,
    missions: state.defs.map((def) => ({
      id: def.id,
      title: def.title,
      description: def.description,
      target: def.target,
      progress: state.progress[def.id] ?? 0,
      rewardCoins: def.rewardCoins,
      claimed: state.claimed.includes(def.id),
      done: (state.progress[def.id] ?? 0) >= def.target,
    })),
  }));
});

router.post("/missions/weekly/:missionId/claim", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const params = ClaimWeeklyMissionParams.parse(req.params);
  try {
    const mission = await claimWeeklyMission(request.player!, params.missionId);
    res.json(ClaimWeeklyMissionResponse.parse({
      id: mission.id,
      title: mission.title,
      description: mission.description,
      target: mission.target,
      progress: mission.progress,
      rewardCoins: mission.rewardCoins,
      claimed: mission.claimed,
      done: mission.done,
    }));
  } catch (error) {
    respondWithCaughtError(res, error);
  }
});

router.get("/tournaments/weekly", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  await settleEndedTournaments((id) => playerStore.get(id));
  const view = await weeklyTournament(request.player!.id, request.player!.displayName, currentTournamentSeason(), nameResolver);
  res.json(GetWeeklyTournamentResponse.parse(view));
});

router.post("/tournaments/weekly/join", requireAuth, rateLimit({ name: "tournament.join", message: "درخواست تورنمنت زیاد است؛ کمی صبر کن." }), async (req, res) => {
  const request = req as AuthedRequest;
  const player = request.player!;
  try {
    await settleEndedTournaments((id) => playerStore.get(id));
    const view = await joinTournament(player, currentTournamentSeason(), nameResolver);
    await saveProfile(player);
    await recordTransaction(player, "coins", -TOURNAMENT_ENTRY_COINS, "ورود به تورنمنت هفتگی");
    res.json(JoinWeeklyTournamentResponse.parse(view));
  } catch (error) {
    respondWithCaughtError(res, error);
  }
});
}
