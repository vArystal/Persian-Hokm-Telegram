import {
  setActiveSeasonId,
  setSeasonSettlementInFlight,
  nextQuickMatchCounter,
  BOT_FILL_WAIT_SECONDS,
  BOT_NAMES,
  BOT_SWEEP_INTERVAL_MS,
  CHAT_MAX_LENGTH,
  CHAT_MAX_PER_WINDOW,
  CHAT_WINDOW_MS,
  DAILY_REWARD_COINS,
  DailyRewardState,
  EQUIP_SLOTS,
  PERSIAN_DIGITS,
  RECONNECT_GRACE_SECONDS,
  ROOM_CODE_ALPHABET,
  ROOM_EMPTY_EXPIRY_MS,
  ROOM_FINISHED_CLOSE_MS,
  ROOM_HOST_GRACE_MS,
  ROOM_MAX_ACTIVE_PER_HOST,
  ROOM_WAITING_EXPIRY_MS,
  Room,
  WAITING_STATUSES,
  abuseReportsStore,
  activeSeasonId,
  activityLog,
  addresseeOf,
  audit,
  auditTrail,
  botMaintenanceTick,
  botSweepTimer,
  botUsernameCache,
  broadcastMatch,
  broadcastQueue,
  chatRate,
  closeAndRemoveRoom,
  createStarsInvoice,
  dailyRewards,
  describeOpenRooms,
  describeRoomByToken,
  fillRoomWithBots,
  findReferrerByCode,
  formatDayNumber,
  getBotUsername,
  hydratePersistentState,
  initBotMaintenance,
  inventory,
  invitationView,
  lastLadderPayoutCheck,
  matchOfPlayer,
  nameResolver,
  openSession,
  ownedItems,
  partnerNameFor,
  partnerWinRate,
  partnershipView,
  persistRoom,
  profileResponse,
  purchaseInFlight,
  pushActivity,
  quickBotStartPending,
  quickMatchCounter,
  removeRoomById,
  rewardFor,
  roomAudit,
  roomBrowseable,
  roomCode,
  roomCodeUnambiguous,
  roomCreateInFlight,
  roomDeepLink,
  roomJoinToken,
  roomJoinable,
  roomNotExpired,
  roomSnapshot,
  rooms,
  seasonSettlementInFlight,
  seatPlayerInRoom,
  seedModerationState,
  settleHand,
  settleMatch,
  sseConnectLimiter,
  startRoomMatch,
  todayKey,
  tryQuickMatch,
  withinChatRate,
} from "./hokm/shared";
import { registerTablesRoutes } from "./hokm/tables";
import { registerRoomsRoutes } from "./hokm/rooms";
import { registerQuickMatchRoutes } from "./hokm/quick-match";
import { registerEconomyRoutes } from "./hokm/economy";
import { registerProgressionRoutes } from "./hokm/progression";
import { registerSocialRoutes } from "./hokm/social";
import { registerAdminRoutes } from "./hokm/admin";
import { registerGdprRoutes } from "./hokm/gdpr";

// Re-export: index.ts hydrates persisted state through this module.
export { hydratePersistentState } from "./hokm/shared";
// telegram/bot.ts imports these through this module.
export { describeOpenRooms, describeRoomByToken } from "./hokm/shared";

import { env } from "../lib/env";
import { festivalCalendar } from "../lib/iran-calendar";
import { Router, type IRouter, type Response } from "express";
import { randomBytes as cryptoRandomBytes } from "node:crypto";
import {
  deleteRoom,
  countReferralsByReferrer,
  findProfileByReferralCode,
  findReferralByInvitee,
  findRewardState,
  hydrateAllMatches,
  hydrateRooms,
  initPersistence,
  findProfile,
  listInventory,
  listPersistedProfiles,
  removeRoomMember,
  saveInventoryItem,
  saveMatch,
  saveRewardState,
  saveProfile,
  saveRoom,
  saveSession,
  touchSession,
  listReports,
  listAudit,
  findReport,
  saveReport,
  updateReport,
  recordAudit,
  type ReportSnapshot,
  type AuditSnapshot,
  persistencePool,
  listBotProfileIds,
  setDbFailureInjection,
  isDbFailureInjectionEnabled,
} from "../lib/persistence";
import { respondWithCaughtError, isPersistenceWriteError } from "../lib/persistence-error";
import { computeAdminAnalytics } from "../lib/analytics";
import {
  deletePlayerData,
  exportPlayerData,
  purgeBotProfiles,
  GDPR_DELETE_FAILURE_MESSAGE,
  isGdprDeleteError,
  setGdprDeleteFailureInjection,
  isGdprDeleteFailureInjection,
} from "../lib/gdpr";
import {
  acceptPartnership,
  activePartnershipFor,
  declinePartnership,
  dissolvePartnership,
  hydratePartnerships,
  invitePartnership,
  listPartnerships,
  partnerIdFor,
  pendingInvitationsFor,
  seatBatchForPartnerships,
  settlePartnershipsForMatch,
} from "../lib/partners";
import {
  AuthenticateGuestBody,
  AuthenticateTelegramBody,
  ClaimDailyRewardResponse,
  ReportAbuseBody,
  ReportAbuseResponse,
  ListAbuseReportsResponse,
  ResolveAbuseReportBody,
  ResolveAbuseReportResponse,
  CloseRoomAsAdminParams,
  BanPlayerParams,
  BanPlayerBody,
  UnbanPlayerBody,
  UnbanPlayerParams,
  GrantCurrencyParams,
  GrantCurrencyBody,
  GrantCurrencyResponse,
  ListAuditLogsResponse,
  GetHealthStatsResponse,
  CreateRoomBody,
  CreateRoomResponse,
  GetDailyRewardResponse,
  GetLobbySummaryResponse,
  GetReferralStateResponse,
  GetWheelStateResponse,
  GetMyProfileResponse,
  UpdateMyProfileBody,
  GetMySessionResponse,
  EquipItemBody,
  EquipItemResponse,
  VoteRoomBotFillBody,
  GetMyInventoryResponse,
  GetRoomParams,
  GetRoomResponse,
  GetTableStateParams,
  GetTableStateResponse,
  JoinRoomParams,
  JoinRoomResponse,
  ListRankingsResponse,
  GetLadderRewardsResponse,
  CreatePurchaseRequestBody,
  CreatePurchaseRequestResponse,
  ListMyPurchaseRequestsResponse,
  CancelMyPurchaseRequestResponse,
  ListAllPurchaseRequestsResponse,
  TransitionPurchaseRequestBody,
  TransitionPurchaseRequestResponse,
  ListRoomsResponse,
  PlayCardBody,
  PlayCardParams,
  PlayCardResponse,
  PurchaseShopItemBody,
  PurchaseShopItemParams,
  PurchaseShopItemResponse,
  GetShopCatalogResponse,
  GetQuickMatchStatusResponse,
  JoinQuickMatchResponse,
  LeaveQuickMatchResponse,
  ListLiveTablesResponse,
  SendTableChatBody,
  SendTableChatResponse,
  SetRoomReadyBody,
  SetRoomReadyParams,
  StartRoomParams,
  LeaveRoomParams,
  ChooseTrumpBody,
  ChooseTrumpParams,
  PlaceBidBody,
  AddFriendBody,
  AddFriendResponse,
  GetMyPartnershipResponse,
  InvitePartnerBody,
  InvitePartnerResponse,
  ListPartnerRankingsResponse,
  AcceptPartnerInvitationParams,
  AcceptPartnerInvitationResponse,
  DeclinePartnerInvitationParams,
  DeclinePartnerInvitationResponse,
  DissolvePartnershipResponse,
  ClaimDailyMissionParams,
  ClaimDailyMissionResponse,
  ListDailyMissionsResponse,
  ListMyAchievementsResponse,
  ListMyFriendsResponse,
  ListMyMatchHistoryResponse,
  ListMyNotificationsResponse,
  RemoveFriendParams,
  CreateClanBody,
  CreateClanResponse,
  GetClanParams,
  GetClanResponse,
  GetMatchReplayParams,
  GetMatchReplayResponse,
  GetWeeklyTournamentResponse,
  GetCurrentSeasonResponse,
  InviteFriendToRoomBody,
  InviteFriendToRoomParams,
  JoinClanParams,
  JoinClanResponse,
  JoinQuickMatchBody,
  JoinWeeklyTournamentResponse,
  LeaveClanParams,
  LeaveClanResponse,
  ListClansResponse,
  ListMyTransactionsResponse,
  ListWeeklyMissionsResponse,
  ClaimWeeklyMissionParams,
  ClaimWeeklyMissionResponse,
  PurchaseWithStarsBody,
  PurchaseWithStarsResponse,
  GetSeasonPassResponse,
  ClaimSeasonPassTierBody,
  ClaimSeasonPassTierResponse,
  PurchaseSeasonPassPremiumResponse,
  SubscribeVipResponse,
  GrantVipParams,
  GrantVipBody,
  GrantVipResponse,
  GrantSeasonPassPremiumParams,
  GrantSeasonPassPremiumResponse,
  RedeemReferralCodeBody,
  RedeemReferralCodeResponse,
  SpinWheelResponse,
  GetAdminAnalyticsResponse,
  ExportMyDataResponse,
  DeleteMyAccountResponse,
  JoinRoomByCodeBody,
  JoinRoomByCodeResponse,
  JoinRoomByTokenParams,
  JoinRoomByTokenResponse,
  GetRoomInviteParams,
  GetRoomInviteResponse,
  CloseRoomParams,
  CloseRoomResponse,
  TransferRoomHostParams,
  TransferRoomHostBody,
  TransferRoomHostResponse,
  KickRoomMemberParams,
  KickRoomMemberBody,
  KickRoomMemberResponse,
} from "@workspace/api-zod";
import { adminNotify } from "../lib/adminlog";
import { allProducts, findProduct, shopItems, grantProduct } from "../lib/shop";
import { computeLadder, ladderRewardConfig, parseLadderPeriod, settleLadderPayouts } from "../lib/ladder";
import {
  cancelOwnPurchaseRequest,
  createPurchaseRequest,
  isPurchaseState,
  listPurchaseRequestsAdmin,
  myPurchaseRequests,
  persianPurchaseState,
  transitionPurchaseRequest,
} from "../lib/purchases";
import {
  awardTournamentPoints,
  currentSeason,
  currentTournamentSeason,
  settleEndedTournaments,
  resolveTournamentSeason,
  joinTournament,
  redeemReferral,
  referralStateFor,
  REFERRAL_INVITEE_COINS,
  REFERRAL_MILESTONES,
  REFERRAL_REFERRER_COINS,
  spinWheel,
  wheelStateFor,
  TOURNAMENT_ENTRY_COINS,
  recordTransaction,
  settleSeasonPrizes,
  transactionsFor,
  weeklyTournament,
} from "../lib/economy";
import {
  PASS_POINTS_PER_HAND,
  PASS_POINTS_PER_LOSS,
  PASS_POINTS_PER_WIN,
  PASS_PREMIUM_STARS_PRICE,
  VIP_DURATION_DAYS,
  VIP_STARS_PRICE,
  awardPassPoints,
  claimPassTier,
  grantVip,
  isVipActive,
  passStateFor,
  unlockPassPremium,
} from "../lib/seasonpass";
import {
  clanIdFor,
  createClan,
  getClan,
  joinClan,
  leaveClan,
  addClanPoints,
  listClans,
} from "../lib/clans";
import {
  claimWeeklyMission,
  weeklyMissions,
} from "../lib/progression";
import { requireAuth, requireAdmin, requireSseTicket, type AuthedRequest } from "../middlewares/auth";
import { rateLimit, activeRateLimitProfile } from "../middlewares/rate-limit";
import { issueSseTicket } from "../lib/sse-tickets";
import { moderateText } from "../lib/moderation";
import { snapshot as statsSnapshot } from "../lib/stats";
import { isAdminPlayer, playerStore, referralCodeFor, type Player } from "../auth/players";
import { createSessionToken } from "../auth/tokens";
import { validateTelegramInitDataDetailed, recentTelegramValidationFailures } from "../auth/telegram";
import { ensureTelegramIdentity } from "../lib/account-identity";
import { InvalidNameError, validateGameName } from "../lib/moderation";
import {
  isShelemMode,
  placeBid,
  startShelemBidding,
} from "../game/shelem";
import {
  chooseTrump,
  createMatch,
  allMatches,
  getMatch,
  isSeated,
  liveMatchCount,
  PlayError,
  playCard,
  pushChat,
  putMatch,
  rematch,
  removeMatch,
  restoreMatch,
  viewFor,
  type MatchState,
  HANDS_TO_WIN,
} from "../game/matches";
import { eloDelta } from "../game/elo";
import {
  activeTimerCounts,
  armTurnTimer,
  cancelAllTimers,
  cancelTurnTimer,
  HAND_BREAK_MS,
  initTimers,
  scheduleNextHand,
  TURN_TIMEOUT_MS,
} from "../game/timers";
import {
  ACHIEVEMENTS,
  achievementStats,
  achievementsFor,
  addFriendFor,
  findMatchRecord,
  claimMission,
  dailyMissions,
  evaluateAchievements,
  friendIdsFor,
  matchHistoryFor,
  matchSummaryFor,
  markNotificationsRead,
  notificationsFor,
  notify,
  recordMatch,
  removeFriendFor,
  trackMission,
  tehranNow,
} from "../lib/progression";
import {
  hasFullBatch,
  clearMatchedRoom,
  isInQueue,
  joinQueue,
  leaveQueue,
  markMatched,
  queueCount,
  statusFor,
  takeBatch,
  takeBotOffer,
  restoreBotOffer,
} from "../game/quickmatch";
import { isOnline, markSeen, onlineCount, onPresenceChange } from "../presence";
import { BOT_MOVE_DELAY_MS, replaceSeatWithBot } from "../game/bot";
import {
  attachLobbyStream,
  attachQuickMatchStream,
  attachRoomStream,
  attachTableStream,
  broadcastLobby,
  broadcastQuickMatch,
  broadcastRoom,
  broadcastTable,
} from "../realtime";
import { logger } from "../lib/logger";
import { resolveQuickPhrase } from "../lib/quickphrases";
import { emitEvent } from "../lib/activity-events";
import { getPriorityNews, listNews, countRealPlayers, countGamesPlayed, listEventsSince } from "../lib/news";
import { matchesOwnerDisplayName, protectOwnerProfile } from "../lib/owner-protection";
import { checkChannelMembership, invalidateMembership } from "../lib/channel-membership";

const router: IRouter = Router();

// --- News and roadmap ------------------------------------------------------
router.get("/membership", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  if (request.player!.id.startsWith("guest-")) {
    res.json({ member: true, inviteLink: env.channelInviteLink });
    return;
  }
  const telegramId = request.player!.id.slice(3);
  res.json(await checkChannelMembership(telegramId));
});
router.post("/membership/confirm", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  if (request.player!.id.startsWith("guest-")) {
    res.json({ member: true, inviteLink: env.channelInviteLink });
    return;
  }
  const telegramId = request.player!.id.slice(3);
  invalidateMembership(telegramId);
  res.json(await checkChannelMembership(telegramId, true));
});

router.get("/news", requireAuth, async (_req, res) => {
  res.json({ items: await listNews(), priority: await getPriorityNews() });
});

router.get("/roadmap/progress", requireAuth, async (_req, res) => {
  res.json({
    realPlayers: await countRealPlayers(),
    target: 10,
    gamesPlayed: await countGamesPlayed(),
    gamesTarget: 5,
  });
});

router.get("/priority-news", requireAuth, async (_req, res) => {
  res.json({ priority: await getPriorityNews() });
});

router.get("/admin/report", requireAuth, requireAdmin, async (req, res) => {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const category = typeof req.query.category === "string" ? req.query.category : undefined;
  res.json({ realPlayers: await countRealPlayers(), events: await listEventsSince(since, category as any) });
});

// --- Authentication -------------------------------------------------------

router.post("/auth/telegram", async (req, res) => {
  const input = AuthenticateTelegramBody.parse(req.body);
  const botToken = env.telegramBotToken;
  if (!botToken) {
    res.status(401).json({ error: "Telegram login is not configured on this server" });
    return;
  }
  const result = validateTelegramInitDataDetailed(input.initData, botToken);
  const identity = result.identity;
  if (!identity) {
    res.status(401).json({ error: "Invalid Telegram identity", reason: result.reason });
    return;
  }
  const { player, isNew, suggestedName } = await playerStore.upsertTelegramUser(identity.user);
  await emitEvent({ type: isNew ? "signup" : "login", action: isNew ? "signup" : "login", userId: player.id, telegramId: String(identity.user.id), username: identity.user.username, ip: req.ip });
  await ensureTelegramIdentity(player.id, identity.user);
  pushActivity(`${player.displayName} وارد میدان شد`);
  await openSession(res, player, false, { nameGenerated: isNew, suggestedName });
});

router.post("/auth/guest", async (req, res) => {
  if (!env.allowGuestAuth) {
    res.status(403).json({ error: "Guest login is disabled on this server" });
    return;
  }
  const input = AuthenticateGuestBody.parse(req.body);
  let player;
  try {
    player = await playerStore.createGuest(input.displayName);
  } catch (error) {
    if (error instanceof InvalidNameError) {
      res.status(400).json({ error: error.validation.message, errorEn: error.validation.messageEn, reason: error.validation.reason });
      return;
    }
    throw error;
  }
  pushActivity(`${player.displayName} به‌عنوان مهمان وارد شد`);
  // Browser guests are most of the player base: report them like Telegram logins.
  await emitEvent({ type: "signup", action: "guest_signup", userId: player.id, username: player.handle, ip: req.ip });
  await openSession(res, player, true);
});

router.get("/auth/me", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  await touchSession(request.session!.jti);
  res.json(GetMySessionResponse.parse(await profileResponse(request.player!)));
});

router.post("/sse/ticket", requireAuth, sseConnectLimiter, async (req, res) => {
  const request = req as AuthedRequest;
  // #7: mint a single-use, one-minute ticket the client appends to its
  // EventSource URL. Nothing long-lived ever rides in the URL again.
  const { ticket, expiresInSec } = issueSseTicket(request.player!.id);
  if (!ticket) {
    res.status(429).json({ error: "اتصال‌های زنده زیاد شده؛ چند لحظه صبر کن و دوباره وصل شو." });
    return;
  }
  res.json({ ticket, expiresInSec });
});

router.post("/auth/logout", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  // #6: logout is account-level — bumping sessionVersion revokes this
  // player's tokens on every device, not just the one logging out.
  const player = request.player!;
  player.sessionVersion = (player.sessionVersion ?? 0) + 1;
  await playerStore.persist(player);
  res.json({ ok: true });
});

router.post("/auth/heartbeat", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  markSeen(request.player!.id);
  await touchSession(request.session!.jti);
  res.json({ connected: true, onlinePlayers: onlineCount() });
});

// --- Profile & lobby ------------------------------------------------------

router.get("/profile/me", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  res.json(GetMyProfileResponse.parse(await profileResponse(request.player!)));
});

// Phase 20: persist the UI language preference on the profile.
router.patch(
  "/profile/me",
  requireAuth,
  rateLimit({ name: "profile.update", message: "چند لحظه صبر کن و دوباره امتحان کن." }),
  async (req, res) => {
    const request = req as AuthedRequest;
    const body = UpdateMyProfileBody.parse(req.body);
    const player = request.player!;
    if (body.name !== undefined) {
      const validation = validateGameName(body.name);
      if (!validation.ok) {
        res.status(400).json({ error: validation.message, errorEn: validation.messageEn, reason: validation.reason });
        return;
      }
      const enteredName = body.name.trim().replace(/\s+/g, " ");
      if (await matchesOwnerDisplayName(enteredName)) {
        const telegramId = player.id.startsWith("tg-") ? player.id.slice(3) : "";
        const linked = await protectOwnerProfile(player.id, telegramId);
        if (linked) {
          player.displayName = "صاحب میدان";
        } else {
          // Never reveal whether the protected owner code matched.
          player.displayName = enteredName;
        }
      } else {
        player.displayName = enteredName;
      }
    }
    if (body.locale !== undefined) {
      player.locale = body.locale;
    }
    await saveProfile(player);
    res.json(GetMyProfileResponse.parse(await profileResponse(player)));
  },
);

router.get("/lobby/summary", requireAuth, (_req, res) => {
  const openRooms = rooms.filter((room) => room.status === "در انتظار").length;
  res.json(
    GetLobbySummaryResponse.parse({
      // BUG-LOBBY: the old Math.max(onlineCount(), Σ room.members) inflated
      // the number with bots and with members who joined days ago and left —
      // presence is the honest signal (real players seen in the last
      // PRESENCE_TTL_MS or holding an SSE connection; bot seats never enter
      // presence and are skipped in onlineCount regardless).
      onlinePlayers: onlineCount(),
      liveTables: liveMatchCount(),
      openRooms,
      quickMatchSeconds: 18,
      featuredEvent: (() => {
        const calendar = festivalCalendar();
        const event = calendar.active ?? calendar.upcoming;
        return { title: calendar.active ? calendar.active.title : "جام هفتگی حکم", subtitle: calendar.active ? calendar.active.subtitle : `رویداد بعدی: ${event?.name ?? "جشن‌های ایرانی"} · ${event?.dateRule ?? "تقویم خورشیدی"}`, daysLeft: Math.max(0, Math.ceil((Date.parse(calendar.active?.endsAt ?? currentTournamentSeason().endsAt) - Date.now()) / 86400000)), accent: calendar.active?.key ?? "weekly" };
      })(),
      recentActivity: [
        ...activityLog.slice(0, 2).map((entry) => ({ id: entry.id, text: entry.text, time: entry.time })),
        { id: "activity-rewards", text: "پاداش روزانه‌ات آماده‌ی دریافت است", time: "امروز" },
      ].slice(0, 3),
    }),
  );
});
registerRoomsRoutes(router);
registerProgressionRoutes(router);
registerEconomyRoutes(router);
registerGdprRoutes(router);

// --- REM-008 (SEC-003): dedicated admin budget -------------------------------
// One use-path guard covers EVERY route under /admin/* — current and future
// (no per-route omission possible). requireAuth runs first so the limiter
// keys on the player id; requireAdmin second so non-admins always get the
// same opaque 403 and never touch the budget; then the admin.actions
// limiter (prod: 30/min) throttles a compromised admin token or runaway
// admin client. requireAuth/requireAdmin re-run per-route (idempotent).
router.use(
  "/admin",
  requireAuth,
  requireAdmin,
  rateLimit({
    name: "admin.actions",
    message: "درخواست‌های مدیریتی زیاد سریع است؛ کمی صبر کنید.",
  }),
);
registerAdminRoutes(router);
registerTablesRoutes(router);
registerQuickMatchRoutes(router);
registerSocialRoutes(router);

router.get("/health/stats", (_req, res) => {
  res.json(
    GetHealthStatsResponse.parse({
      ...statsSnapshot({ openRooms: rooms.length, onlinePlayers: onlineCount() }),
      activeTurnTimers: activeTimerCounts().turnTimers,
      activeHandTimers: activeTimerCounts().handTimers,
      rateLimitProfile: activeRateLimitProfile(),
      handsToWin: HANDS_TO_WIN,
      turnTimeoutMs: TURN_TIMEOUT_MS,
      handBreakMs: HAND_BREAK_MS,
      botFillWaitSeconds: BOT_FILL_WAIT_SECONDS,
      reconnectGraceSeconds: RECONNECT_GRACE_SECONDS,
      botMoveDelayMs: BOT_MOVE_DELAY_MS,
      sweepIntervalMs: BOT_SWEEP_INTERVAL_MS,
      achievementsCount: ACHIEVEMENTS.length,
    }),
  );
});

export { PlayCardResponse };

export default router;
