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
import { requireAuth, requireAdmin, type AuthedRequest } from "../middlewares/auth";
import { rateLimit, activeRateLimitProfile } from "../middlewares/rate-limit";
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

const router: IRouter = Router();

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
      res.status(400).json({ error: error.validation.message, reason: error.validation.reason });
      return;
    }
    throw error;
  }
  pushActivity(`${player.displayName} به‌عنوان مهمان وارد شد`);
  await openSession(res, player, true);
});

router.get("/auth/me", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  await touchSession(request.session!.jti);
  res.json(GetMySessionResponse.parse(await profileResponse(request.player!)));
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
        res.status(400).json({ error: validation.message, reason: validation.reason });
        return;
      }
      player.displayName = body.name.trim().replace(/\s+/g, " ");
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
      onlinePlayers: Math.max(onlineCount(), rooms.reduce((sum, room) => sum + room.members.length, 0)),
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

// --- Tables (real multiplayer matches) -------------------------------------

router.get("/tables/:tableId/state", requireAuth, (req, res) => {
  const request = req as AuthedRequest;
  const params = GetTableStateParams.parse(req.params);
  const match = getMatch(params.tableId);
  if (!match) {
    res.status(404).json({ error: "Table not found" });
    return;
  }
  res.json(GetTableStateResponse.parse(viewFor(match, request.player!.id, isOnline)));
});

router.get("/tables/:tableId/events", requireAuth, sseConnectLimiter, (req, res) => {
  const request = req as AuthedRequest;
  const params = GetTableStateParams.parse(req.params);
  const match = getMatch(params.tableId);
  if (!match) {
    res.status(404).json({ error: "Table not found" });
    return;
  }
  const playerId = request.player!.id;
  attachTableStream(
    params.tableId,
    playerId,
    res,
    (stream, viewerId) => {
      stream.write(
        `event: table-state\ndata: ${JSON.stringify(GetTableStateResponse.parse(viewFor(match, viewerId, isOnline)))}\n\n`,
      );
    },
    () => broadcastMatch(match),
  );
});

router.post("/tables/:tableId/play", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const params = PlayCardParams.parse(req.params);
  const body = PlayCardBody.parse(req.body);
  const match = getMatch(params.tableId);
  if (!match) {
    res.status(404).json({ error: "Table not found" });
    return;
  }
  const player = request.player!;
  const wasHandOver = match.status === "پایان دست" || match.status === "پایان بازی";
  try {
    await playCard(match, player.id, body.cardId);
  } catch (error) {
    if (error instanceof PlayError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    throw error;
  }
  await trackMission(player.id, "trickPlayed");
  if (!wasHandOver && (match.status === "پایان دست" || match.status === "پایان بازی") && match.winners) {
    await settleHand(match);
  }
  if (match.status === "پایان بازی" && match.matchWinner) {
    await settleMatch(match);
    cancelAllTimers(match.id);
  } else if (match.status === "پایان دست") {
    cancelTurnTimer(match.id);
    const room = rooms.find((item) => item.id === params.tableId);
    if (room && room.members.length === room.maxPlayers) scheduleNextHand(match.id);
  } else {
    armTurnTimer(match);
  }
  broadcastMatch(match);
  const room = rooms.find((item) => item.id === params.tableId);
  if (room) {
    room.status = match.status === "پایان بازی" ? "پایان بازی" : "در حال بازی";
    await persistRoom(room);
    broadcastRoom(room.id, () => roomSnapshot(room));
  }
  res.json(GetTableStateResponse.parse(viewFor(match, player.id, isOnline)));
});

// Leave a live table on demand: the seat is instantly bot-replaced using the
// same machinery as the reconnect-grace sweep, instead of lingering until the
// 2s sweep marks the seat disconnected and RECONNECT_GRACE elapses. This is
// the fast exit for a player who wants out of a running match.
router.post("/tables/:tableId/leave", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const params = GetTableStateParams.parse(req.params);
  const tableId = params.tableId;
  const match = getMatch(tableId);
  if (!match) {
    res.status(404).json({ error: "Table not found" });
    return;
  }
  const player = request.player!;
  const seat = match.players.find((entry) => entry.playerId === player.id);
  if (!seat) {
    res.status(404).json({ error: "شما در این میز بازی نمی‌کنید." });
    return;
  }
  if (match.status === "پایان بازی") {
    res.json({ ok: true, matchOver: true });
    return;
  }
  const bot = playerStore.createBot(BOT_NAMES[seat.seat % BOT_NAMES.length]);
  const seatName = seat.name;
  await replaceSeatWithBot(match, seat.seat, bot.id, bot.displayName);
  pushChat(match, "system", "سیستم", `${seatName} میز را ترک کرد؛ ربات جایش را گرفت.`);
  armTurnTimer(match);
  broadcastMatch(match);
  const room = rooms.find((item) => item.id === tableId);
  if (room) {
    room.status = match.status === "پایان بازی" ? "پایان بازی" : "در حال بازی";
    await persistRoom(room);
    broadcastRoom(room.id, () => roomSnapshot(room));
  }
  await audit(player.id, "table.leave", "table", tableId, { replacedWithBot: true });
  res.json({ ok: true, replacedWithBot: true });
});

router.post("/tables/:tableId/trump", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const params = ChooseTrumpParams.parse(req.params);
  const body = ChooseTrumpBody.parse(req.body);
  const match = getMatch(params.tableId);
  if (!match) {
    res.status(404).json({ error: "Table not found" });
    return;
  }
  try {
    await chooseTrump(match, request.player!.id, body.suit);
  } catch (error) {
    if (error instanceof PlayError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    throw error;
  }
  // Phase 27: count the trump declaration per suit for the achievement ladders.
  const declarer = request.player!;
  const declarations = { ...(declarer.trumpDeclarations ?? {}) };
  declarations[body.suit] = (declarations[body.suit] ?? 0) + 1;
  declarer.trumpDeclarations = declarations;
  await playerStore.persist(declarer);
  await evaluateAchievements(declarer);
  armTurnTimer(match);
  broadcastMatch(match);
  res.json(GetTableStateResponse.parse(viewFor(match, request.player!.id, isOnline)));
});

router.post("/tables/:tableId/bid", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const params = GetTableStateParams.parse(req.params);
  const body = PlaceBidBody.parse(req.body);
  const match = getMatch(params.tableId);
  if (!match) {
    res.status(404).json({ error: "Table not found" });
    return;
  }
  try {
    await placeBid(match, request.player!.id, body);
  } catch (error) {
    if (error instanceof PlayError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    throw error;
  }
  armTurnTimer(match);
  broadcastMatch(match);
  res.json(GetTableStateResponse.parse(viewFor(match, request.player!.id, isOnline)));
});

router.post("/tables/:tableId/rematch", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const params = GetTableStateParams.parse(req.params);
  const match = getMatch(params.tableId);
  if (!match) {
    res.status(404).json({ error: "Table not found" });
    return;
  }
  const player = request.player!;
  if (!match.players.some((seat) => seat.playerId === player.id)) {
    res.status(403).json({ error: "Only seated players can start a rematch" });
    return;
  }
  try {
    await rematch(match);
  } catch (error) {
    if (error instanceof PlayError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    throw error;
  }
  armTurnTimer(match);
  const room = rooms.find((item) => item.id === params.tableId);
  if (room) {
    room.status = "در حال بازی";
    await persistRoom(room);
    broadcastRoom(room.id, () => roomSnapshot(room));
  }
  broadcastMatch(match);
  res.json(GetTableStateResponse.parse(viewFor(match, player.id, isOnline)));
});

// --- Live tables (spectating) ----------------------------------------------

router.get("/tables", requireAuth, (_req, res) => {
  const live = rooms
    .map((room) => ({ room, match: getMatch(room.id) }))
    .filter(({ match }) => match && (match.status === "در جریان" || match.awaitingTrump))
    .map(({ room, match }) => ({
      id: room.id,
      roomName: room.name,
      code: room.code,
      mode: room.mode,
      stake: room.stake,
      status: match!.status,
      playerNames: match!.players.map((player) => player.name),
      trick: match!.trick,
      teamScores: { ...match!.teamScores },
    }));
  res.json(ListLiveTablesResponse.parse(live));
});

router.post("/tables/:tableId/chat", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const params = GetTableStateParams.parse(req.params);
  const body = SendTableChatBody.parse(req.body);
  const match = getMatch(params.tableId);
  if (!match) {
    res.status(404).json({ error: "Table not found" });
    return;
  }
  const player = request.player!;
  if (!isSeated(match, player.id)) {
    res.status(403).json({ error: "Only seated players can chat at this table" });
    return;
  }
  const typed = (body.text ?? "").trim().slice(0, CHAT_MAX_LENGTH);
  // Phase 26: quick phrases are pre-approved canned text from the player's own
  // equipped pack — they bypass moderation by construction (server-authored).
  const seat = match.players.find((entry) => entry.playerId === player.id);
  const quick = body.phraseId ? resolveQuickPhrase(body.phraseId, seat?.equippedPhrasePack) : null;
  if (body.phraseId && !quick) {
    res.status(400).json({ error: "این جمله در بسته‌ی جمله‌های شما نیست." });
    return;
  }
  const text = quick ?? typed;
  if (!text) {
    res.status(400).json({ error: "Chat message cannot be empty" });
    return;
  }
  if (!withinChatRate(player.id)) {
    res.status(429).json({ error: "آهسته‌تر! چند لحظه صبر کن و دوباره بنویس." });
    return;
  }
  // Pre-approved quick phrases skip the profanity filter (server-authored text).
  const moderated = quick ? { text: quick, blocked: false } : moderateText(text);
  if (moderated.blocked) {
    res.status(400).json({ error: "پیام شما شامل الفاظ نامناسب است و ارسال نشد." });
    return;
  }
  pushChat(match, player.id, player.displayName, moderated.text);
  await putMatch(match);
  player.chatMessages = (player.chatMessages ?? 0) + 1;
  if (quick) player.quickPhrasesSent = (player.quickPhrasesSent ?? 0) + 1;
  await playerStore.persist(player);
  await trackMission(player.id, "chatSent");
  broadcastMatch(match);
  res.json(SendTableChatResponse.parse(viewFor(match, player.id, isOnline)));
});
registerQuickMatchRoutes(router);
registerSocialRoutes(router);

// --- Match replay (Phase 6) ---------------------------------------------------
router.get("/matches/:matchId/replay", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const params = GetMatchReplayParams.parse(req.params);
  const record = await findMatchRecord(params.matchId);
  if (!record) {
    res.status(404).json({ error: "Match not found" });
    return;
  }
  // Privacy: the play log contains every opponent's card ids — a replay is a
  // full post-hoc hand reveal. Only the four seated players (or an admin)
  // may fetch it; anyone else gets 404 so probing match ids can neither
  // confirm a match exists nor scout opponents' play.
  const callerId = request.player!.id;
  const seated = record.bluePlayerIds.includes(callerId) || record.redPlayerIds.includes(callerId);
  if (!seated && !isAdminPlayer(request.player!)) {
    res.status(404).json({ error: "Match not found" });
    return;
  }
  res.json(GetMatchReplayResponse.parse({
    matchId: record.tableId,
    code: record.code,
    matchWinner: record.winner as "blue" | "red",
    handsBlue: record.handsBlue,
    handsRed: record.handsRed,
    plays: record.playLog ?? [],
  }));
});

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
