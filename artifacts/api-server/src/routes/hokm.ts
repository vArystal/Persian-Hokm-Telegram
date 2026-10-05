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

type Room = {
  id: string;
  code: string;
  name: string;
  mode: string;
  stake: number;
  host: string;
  hostPlayerId: string;
  players: number;
  maxPlayers: number;
  status: string;
  createdAt: string;
  /** Active bot-fill proposal (null = no live proposal). Unranked rooms only. */
  botFill: { proposedAt: string; votes: Record<string, boolean> } | null;
  /** Until when a declined proposal must not be re-asked. */
  botFillCooldownUntil: string | null;
  members: Array<{
    playerId: string;
    displayName: string;
    seat: number;
    ready: boolean;
    connected: boolean;
    isBot?: boolean;
  }>;
  // --- Friends-room lobby rewrite (2026-09-21) ----------------------------
  /** FRIENDS = browsable lobby room; QUICK_MATCH/RANKED are queue-internal. */
  roomType: "FRIENDS" | "QUICK_MATCH" | "RANKED";
  /** PUBLIC = listed in the Friends Rooms browser; PRIVATE = code/link only. */
  visibility: "PUBLIC" | "PRIVATE";
  /** Cryptographically random deep-link token (FRIENDS rooms only). */
  joinToken: string | null;
  /** Short public description (moderated). */
  description: string;
  /** Last genuine user action — drives waiting/empty expiry (spec §21). */
  lastActivityAt: string;
  /** Lifecycle deadline: finished-room close or waiting expiry (ISO). */
  expiresAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  closedAt: string | null;
  /** HOST | INACTIVITY_TIMEOUT | EMPTY_TIMEOUT | FINISHED_TIMEOUT | ADMIN. */
  closeReason: string | null;
  /** Transient (never persisted): when the waiting room's host went offline. */
  hostOfflineSince?: string | null;
};

type DailyRewardState = {
  day: number;
  totalDays: number;
  claimed: boolean;
  rewardCoins: number;
  label: string;
  nextReward: number;
  claimedDate: string;
};

const DAILY_REWARD_COINS = [150, 200, 250, 300, 400, 500, 800];

/** Real rooms created by authenticated players. */
let rooms: Room[] = [];
const dailyRewards = new Map<string, DailyRewardState>();
const inventory = new Map<string, Set<string>>();
const activityLog: Array<{ id: string; text: string; time: string }> = [];

const pushActivity = (text: string) => {
  activityLog.unshift({
    id: `activity-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text,
    time: "همین حالا",
  });
  if (activityLog.length > 20) activityLog.length = 20;
};

const roomCode = () => Math.random().toString(36).slice(2, 8).toUpperCase();

// --- Friends-room lobby rewrite (2026-09-21) --------------------------------
//
// Configurable lifecycle (spec §20): production defaults, overridable via env
// so tests can shrink them. Never hard-coded into the frontend.
const ROOM_WAITING_EXPIRY_MS = env.roomWaitingExpiryMs;
const ROOM_EMPTY_EXPIRY_MS = env.roomEmptyExpiryMs;
const ROOM_FINISHED_CLOSE_MS = env.roomFinishedCloseMs;
const ROOM_HOST_GRACE_MS = env.roomHostGraceMs;
const ROOM_MAX_ACTIVE_PER_HOST = env.roomMaxActivePerHost;

/** Unambiguous alphabet for human-typed codes (no O/0, I/1, L — spec §8). */
const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const roomCodeUnambiguous = () => {
  let code = "";
  const bytes = cryptoRandomBytes(6);
  for (let index = 0; index < 6; index += 1) {
    code += ROOM_CODE_ALPHABET[bytes[index] % ROOM_CODE_ALPHABET.length];
  }
  return code;
};

/** Cryptographically random deep-link token (never derived from ids). */
const roomJoinToken = () => cryptoRandomBytes(24).toString("hex");

const WAITING_STATUSES = ["در انتظار", "آماده‌ی شروع"];

/** A room can accept new players only while pre-game, open and not full. */
function roomJoinable(room: Room): boolean {
  return (
    room.roomType === "FRIENDS" &&
    !room.closedAt &&
    WAITING_STATUSES.includes(room.status) &&
    room.members.length < room.maxPlayers
  );
}

const roomNotExpired = (room: Room) =>
  !room.expiresAt || new Date(room.expiresAt).getTime() > Date.now();

/** Lobby browser list: public FRIENDS rooms in a joinable family only (spec §29). */
function roomBrowseable(room: Room): boolean {
  return (
    room.roomType === "FRIENDS" &&
    room.visibility === "PUBLIC" &&
    !room.closedAt &&
    roomNotExpired(room) &&
    WAITING_STATUSES.includes(room.status)
  );
}

/** Deep-link builder: bot username comes from getMe (never hard-coded). */
let botUsernameCache: string | null | undefined;
async function getBotUsername(): Promise<string | null> {
  if (botUsernameCache !== undefined) return botUsernameCache;
  const override = env.telegramBotUsername;
  if (override) {
    botUsernameCache = override;
    return override;
  }
  const token = env.telegramBotToken;
  if (!token) {
    botUsernameCache = null;
    return null;
  }
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/getMe`);
    const payload = (await response.json()) as { ok?: boolean; result?: { username?: string } };
    botUsernameCache = payload.ok ? payload.result?.username ?? null : null;
  } catch {
    botUsernameCache = null;
  }
  return botUsernameCache;
}

/** Build the Telegram Mini App deep link for a private/public room token. */
async function roomDeepLink(token: string): Promise<string> {
  const username = await getBotUsername();
  return username ? `https://t.me/${username}?startapp=room_${token}` : "";
}

/**
 * Structured audit (DB audit_logs — authoritative) + async Telegram admin
 * notification (decorated, best-effort). Room operations never fail because
 * the admin channel is down (spec §57). Returns the correlation id.
 */
async function roomAudit(
  action: string,
  opts: {
    actorId?: string;
    actorName?: string;
    room?: Room;
    gameId?: string;
    title: string;
    icon?: "success" | "info" | "warning" | "error" | "security";
    level?: "ERROR" | "WARNING" | "INFO" | "DEBUG";
    meta?: Record<string, unknown>;
  },
): Promise<string> {
  const correlationId = `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const meta = {
    roomName: opts.room?.name,
    roomType: opts.room?.roomType,
    visibility: opts.room?.visibility,
    status: opts.room?.status,
    code: opts.room?.code,
    actorName: opts.actorName,
    gameId: opts.gameId,
    ...opts.meta,
  };
  await audit(opts.actorId ?? "system", action, "room", opts.room?.id ?? "", meta);
  adminNotify({
    action,
    title: opts.title,
    icon: opts.icon ?? "info",
    level: opts.level ?? "INFO",
    userName: opts.actorName,
    userId: opts.actorId,
    roomName: opts.room?.name,
    roomIdShort: opts.room?.id,
    gameId: opts.gameId,
    correlationId,
    lines: Object.entries(meta)
      .filter(([key, value]) => !["roomName", "roomType", "actorName"].includes(key) && value !== undefined && value !== null)
      .map(([key, value]) => [key, String(value).slice(0, 200)] as [string, string]),
  });
  return correlationId;
}

/** Close + remove a room permanently (host close, expiry, finished cap). */
async function closeAndRemoveRoom(room: Room, reason: string, actorId?: string, actorName?: string) {
  room.status = "بسته";
  room.closedAt = new Date().toISOString();
  room.closeReason = reason;
  room.expiresAt = new Date().toISOString();
  const memberIds = room.members.map((member) => member.playerId);
  rooms = rooms.filter((item) => item.id !== room.id);
  cancelAllTimers(room.id);
  removeMatch(room.id);
  clearMatchedRoom(room.id); // REM-011: no status may point at a closed room
  await persistRoom(room); // persist the closed state, then delete the operational row
  await deleteRoom(room.id);
  await roomAudit("room.closed", {
    actorId,
    actorName,
    room,
    title: reason === "HOST" ? "ROOM CLOSED" : reason === "ADMIN" ? "ROOM CANCELLED" : "ROOM EXPIRED",
    icon: reason === "HOST" ? "success" : "warning",
    meta: { reason, action: "CLOSE_ROOM", members: memberIds.length },
  });
  for (const memberId of memberIds) {
    if (memberId.startsWith("bot-")) continue;
    await notify(memberId, "room.closed", `میز «${room.name}» بسته شد`, reason === "HOST" ? "میزبان میز را بست." : "این میز به‌دلیل عدم فعالیت بسته شد.");
  }
}

/** Shared seat-assignment for the three join paths (id / code / deep link). */
async function seatPlayerInRoom(room: Room, player: Player, source: "id" | "code" | "link"): Promise<Room> {
  if (room.members.some((member) => member.playerId === player.id)) {
    return room; // duplicate join is idempotent (spec §26)
  }
  // REM-011 (REL-004): seating a player at ANY table removes their
  // quick-match queue slot — they cannot be batched into a second room
  // while playing at this one, and their stale matched pointer (if any)
  // stops pointing at a table they abandoned.
  leaveQueue(player.id);
  broadcastQueue();
  const takenSeats = new Set(room.members.map((member) => member.seat));
  let seat = 0;
  while (takenSeats.has(seat)) seat += 1;
  room.members.push({
    playerId: player.id,
    displayName: player.displayName,
    seat,
    ready: false,
    connected: isOnline(player.id),
  });
  room.players = room.members.length;
  if (room.players === room.maxPlayers) room.status = "آماده‌ی شروع";
  room.lastActivityAt = new Date().toISOString();
  room.expiresAt = null;
  await persistRoom(room);
  pushActivity(`${player.displayName} به «${room.name}» پیوست`);
  broadcastRoom(room.id, () => roomSnapshot(room));
  await roomAudit("room.player_joined", {
    actorId: player.id,
    actorName: player.displayName,
    room,
    title: "PLAYER JOINED",
    icon: "success",
    meta: { source, players: room.players, capacity: room.maxPlayers },
  });
  return room;
}

const todayKey = () => new Date().toISOString().slice(0, 10);
const PERSIAN_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷"];
const formatDayNumber = (day: number) => PERSIAN_DIGITS[day - 1] ?? String(day);

async function rewardFor(playerId: string): Promise<DailyRewardState> {
  const today = todayKey();
  let existing = dailyRewards.get(playerId);
  if (!existing) {
    const persisted = await findRewardState(playerId);
    if (persisted) {
      existing = {
        day: persisted.day,
        totalDays: 7,
        claimed: true,
        rewardCoins: 0,
        label: "",
        nextReward: 0,
        claimedDate: persisted.claimedDate,
      };
      dailyRewards.set(playerId, existing);
    }
  }
  if (existing && existing.claimedDate === today) {
    return existing;
  }
  if (!existing || !existing.claimed) {
    return {
      day: existing?.claimed ? 1 : existing?.day ?? 1,
      totalDays: 7,
      claimed: false,
      rewardCoins: DAILY_REWARD_COINS[0],
      label: "سکه‌ی روز اول",
      nextReward: DAILY_REWARD_COINS[1],
      claimedDate: "",
    };
  }
  const nextDay = (existing.day % 7) + 1;
  return {
    day: nextDay,
    totalDays: 7,
    claimed: false,
    rewardCoins: DAILY_REWARD_COINS[nextDay - 1],
    label: `سکه‌ی روز ${nextDay}`,
    nextReward: DAILY_REWARD_COINS[nextDay % 7],
    claimedDate: "",
  };
}

async function ownedItems(playerId: string): Promise<Set<string>> {
  // Admin deliveries and Stars grants happen outside this route. DB-backed
  // inventory must be read afresh, or a warm cache hides newly granted items.
  // Keep the original in-memory fallback for development without a database.
  if (persistencePool()) {
    const owned = new Set(await listInventory(playerId));
    owned.add("frame-eslimi");
    return owned;
  }
  let owned = inventory.get(playerId);
  if (!owned) {
    owned = new Set(["frame-eslimi"]);
    inventory.set(playerId, owned);
  }
  return owned;
}

// ---------------------------------------------------------------------------
// Boot / hydration
// ---------------------------------------------------------------------------

export async function hydratePersistentState() {
  await initPersistence();
  // bot seats are synthetic filler, not players — purge their orphaned
  // persisted profiles at boot so they never surface as fake data.
  {
    const botIds = await listBotProfileIds();
    if (botIds.length > 0) {
      const pool = persistencePool();
      if (pool) {
        const purged = await purgeBotProfiles(pool, botIds);
        logger.info({ purged }, "Purged persisted bot profiles");
      }
    }
  }
  await hydratePartnerships();
  rooms = await hydrateRooms([]);
  await seedModerationState();

  initBotMaintenance();
  initTimers({
    onMatchChange: (match) => broadcastMatch(match),
    // A hand finished by a turn-timeout auto-play settles exactly like a
    // manual play: hand rewards, then the next hand (only while the room
    // is still full — otherwise the match pauses until players return).
    onHandComplete: (match) => {
      void (async () => {
        await settleHand(match);
        const room = rooms.find((item) => item.id === match.id);
        if (room && room.members.length === room.maxPlayers) scheduleNextHand(match.id);
        else cancelAllTimers(match.id);
      })().catch((error) => {
        // REM-002 deliberate best-effort (docs/persistence-policy.md): this
        // runs from a turn/hand timer — no HTTP response to answer with. The
        // in-memory match stays live; a failed profile/match write logs a
        // structured error here and self-heals on the next successful save.
        logger.error({ err: error, tableId: match.id, action: "handComplete" }, "Background hand settlement failed");
      });
    },
    // A match finished entirely by timeouts: settle hand + match, tear
    // timers down, and sync the room status so the lobby reflects the end.
    onGameComplete: (match) => {
      void (async () => {
        await settleHand(match);
        await settleMatch(match);
        cancelAllTimers(match.id);
        const room = rooms.find((item) => item.id === match.id);
        if (room) {
          room.status = "پایان بازی";
          room.finishedAt = new Date().toISOString();
          room.lastActivityAt = room.finishedAt;
          // Finished rooms become non-joinable immediately and are force-
          // closed after the configurable post-match window (spec §17/§20).
          room.expiresAt = new Date(Date.now() + ROOM_FINISHED_CLOSE_MS).toISOString();
          await persistRoom(room);
          broadcastRoom(room.id, () => roomSnapshot(room));
          await roomAudit("match.finished", {
            room,
            gameId: room.id,
            title: "MATCH FINISHED",
            icon: "success",
            meta: {
              winner: match.matchWinner ?? "",
              scoreBlue: match.handsWon?.blue ?? 0,
              scoreRed: match.handsWon?.red ?? 0,
              closeAfterMs: ROOM_FINISHED_CLOSE_MS,
            },
          });
        }
      })().catch((error) => {
        // REM-002 deliberate best-effort (docs/persistence-policy.md): timer
        // context — no HTTP response. Structured log; next successful save
        // re-persists whatever was missed.
        logger.error({ err: error, tableId: match.id, action: "gameComplete" }, "Background match settlement failed");
      });
    },
  });
  const savedMatches = await hydrateAllMatches<MatchState>();
  // REM-010 (REL-005): restore a match only when its owning room still
  // exists. A crash between room delete and match delete (or a manual DB
  // edit) can leave an orphan match that would otherwise arm turn/hand
  // timers for a table nobody can reach, keep re-persisting forever, and
  // inflate the liveTables count. Choice: orphans are SKIPPED with one
  // WARN per match and NOT deleted from game_matches — an un-restored row
  // is inert, while boot-time deletion is irreversible and cannot tell a
  // true orphan from a temporarily missing room row (partial restore or
  // manual recovery in progress). Statuses considered stay exactly as
  // hydrateAllMatches defines (در جریان / در انتظار حکم).
  const hydratedRoomIds = new Set(rooms.map((room) => room.id));
  for (const match of savedMatches) {
    if (!hydratedRoomIds.has(match.id)) {
      logger.warn({ tableId: match.id, status: match.status }, "Skipping orphaned match at boot — owning room not found");
      continue;
    }
    // states persisted by older builds lack the phase-16/17 seat fields;
    // normalize so snapshots and turn timers never trip over them
    for (const seat of match.players ?? []) {
      seat.isBot ??= false;
      seat.disconnectedAt ??= null;
    }
    restoreMatch(match);
    logger.info({ tableId: match.id, status: match.status }, "Restored persisted match");
    if (match.status === "پایان دست" && !match.matchWinner) scheduleNextHand(match.id);
    else if (match.status === "در انتظار حکم" || match.status === "در جریان") armTurnTimer(match);
  }

  const persistedPlayers = await listPersistedProfiles();
  for (const profile of persistedPlayers) {
    await playerStore.registerPersisted(profile);
  }

  onPresenceChange((playerId) => {
    for (const room of rooms) {
      if (room.members.some((member) => member.playerId === playerId)) {
        broadcastRoom(room.id, () => roomSnapshot(room));
      }
    }
    const match = matchOfPlayer(playerId);
    if (match) broadcastMatch(match);
  });
}

function matchOfPlayer(playerId: string): MatchState | undefined {
  for (const room of rooms) {
    const match = getMatch(room.id);
    if (match?.players.some((player) => player.playerId === playerId)) return match;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function roomSnapshot(room: Room): Room {
  return {
    ...room,
    // API boundary: joinToken is a membership secret. It is broadcast on
    // /lobby/events and returned by every room response, so it must NEVER ride
    // the snapshot — the only legitimate consumer is GET /rooms/:id/invite
    // (member-gated, reads room.joinToken directly). persistRoom re-attaches
    // the real token because the persistence layer still needs it.
    joinToken: null,
    botFill: room.botFill ?? null,
    botFillCooldownUntil: room.botFillCooldownUntil ?? null,
    members: room.members.map((member) => ({
      ...member,
      connected: isOnline(member.playerId),
    })),
  };
}

function broadcastMatch(match: MatchState) {
  broadcastTable(match.id, (viewerId) =>
    GetTableStateResponse.parse(viewFor(match, viewerId, isOnline)),
  );
}

async function persistRoom(room: Room) {
  // roomSnapshot() strips joinToken for API consumers; persistence still
  // needs the real token (RoomSnapshot.joinToken is persistence-only).
  await saveRoom({ ...roomSnapshot(room), joinToken: room.joinToken });
}

async function profileResponse(player: Player) {
  const achievements = await achievementStats(player.id);
  return GetMyProfileResponse.parse({
    id: player.id,
    displayName: player.displayName,
    handle: player.handle,
    level: player.level,
    levelTitle: player.levelTitle,
    xp: player.xp,
    xpToNext: player.xpToNext,
    coins: player.coins,
    gems: player.gems,
    rating: player.rating,
    wins: player.wins,
    koots: player.koots,
    streak: player.streak,
    equippedCardBack: player.equippedCardBack ?? null,
    equippedTable: player.equippedTable ?? null,
    equippedFrame: player.equippedFrame ?? null,
    equippedChatBubble: player.equippedChatBubble ?? null,
    equippedKootEffect: player.equippedKootEffect ?? null,
    equippedTableProp: player.equippedTableProp ?? null,
    equippedPhrasePack: player.equippedPhrasePack ?? null,
    equippedBanner: player.equippedBanner ?? null,
    locale: player.locale ?? "fa",
    isAdmin: isAdminPlayer(player),
    vipActive: isVipActive(player),
    vipUntil: player.vipUntil ?? null,
    achievementsUnlocked: achievements.unlocked,
    achievementsTotal: achievements.total,
    achievementsPercent: achievements.percent,
  });
}

async function openSession(
  res: Response,
  player: Player,
  isGuest: boolean,
  extras?: { nameGenerated?: boolean; suggestedName?: string | null },
) {
  const { token, payload } = createSessionToken(player.id, isGuest);
  await saveSession({
    id: payload.jti,
    playerId: player.id,
    isGuest,
    issuedAt: new Date(payload.iat * 1000),
    expiresAt: new Date(payload.exp * 1000),
  });
  res.json({
    token,
    player: await profileResponse(player),
    isGuest,
    ...(extras?.nameGenerated !== undefined ? { nameGenerated: extras.nameGenerated } : {}),
    ...(extras?.suggestedName !== undefined ? { suggestedName: extras.suggestedName } : {}),
  });
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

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

/** Per-player in-flight create guard (idempotency, spec §71). */
const roomCreateInFlight = new Set<string>();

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

/**
 * Start the room's match (shared by the host /start endpoint and the
 * unanimous bot-fill approval). Assumes the room is full and everyone is
 * ready. Throws PlayError on stake problems.
 */
async function startRoomMatch(room: Room): Promise<void> {
  // P29 fix: claim the room synchronously. A double-tapped /start (or /start
  // racing the unanimous bot-fill approval) used to debit every member's
  // stake twice because this function had no status guard.
  // REM-002 (TEST-007): a rival start that lost the race must FAIL visibly
  // (409) — the old silent `return` let the caller answer 200 "started" for
  // a room another request had already started. The status transition itself
  // is unchanged: first caller claims "در حال بازی" synchronously before any
  // await, so exactly one request can ever win.
  if (room.status !== "در انتظار" && room.status !== "آماده‌ی شروع") {
    throw new PlayError("این میز از قبل شروع شده است.", 409);
  }
  room.status = "در حال بازی";
  if (room.stake > 0) {
    // Single-pass guarantee: every member's balance is CHECKED and DEBITED in
    // one pass over the room (one playerStore.get per member). There is no
    // window between the two old for-loops where a member could go below the
    // stake after being validated, and if any member fails mid-pass, everyone
    // debited so far is refunded below before the room is released — the room
    // never ends up holding coins without a live match.
    const debited: Player[] = [];
    try {
      for (const member of room.members) {
        const seated = await playerStore.get(member.playerId);
        if (!seated || seated.isBot) continue;
        if (seated.coins < room.stake) {
          throw new PlayError("سکه کافی برای شرط این میز نداری.", 400);
        }
        seated.coins -= room.stake;
        await recordTransaction(seated, "coins", -room.stake, "شرط ورود به بازی");
        await playerStore.persist(seated);
        debited.push(seated);
      }
    } catch (error) {
      for (const player of debited) {
        player.coins += room.stake;
        try {
          await recordTransaction(player, "coins", room.stake, "بازگشت شرط میز");
          await playerStore.persist(player);
        } catch (refundError) {
          logger.warn({ err: refundError, playerId: player.id }, "Stake refund failed");
        }
      }
      room.status = "در انتظار"; // release the claim so the room stays startable
      throw error;
    }
  }
  const match = createMatch({
    tableId: room.id,
    roomName: room.name,
    code: room.code,
    mode: room.mode,
    stake: room.stake,
    ranked: 0,
    members: await Promise.all(
      room.members.map(async (member) => ({
        ...member,
        equippedCardBack: (await playerStore.get(member.playerId))?.equippedCardBack ?? null,
        equippedTableProp: (await playerStore.get(member.playerId))?.equippedTableProp ?? null,
        equippedPhrasePack: (await playerStore.get(member.playerId))?.equippedPhrasePack ?? null,
      })),
    ),
  });
  if (isShelemMode(room.mode)) {
    startShelemBidding(match);
  }
  await putMatch(match);
  armTurnTimer(match);
  room.startedAt = new Date().toISOString();
  room.lastActivityAt = room.startedAt;
  room.expiresAt = null;
  room.hostOfflineSince = null;
  await persistRoom(room);
  pushActivity(`میز «${room.name}» شروع شد`);
  broadcastRoom(room.id, () => roomSnapshot(room));
  broadcastMatch(match);
  await roomAudit("match.started", {
    actorId: room.hostPlayerId,
    actorName: room.host,
    room,
    gameId: room.id,
    title: "MATCH STARTED",
    icon: "success",
    meta: { mode: room.mode, stake: room.stake, visibility: room.visibility, players: room.players },
  });
}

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
    rooms = rooms.filter((item) => item.id !== room.id);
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

// --- Bot fill (unranked rooms only, phases 16/17) ----------------------------
//
// Bots never join automatically. After BOT_FILL_WAIT_SECONDS without a full
// room, every seated player is asked; the room fills with bots only when ALL
// of them approve. Declining re-cools the proposal.

export const BOT_FILL_WAIT_SECONDS = env.botFillWaitSeconds;
export const RECONNECT_GRACE_SECONDS = env.reconnectGraceSeconds;
const BOT_SWEEP_INTERVAL_MS = env.botSweepIntervalMs;
const BOT_NAMES = ["ربات سیمرغ", "ربات هما", "ربات سروش", "ربات انقا"];

/** Fill every empty seat with a ready bot. Room becomes startable. */
async function fillRoomWithBots(room: Room) {
  const taken = new Set(room.members.map((member) => member.seat));
  let botIndex = 0;
  for (let seat = 0; seat < room.maxPlayers && room.members.length < room.maxPlayers; seat += 1) {
    if (taken.has(seat)) continue;
    const bot = playerStore.createBot(BOT_NAMES[botIndex % BOT_NAMES.length]);
    botIndex += 1;
    room.members.push({
      playerId: bot.id,
      displayName: bot.displayName,
      seat,
      ready: true,
      connected: true,
      isBot: true,
    });
  }
  room.players = room.members.length;
  room.status = "آماده‌ی شروع";
  room.botFill = null;
  await persistRoom(room);
  pushActivity(`میز «${room.name}» با ربات کامل شد و شروع شد`);
}

let botSweepTimer: NodeJS.Timeout | null = null;

/** Start the periodic bot/grace maintenance sweep (idempotent). */
export function initBotMaintenance() {
  if (botSweepTimer) return;
  if (BOT_FILL_WAIT_SECONDS <= 0 && RECONNECT_GRACE_SECONDS <= 0) return;
  botSweepTimer = setInterval(() => {
    void botMaintenanceTick().catch((error) => {
      logger.warn({ err: error }, "Bot maintenance tick failed");
    });
  }, BOT_SWEEP_INTERVAL_MS);
}

/** Ladder payout settlement throttle — the ledger makes re-runs harmless. */
let lastLadderPayoutCheck = 0;

async function botMaintenanceTick() {
  const now = Date.now();
  // Weekly/monthly Top-5 ladder payouts fire once per period rollover
  // (spec §3) — checked at most every 5 minutes, idempotent via ledger.
  if (now - lastLadderPayoutCheck > 5 * 60_000) {
    lastLadderPayoutCheck = now;
    void settleLadderPayouts().catch((error) => {
      logger.warn({ err: error }, "Ladder payout sweep failed");
    });
  }
  // (1) propose bot fill for stale, still-unfilled rooms
  for (const room of rooms) {
    if (room.status !== "در انتظار" && room.status !== "آماده‌ی شروع") continue;
    if (room.members.length >= room.maxPlayers) {
      if (room.botFill) {
        room.botFill = null;
        await persistRoom(room);
        broadcastRoom(room.id, () => roomSnapshot(room));
      }
      continue;
    }
    if (room.botFill) continue;
    if (room.botFillCooldownUntil && now < new Date(room.botFillCooldownUntil).getTime()) continue;
    if (now - new Date(room.createdAt).getTime() < BOT_FILL_WAIT_SECONDS * 1000) continue;
    room.botFill = { proposedAt: new Date().toISOString(), votes: {} };
    await persistRoom(room);
    broadcastRoom(room.id, () => roomSnapshot(room));
  }
  // (2) reconnect grace on unranked matches: hold + auto-play, then replace
  for (const match of allMatches()) {
    if (match.ranked === 1 || match.status === "پایان بازی") continue;
    for (const seat of match.players) {
      if (seat.isBot) continue;
      const online = isOnline(seat.playerId);
      if (!online && !seat.disconnectedAt) {
        seat.disconnectedAt = new Date().toISOString();
        armTurnTimer(match);
        broadcastMatch(match);
      } else if (online && seat.disconnectedAt) {
        seat.disconnectedAt = null;
        pushChat(match, "system", "سیستم", `${seat.name} به میز برگشت!`);
        armTurnTimer(match);
        broadcastMatch(match);
      } else if (seat.disconnectedAt) {
        const goneMs = now - new Date(seat.disconnectedAt).getTime();
        if (goneMs >= RECONNECT_GRACE_SECONDS * 1000) {
          const bot = playerStore.createBot(BOT_NAMES[seat.seat % BOT_NAMES.length]);
          try {
            await replaceSeatWithBot(match, seat.seat, bot.id, bot.displayName);
            pushChat(match, "system", "سیستم", `${seat.name} برنگشت؛ ربات جایش را گرفت.`);
            armTurnTimer(match);
            broadcastMatch(match);
          } catch (error) {
            // REM-002: one room's failed write (e.g. saveMatch re-threw a
            // persistence failure) must not abort the rest of the sweep —
            // the in-memory seat replacement already happened; the next
            // successful save re-persists it. Deliberate best-effort.
            logger.error({ err: error, tableId: match.id, action: "botReplaceSweep" }, "Bot seat replacement persistence failed; continuing sweep");
          }
        }
      }
    }
  }
  // (3) collect finished rooms nobody is watching anymore, so the lobby
  // never fills with dead "پایان بازی" husks nobody can rejoin
  for (const room of [...rooms]) {
    if (room.status !== "پایان بازی") continue;
    if (room.members.some((member) => isOnline(member.playerId))) continue;
    rooms = rooms.filter((item) => item.id !== room.id);
    cancelAllTimers(room.id);
    removeMatch(room.id);
    clearMatchedRoom(room.id); // REM-011
    await deleteRoom(room.id);
    logger.info({ roomId: room.id, name: room.name }, "Collected finished room nobody is watching");
  }
  // (4) friends-room lifecycle (2026-09-21 rewrite): host-disconnect
  // handover, waiting/empty inactivity expiry, and the finished-room hard
  // close. Configurable via ROOM_* env; same sweep process, no duplicate
  // cleanup systems (spec §22).
  for (const room of [...rooms]) {
    if (room.roomType !== "FRIENDS" || room.closedAt) continue;
    // (4a) finished hard cap: a finished room must not stay joinable or
    // listed forever (spec §17) — force close once the post-match window
    // has elapsed, even if someone still has the page open.
    if (room.status === "پایان بازی") {
      if (room.expiresAt && now >= new Date(room.expiresAt).getTime()) {
        await closeAndRemoveRoom(room, "FINISHED_TIMEOUT");
      }
      continue;
    }
    if (!WAITING_STATUSES.includes(room.status)) continue;
    // (4b) deterministic host-disconnect rule (spec §24): after the grace
    // period with the host gone, hand the room to the earliest-joined
    // online human; if nobody is around, the inactivity expiry below closes it.
    const hostOnline = isOnline(room.hostPlayerId);
    if (hostOnline) {
      room.hostOfflineSince = null;
    } else if (!room.hostOfflineSince) {
      room.hostOfflineSince = new Date().toISOString();
    } else if (now - new Date(room.hostOfflineSince).getTime() >= ROOM_HOST_GRACE_MS) {
      const heir = room.members.find(
        (member) => member.playerId !== room.hostPlayerId && !member.isBot && isOnline(member.playerId),
      );
      if (heir) {
        const previousHostId = room.hostPlayerId;
        room.hostPlayerId = heir.playerId;
        room.host = heir.displayName;
        room.hostOfflineSince = null;
        await persistRoom(room);
        broadcastRoom(room.id, () => roomSnapshot(room));
        await roomAudit("room.host_changed", {
          actorId: "system",
          room,
          title: "HOST CHANGED",
          icon: "warning",
          meta: { previousHostId, newHostId: heir.playerId, newHostName: heir.displayName, source: "disconnect" },
        });
        pushActivity(`میزبانی «${room.name}» به ${heir.displayName} واگذار شد`);
      }
    }
    // (4c) empty-room expiry (spec §20: 5 minutes default).
    if (room.members.length === 0) {
      if (now - new Date(room.lastActivityAt).getTime() >= ROOM_EMPTY_EXPIRY_MS) {
        await closeAndRemoveRoom(room, "EMPTY_TIMEOUT");
      }
      continue;
    }
    // (4d) waiting-room inactivity expiry (spec §20: 30 minutes default).
    if (now - new Date(room.lastActivityAt).getTime() >= ROOM_WAITING_EXPIRY_MS) {
      await closeAndRemoveRoom(room, "INACTIVITY_TIMEOUT");
    }
  }
}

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

// REM-006 (API-005/REL-003): every SSE /events route shares one dedicated
// connect budget (prod: 20/min per player) so a reconnect storm can never
// eat the global request budget. Keyed on the authenticated player, so it
// must sit AFTER requireAuth.
const sseConnectLimiter = rateLimit({
  name: "sse.connect",
  message: "اتصال‌های زنده زیاد شده؛ چند لحظه صبر کن و دوباره وصل شو.",
});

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

/** Shared Telegram Stars (XTR) invoice-link helper for Phase 24 purchases. */
async function createStarsInvoice(params: {
  title: string;
  description: string;
  payload: string;
  amount: number;
}): Promise<string | null> {
  const botToken = env.telegramBotToken;
  if (!botToken) return null;
  let data: { ok: boolean; result?: string; description?: string };
  try {
    const response = await fetch(`https://api.telegram.org/bot${botToken}/createInvoiceLink`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: params.title,
        description: params.description,
        payload: params.payload,
        currency: "XTR",
        prices: [{ label: params.title, amount: params.amount }],
      }),
    });
    // A non-2xx (or non-JSON body) means Telegram is unreachable or rejecting —
    // surface the friendly Persian error, never a raw 500.
    if (!response.ok) throw new Error("ارتباط با تلگرام برقرار نشد.");
    data = (await response.json()) as { ok: boolean; result?: string; description?: string };
  } catch {
    // Network error or undecodable body (captive portal, proxy garbage, …).
    throw new Error("ارتباط با تلگرام برقرار نشد.");
  }
  if (!data.ok || !data.result) throw new Error(data.description ?? "ساخت فاکتور ستاره ناموفق بود.");
  return data.result;
}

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

/** Resolve a referral code to its owner, hydrating their profile if needed. */
async function findReferrerByCode(code: string): Promise<Player | null> {
  const persisted = await findProfileByReferralCode(code);
  if (!persisted) return null;
  try {
    return await playerStore.touch(persisted.id);
  } catch {
    return null;
  }
}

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

async function settleHand(match: MatchState) {
  const winnerTeam = match.winners;
  if (!winnerTeam) return;
  // Phase 18: consecutive-hakem run across the hands of this match
  const hakemSeat = match.hakemId ? match.players.find((seat) => seat.playerId === match.hakemId) : undefined;
  if (hakemSeat) {
    match.hakemRun = match.previousHakemSeat === hakemSeat.seat ? (match.hakemRun ?? 0) + 1 : 1;
    match.previousHakemSeat = hakemSeat.seat;
  }
  // Phase 18: teams trailing 0-3+ become comeback-eligible
  const trail = match.comebackTrail ?? {};
  if ((match.handsWon.red ?? 0) === 0 && match.handsWon.blue >= 3) trail.red = true;
  if ((match.handsWon.blue ?? 0) === 0 && match.handsWon.red >= 3) trail.blue = true;
  match.comebackTrail = trail;
  const loserTeam = winnerTeam === "blue" ? "red" : "blue";
  const perfectHand = match.teamScores[loserTeam] === 0;
  const clock = tehranNow();
  for (const seat of match.players) {
    // Bot replacement swaps seat.playerId mid-hand; per-hand credit goes to
    // the human who occupied the seat when the hand was dealt. (The
    // hand-start occupant may itself be a bot — the isBot guard below skips
    // those.)
    const creditId = seat.handStartPlayerId ?? seat.playerId;
    const player = await playerStore.get(creditId);
    if (!player || player.isBot) continue;
    const won = seat.team === winnerTeam;
    const handCoins = won ? 40 : 10;
    player.coins += handCoins;
    await recordTransaction(player, "coins", handCoins, "پاداش پایان دست");
    await playerStore.awardXp(player, won ? 50 : 15);
    if (won) await trackMission(player.id, "handWon");
    // --- Phase 18 achievement counters ---------------------------------------
    player.handsPlayed = (player.handsPlayed ?? 0) + 1;
    player.tricksPlayed = (player.tricksPlayed ?? 0) + 13; // one hand = 13 tricks per seat
    if (clock.hour < 5) player.nightHands = (player.nightHands ?? 0) + 1;
    else if (clock.hour < 8) player.morningHands = (player.morningHands ?? 0) + 1;
    const wasHakem =
      creditId === (hakemSeat?.handStartPlayerId ?? hakemSeat?.playerId);
    if (wasHakem) {
      player.hakemCount = (player.hakemCount ?? 0) + 1;
      player.bestHakemStreak = Math.max(player.bestHakemStreak ?? 0, match.hakemRun ?? 1);
    }
    // Phase 27: hands-won ladders + per-suit trump win counters.
    if (won) {
      player.handsWon = (player.handsWon ?? 0) + 1;
      if (wasHakem) player.hakemWins = (player.hakemWins ?? 0) + 1;
      if (match.trumpSuit) {
        const suitWins = { ...(player.trumpHandWins ?? {}) };
        suitWins[match.trumpSuit] = (suitWins[match.trumpSuit] ?? 0) + 1;
        player.trumpHandWins = suitWins;
      }
    }
    if (won && perfectHand) {
      player.perfectHands = (player.perfectHands ?? 0) + 1;
      if (wasHakem && hakemSeat?.team === winnerTeam) {
        player.perfectHakemHands = (player.perfectHakemHands ?? 0) + 1;
      }
    }
    if (won) {
      const partner = match.players.find((other) => other.team === seat.team && other.seat !== seat.seat);
      if (partner && !partner.isBot) {
        const partnerWins = { ...(player.partnerHandWins ?? {}) };
        partnerWins[partner.playerId] = (partnerWins[partner.playerId] ?? 0) + 1;
        player.partnerHandWins = partnerWins;
      }
    }
    // Phase 24: season-pass points for every settled hand.
    await awardPassPoints(player, PASS_POINTS_PER_HAND);
    await evaluateAchievements(player);
  }
  pushActivity(
    `دست ${match.handNumber} از بازی «${match.roomName}» به تیم ${winnerTeam === "blue" ? "آبی" : "قرمز"} رسید`,
  );
}

/** End-of-match payouts, stakes, history records, achievements, and notifications. */
async function settleMatch(match: MatchState) {
  const winnerTeam = match.matchWinner ?? match.winners;
  if (!winnerTeam) return;
  const season = currentSeason();
  const eventMultiplier = season.eventMultiplier;
  const loserHands = match.handsWon[winnerTeam === "blue" ? "red" : "blue"];
  const isKoot = loserHands === 0;
  const pot = match.stake > 0 ? match.stake * match.players.length : 0;
  const winnerIds = match.players.filter((seat) => seat.team === winnerTeam).map((seat) => seat.playerId);
  // (a) ONE batched profile load for every seat — was one playerStore.get()
  // per seat (plus one per Elo opponent inside the ranked branch): a DB
  // N+1 on every settled match.
  const playersById = await playerStore.getMany(match.players.map((seat) => seat.playerId));
  type SettlementTask = {
    player: Player;
    won: boolean;
    matchCoins: number;
    stakeShare: number;
    passPoints: number;
  };
  const tasks: SettlementTask[] = [];
  // REM-003 (BUG-003): SIMULTANEOUS Elo update. Snapshot every seat's rating
  // BEFORE the mutation loop — the ranked branch below computes each seat's
  // expected score purely from this snapshot, so the final deltas are
  // identical as a set regardless of which seat is processed first. (The old
  // code read opponent ratings from playersById, whose objects were already
  // mutated for earlier seats, making ranked deltas depend on seat order.)
  const ratingSnapshot = new Map(
    match.players.map((seat) => [seat.playerId, playersById.get(seat.playerId)?.rating ?? 0] as const),
  );
  // (b) Single sequential pass over the seats that mutates each player purely
  // in memory (coins, xp, rating, mission/achievement counters). No profile
  // loads and no persists happen inside this loop; the ranked Elo below reads
  // only the pre-settlement ratingSnapshot, never the mutating objects.
  for (const seat of match.players) {
    const player = playersById.get(seat.playerId);
    if (!player) continue;
    const won = seat.team === winnerTeam;
    const matchCoins = (won ? 750 + (isKoot ? 500 : 0) : 60) * eventMultiplier;
    player.coins += matchCoins;
    let stakeShare = 0;
    if (match.stake > 0 && won) {
      stakeShare = Math.floor(pot / 2);
      player.coins += stakeShare;
    }
    playerStore.applyXp(player, (won ? 400 : 150) * eventMultiplier);
    if (won) playerStore.applyWin(player, isKoot);
    else playerStore.applyLoss(player);
    // Phase 24: season-pass points for the finished match (bots excluded).
    const passPoints = !player.isBot && !seat.isBot ? (won ? PASS_POINTS_PER_WIN : PASS_POINTS_PER_LOSS) : 0;
    if (match.ranked === 1) {
      // Simultaneous Elo (REM-003): expected score from PRE-settlement
      // ratings only. applyWin/applyLoss above still adjust player.rating
      // by +12/−8 exactly as before, and this snapshot delta is applied on
      // top once per seat, with the floor of 0 unchanged.
      const opponents = match.players.filter((candidate) => candidate.team !== seat.team);
      const opponentRatings = opponents
        .map((opponent) => ratingSnapshot.get(opponent.playerId))
        .filter((rating): rating is number => typeof rating === "number");
      const ownRating = ratingSnapshot.get(seat.playerId) ?? player.rating;
      const delta = eloDelta(ownRating, opponentRatings, won);
      player.rating = Math.max(0, player.rating + delta);
    }
    if (!player.isBot) {
      // --- Phase 18 achievement counters -------------------------------------
      player.matchesPlayed = (player.matchesPlayed ?? 0) + 1;
      if (won && (match.comebackTrail?.[winnerTeam] ?? false)) {
        player.comebackWins = (player.comebackWins ?? 0) + 1;
      }
      if (!won && isKoot) player.kootLosses = (player.kootLosses ?? 0) + 1;
      if (won && match.stake > 0) player.stakeWins = (player.stakeWins ?? 0) + 1;
      if (match.ranked === 1) player.rankedMatches = (player.rankedMatches ?? 0) + 1;
    }
    tasks.push({ player, won, matchCoins, stakeShare, passPoints });
  }
  // (c) One parallel fan-out, one persist per player. Per-player ledger order
  // is preserved exactly (matchCoins → stake share → any achievement reward)
  // by awaiting each player's own work inside their task; only work across
  // DIFFERENT players runs concurrently.
  await Promise.all(
    tasks.map(async (task) => {
      const { player, won, matchCoins, stakeShare, passPoints } = task;
      await recordTransaction(player, "coins", matchCoins, won ? "پاداش برد بازی" : "پاداش مشارکت");
      if (stakeShare > 0) await recordTransaction(player, "coins", stakeShare, "برنده‌ی شرط بازی");
      if (passPoints > 0) await awardPassPoints(player, passPoints);
      if (won) await trackMission(player.id, "matchWon");
      await evaluateAchievements(player, { matchWon: won });
      await notify(
        player.id,
        "match",
        won ? (isKoot ? "کوت! چه برتری‌ای!" : "بازی را بردی!") : "این بازی را باختی",
        `میز «${match.roomName}» — ${match.handsWon.blue} به ${match.handsWon.red} در دست‌ها`,
      );
      await playerStore.persist(player);
    }),
  );
  await addClanPoints(winnerIds);
  await awardTournamentPoints(currentTournamentSeason(), winnerIds, match.handsWon[winnerTeam] * 2);
  await recordMatch({
    id: `record-${match.id}-${Date.now()}`,
    tableId: match.id,
    roomName: match.roomName,
    mode: match.mode,
    code: match.code,
    bluePlayerIds: match.players.filter((seat) => seat.team === "blue").map((seat) => seat.playerId),
    redPlayerIds: match.players.filter((seat) => seat.team === "red").map((seat) => seat.playerId),
    playerNames: match.players.map((seat) => ({ playerId: seat.playerId, displayName: seat.name })),
    handsBlue: match.handsWon.blue,
    handsRed: match.handsWon.red,
    winner: winnerTeam,
    playedAt: new Date().toISOString(),
    seasonId: season.id,
    ranked: match.ranked,
    stakeCoins: match.stake,
    playLog: match.playLog,
  });
  await settlePartnershipsForMatch(match);
  pushActivity(
    `بازی «${match.roomName}» تمام شد؛ تیم ${winnerTeam === "blue" ? "آبی" : "قرمز"} قهرمان شد (${match.handsWon.blue} - ${match.handsWon.red})`,
  );
}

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

// P29 fix: the owned-check is async, so a double-click used to slip a second
// debit through before the first purchase finished. One purchase per player
// at a time, in-process.
const purchaseInFlight = new Set<string>();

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

// --- Equipped cosmetics ------------------------------------------------------

/** Shop categories that map onto a profile equip slot. */
const EQUIP_SLOTS: Record<string, "equippedCardBack" | "equippedTable" | "equippedFrame" | "equippedChatBubble" | "equippedKootEffect" | "equippedTableProp" | "equippedPhrasePack" | "equippedBanner"> = {
  "پشت کارت": "equippedCardBack",
  "میز": "equippedTable",
  "قاب آواتار": "equippedFrame",
  "حباب گفتگو": "equippedChatBubble",
  "جشن کوت": "equippedKootEffect",
  // Phase 26 slots
  "لوازم میز": "equippedTableProp",
  "بسته‌ی جمله‌ها": "equippedPhrasePack",
  "بنر پروفایل": "equippedBanner",
};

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

// --- Table chat --------------------------------------------------------------

import { resolveQuickPhrase } from "../lib/quickphrases";

const chatRate = new Map<string, number[]>();
const CHAT_WINDOW_MS = 10_000;
const CHAT_MAX_PER_WINDOW = 5;
const CHAT_MAX_LENGTH = 280;

function withinChatRate(playerId: string): boolean {
  const now = Date.now();
  const stamps = (chatRate.get(playerId) ?? []).filter((stamp) => now - stamp < CHAT_WINDOW_MS);
  stamps.push(now);
  chatRate.set(playerId, stamps);
  return stamps.length <= CHAT_MAX_PER_WINDOW;
}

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

// --- Quick match --------------------------------------------------------------

let quickMatchCounter = 0;

function broadcastQueue() {
  broadcastQuickMatch((playerId) => GetQuickMatchStatusResponse.parse(statusFor(playerId)));
}

async function tryQuickMatch() {
  while (hasFullBatch()) {
    const batch = takeBatch();
    const host = batch[0];
    const room: Room = {
      id: `room-${Date.now()}-qm${++quickMatchCounter}`,
      code: roomCode(),
      name: `بازی سریع ${new Intl.NumberFormat("fa-IR").format(quickMatchCounter)}`,
      mode: "بازی سریع",
      stake: 0,
      botFill: null,
      botFillCooldownUntil: null,
      host: host.playerName,
      hostPlayerId: host.playerId,
      players: batch.length,
      maxPlayers: 4,
      status: "در حال بازی",
      createdAt: new Date().toISOString(),
      roomType: batch.every((entry) => entry.ranked) ? "RANKED" : "QUICK_MATCH",
      visibility: "PUBLIC",
      joinToken: null, // queue rooms are never deep-link joinable (spec §4)
      description: "",
      lastActivityAt: new Date().toISOString(),
      expiresAt: null,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      closedAt: null,
      closeReason: null,
      // Phase 23: partnered players in the same batch are seated across
      // from each other (seats 0+2 blue / 1+3 red) so "یار" pairs share a team.
      members: seatBatchForPartnerships(batch.map((entry) => entry.playerId)).map((playerId, seat) => ({
        playerId,
        displayName: batch.find((entry) => entry.playerId === playerId)!.playerName,
        seat,
        ready: true,
        connected: isOnline(playerId),
      })),
    };
    rooms.unshift(room);
    const match = createMatch({
      tableId: room.id,
      roomName: room.name,
      code: room.code,
      mode: room.mode,
      stake: room.stake,
      ranked: batch.every((entry) => entry.ranked) ? 1 : 0,
      members: await Promise.all(
        room.members.map(async (member) => ({
          ...member,
          equippedCardBack: (await playerStore.get(member.playerId))?.equippedCardBack ?? null,
          equippedTableProp: (await playerStore.get(member.playerId))?.equippedTableProp ?? null,
          equippedPhrasePack: (await playerStore.get(member.playerId))?.equippedPhrasePack ?? null,
        })),
      ),
    });
    await putMatch(match);
    armTurnTimer(match);
    await persistRoom(room);
    markMatched(batch.map((entry) => entry.playerId), room.id);
    pushActivity(`یک بازی سریع با کد ${room.code} شروع شد`);
    broadcastRoom(room.id, () => roomSnapshot(room));
    broadcastLobby(() => rooms.map(roomSnapshot));
  }
  broadcastQueue();
}

const quickBotStartPending = new Set<string>();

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
    id: `room-${Date.now()}-qmb${++quickMatchCounter}`,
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
    rooms = rooms.filter((candidate) => candidate.id !== room.id);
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

// --- Partnerships ("Yar", Phase 23) ----------------------------------------

/** Resolve a player's display name for partner views (live store first, then DB). */
async function partnerNameFor(id: string): Promise<string> {
  const live = await playerStore.get(id);
  if (live) return live.displayName;
  const persisted = (await listPersistedProfiles()).find((profile) => profile.id === id);
  return persisted?.displayName ?? id;
}

function partnerWinRate(wins: number, losses: number): number {
  const total = wins + losses;
  return total === 0 ? 0 : Number((wins / total).toFixed(3));
}

async function partnershipView(playerId: string) {
  const row = activePartnershipFor(playerId);
  if (!row) return null;
  const partnerId = row.playerAId === playerId ? row.playerBId : row.playerAId;
  return {
    id: row.id,
    partnerId,
    partnerName: await partnerNameFor(partnerId),
    partnerRating: row.partnerRating,
    wins: row.wins,
    losses: row.losses,
    winRate: partnerWinRate(row.wins, row.losses),
    invitedById: row.invitedById,
  };
}

function addresseeOf(row: { playerAId: string; playerBId: string; invitedById: string }): string {
  return row.invitedById === row.playerAId ? row.playerBId : row.playerAId;
}

async function invitationView(row: { id: string; playerAId: string; playerBId: string; invitedById: string }) {
  const toId = addresseeOf(row);
  return {
    id: row.id,
    fromId: row.invitedById,
    fromName: await partnerNameFor(row.invitedById),
    toId,
    toName: await partnerNameFor(toId),
  };
}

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

// --- Seasons (Phase 6) ------------------------------------------------------
let activeSeasonId: string | null = null;
/** Prevents two concurrent /seasons/current callers from double-settling. */
let seasonSettlementInFlight: Promise<void> | null = null;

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
          seasonSettlementInFlight = settle.finally(() => {
            if (seasonSettlementInFlight === settle) seasonSettlementInFlight = null;
          });
        }
        await seasonSettlementInFlight;
      }
    }
    activeSeasonId = season.id;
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

// --- Weekly tournament (Phase 6) ---------------------------------------------
const nameResolver = async (playerId: string): Promise<string | undefined> => (await playerStore.get(playerId))?.displayName;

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

// --- Helper used by the Telegram bot ---------------------------------------

/** Bot-side deep-link resolver: enough info to greet an invited player. */
export function describeRoomByToken(token: string): { name: string; code: string; open: boolean } | null {
  const room = rooms.find((item) => item.joinToken === token);
  if (!room || room.closedAt || room.roomType !== "FRIENDS") return null;
  return {
    name: room.name,
    code: room.code,
    open: WAITING_STATUSES.includes(room.status) && room.members.length < room.maxPlayers,
  };
}

export function describeOpenRooms(): string {
  const open = rooms.filter((room) => roomBrowseable(room));
  if (open.length === 0) return "فعلاً اتاق بازی خالی نیست؛ با «بازی سریع» یک میز تازه بساز.";
  return open
    .slice(0, 5)
    .map((room) => `• ${room.name} — ${room.players} از ${room.maxPlayers} بازیکن · کد ${room.code}`)
    .join("\n");
}

// --- Phase 7: abuse reports, admin controls, audit & monitoring ------------

const abuseReportsStore: ReportSnapshot[] = [];
const auditTrail: AuditSnapshot[] = [];

/** Hydrate moderation state from the database (no-op in memory mode). */
async function seedModerationState() {
  const persistedReports = await listReports(200);
  for (const entry of persistedReports.reverse()) abuseReportsStore.push(entry);
  const persistedAudit = await listAudit(500);
  for (const entry of persistedAudit.reverse()) auditTrail.push(entry);
}

async function audit(actorId: string, action: string, targetType: string, targetId: string, meta: Record<string, unknown> = {}) {
  const entry: AuditSnapshot = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    actorId,
    action,
    targetType,
    targetId,
    meta,
    createdAt: new Date().toISOString(),
  };
  auditTrail.unshift(entry);
  if (auditTrail.length > 500) auditTrail.length = 500;
  await recordAudit(entry);
}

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
  rooms = rooms.filter((item) => item.id !== room.id);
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
