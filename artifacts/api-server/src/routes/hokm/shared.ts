// OPT-1 (ARCH-005): cross-cutting state & helpers shared by the hokm
// route modules. Extracted verbatim from routes/hokm.ts — do not edit
// behavior here; the route-registry baseline guards the mounted surface.

import { env } from "../../lib/env";
import { festivalCalendar } from "../../lib/iran-calendar";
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
  touchPlayerLastSeen,
  publicIdFor,
  playerIdByPublicId,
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
  sweepOrphanRoomMembers,
  sweepOrphanMatchRecords,
  sweepOrphanClanMembers,
  sweepOrphanAbuseReports,
  loadAchievementMetricsInputs,
  deleteMatch,
} from "../../lib/persistence";
import { respondWithCaughtError, isPersistenceWriteError } from "../../lib/persistence-error";
import { computeAdminAnalytics } from "../../lib/analytics";
import {
  deletePlayerData,
  exportPlayerData,
  purgeBotProfiles,
  GDPR_DELETE_FAILURE_MESSAGE,
  isGdprDeleteError,
  setGdprDeleteFailureInjection,
  isGdprDeleteFailureInjection,
} from "../../lib/gdpr";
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
} from "../../lib/partners";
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
import { adminNotify } from "../../lib/adminlog";
import { allProducts, findProduct, shopItems, grantProduct } from "../../lib/shop";
import { computeLadder, ladderRewardConfig, parseLadderPeriod, settleLadderPayouts } from "../../lib/ladder";
import {
  cancelOwnPurchaseRequest,
  createPurchaseRequest,
  isPurchaseState,
  listPurchaseRequestsAdmin,
  myPurchaseRequests,
  persianPurchaseState,
  transitionPurchaseRequest,
} from "../../lib/purchases";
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
} from "../../lib/economy";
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
} from "../../lib/seasonpass";
import {
  clanIdFor,
  createClan,
  getClan,
  joinClan,
  leaveClan,
  addClanPoints,
  listClans,
} from "../../lib/clans";
import {
  claimWeeklyMission,
  weeklyMissions,
} from "../../lib/progression";
import { requireAuth, requireAdmin, type AuthedRequest } from "../../middlewares/auth";
import { rateLimit, activeRateLimitProfile } from "../../middlewares/rate-limit";
import { moderateText } from "../../lib/moderation";
import { snapshot as statsSnapshot } from "../../lib/stats";
import { isAdminPlayer, playerStore, referralCodeFor, type Player } from "../../auth/players";
import { createSessionToken } from "../../auth/tokens";
import { validateTelegramInitDataDetailed, recentTelegramValidationFailures } from "../../auth/telegram";
import { ensureTelegramIdentity } from "../../lib/account-identity";
import { InvalidNameError, validateGameName } from "../../lib/moderation";
import {
  isShelemMode,
  placeBid,
  startShelemBidding,
} from "../../game/shelem";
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
} from "../../game/matches";
import { eloDelta } from "../../game/elo";
import {
  activeTimerCounts,
  armTurnTimer,
  cancelAllTimers,
  cancelTurnTimer,
  HAND_BREAK_MS,
  initTimers,
  scheduleNextHand,
  TURN_TIMEOUT_MS,
} from "../../game/timers";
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
} from "../../lib/progression";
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
} from "../../game/quickmatch";
import { isOnline, markSeen, onlineCount, onPresenceChange } from "../../presence";
import { BOT_MOVE_DELAY_MS, replaceSeatWithBot } from "../../game/bot";
import {
  attachLobbyStream,
  attachQuickMatchStream,
  attachRoomStream,
  attachTableStream,
  broadcastLobby,
  broadcastQuickMatch,
  broadcastRoom,
  broadcastTable,
} from "../../realtime";
import { logger } from "../../lib/logger";

export type Room = {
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

export type DailyRewardState = {
  day: number;
  totalDays: number;
  claimed: boolean;
  rewardCoins: number;
  label: string;
  nextReward: number;
  claimedDate: string;
};

export const DAILY_REWARD_COINS = [150, 200, 250, 300, 400, 500, 800];

/** Real rooms created by authenticated players. */
export let rooms: Room[] = [];
export const dailyRewards = new Map<string, DailyRewardState>();
export const inventory = new Map<string, Set<string>>();
export const activityLog: Array<{ id: string; text: string; time: string }> = [];

export const pushActivity = (text: string) => {
  activityLog.unshift({
    id: `activity-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text,
    time: "همین حالا",
  });
  if (activityLog.length > 20) activityLog.length = 20;
};

export const roomCode = () => Math.random().toString(36).slice(2, 8).toUpperCase();

// --- Friends-room lobby rewrite (2026-09-21) --------------------------------
//
// Configurable lifecycle (spec §20): production defaults, overridable via env
// so tests can shrink them. Never hard-coded into the frontend.
export const ROOM_WAITING_EXPIRY_MS = env.roomWaitingExpiryMs;
export const ROOM_EMPTY_EXPIRY_MS = env.roomEmptyExpiryMs;
export const ROOM_FINISHED_CLOSE_MS = env.roomFinishedCloseMs;
export const ROOM_HOST_GRACE_MS = env.roomHostGraceMs;
export const ROOM_MAX_ACTIVE_PER_HOST = env.roomMaxActivePerHost;

/** Unambiguous alphabet for human-typed codes (no O/0, I/1, L — spec §8). */
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const roomCodeUnambiguous = () => {
  let code = "";
  const bytes = cryptoRandomBytes(6);
  for (let index = 0; index < 6; index += 1) {
    code += ROOM_CODE_ALPHABET[bytes[index] % ROOM_CODE_ALPHABET.length];
  }
  return code;
};

/** Cryptographically random deep-link token (never derived from ids). */
export const roomJoinToken = () => cryptoRandomBytes(24).toString("hex");

export const WAITING_STATUSES = ["در انتظار", "آماده‌ی شروع"];

/** A room can accept new players only while pre-game, open and not full. */
export function roomJoinable(room: Room): boolean {
  return (
    room.roomType === "FRIENDS" &&
    !room.closedAt &&
    WAITING_STATUSES.includes(room.status) &&
    room.members.length < room.maxPlayers
  );
}

export const roomNotExpired = (room: Room) =>
  !room.expiresAt || new Date(room.expiresAt).getTime() > Date.now();

/** Lobby browser list: public FRIENDS rooms in a joinable family only (spec §29). */
export function roomBrowseable(room: Room): boolean {
  return (
    room.roomType === "FRIENDS" &&
    room.visibility === "PUBLIC" &&
    !room.closedAt &&
    roomNotExpired(room) &&
    WAITING_STATUSES.includes(room.status)
  );
}

/** Deep-link builder: bot username comes from getMe (never hard-coded). */
export let botUsernameCache: string | null | undefined;
export async function getBotUsername(): Promise<string | null> {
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
export async function roomDeepLink(token: string): Promise<string> {
  const username = await getBotUsername();
  return username ? `https://t.me/${username}?startapp=room_${token}` : "";
}

/**
 * Structured audit (DB audit_logs — authoritative) + async Telegram admin
 * notification (decorated, best-effort). Room operations never fail because
 * the admin channel is down (spec §57). Returns the correlation id.
 */
export async function roomAudit(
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
export async function closeAndRemoveRoom(room: Room, reason: string, actorId?: string, actorName?: string) {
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
export async function seatPlayerInRoom(room: Room, player: Player, source: "id" | "code" | "link"): Promise<Room> {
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

export const todayKey = () => new Date().toISOString().slice(0, 10);
export const PERSIAN_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷"];
export const formatDayNumber = (day: number) => PERSIAN_DIGITS[day - 1] ?? String(day);

export async function rewardFor(playerId: string): Promise<DailyRewardState> {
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

export async function ownedItems(playerId: string): Promise<Set<string>> {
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
    // A persisted match whose seats are ALL bots is an abandoned game the
    // old build kept auto-playing — restoring it would arm turn timers for
    // a "fake" table nobody plays. Skip it; the reconnect-grace sweep
    // pattern below never sees it, and the room closes via its own
    // lifecycle (inactivity/finished close) once the match is inert.
    for (const seat of match.players ?? []) {
      seat.isBot ??= false;
    }
    if ((match.players ?? []).length > 0 && (match.players ?? []).every((seat) => seat.isBot)) {
      logger.warn({ tableId: match.id, status: match.status }, "Skipping bot-only match at boot — abandoned game, no human seats");
      continue;
    }
    // states persisted by older builds lack the phase-16/17 seat fields;
    // normalize so snapshots and turn timers never trip over them
    for (const seat of match.players ?? []) {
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

  // OPT-2: one orphan sweep right after hydration, before traffic. The
  // throttle is seeded so the first tick does not immediately re-run it.
  lastOrphanSweepAt = Date.now();
  await sweepOrphanRows("boot").catch((error) => {
    logger.warn({ err: error }, "Boot orphan sweep failed");
  });
}

export function matchOfPlayer(playerId: string): MatchState | undefined {
  for (const room of rooms) {
    const match = getMatch(room.id);
    if (match?.players.some((player) => player.playerId === playerId)) return match;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function roomSnapshot(room: Room): Room {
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

export function broadcastMatch(match: MatchState) {
  broadcastTable(match.id, (viewerId) =>
    GetTableStateResponse.parse(viewFor(match, viewerId, isOnline)),
  );
}

export async function persistRoom(room: Room) {
  // roomSnapshot() strips joinToken for API consumers; persistence still
  // needs the real token (RoomSnapshot.joinToken is persistence-only).
  await saveRoom({ ...roomSnapshot(room), joinToken: room.joinToken });
}

export async function profileResponse(player: Player) {
  const achievements = await achievementStats(player.id);
  const publicId = player.publicId ?? (await publicIdFor(player.id)) ?? undefined;
  if (publicId && !player.publicId) player.publicId = publicId;
  return GetMyProfileResponse.parse({
    id: player.id,
    publicId,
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
    equippedCardDeck: player.equippedCardDeck ?? null,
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

export async function openSession(
  res: Response,
  player: Player,
  isGuest: boolean,
  extras?: { nameGenerated?: boolean; suggestedName?: string | null },
) {
  const { token, payload } = createSessionToken(player.id, isGuest, player.sessionVersion ?? 0);
  await touchPlayerLastSeen(player.id);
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


/** OPT-1 (ARCH-005): cross-module mutation point for the `rooms` binding —
 *  ES module live bindings cannot be reassigned from an importer. Every
 *  previous `rooms = rooms.filter((item) => item.id !== id)` site calls this;
 *  identical filter semantics. */
export function removeRoomById(id: string) {
  rooms = rooms.filter((item) => item.id !== id);
}


/** Per-player in-flight create guard (idempotency, spec §71). */
export const roomCreateInFlight = new Set<string>();

/**
 * Start the room's match (shared by the host /start endpoint and the
 * unanimous bot-fill approval). Assumes the room is full and everyone is
 * ready. Throws PlayError on stake problems.
 */
export async function startRoomMatch(room: Room): Promise<void> {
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
        equippedCardDeck: (await playerStore.get(member.playerId))?.equippedCardDeck ?? null,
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

// --- Bot fill (unranked rooms only, phases 16/17) ----------------------------
//
// Bots never join automatically. After BOT_FILL_WAIT_SECONDS without a full
// room, every seated player is asked; the room fills with bots only when ALL
// of them approve. Declining re-cools the proposal.

export const BOT_FILL_WAIT_SECONDS = env.botFillWaitSeconds;
export const RECONNECT_GRACE_SECONDS = env.reconnectGraceSeconds;
export const BOT_SWEEP_INTERVAL_MS = env.botSweepIntervalMs;
export const BOT_NAMES = ["ربات سیمرغ", "ربات هما", "ربات سروش", "ربات انقا"];

/** Fill every empty seat with a ready bot. Room becomes startable. */
export async function fillRoomWithBots(room: Room) {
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

export let botSweepTimer: NodeJS.Timeout | null = null;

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
export let lastLadderPayoutCheck = 0;



/** Sweep task 1: propose bot fill for stale, still-unfilled rooms. */
export async function proposeBotFillForStaleRooms(now: number): Promise<void> {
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
}

/** Sweep task 2: reconnect grace on unranked matches — hold + auto-play, then bot-replace. */
export async function sweepReconnectGrace(now: number): Promise<void> {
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
    // Every seat a bot = the last human just left (above, or the leave
    // route). Auto-playing bots would keep this "live" forever — end it.
    if (match.status !== "پایان بازی" && match.players.length > 0 && match.players.every((seat) => seat.isBot)) {
      await endAbandonedBotMatch(match);
    }
  }
}


/** A match whose every seat is a bot is nobody's game anymore — the last
 * human left (leave route or reconnect-grace replacement). Without this,
 * turn/hand timers keep auto-playing the bots forever: a "fake" live table
 * that inflates liveTables and stays alive indefinitely (bot plays count as
 * room activity, so the inactivity sweep never fires on it). End and delete
 * it outright: cancel timers, drop the match, close the owning room.
 * The game result is deliberately NOT settled — nobody is left to award. */
export async function endAbandonedBotMatch(match: MatchState): Promise<void> {
  const room = rooms.find((item) => item.id === match.id);
  const tableName = room?.name ?? match.id;
  cancelAllTimers(match.id);
  removeMatch(match.id);
  clearMatchedRoom(match.id);
  // Remove the persisted row too: an abandoned match that only lived in memory
  // used to leave a "در جریان" row behind forever, so ops queries and the boot
  // log filled with phantom live tables that no player could ever reach.
  await deleteMatch(match.id).catch((error) => {
    logger.warn({ err: error, tableId: match.id }, "Failed to delete abandoned match row");
  });
  if (room) {
    rooms = rooms.filter((item) => item.id !== room.id);
    await deleteRoom(room.id);
  }
  logger.info({ tableId: match.id, name: tableName }, "Ended abandoned bot-only match (no human seats)");
}

/** Sweep task 3: collect finished rooms nobody is watching anymore. */
export async function collectFinishedRooms(): Promise<void> {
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
}

/** Sweep task 4: friends-room lifecycle — host handover, inactivity expiry, finished hard close (spec §22). */
export async function sweepFriendsRoomLifecycle(now: number): Promise<void> {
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

// --- OPT-2 orphan sweeps (docs/database-policy.md §2) ----------------------
// No FKs by design: these sweeps are the reconciliation layer. Boot runs
// once after hydration; periodic runs hang off botMaintenanceTick but are
// throttled to env.orphanSweepIntervalMs (default 1h) — the tick cadence is
// game-state work (2s), while these queries are DB-wide and idempotent.
let lastOrphanSweepAt = 0;

export async function sweepOrphanRows(reason: "boot" | "hourly"): Promise<void> {
  const liveRoomIds = new Set(rooms.map((room) => room.id));
  const liveMatchIds = new Set(allMatches().map((match) => match.id));
  const removed = {
    roomMembers: await sweepOrphanRoomMembers(liveRoomIds),
    matchRecords: await sweepOrphanMatchRecords(env.matchLogRetentionDays, liveMatchIds),
    clanMembers: await sweepOrphanClanMembers(),
    abuseReports: await sweepOrphanAbuseReports(liveRoomIds),
  };
  const total =
    removed.roomMembers + removed.matchRecords + removed.clanMembers + removed.abuseReports;
  // Boot always logs one WARN as evidence the layer ran; hourly runs stay
  // quiet unless something was actually removed (count is in the record).
  if (reason === "boot" || total > 0) {
    logger.warn({ reason, ...removed }, "Orphan sweep removed rows");
  }
}

export async function botMaintenanceTick() {
  const now = Date.now();
  // Weekly/monthly Top-5 ladder payouts fire once per period rollover
  // (spec §3) — checked at most every 5 minutes, idempotent via ledger.
  if (now - lastLadderPayoutCheck > 5 * 60_000) {
    lastLadderPayoutCheck = now;
    void settleLadderPayouts().catch((error) => {
      logger.warn({ err: error }, "Ladder payout sweep failed");
    });
  }
  // OPT-2: DB-wide orphan sweeps, throttled inside the tick (see above).
  if (now - lastOrphanSweepAt > env.orphanSweepIntervalMs) {
    lastOrphanSweepAt = now;
    void sweepOrphanRows("hourly").catch((error) => {
      logger.warn({ err: error }, "Orphan sweep failed");
    });
  }
  await proposeBotFillForStaleRooms(now);
  await sweepReconnectGrace(now);
  await collectFinishedRooms();
  await sweepFriendsRoomLifecycle(now);
}

// REM-006 (API-005/REL-003): every SSE /events route shares one dedicated
// connect budget (prod: 20/min per player) so a reconnect storm can never
// eat the global request budget. Keyed on the authenticated player, so it
// must sit AFTER requireAuth.
export const sseConnectLimiter = rateLimit({
  name: "sse.connect",
  message: "اتصال‌های زنده زیاد شده؛ چند لحظه صبر کن و دوباره وصل شو.",
});

/** Shared Telegram Stars (XTR) invoice-link helper for Phase 24 purchases. */
export async function createStarsInvoice(params: {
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

/** Resolve a referral code to its owner, hydrating their profile if needed. */
export async function findReferrerByCode(code: string): Promise<Player | null> {
  const persisted = await findProfileByReferralCode(code);
  if (!persisted) return null;
  try {
    return await playerStore.touch(persisted.id);
  } catch {
    return null;
  }
}

export async function settleHand(match: MatchState) {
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
  // OPT-4 (PERF-002): one batched round-trip for every seat's achievement
  // metric counts — was 4 DB queries per human per hand inside
  // currentMetrics. The credit-id list mirrors the loop below (bots are
  // filtered in-loop; extra ids in the batch are inert).
  const metricInputs = await loadAchievementMetricsInputs(
    match.players.map((seat) => seat.handStartPlayerId ?? seat.playerId),
    currentSeason().id,
  );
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
    await evaluateAchievements(player, {}, metricInputs.get(player.id));
  }
  pushActivity(
    `دست ${match.handNumber} از بازی «${match.roomName}» به تیم ${winnerTeam === "blue" ? "آبی" : "قرمز"} رسید`,
  );
}

/** End-of-match payouts, stakes, history records, achievements, and notifications. */
export async function settleMatch(match: MatchState) {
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
  // OPT-4 (PERF-002): one batched round-trip for every seat's achievement
  // metric counts — was 4 DB queries per seat in the fan-out below.
  const metricInputs = await loadAchievementMetricsInputs(
    match.players.map((seat) => seat.playerId),
    season.id,
  );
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
      await evaluateAchievements(player, { matchWon: won }, metricInputs.get(player.id));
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

// P29 fix: the owned-check is async, so a double-click used to slip a second
// debit through before the first purchase finished. One purchase per player
// at a time, in-process.
export const purchaseInFlight = new Set<string>();

// --- Equipped cosmetics ------------------------------------------------------

/** Shop categories that map onto a profile equip slot. */
export const EQUIP_SLOTS: Record<string, "equippedCardBack" | "equippedCardDeck" | "equippedTable" | "equippedFrame" | "equippedChatBubble" | "equippedKootEffect" | "equippedTableProp" | "equippedPhrasePack" | "equippedBanner"> = {
  "پشت کارت": "equippedCardBack",
  "دستهٔ ورق": "equippedCardDeck",
  "میز": "equippedTable",
  "قاب آواتار": "equippedFrame",
  "حباب گفتگو": "equippedChatBubble",
  "جشن کوت": "equippedKootEffect",
  // Phase 26 slots
  "لوازم میز": "equippedTableProp",
  "بسته‌ی جمله‌ها": "equippedPhrasePack",
  "بنر پروفایل": "equippedBanner",
};

export const chatRate = new Map<string, number[]>();
export const CHAT_WINDOW_MS = 10_000;
export const CHAT_MAX_PER_WINDOW = 5;
export const CHAT_MAX_LENGTH = 280;

export function withinChatRate(playerId: string): boolean {
  const now = Date.now();
  const stamps = (chatRate.get(playerId) ?? []).filter((stamp) => now - stamp < CHAT_WINDOW_MS);
  stamps.push(now);
  chatRate.set(playerId, stamps);
  return stamps.length <= CHAT_MAX_PER_WINDOW;
}

// --- Quick match --------------------------------------------------------------

export let quickMatchCounter = 0;

export function broadcastQueue() {
  broadcastQuickMatch((playerId) => GetQuickMatchStatusResponse.parse(statusFor(playerId)));
}

export async function tryQuickMatch() {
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
          equippedCardDeck: (await playerStore.get(member.playerId))?.equippedCardDeck ?? null,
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

export const quickBotStartPending = new Set<string>();

// --- Partnerships ("Yar", Phase 23) ----------------------------------------

/** Resolve a player's display name for partner views (live store first, then DB). */
export async function partnerNameFor(id: string): Promise<string> {
  const live = await playerStore.get(id);
  if (live) return live.displayName;
  const persisted = (await listPersistedProfiles()).find((profile) => profile.id === id);
  return persisted?.displayName ?? id;
}

export function partnerWinRate(wins: number, losses: number): number {
  const total = wins + losses;
  return total === 0 ? 0 : Number((wins / total).toFixed(3));
}

export async function partnershipView(playerId: string) {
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

export function addresseeOf(row: { playerAId: string; playerBId: string; invitedById: string }): string {
  return row.invitedById === row.playerAId ? row.playerBId : row.playerAId;
}

export async function invitationView(row: { id: string; playerAId: string; playerBId: string; invitedById: string }) {
  const toId = addresseeOf(row);
  return {
    id: row.id,
    fromId: row.invitedById,
    fromName: await partnerNameFor(row.invitedById),
    toId,
    toName: await partnerNameFor(toId),
  };
}

// --- Seasons (Phase 6) ------------------------------------------------------
export let activeSeasonId: string | null = null;
/** Prevents two concurrent /seasons/current callers from double-settling. */
export let seasonSettlementInFlight: Promise<void> | null = null;

// --- Weekly tournament (Phase 6) ---------------------------------------------
export const nameResolver = async (playerId: string): Promise<string | undefined> => (await playerStore.get(playerId))?.displayName;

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

export const abuseReportsStore: ReportSnapshot[] = [];
export const auditTrail: AuditSnapshot[] = [];

/** Hydrate moderation state from the database (no-op in memory mode). */
export async function seedModerationState() {
  const persistedReports = await listReports(200);
  for (const entry of persistedReports.reverse()) abuseReportsStore.push(entry);
  const persistedAudit = await listAudit(500);
  for (const entry of persistedAudit.reverse()) auditTrail.push(entry);
}

export async function audit(actorId: string, action: string, targetType: string, targetId: string, meta: Record<string, unknown> = {}) {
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

/** OPT-1: mutation points for module-private bindings that route bodies
 *  (now in other modules) used to reassign in place — import bindings cannot
 *  be assigned from an importer. Semantics identical to the inline code. */
export function nextQuickMatchCounter(): number {
  quickMatchCounter += 1;
  return quickMatchCounter;
}
export function setSeasonSettlementInFlight(next: Promise<void> | null): void {
  seasonSettlementInFlight = next;
}
export function setActiveSeasonId(id: string | null): void {
  activeSeasonId = id;
}
