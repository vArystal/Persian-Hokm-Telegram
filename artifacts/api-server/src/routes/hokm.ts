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

// --- Rooms ---------------------------------------------------------------

router.get("/rooms", requireAuth, (req, res) => {
  const request = req as AuthedRequest;
  const mine = request.query["mine"] === "true" || request.query["mine"] === "1";
  const visible = rooms.filter((room) => {
    if (roomBrowseable(room)) return true;
    // mine=true also surfaces every room the caller belongs to (any
    // visibility/status) so hosts can return to private tables and seated
    // players can re-enter their live matches.
    return mine && room.members.some((member) => member.playerId === request.player!.id) && !room.closedAt;
  });
  res.json(ListRoomsResponse.parse(visible.map(roomSnapshot)));
});

router.post(
  "/rooms",
  requireAuth,
  rateLimit({ name: "rooms.create", message: "میزی زیاد ساختی؛ کمی صبر کن." }),
  async (req, res) => {
    const request = req as AuthedRequest;
    const input = CreateRoomBody.parse(req.body);
    const player = request.player!;

    // Room names follow the same moderation policy as player names: severe
    // terms are rejected, mild ones masked (spec §72/§73).
    const nameModeration = moderateText(input.name);
    if (nameModeration.blocked) {
      res.status(400).json({ error: "این نام میز مجاز نیست؛ نام دیگری انتخاب کن." });
      return;
    }
    const descriptionModeration = moderateText(input.description ?? "");
    if (descriptionModeration.blocked) {
      res.status(400).json({ error: "توضیح میز مجاز نیست." });
      return;
    }

    // Configurable creation limits (spec §46) + in-flight duplicate guard so
    // a double-tapped Create button cannot mint two rooms (spec §71).
    const activeMine = rooms.filter(
      (room) => room.hostPlayerId === player.id && !room.closedAt && WAITING_STATUSES.includes(room.status),
    ).length;
    if (activeMine >= ROOM_MAX_ACTIVE_PER_HOST) {
      res.status(400).json({ error: "فعلاً این‌همند میز فعال داری؛ اول یکی را ببند یا شروع کن." });
      return;
    }
    if (roomCreateInFlight.has(player.id)) {
      res.status(400).json({ error: "میز در حال ساخته‌شدن است؛ کمی صبر کن." });
      return;
    }
    roomCreateInFlight.add(player.id);
    try {
      let code = roomCodeUnambiguous();
      while (rooms.some((room) => room.code === code)) code = roomCodeUnambiguous();
      const now = new Date().toISOString();
      const room: Room = {
        id: `room-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        code,
        name: nameModeration.text.trim(),
        mode: input.mode,
        stake: input.stake,
        host: player.displayName,
        hostPlayerId: player.id,
        players: 1,
        maxPlayers: 4,
        status: "در انتظار",
        createdAt: now,
        botFill: null,
        botFillCooldownUntil: null,
        members: [
          { playerId: player.id, displayName: player.displayName, seat: 0, ready: false, connected: true },
        ],
        roomType: "FRIENDS",
        visibility: input.visibility,
        joinToken: roomJoinToken(),
        description: descriptionModeration.text.trim().slice(0, 120),
        lastActivityAt: now,
        expiresAt: new Date(Date.now() + ROOM_WAITING_EXPIRY_MS).toISOString(),
        startedAt: null,
        finishedAt: null,
        closedAt: null,
        closeReason: null,
      };
      rooms.unshift(room);
      await persistRoom(room);
      player.roomsCreated = (player.roomsCreated ?? 0) + 1;
      await playerStore.persist(player);
      pushActivity(`میز «${room.name}» ساخته شد`);
      await roomAudit("room.created", {
        actorId: player.id,
        actorName: player.displayName,
        room,
        title: "ROOM CREATED",
        icon: "success",
        meta: { capacity: room.maxPlayers, entryFee: room.stake },
      });
      res.status(201).json(CreateRoomResponse.parse(roomSnapshot(room)));
    } finally {
      roomCreateInFlight.delete(player.id);
    }
  },
);

router.get("/rooms/:roomId", requireAuth, (req, res) => {
  const request = req as AuthedRequest;
  const params = GetRoomParams.parse(req.params);
  const room = rooms.find((item) => item.id === params.roomId);
  if (!room || room.closedAt) {
    res.status(404).json({ error: "این میز دیگر در دسترس نیست." });
    return;
  }
  const isMember = room.members.some((member) => member.playerId === request.player!.id);
  // Queue rooms (quick/ranked) and PRIVATE friends rooms are members-only —
  // outsiders never receive private room metadata (spec §39/§14).
  if (!isMember && (room.roomType !== "FRIENDS" || room.visibility === "PRIVATE")) {
    res.status(404).json({ error: "این میز دیگر در دسترس نیست." });
    return;
  }
  res.json(GetRoomResponse.parse(roomSnapshot(room)));
});

router.post(
  "/rooms/:roomId/join",
  requireAuth,
  rateLimit({ name: "rooms.join", message: "زیاد تند می‌پیزی؛ کمی صبر کن." }),
  async (req, res) => {
    const request = req as AuthedRequest;
    const params = JoinRoomParams.parse(req.params);
    const room = rooms.find((item) => item.id === params.roomId);
    if (!room || room.closedAt) {
      res.status(404).json({ error: "این میز دیگر در دسترس نیست." });
      return;
    }
    const player = request.player!;
    if (room.members.some((member) => member.playerId === player.id)) {
      res.json(JoinRoomResponse.parse(roomSnapshot(room))); // idempotent rejoin (§26)
      return;
    }
    if (!roomJoinable(room)) {
      res.status(400).json({ error: "Room is full or already started" });
      return;
    }
    if (room.stake > 0 && player.coins < room.stake) {
      res.status(400).json({ error: "سکه کافی برای شرط این میز نداری." });
      return;
    }
    await seatPlayerInRoom(room, player, "id");
    res.json(JoinRoomResponse.parse(roomSnapshot(room)));
  },
);

/** POST /rooms/join-by-code — human-typed private-room code (spec §31). */
router.post(
  "/rooms/join-by-code",
  requireAuth,
  rateLimit({ name: "rooms.join_by_code", message: "زیاد تند کد امتحان می‌کنی؛ کمی صبر کن." }),
  async (req, res) => {
    const request = req as AuthedRequest;
    const body = JoinRoomByCodeBody.parse(req.body);
    const player = request.player!;
    const code = body.code.trim().toUpperCase();
    const room = rooms.find((item) => item.code.toUpperCase() === code);
    if (!room || room.roomType !== "FRIENDS" || room.closedAt || !roomNotExpired(room)) {
      // Generic message: never confirm whether a code matches someone's
      // private room (anti-enumeration, spec §34).
      await roomAudit("room.invalid_code", {
        actorId: player.id,
        actorName: player.displayName,
        title: "INVALID ROOM CODE",
        icon: "security",
        level: "WARNING",
        meta: { attemptedCodeLength: code.length },
      });
      res.status(404).json({ error: "میزی با این کد پیدا نشد یا دیگر در دسترس نیست." });
      return;
    }
    if (room.members.some((member) => member.playerId === player.id)) {
      res.json(JoinRoomByCodeResponse.parse(roomSnapshot(room)));
      return;
    }
    if (!roomJoinable(room)) {
      res.status(400).json({ error: "این میز پُر است یا بازی‌اش شروع شده." });
      return;
    }
    if (room.stake > 0 && player.coins < room.stake) {
      res.status(400).json({ error: "سکه کافی برای شرط این میز نداری." });
      return;
    }
    await seatPlayerInRoom(room, player, "code");
    await roomAudit("room.code_used", {
      actorId: player.id,
      actorName: player.displayName,
      room,
      title: "ROOM CODE USED",
      icon: "info",
      meta: { source: "code" },
    });
    res.json(JoinRoomByCodeResponse.parse(roomSnapshot(room)));
  },
);

/** POST /rooms/join-by-token/:token — Telegram deep-link join (spec §6/§32). */
router.post(
  "/rooms/join-by-token/:token",
  requireAuth,
  rateLimit({ name: "rooms.lookup", message: "زیاد تند دنبال میز می‌گردی؛ کمی صبر کن." }),
  async (req, res) => {
    const request = req as AuthedRequest;
    const params = JoinRoomByTokenParams.parse(req.params);
    const player = request.player!;
    const room = rooms.find((item) => item.joinToken === params.token);
    if (
      !room ||
      room.roomType !== "FRIENDS" ||
      room.closedAt ||
      !roomNotExpired(room) ||
      room.status === "پایان بازی"
    ) {
      await roomAudit("room.invalid_code", {
        actorId: player.id,
        actorName: player.displayName,
        title: "DEEP LINK REJECTED",
        icon: "security",
        level: "WARNING",
        meta: { source: "link" },
      });
      res.status(404).json({ error: "این دعوت دیگر معتبر نیست؛ ممکن است میز بسته یا پُر شده باشد." });
      return;
    }
    if (!room.members.some((member) => member.playerId === player.id) && !roomJoinable(room)) {
      res.status(400).json({ error: "این میز پُر است یا بازی‌اش شروع شده." });
      return;
    }
    if (room.stake > 0 && player.coins < room.stake) {
      res.status(400).json({ error: "سکه کافی برای شرط این میز نداری." });
      return;
    }
    await seatPlayerInRoom(room, player, "link");
    await roomAudit("room.code_used", {
      actorId: player.id,
      actorName: player.displayName,
      room,
      title: "DEEP-LINK JOIN",
      icon: "success",
      meta: { source: "link" },
    });
    res.json(JoinRoomByTokenResponse.parse(roomSnapshot(room)));
  },
);

/** GET /rooms/:roomId/invite — share credentials for members only (spec §38/§39). */
router.get("/rooms/:roomId/invite", requireAuth, rateLimit({ name: "rooms.lookup", message: "زیاد تند دنبال میز می‌گردی؛ کمی صبر کن." }), async (req, res) => {
  const request = req as AuthedRequest;
  const params = GetRoomInviteParams.parse(req.params);
  const room = rooms.find((item) => item.id === params.roomId);
  if (!room || room.closedAt || room.roomType !== "FRIENDS") {
    res.status(404).json({ error: "این میز دیگر در دسترس نیست." });
    return;
  }
  if (!room.members.some((member) => member.playerId === request.player!.id)) {
    res.status(404).json({ error: "این میز دیگر در دسترس نیست." });
    return;
  }
  const link = room.joinToken ? await roomDeepLink(room.joinToken) : "";
  res.json(GetRoomInviteResponse.parse({
    code: room.code,
    joinToken: room.joinToken ?? "",
    link,
    visibility: room.visibility,
    roomType: room.roomType,
    name: room.name,
  }));
});

/** POST /rooms/:roomId/close — host closes the room (spec §68). */
router.post("/rooms/:roomId/close", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const params = CloseRoomParams.parse(req.params);
  const room = rooms.find((item) => item.id === params.roomId);
  if (!room || room.closedAt) {
    res.status(404).json({ error: "این میز دیگر در دسترس نیست." });
    return;
  }
  if (room.hostPlayerId !== request.player!.id) {
    await roomAudit("room.access_denied", {
      actorId: request.player!.id,
      actorName: request.player!.displayName,
      room,
      title: "UNAUTHORIZED ROOM ACTION",
      icon: "security",
      level: "WARNING",
      meta: { attempted: "CLOSE_ROOM" },
    });
    res.status(403).json({ error: "فقط میزبان می‌تواند میز را ببندد." });
    return;
  }
  if (room.status === "در حال بازی") {
    res.status(400).json({ error: "بازی در جریان است؛ تا پایان دست نمی‌توانی میز را ببندی." });
    return;
  }
  await closeAndRemoveRoom(room, "HOST", request.player!.id, request.player!.displayName);
  broadcastRoom(room.id, () => roomSnapshot(room));
  res.json(CloseRoomResponse.parse(roomSnapshot(room)));
});

/** POST /rooms/:roomId/transfer-host — deterministic ownership handover (spec §23/§24). */
router.post("/rooms/:roomId/transfer-host", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const params = TransferRoomHostParams.parse(req.params);
  const body = TransferRoomHostBody.parse(req.body);
  const room = rooms.find((item) => item.id === params.roomId);
  if (!room || room.closedAt) {
    res.status(404).json({ error: "این میز دیگر در دسترس نیست." });
    return;
  }
  if (room.hostPlayerId !== request.player!.id) {
    await roomAudit("room.access_denied", {
      actorId: request.player!.id,
      actorName: request.player!.displayName,
      room,
      title: "UNAUTHORIZED ROOM ACTION",
      icon: "security",
      level: "WARNING",
      meta: { attempted: "TRANSFER_HOST" },
    });
    res.status(403).json({ error: "فقط میزبان می‌تواند میزبانی را واگذار کند." });
    return;
  }
  const target = room.members.find((member) => member.playerId === body.playerId);
  if (!target || target.playerId === request.player!.id) {
    res.status(400).json({ error: "این بازیکن در این میز نیست." });
    return;
  }
  room.hostPlayerId = target.playerId;
  room.host = target.displayName;
  room.lastActivityAt = new Date().toISOString();
  await persistRoom(room);
  broadcastRoom(room.id, () => roomSnapshot(room));
  await roomAudit("room.host_changed", {
    actorId: request.player!.id,
    actorName: request.player!.displayName,
    room,
    title: "HOST CHANGED",
    icon: "info",
    meta: { newHostId: target.playerId, newHostName: target.displayName, source: "manual" },
  });
  res.json(TransferRoomHostResponse.parse(roomSnapshot(room)));
});

/** POST /rooms/:roomId/kick — host removes a player before the match (spec §23). */
router.post("/rooms/:roomId/kick", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const params = KickRoomMemberParams.parse(req.params);
  const body = KickRoomMemberBody.parse(req.body);
  const room = rooms.find((item) => item.id === params.roomId);
  if (!room || room.closedAt) {
    res.status(404).json({ error: "این میز دیگر در دسترس نیست." });
    return;
  }
  if (room.hostPlayerId !== request.player!.id) {
    await roomAudit("room.access_denied", {
      actorId: request.player!.id,
      actorName: request.player!.displayName,
      room,
      title: "UNAUTHORIZED ROOM ACTION",
      icon: "security",
      level: "WARNING",
      meta: { attempted: "KICK_MEMBER" },
    });
    res.status(403).json({ error: "فقط میزبان می‌تواند بازیکن بیرون کند." });
    return;
  }
  if (room.status === "در حال بازی") {
    res.status(400).json({ error: "بازی شروع شده؛ نمی‌توانی کسی را بیرون کنی." });
    return;
  }
  const memberIndex = room.members.findIndex((item) => item.playerId === body.playerId);
  if (memberIndex === -1 || body.playerId === request.player!.id) {
    res.status(400).json({ error: "این بازیکن در این میز نیست." });
    return;
  }
  const [kicked] = room.members.splice(memberIndex, 1);
  // REM-011 (REL-004): a kicked player is evicted from the quick-match
  // queue and their matched pointer cleared, like a voluntary leaver.
  leaveQueue(kicked.playerId);
  broadcastQueue();
  await removeRoomMember(room.id, kicked.playerId);
  room.members.forEach((member, index) => { member.seat = index; });
  room.players = room.members.length;
  if (room.status === "آماده‌ی شروع" && room.players < room.maxPlayers) room.status = "در انتظار";
  room.lastActivityAt = new Date().toISOString();
  room.members.forEach((member) => { member.ready = false; });
  await persistRoom(room);
  broadcastRoom(room.id, () => roomSnapshot(room));
  await notify(kicked.playerId, "room.kicked", `از میز «${room.name}» بیرون گذاشته شدی`, "میزبان این میز تو را حذف کرد.");
  await roomAudit("room.player_kicked", {
    actorId: request.player!.id,
    actorName: request.player!.displayName,
    room,
    title: "PLAYER KICKED",
    icon: "warning",
    meta: { kickedId: kicked.playerId, kickedName: kicked.displayName },
  });
  res.json(KickRoomMemberResponse.parse(roomSnapshot(room)));
});

router.post("/rooms/:roomId/ready", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const params = SetRoomReadyParams.parse(req.params);
  const body = SetRoomReadyBody.parse(req.body);
  const room = rooms.find((item) => item.id === params.roomId);
  if (!room) {
    res.status(404).json({ error: "Room not found" });
    return;
  }
  const member = room.members.find((item) => item.playerId === request.player!.id);
  if (!member) {
    res.status(403).json({ error: "Join the room before changing ready state" });
    return;
  }
  if (room.status === "در حال بازی") {
    res.status(400).json({ error: "Room has already started" });
    return;
  }
  member.ready = body.ready;
  await persistRoom(room);
  broadcastRoom(room.id, () => roomSnapshot(room));
  res.json(GetRoomResponse.parse(roomSnapshot(room)));
});

router.post("/rooms/:roomId/start", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const params = StartRoomParams.parse(req.params);
  const room = rooms.find((item) => item.id === params.roomId);
  if (!room) {
    res.status(404).json({ error: "Room not found" });
    return;
  }
  if (room.hostPlayerId !== request.player!.id) {
    res.status(403).json({ error: "Only the room host can start the room" });
    return;
  }
  if (room.players !== room.maxPlayers || room.members.some((member) => !member.ready)) {
    res.status(400).json({ error: "All four players must be ready before starting" });
    return;
  }
  try {
    await startRoomMatch(room);
  } catch (error) {
    if (error instanceof PlayError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    throw error;
  }
  res.json(GetRoomResponse.parse(roomSnapshot(room)));
});

router.post("/rooms/:roomId/leave", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const params = LeaveRoomParams.parse(req.params);
  const room = rooms.find((item) => item.id === params.roomId);
  if (!room) {
    res.status(404).json({ error: "Room not found" });
    return;
  }
  const memberIndex = room.members.findIndex((item) => item.playerId === request.player!.id);
  if (memberIndex === -1) {
    res.status(400).json({ error: "You are not in this room" });
    return;
  }
  const match = getMatch(room.id);
  if (match && match.status !== "پایان دست" && match.status !== "پایان بازی") {
    res.status(400).json({ error: "بازی در جریان است؛ تا پایان دست نمی‌توانی خارج شوی." });
    return;
  }
  const [leaving] = room.members.splice(memberIndex, 1);
  // REM-011 (REL-004): leaving a table also clears the leaver's queue slot
  // and matched-room pointer — no stale status for players who walked away.
  leaveQueue(leaving.playerId);
  broadcastQueue();
  await removeRoomMember(room.id, leaving.playerId);
  room.members.forEach((member, index) => { member.seat = index; });
  room.players = room.members.length;
  room.lastActivityAt = new Date().toISOString();
  const hostTransferred =
    room.hostPlayerId === leaving.playerId && room.members.length > 0;
  if (room.hostPlayerId === leaving.playerId) {
    room.hostPlayerId = room.members[0]?.playerId ?? "";
    room.host = room.members[0]?.displayName ?? "بدون میزبان";
    room.hostOfflineSince = null;
  }
  if (room.status !== "در حال بازی") {
    room.status = "در انتظار";
    room.members.forEach((member) => { member.ready = false; });
  }
  if (room.members.length === 0) {
    removeRoomById(room.id);
    cancelAllTimers(room.id);
    removeMatch(room.id);
    clearMatchedRoom(room.id); // REM-011
    await deleteRoom(room.id);
    await roomAudit("room.player_left", {
      actorId: request.player!.id,
      actorName: request.player!.displayName,
      room,
      title: "PLAYER LEFT",
      icon: "info",
      meta: { reason: "empty", source: "leave" },
    });
    await roomAudit("room.closed", {
      actorId: request.player!.id,
      actorName: request.player!.displayName,
      room,
      title: "ROOM CLOSED",
      icon: "info",
      meta: { reason: "EMPTY", source: "leave" },
    });
    res.json({ ok: true });
    return;
  }
  await persistRoom(room);
  broadcastRoom(room.id, () => roomSnapshot(room));
  await roomAudit("room.player_left", {
    actorId: request.player!.id,
    actorName: request.player!.displayName,
    room,
    title: "PLAYER LEFT",
    icon: "info",
    meta: { source: "leave" },
  });
  if (hostTransferred) {
    await roomAudit("room.host_changed", {
      actorId: leaving.playerId,
      actorName: leaving.displayName,
      room,
      title: "HOST CHANGED",
      icon: "warning",
      meta: { newHostId: room.hostPlayerId, newHostName: room.host, source: "leave" },
    });
  }
  res.json(GetRoomResponse.parse(roomSnapshot(room)));
});

router.post(
  "/rooms/:roomId/bot-fill/vote",
  requireAuth,
  rateLimit({ name: "rooms.create", message: "زیاد سریع رأی نده؛ کمی صبر کن." }),
  async (req, res) => {
    const request = req as AuthedRequest;
    const params = JoinRoomParams.parse(req.params);
    const body = VoteRoomBotFillBody.parse(req.body);
    const room = rooms.find((item) => item.id === params.roomId);
    if (!room) {
      res.status(404).json({ error: "Room not found" });
      return;
    }
    const member = room.members.find((item) => item.playerId === request.player!.id);
    if (!member) {
      res.status(403).json({ error: "اول به این میز بپیوند." });
      return;
    }
    if (!room.botFill) {
      res.status(400).json({ error: "پیشنهاد ربات فعال نیست." });
      return;
    }
    if (!body.approve) {
      room.botFill = null;
      room.botFillCooldownUntil = new Date(Date.now() + BOT_FILL_WAIT_SECONDS * 1000).toISOString();
      await persistRoom(room);
      broadcastRoom(room.id, () => roomSnapshot(room));
      res.json(GetRoomResponse.parse(roomSnapshot(room)));
      return;
    }
    room.botFill.votes[request.player!.id] = true;
    const humans = room.members;
    const allApproved =
      humans.length > 0 && humans.every((entry) => room.botFill?.votes[entry.playerId] === true);
    if (allApproved && room.members.length < room.maxPlayers) {
      await fillRoomWithBots(room);
      if (room.members.every((entry) => entry.ready)) {
        try {
          await startRoomMatch(room);
        } catch (error) {
          // Correctness guard: a failed auto-start must not leave the room in
          // a zombie state (bots seated, no match running). Undo the bot fill:
          // drop every bot member, compact the seats back to 0..n-1, release
          // the room to the waiting state, and tell the humans what happened
          // (room SSE snapshot broadcast + activity feed) so they can retry.
          logger.warn({ err: error, roomId: room.id }, "Bot-filled room failed to auto-start; rolling back bot fill");
          room.members = room.members
            .filter((entry) => !entry.isBot)
            .map((entry, index) => ({ ...entry, seat: index }));
          room.players = room.members.length;
          room.status = "در انتظار";
          room.botFill = null;
          await persistRoom(room);
          pushActivity(`میز «${room.name}»: شروع خودکار با ربات ناموفق بود و ربات‌ها حذف شدند`);
          broadcastRoom(room.id, () => roomSnapshot(room));
        }
      }
    } else {
      await persistRoom(room);
    }
    broadcastRoom(room.id, () => roomSnapshot(room));
    res.json(GetRoomResponse.parse(roomSnapshot(room)));
  },
);

router.get("/rooms/:roomId/events", requireAuth, sseConnectLimiter, (req, res) => {
  const request = req as AuthedRequest;
  const params = GetRoomParams.parse(req.params);
  const room = rooms.find((item) => item.id === params.roomId);
  if (!room) {
    res.status(404).json({ error: "Room not found" });
    return;
  }
  const playerId = request.player!.id;
  // Privacy: PUBLIC friends rooms stay watchable by any authenticated user
  // (the lobby browser and table spectators rely on that), but PRIVATE
  // friends rooms and internal queue rooms (QUICK_MATCH/RANKED — never
  // spectator-visible before the match starts; once it starts,
  // /tables/:id/events is the correct surface, not the room stream) are
  // members-only. Rejections are 404s: never confirm a hidden room exists.
  if (room.roomType !== "FRIENDS" || room.visibility !== "PUBLIC") {
    const member = room.members.some((entry) => entry.playerId === playerId);
    if (!member) {
      res.status(404).json({ error: "Room not found" });
      return;
    }
  }
  attachRoomStream(room.id, playerId, res, (stream) => {
    stream.write(`event: room-state\ndata: ${JSON.stringify(roomSnapshot(room))}\n\n`);
  });
});

router.get("/lobby/events", requireAuth, sseConnectLimiter, (req, res) => {
  attachLobbyStream(res, (stream) => {
    stream.write(`event: rooms-state\ndata: ${JSON.stringify(rooms.map(roomSnapshot))}\n\n`);
  });
});

// --- Rankings --------------------------------------------------------------

router.get("/rankings", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const me = request.player!;
  const period = parseLadderPeriod((req.query.period as string | undefined) ?? "all");
  // REAL data only: period boards aggregate the existing match_records; the
  // all-time board is the existing profile ranking. Fixtures are gone.
  const board = await computeLadder(period);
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
  if (!board.some((entry) => entry.playerId === me.id)) {
    const mine = board.find((entry) => entry.playerId === me.id);
    entries.push({
      rank: board.findIndex((entry) => entry.playerId === me.id) + 1 || board.length + 1,
      player: me.displayName,
      title: me.levelTitle,
      rating: me.rating,
      wins: me.wins,
      trend: "",
      playerId: me.id,
      periodWins: mine?.periodWins ?? 0,
      handsWon: mine?.handsWon ?? 0,
    });
  }
  res.json(ListRankingsResponse.parse(entries));
});

// Top-5 weekly/monthly reward tiers (spec §3) — server-side config, never
// scattered through the frontend.
router.get("/rankings/rewards", requireAuth, async (_req, res) => {
  const { weekly, monthly } = ladderRewardConfig();
  res.json(GetLadderRewardsResponse.parse({ weekly, monthly }));
});

// --- Daily rewards ---------------------------------------------------------

router.get("/rewards/daily", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const reward = await rewardFor(request.player!.id);
  dailyRewards.set(request.player!.id, reward);
  res.json(GetDailyRewardResponse.parse(reward));
});

router.post("/rewards/daily", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const player = request.player!;
  const reward = await rewardFor(player.id);
  // REM-002: snapshot the visible effects of the claim so a failed profile
  // write can be rolled back — otherwise the player saw +coins in the 200
  // path of a previous request while Postgres silently kept the old balance.
  const priorCoins = player.coins;
  const priorReward = { ...reward };
  const hadMapEntry = dailyRewards.has(player.id);
  try {
    if (!reward.claimed) {
      reward.claimed = true;
      reward.claimedDate = todayKey();
      player.coins += reward.rewardCoins;
      await recordTransaction(player, "coins", reward.rewardCoins, "پاداش روزانه");
      dailyRewards.set(player.id, reward);
      await saveRewardState({ playerId: player.id, day: reward.day, claimedDate: reward.claimedDate });
      await saveProfile(player);
      pushActivity(`${player.displayName} پاداش روز ${formatDayNumber(reward.day)} را گرفت`);
    }
    res.json(ClaimDailyRewardResponse.parse(reward));
  } catch (error) {
    if (isPersistenceWriteError(error)) {
      // Roll the in-memory claim back so the next request (or a retry after
      // the DB recovers) sees the unclaimed state — no silent divergence.
      player.coins = priorCoins;
      Object.assign(reward, priorReward);
      if (!hadMapEntry) dailyRewards.delete(player.id);
      throw error; // central handler answers with the Persian 503
    }
    throw error;
  }
});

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

// --- Lucky wheel & referrals (Phase 19) -------------------------------------

router.get("/rewards/wheel", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  res.json(GetWheelStateResponse.parse(await wheelStateFor(request.player!)));
});

router.post("/rewards/wheel", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  try {
    const result = await spinWheel(request.player!);
    res.json(SpinWheelResponse.parse(result));
  } catch (error) {
    respondWithCaughtError(res, error);
  }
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

// --- Admin gift/support grants (Phase 24) --------------------------------------

router.post("/admin/players/:playerId/vip-grant", requireAuth, requireAdmin, async (req, res) => {
  const params = GrantVipParams.parse(req.params);
  const body = GrantVipBody.parse(req.body);
  const target = await playerStore.get(params.playerId);
  if (!target) {
    res.status(404).json({ error: "Player not found" });
    return;
  }
  const vipUntil = await grantVip(target, body.days);
  await playerStore.persist(target);
  res.json(GrantVipResponse.parse({ vipActive: isVipActive(target), vipUntil }));
});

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

router.get("/profile/referral", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const player = request.player!;
  // Pre-phase-19 rows hydrate with an empty code — derive and persist it.
  if (!player.referralCode) {
    player.referralCode = referralCodeFor(player.id);
    await saveProfile(player);
  }
  const persisted = await findReferralByInvitee(player.id);
  const alreadyReferred = Boolean(persisted);
  res.json(
    GetReferralStateResponse.parse({
      code: player.referralCode,
      referralCount: await countReferralsByReferrer(player.id),
      alreadyReferred,
      inviteeCoins: REFERRAL_INVITEE_COINS,
      inviterCoins: REFERRAL_REFERRER_COINS,
      milestones: REFERRAL_MILESTONES,
    }),
  );
});

router.post("/profile/referral/redeem", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const body = RedeemReferralCodeBody.parse(req.body ?? {});
  try {
    const result = await redeemReferral(
      request.player!,
      body.code,
      findReferrerByCode,
      playerStore.list(),
    );
    res.json(RedeemReferralCodeResponse.parse(result));
  } catch (error) {
    respondWithCaughtError(res, error);
  }
});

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

// --- Shop ------------------------------------------------------------------

router.get("/shop/catalog", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const owned = await ownedItems(request.player!.id);
  // Phase 24: VIP-exclusive items are invisible to non-VIP players.
  const vip = isVipActive(request.player!);
  res.json(
    GetShopCatalogResponse.parse(
      allProducts
        .filter((item) => vip || !item.vipOnly)
        .filter((item) => vip || !(item.contents ?? []).some((contentId) => findProduct(contentId)?.vipOnly))
        .map((item) => ({ ...item, owned: item.kind === undefined || item.kind === "cosmetic" ? owned.has(item.id) : false })),
    ),
  );
});

router.post("/shop/items/:itemId/purchase", requireAuth, rateLimit({ name: "shop.purchase", message: "خریدهایت زیاد سریع است؛ کمی صبر کن." }), async (req, res) => {
  const request = req as AuthedRequest;
  const params = PurchaseShopItemParams.parse(req.params);
  const body = PurchaseShopItemBody.parse(req.body);
  const item = shopItems.find((candidate) => candidate.id === params.itemId);
  if (!item) {
    res.status(400).json({ error: "Item not found" });
    return;
  }
  const player = request.player!;
  if (purchaseInFlight.has(player.id)) {
    res.status(400).json({ error: "خرید در حال انجام است؛ کمی صبر کن." });
    return;
  }
  purchaseInFlight.add(player.id);
  try {
    // Phase 24: VIP-exclusive items cannot be bought without an active VIP.
    if (item.vipOnly && !isVipActive(player)) {
      res.status(403).json({ error: "این آیتم فقط برای اعضای VIP است." });
      return;
    }
    const owned = await ownedItems(player.id);
    if (owned.has(item.id)) {
      res.status(400).json({ error: "Item already owned" });
      return;
    }
    if (body.currency !== item.currency) {
      res.status(400).json({ error: "Use the currency shown for this item" });
      return;
    }
    if (body.currency === "coins" && player.coins < item.price) {
      res.status(400).json({ error: "Not enough coins" });
      return;
    }
    if (body.currency === "gems" && player.gems < item.price) {
      res.status(400).json({ error: "Not enough gems" });
      return;
    }
    // A failed inventory write must never charge a player without delivering
    // the item. The purchaseInFlight guard above serializes this player's buys.
    await saveInventoryItem(player.id, item.id);
    owned.add(item.id);
    if (body.currency === "coins") player.coins -= item.price;
    if (body.currency === "gems") player.gems -= item.price;
    await recordTransaction(player, item.currency === "coins" ? "coins" : "gems", -item.price, `خرید ${item.name}`);
    await saveProfile(player);
    res.json(
        PurchaseShopItemResponse.parse({
          item: { ...item, owned: true },
          coins: player.coins,
          gems: player.gems,
          message: `آیتم «${item.name}» به کلکسیون شما اضافه شد.`,
        }),
    );
  } finally {
    purchaseInFlight.delete(player.id);
  }
});

// --- Manual / admin-assisted purchases (spec §9-§12) -----------------------

router.post(
  "/purchases/requests",
  requireAuth,
  rateLimit({ name: "purchase.request", message: "درخواست‌های خرید زیاد پشت هم مجاز نیست؛ کمی صبر کن." }),
  async (req, res) => {
    const request = req as AuthedRequest;
    const body = CreatePurchaseRequestBody.parse(req.body);
    const product = findProduct(body.productKey);
    if (!product) {
      res.status(400).json({ error: "محصول ناشناخته است." });
      return;
    }
    if (!["XTR", "TON", "MANUAL"].includes(body.currency)) {
      res.status(400).json({ error: "روش پرداخت پشتیبانی نمی‌شود." });
      return;
    }
    if (product.vipOnly && !isVipActive(request.player!)) {
      res.status(403).json({ error: "این آیتم فقط برای اعضای VIP است." });
      return;
    }
    const starsPrice = product.starsPrice ?? 0;
    const created = await createPurchaseRequest({
      player: request.player!,
      productKey: product.id,
      productName: product.name,
      category: product.category,
      price: starsPrice > 0 && body.currency === "XTR" ? starsPrice : product.price,
      currency: body.currency,
    });
    res.json(CreatePurchaseRequestResponse.parse(created));
  },
);

router.get("/purchases/my", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  res.json(ListMyPurchaseRequestsResponse.parse(await myPurchaseRequests(request.player!.id)));
});

router.post("/purchases/my/:requestCode/cancel", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const code = String(req.params.requestCode ?? "");
  const result = await cancelOwnPurchaseRequest(request.player!.id, code);
  if (!result.ok) {
    res.status(400).json({ error: result.message });
    return;
  }
  res.json(CancelMyPurchaseRequestResponse.parse({ ok: result.ok, message: result.message }));
});

// Admin web-app views / transitions (same state machine the bot commands use).
// --- REM-002 test hook: simulate a dead database (TEST-004) ------------------
// Admin-gated. When enabled, saveProfile/saveMatch throw BEFORE touching
// Postgres, so the smoke suite can prove a failed write is visible (503,
// Persian) instead of silently swallowed. Never enabled in production.
router.post("/admin/test-tools/db-failure", requireAuth, requireAdmin, async (req, res) => {
  const body = (req.body ?? {}) as { enabled?: boolean };
  const enabled = Boolean(body.enabled);
  setDbFailureInjection(enabled);
  res.json({ ok: true, dbFailureInjection: isDbFailureInjectionEnabled() });
});

// --- REM-004 test hook: fail the GDPR delete mid-transaction (TEST-008) ------
// Admin-gated. Arms a table key at which the deletion loop throws inside the
// open transaction (earlier tables already deleted), so the smoke suite can
// prove the ROLLBACK leaves the account fully intact. Never enabled in prod.
router.post("/admin/test-tools/gdpr-delete-injection", requireAuth, requireAdmin, async (req, res) => {
  const body = (req.body ?? {}) as { table?: string | null };
  setGdprDeleteFailureInjection(typeof body.table === "string" ? body.table : null);
  res.json({ ok: true, injectAt: isGdprDeleteFailureInjection() });
});

router.get("/admin/purchase-requests", requireAuth, requireAdmin, async (_req, res) => {
  res.json(ListAllPurchaseRequestsResponse.parse(await listPurchaseRequestsAdmin()));
});

router.post(
  "/admin/purchase-requests/:requestCode/status",
  requireAuth,
  requireAdmin,
  async (req, res) => {
    const body = TransitionPurchaseRequestBody.parse(req.body);
    if (!isPurchaseState(body.status)) {
      res.status(400).json({ error: "وضعیت ناشناخته است." });
      return;
    }
    const result = await transitionPurchaseRequest({
      code: String(req.params.requestCode ?? ""),
      next: body.status,
      note: body.note,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.message });
      return;
    }
    res.json(TransitionPurchaseRequestResponse.parse({ ok: result.ok, message: result.message }));
  },
);

router.post(
  "/profile/equip",
  requireAuth,
  rateLimit({ name: "profile.equip", message: "زیاد سریع لباس عوض نکن؛ کمی صبر کن." }),
  async (req, res) => {
    const request = req as AuthedRequest;
    const body = EquipItemBody.parse(req.body);
    const player = request.player!;
    const item = shopItems.find((candidate) => candidate.id === body.itemId);
    if (!item) {
      res.status(400).json({ error: "Item not found" });
      return;
    }
    const slot = EQUIP_SLOTS[item.category];
    if (!slot) {
      res.status(400).json({ error: "این آیتم قابل پوشیدن نیست." });
      return;
    }
    const owned = await ownedItems(player.id);
    if (!owned.has(item.id)) {
      res.status(403).json({ error: "این آیتم مال تو نیست؛ اول آن را بخر." });
      return;
    }
    player[slot] = item.id;
    await saveProfile(player);
    if (slot === "equippedCardBack") {
      for (const match of allMatches()) {
        const seat = match.players.find((member) => member.playerId === player.id);
        if (!seat) continue;
        seat.equippedCardBack = item.id;
        await saveMatch(match);
        broadcastMatch(match);
      }
    }
    res.json(EquipItemResponse.parse(await profileResponse(player)));
  },
);

router.get("/profile/inventory", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const player = request.player!;
  const owned = await ownedItems(player.id);
  res.json(
    GetMyInventoryResponse.parse({
      items: shopItems.map((item) => ({ ...item, owned: owned.has(item.id) })),
      equipped: {
        cardBack: player.equippedCardBack ?? null,
        table: player.equippedTable ?? null,
        frame: player.equippedFrame ?? null,
        chatBubble: player.equippedChatBubble ?? null,
        kootEffect: player.equippedKootEffect ?? null,
        tableProp: player.equippedTableProp ?? null,
        phrasePack: player.equippedPhrasePack ?? null,
        banner: player.equippedBanner ?? null,
      },
    }),
  );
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

router.post("/quick-match/join", requireAuth, rateLimit({ name: "quickMatch.join", message: "برای بازی سریع چند لحظه صبر کن." }), async (req, res) => {
  const request = req as AuthedRequest;
  const player = request.player!;
  if (quickBotStartPending.has(player.id)) {
    res.status(409).json({ error: "میز ربات‌ها در حال آماده شدن است." });
    return;
  }
  if (rooms.some((room) => room.members.some((member) => member.playerId === player.id))) {
    res.status(400).json({ error: "اول از اتاق فعلی‌ات خارج شو." });
    return;
  }
  const body = JoinQuickMatchBody.safeParse(req.body ?? {});
  const ranked = body.success ? !!body.data.ranked : false;
  joinQueue(player.id, player.displayName, ranked);
  player.quickJoins = (player.quickJoins ?? 0) + 1;
  await playerStore.persist(player);
  await tryQuickMatch();
  await trackMission(player.id, "quickJoined");
  await evaluateAchievements(player, { quickJoined: true });
  res.json(JoinQuickMatchResponse.parse(statusFor(player.id)));
});

// Casual queue only: an explicit opt-in after 5 seconds, never for ranked.
router.post("/quick-match/play-bots", requireAuth, rateLimit({ name: "quickMatch.playBots", message: "کمی صبر کن و دوباره امتحان کن." }), async (req, res) => {
  const player = (req as AuthedRequest).player!;
  if (quickBotStartPending.has(player.id)) {
    res.status(409).json({ error: "میز ربات‌ها در حال آماده شدن است." });
    return;
  }
  const entry = takeBotOffer(player.id);
  if (!entry) {
    res.status(409).json({ error: "بعد از ۵ ثانیه انتظار در صف بازی سریع غیررتبه‌ای می‌توانی بازی با ربات را انتخاب کنی." });
    return;
  }
  quickBotStartPending.add(player.id);
  const now = new Date().toISOString();
  const room: Room = {
    id: `room-${Date.now()}-qmb${nextQuickMatchCounter()}`,
    code: roomCode(),
    name: `بازی سریع ${new Intl.NumberFormat("fa-IR").format(quickMatchCounter)}`,
    mode: "بازی سریع", stake: 0,
    botFill: null, botFillCooldownUntil: null,
    host: player.displayName, hostPlayerId: player.id,
    players: 1, maxPlayers: 4, status: "در انتظار", createdAt: now,
    roomType: "QUICK_MATCH", visibility: "PUBLIC", joinToken: null,
    description: "", lastActivityAt: now, expiresAt: null,
    startedAt: null, finishedAt: null, closedAt: null, closeReason: null,
    members: [{ playerId: player.id, displayName: player.displayName, seat: 0, ready: true, connected: isOnline(player.id) }],
  };
  rooms.unshift(room);
  try {
    await fillRoomWithBots(room);
    await startRoomMatch(room);
    markMatched([player.id], room.id);
    broadcastQueue();
    res.json(GetQuickMatchStatusResponse.parse(statusFor(player.id)));
  } catch (error) {
    if (getMatch(room.id)) {
      // A late notification/audit failure must not undo an already started game.
      markMatched([player.id], room.id);
      broadcastQueue();
      res.json(GetQuickMatchStatusResponse.parse(statusFor(player.id)));
      return;
    }
    removeRoomById(room.id);
    await deleteRoom(room.id);
    clearMatchedRoom(room.id); // REM-011 (defensive; temp room is never marked)
    restoreBotOffer(entry);
    broadcastQueue();
    throw error;
  } finally {
    quickBotStartPending.delete(player.id);
  }
});

router.post("/quick-match/leave", requireAuth, (_req, res) => {
  const request = _req as AuthedRequest;
  leaveQueue(request.player!.id);
  broadcastQueue();
  res.json(LeaveQuickMatchResponse.parse(statusFor(request.player!.id)));
});

router.get("/quick-match/status", requireAuth, (req, res) => {
  const request = req as AuthedRequest;
  res.json(GetQuickMatchStatusResponse.parse(statusFor(request.player!.id)));
});

router.get("/quick-match/events", requireAuth, sseConnectLimiter, (req, res) => {
  const request = req as AuthedRequest;
  const playerId = request.player!.id;
  attachQuickMatchStream(playerId, res, (stream) => {
    stream.write(
      `event: quick-match\ndata: ${JSON.stringify(GetQuickMatchStatusResponse.parse(statusFor(playerId)))}\n\n`,
    );
  });
});

// --- Progression: history, achievements, missions ---------------------------

router.get("/matches/history", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const matches = await matchHistoryFor(request.player!.id);
  const summary = await matchSummaryFor(request.player!.id);
  res.json(ListMyMatchHistoryResponse.parse({ matches, summary }));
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

// --- Notifications --------------------------------------------------------------

router.get("/notifications", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  res.json(ListMyNotificationsResponse.parse(await notificationsFor(request.player!.id)));
});

router.post("/notifications/read-all", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  await markNotificationsRead(request.player!.id);
  res.json({ ok: true });
});

// --- Friends -------------------------------------------------------------------

router.get("/friends", requireAuth, async (req, res) => {
  const me = (req as AuthedRequest).player!;
  const ids = await friendIdsFor(me.id);
  const entries = [];
  for (const id of ids) {
    let player = await playerStore.get(id);
    if (!player) {
      const persisted = await findProfile(id);
      if (persisted) player = { ...persisted, isGuest: id.startsWith("guest-"), createdAt: "" };
    }
    if (!player) continue;
    entries.push({
      playerId: id,
      displayName: player.displayName,
      level: player.level,
      levelTitle: player.levelTitle,
      rating: player.rating,
      wins: player.wins,
      online: isOnline(id),
    });
  }
  res.json(ListMyFriendsResponse.parse(entries));
});

router.post("/friends", requireAuth, async (req, res) => {
  const me = (req as AuthedRequest).player!;
  const body = AddFriendBody.parse(req.body);
  const query = (body.query ?? "").trim();
  if (!query) {
    res.status(400).json({ error: "نام یا شناسه بازیکن را بنویس." });
    return;
  }
  if (query === me.displayName || query === me.id) {
    res.status(400).json({ error: "خودت را نمی‌توانی به فهرست دوستان اضافه کنی." });
    return;
  }
  // Exact id match wins; otherwise the first live player with that display name.
  let target: Player | null =
    playerStore.list().find((candidate) => candidate.id === query) ??
    playerStore.list().find((candidate) => candidate.displayName === query) ??
    null;
  if (!target) {
    const persisted = (await listPersistedProfiles()).find(
      (candidate) => candidate.id === query || candidate.displayName === query,
    );
    if (persisted) target = { ...persisted, isGuest: persisted.id.startsWith("guest-"), createdAt: "" };
  }
  if (!target) {
    res.status(400).json({ error: "بازیکنی با این نام پیدا نشد." });
    return;
  }
  const existing = await friendIdsFor(me.id);
  if (existing.includes(target.id)) {
    res.status(400).json({ error: "این بازیکن از قبل دوستت است." });
    return;
  }
  await addFriendFor(me.id, target.id);
  await notify(target.id, "social", `${me.displayName} شما را به فهرست دوستانش اضافه کرد.`);
  res.json(
    AddFriendResponse.parse({
      playerId: target.id,
      displayName: target.displayName,
      level: target.level,
      levelTitle: target.levelTitle,
      rating: target.rating,
      wins: target.wins,
      online: isOnline(target.id),
    }),
  );
});

router.delete("/friends/:playerId", requireAuth, async (req, res) => {
  const me = (req as AuthedRequest).player!;
  const params = RemoveFriendParams.parse(req.params);
  await removeFriendFor(me.id, params.playerId);
  res.json({ ok: true });
});

router.get("/partners", requireAuth, async (req, res) => {
  const me = (req as AuthedRequest).player!;
  const { inbound, outbound } = pendingInvitationsFor(me.id);
  res.json(GetMyPartnershipResponse.parse({
    partnership: await partnershipView(me.id),
    invitations: {
      inbound: await Promise.all(inbound.map((row) => invitationView(row))),
      outbound: await Promise.all(outbound.map((row) => invitationView(row))),
    },
  }));
});

router.post(
  "/partners/invitations",
  requireAuth,
  rateLimit({ name: "partners.invite", message: "برای دعوت یار چند لحظه صبر کن." }),
  async (req, res) => {
    const me = (req as AuthedRequest).player!;
    const parsed = InvitePartnerBody.safeParse(req.body ?? {});
    const query = ((parsed.success ? parsed.data.query : "") ?? "").trim();
    if (!query) {
      res.status(400).json({ error: "نام یا شناسه بازیکن را بنویس." });
      return;
    }
    if (query === me.displayName || query === me.id) {
      res.status(400).json({ error: "خودت را نمی‌توانی یار خودت انتخاب کنی." });
      return;
    }
    let target = playerStore.list().find((candidate) => candidate.id === query)
      ?? playerStore.list().find((candidate) => candidate.displayName === query)
      ?? null;
    if (!target) {
      const persisted = (await listPersistedProfiles()).find(
        (candidate) => candidate.id === query || candidate.displayName === query,
      );
      target = persisted ? { ...persisted, isGuest: persisted.id.startsWith("guest-"), createdAt: "" } : null;
    }
    if (!target) {
      res.status(400).json({ error: "بازیکنی با این نام پیدا نشد." });
      return;
    }
    const result = await invitePartnership(me.id, target.id);
    if (!result.ok) {
      const errors: Record<string, string> = {
        self: "خودت را نمی‌توانی یار خودت انتخاب کنی.",
        active: "تو یا این بازیکن از قبل یار دیگری دارید.",
        pending: "یک دعوت یاری برای این بازیکن از قبل باز است.",
      };
      res.status(400).json({ error: errors[result.code] });
      return;
    }
    await notify(target.id, "social", `${me.displayName} تو را به یاری دعوت کرد.`, "برای پذیرفتن به بخش «یار من» در نمایه برو.");
    res.json(InvitePartnerResponse.parse({ id: result.partnership.id, toId: target.id, toName: target.displayName }));
  },
);

router.post("/partners/invitations/:id/accept", requireAuth, async (req, res) => {
  const me = (req as AuthedRequest).player!;
  const { id } = AcceptPartnerInvitationParams.parse(req.params);
  const result = await acceptPartnership(id, me.id);
  if (!result.ok) {
    const errors: Record<string, string> = {
      missing: "چنین دعوتی پیدا نشد.",
      forbidden: "این دعوت برای تو نیست.",
      stale: "یاری از قبل تشکیل شده؛ دعوت باطل شد.",
    };
    res.status(400).json({ error: errors[result.code] });
    return;
  }
  await notify(result.partnership.invitedById, "social", "دعوت یاری‌ات پذیرفته شد!", `${me.displayName} یار تو شد.`);
  res.json(AcceptPartnerInvitationResponse.parse({ ok: true }));
});

router.post("/partners/invitations/:id/decline", requireAuth, async (req, res) => {
  const me = (req as AuthedRequest).player!;
  const { id } = DeclinePartnerInvitationParams.parse(req.params);
  const dismissed = await declinePartnership(id, me.id);
  if (!dismissed) {
    res.status(400).json({ error: "چنین دعوتی پیدا نشد." });
    return;
  }
  res.json(DeclinePartnerInvitationResponse.parse({ ok: true }));
});

router.delete("/partners", requireAuth, async (req, res) => {
  const me = (req as AuthedRequest).player!;
  const freed = await dissolvePartnership(me.id);
  if (!freed) {
    res.status(400).json({ error: "یار فعالی نداری." });
    return;
  }
  await notify(freed, "social", `${me.displayName} یاری‌اش را پایان داد.`, "می‌توانی یار تازه‌ای انتخاب کنی.");
  res.json(DissolvePartnershipResponse.parse({ ok: true }));
});

router.get("/rankings/partners", requireAuth, async (_req, res) => {
  const rows = listPartnerships()
    .filter((row) => row.status === "active")
    .sort((a, b) => b.partnerRating - a.partnerRating || b.wins - a.wins)
    .slice(0, 12);
  res.json(ListPartnerRankingsResponse.parse(await Promise.all(rows.map(async (row) => ({
    playerA: await partnerNameFor(row.playerAId),
    playerB: await partnerNameFor(row.playerBId),
    rating: row.partnerRating,
    wins: row.wins,
    losses: row.losses,
    winRate: partnerWinRate(row.wins, row.losses),
  })))));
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

// --- Clans (Phase 6) ---------------------------------------------------------
router.get("/clans", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const clans = await listClans(request.player!.id);
  res.json(ListClansResponse.parse(clans));
});

router.post("/clans", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const input = CreateClanBody.parse(req.body);
  try {
    const clan = await createClan(request.player!, input);
    res.json(CreateClanResponse.parse({
      id: clan.id,
      name: clan.name,
      badge: clan.badge,
      description: clan.description,
      members: clan.members,
      points: clan.points,
      mine: clan.mine,
      roster: clan.roster,
    }));
  } catch (error) {
    respondWithCaughtError(res, error);
  }
});

router.get("/clans/:clanId", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const params = GetClanParams.parse(req.params);
  const clan = await getClan(params.clanId, (playerId) => playerStore.get(playerId), request.player!.id);
  if (!clan) {
    res.status(404).json({ error: "کلان پیدا نشد." });
    return;
  }
  res.json(GetClanResponse.parse({
    id: clan.id,
    name: clan.name,
    badge: clan.badge,
    description: clan.description,
    members: clan.members,
    points: clan.points,
    mine: clan.mine,
    roster: clan.roster,
  }));
});

router.post("/clans/:clanId/join", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const params = JoinClanParams.parse(req.params);
  try {
    const clan = await joinClan(request.player!, params.clanId, (playerId) => playerStore.get(playerId));
    res.json(JoinClanResponse.parse({
      id: clan.id,
      name: clan.name,
      badge: clan.badge,
      description: clan.description,
      members: clan.members,
      points: clan.points,
      mine: clan.mine,
      roster: clan.roster,
    }));
  } catch (error) {
    respondWithCaughtError(res, error);
  }
});

router.post("/clans/:clanId/leave", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const params = LeaveClanParams.parse(req.params);
  try {
    await leaveClan(request.player!, params.clanId);
    res.json(LeaveClanResponse.parse({ ok: true }));
  } catch (error) {
    respondWithCaughtError(res, error);
  }
});

// --- Room invitations (Phase 6) ---------------------------------------------
router.post("/rooms/:roomId/invite", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const params = InviteFriendToRoomParams.parse(req.params);
  const body = InviteFriendToRoomBody.parse(req.body);
  const player = request.player!;
  const room = rooms.find((item) => item.id === params.roomId);
  if (!room) {
    res.status(404).json({ error: "Room not found" });
    return;
  }
  if (!room.members.some((member) => member.playerId === player.id)) {
    res.status(400).json({ error: "عضو این میز نیستی." });
    return;
  }
  if (room.players >= room.maxPlayers) {
    res.status(400).json({ error: "این میز پُر است." });
    return;
  }
  const friendIds = await friendIdsFor(player.id);
  if (!friendIds.includes(body.friendId)) {
    res.status(400).json({ error: "این بازیکن در فهرست دوستانت نیست." });
    return;
  }
  await notify(body.friendId, "invite", `${player.displayName} به میز «${room.name}» دعوتت کرد`, `کد میز ${room.code} — از لابی وارد شو.`);
  res.json({ ok: true });
});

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

// --- Telegram Stars purchases (Phase 6) --------------------------------------
router.post("/shop/stars/purchase", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const body = PurchaseWithStarsBody.parse(req.body);
  const item = findProduct(body.itemId);
  if (!item || !item.starsPrice) {
    res.status(400).json({ error: "این آیتم با ستاره قابل خرید نیست." });
    return;
  }
  // Phase 24: VIP-exclusive contents cannot be bought without an active VIP.
  if (item.vipOnly && !isVipActive(request.player!)) {
    res.status(403).json({ error: "این آیتم فقط برای اعضای VIP است." });
    return;
  }
  if (item.kind === "bundle" && (item.contents ?? []).some((contentId) => findProduct(contentId)?.vipOnly) && !isVipActive(request.player!)) {
    res.status(403).json({ error: "این بسته فقط برای اعضای VIP است." });
    return;
  }
  const botToken = env.telegramBotToken;
  if (!botToken) {
    res.status(400).json({ error: "خرید با ستاره فقط درون اپلیکیشن تلگرام فعال است." });
    return;
  }
  try {
    const response = await fetch(`https://api.telegram.org/bot${botToken}/createInvoiceLink`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: item.name,
        description: item.description,
        payload: `shop:${item.id}:${request.player!.id}`,
        currency: "XTR",
        prices: [{ label: item.name, amount: item.starsPrice }],
      }),
    });
    const data = (await response.json()) as { ok: boolean; result?: string; description?: string };
    if (!data.ok || !data.result) {
      res.status(400).json({ error: data.description ?? "ساخت فاکتور ستاره ناموفق بود." });
      return;
    }
    res.json(PurchaseWithStarsResponse.parse({ invoiceLink: data.result, itemId: item.id }));
  } catch {
    res.status(400).json({ error: "ارتباط با تلگرام برقرار نشد." });
  }
});

router.post("/reports", requireAuth, rateLimit({ name: "reports.create", message: "گزارش‌های زیاد پشت هم مجاز نیست؛ کمی صبر کن." }), async (req, res) => {
  const request = req as AuthedRequest;
  const body = ReportAbuseBody.parse(req.body);
  const player = request.player!;
  const duplicate = abuseReportsStore.find(
    (entry) =>
      entry.reporterId === player.id &&
      entry.targetType === body.targetType &&
      entry.targetId === body.targetId &&
      entry.status === "open",
  );
  if (duplicate) {
    res.status(400).json({ error: "گزارش شما قبلاً ثبت شده و در حال بررسی است." });
    return;
  }
  const entry: ReportSnapshot = {
    id: `rep-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    reporterId: player.id,
    targetType: body.targetType,
    targetId: body.targetId,
    reason: body.reason,
    note: body.note ?? "",
    status: "open",
    resolution: "",
    resolvedBy: null,
    createdAt: new Date().toISOString(),
    resolvedAt: null,
  };
  abuseReportsStore.unshift(entry);
  if (abuseReportsStore.length > 500) abuseReportsStore.length = 500;
  await saveReport(entry);
  res.json(ReportAbuseResponse.parse(entry));
});

// Phase 25: retention/funnel counters computed from existing persistence data.
/** Why recent Telegram initData validations failed (latest first) — admin only. */
router.get("/admin/telegram-auth-diagnostics", requireAuth, requireAdmin, async (_req, res) => {
  res.json({ failures: recentTelegramValidationFailures() });
});

router.get("/admin/analytics", requireAuth, requireAdmin, async (_req, res) => {
  const pool = persistencePool();
  if (!pool) {
    res.status(503).json({ error: "این سرویس نیازمند پایگاه داده است." });
    return;
  }
  res.json(GetAdminAnalyticsResponse.parse(await computeAdminAnalytics(pool)));
});

router.get("/admin/reports", requireAuth, requireAdmin, async (_req, res) => {
  res.json(ListAbuseReportsResponse.parse(abuseReportsStore.slice(0, 100)));
});

router.post("/admin/reports/:reportId/resolve", requireAuth, requireAdmin, async (req, res) => {
  const request = req as AuthedRequest;
  const reportId = String(req.params["reportId"] ?? "");
  const body = ResolveAbuseReportBody.parse(req.body);
  const entry = abuseReportsStore.find((item) => item.id === reportId);
  if (!entry) {
    res.status(404).json({ error: "گزارش پیدا نشد." });
    return;
  }
  entry.status = "resolved";
  entry.resolution = body.resolution;
  entry.resolvedBy = request.player!.id;
  entry.resolvedAt = new Date().toISOString();
  await updateReport(entry);
  await audit(request.player!.id, "report.resolve", "report", entry.id, { resolution: body.resolution });
  res.json(ResolveAbuseReportResponse.parse(entry));
});

router.post("/admin/rooms/:roomId/close", requireAuth, requireAdmin, async (req, res) => {
  const request = req as AuthedRequest;
  const parsed = CloseRoomAsAdminParams.parse(req.params);
  const room = rooms.find((item) => item.id === parsed.roomId);
  if (!room) {
    res.status(404).json({ error: "میز پیدا نشد." });
    return;
  }
  const memberIds = room.members.map((member) => member.playerId);
  removeMatch(room.id);
  cancelAllTimers(room.id);
  removeRoomById(room.id);
  clearMatchedRoom(room.id); // REM-011
  await deleteRoom(room.id);
  for (const memberId of memberIds) {
    await notify(memberId, "room.closed", `میز «${room.name}» توسط مدیریت بسته شد`, "در صورت مشکل، با پشتیبانی تماس بگیرید.");
  }
  await audit(request.player!.id, "room.close", "room", room.id, { code: room.code, name: room.name });
  res.json({ closed: true });
});

router.post("/admin/players/:playerId/ban", requireAuth, requireAdmin, async (req, res) => {
  const request = req as AuthedRequest;
  const parsed = BanPlayerParams.parse(req.params);
  const body = BanPlayerBody.parse(req.body ?? {});
  const player = await playerStore.setBanned(parsed.playerId, true);
  if (!player) {
    res.status(404).json({ error: "بازیکن پیدا نشد." });
    return;
  }
  await notify(player.id, "account.banned", "حساب شما مسدود شد", body.reason ?? "");
  await audit(request.player!.id, "player.ban", "player", player.id, { reason: body.reason ?? "" });
  res.json({ banned: true });
});

router.post("/admin/players/:playerId/unban", requireAuth, requireAdmin, async (req, res) => {
  const request = req as AuthedRequest;
  const parsed = UnbanPlayerParams.parse(req.params);
  const player = await playerStore.setBanned(parsed.playerId, false);
  if (!player) {
    res.status(404).json({ error: "بازیکن پیدا نشد." });
    return;
  }
  await notify(player.id, "account.unbanned", "حساب شما بازگردانده شد", "خوش آمدی!");
  await audit(request.player!.id, "player.unban", "player", player.id);
  res.json({ banned: false });
});

router.post("/admin/players/:playerId/grant", requireAuth, requireAdmin, async (req, res) => {
  const request = req as AuthedRequest;
  const parsed = GrantCurrencyParams.parse(req.params);
  const body = GrantCurrencyBody.parse(req.body ?? {});
  let player: Player;
  try {
    player = await playerStore.touch(parsed.playerId);
  } catch {
    res.status(404).json({ error: "بازیکن پیدا نشد." });
    return;
  }
  const coins = body.coins ?? 0;
  const gems = body.gems ?? 0;
  if (coins > 0) {
    player.coins += coins;
    await recordTransaction(player, "coins", coins, body.reason ?? "هدیه مدیریت");
  }
  if (gems > 0) {
    player.gems += gems;
    await recordTransaction(player, "gems", gems, body.reason ?? "هدیه مدیریت");
  }
  await playerStore.persist(player);
  await notify(player.id, "admin.grant", "هدیه‌ای از طرف مدیریت دریافت کردی", `${coins} سکه و ${gems} الماس.`);
  await audit(request.player!.id, "player.grant", "player", player.id, { coins, gems, reason: body.reason ?? "" });
  res.json(GrantCurrencyResponse.parse({ coins: player.coins, gems: player.gems }));
});

router.get("/admin/audit", requireAuth, requireAdmin, async (_req, res) => {
  res.json(ListAuditLogsResponse.parse(auditTrail.slice(0, 100)));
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
