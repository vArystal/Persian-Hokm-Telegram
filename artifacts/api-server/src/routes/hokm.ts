import { Router, type IRouter, type Response } from "express";
import {
  deleteRoom,
  findRewardState,
  hydrateAllMatches,
  hydrateRooms,
  initPersistence,
  listInventory,
  listPersistedProfiles,
  removeRoomMember,
  saveInventoryItem,
  saveRewardState,
  saveProfile,
  saveRoom,
  saveSession,
  touchSession,
} from "../lib/persistence";
import {
  AuthenticateGuestBody,
  AuthenticateTelegramBody,
  ClaimDailyRewardResponse,
  CreateRoomBody,
  CreateRoomResponse,
  GetDailyRewardResponse,
  GetLobbySummaryResponse,
  GetMyProfileResponse,
  GetMySessionResponse,
  GetRoomParams,
  GetRoomResponse,
  GetTableStateParams,
  GetTableStateResponse,
  JoinRoomParams,
  JoinRoomResponse,
  ListRankingsResponse,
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
} from "@workspace/api-zod";
import { requireAuth, type AuthedRequest } from "../middlewares/auth";
import { playerStore, type Player } from "../auth/players";
import { createSessionToken } from "../auth/tokens";
import { validateTelegramInitData } from "../auth/telegram";
import {
  chooseTrump,
  createMatch,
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
} from "../game/matches";
import {
  hasFullBatch,
  isInQueue,
  joinQueue,
  leaveQueue,
  markMatched,
  queueCount,
  statusFor,
  takeBatch,
} from "../game/quickmatch";
import { isOnline, markSeen, onlineCount, onPresenceChange } from "../presence";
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
  members: Array<{
    playerId: string;
    displayName: string;
    seat: number;
    ready: boolean;
    connected: boolean;
  }>;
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

const shopItems = [
  { id: "back-sheikh-lotfollah", name: "گنبد شیخ لطف‌الله", category: "پشت کارت", rarity: "افسانه‌ای", price: 70, currency: "gems", featured: true, description: "نقش کاشی‌کاری برای دستی که مثل موزه می‌درخشد." },
  { id: "table-kashan", name: "فرش کاشان", category: "میز", rarity: "کمیاب", price: 2200, currency: "coins", featured: true, description: "رنگ‌های گرم و حاشیه‌های اسلیمی برای میز شبانه." },
  { id: "frame-eslimi", name: "قاب اسلیمی طلایی", category: "قاب آواتار", rarity: "کمیاب", price: 45, currency: "gems", featured: false, description: "حاشیه‌ی طلایی دور نامت در میدان." },
  { id: "effect-simorgh", name: "پرواز سیمرغ", category: "جشن کوت", rarity: "افسانه‌ای", price: 120, currency: "gems", featured: true, description: "پس از کوت، بال‌های سیمرغ روی میز باز می‌شود." },
  { id: "avatar-gordafarid", name: "گردآفرید", category: "آواتار", rarity: "حماسی", price: 3800, currency: "coins", featured: false, description: "یک قهرمان برای هر دست سخت." },
  { id: "chat-tea", name: "چایخانه‌ی رفیقانه", category: "حباب گفتگو", rarity: "معمولی", price: 500, currency: "coins", featured: false, description: "حبابی با حال‌وهوای استکان چای تازه‌دم." },
];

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
  const cached = inventory.get(playerId);
  if (cached) return cached;
  const persisted = await listInventory(playerId);
  const set = new Set<string>(persisted);
  set.add("frame-eslimi"); // welcome gift for every player
  inventory.set(playerId, set);
  return set;
}

// ---------------------------------------------------------------------------
// Boot / hydration
// ---------------------------------------------------------------------------

export async function hydratePersistentState() {
  await initPersistence();
  rooms = await hydrateRooms([]);

  const savedMatches = await hydrateAllMatches<MatchState>();
  for (const match of savedMatches) {
    restoreMatch(match);
    logger.info({ tableId: match.id, status: match.status }, "Restored persisted match");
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
  await saveRoom(roomSnapshot(room));
}

function profileResponse(player: Player) {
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
  });
}

async function openSession(res: Response, player: Player, isGuest: boolean) {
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
    player: profileResponse(player),
    isGuest,
  });
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

const router: IRouter = Router();

// --- Authentication -------------------------------------------------------

router.post("/auth/telegram", async (req, res) => {
  const input = AuthenticateTelegramBody.parse(req.body);
  const botToken = process.env["TELEGRAM_BOT_TOKEN"];
  if (!botToken) {
    res.status(401).json({ error: "Telegram login is not configured on this server" });
    return;
  }
  const identity = validateTelegramInitData(input.initData, botToken);
  if (!identity) {
    res.status(401).json({ error: "Invalid Telegram identity" });
    return;
  }
  const player = await playerStore.upsertTelegramUser(identity.user);
  pushActivity(`${player.displayName} وارد میدان شد`);
  await openSession(res, player, false);
});

router.post("/auth/guest", async (req, res) => {
  if (process.env["ALLOW_GUEST_AUTH"] === "false") {
    res.status(403).json({ error: "Guest login is disabled on this server" });
    return;
  }
  const input = AuthenticateGuestBody.parse(req.body);
  const player = await playerStore.createGuest(input.displayName);
  pushActivity(`${player.displayName} به‌عنوان مهمان وارد شد`);
  await openSession(res, player, true);
});

router.get("/auth/me", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  await touchSession(request.session!.jti);
  res.json(GetMySessionResponse.parse(profileResponse(request.player!)));
});

router.post("/auth/heartbeat", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  markSeen(request.player!.id);
  await touchSession(request.session!.jti);
  res.json({ connected: true, onlinePlayers: onlineCount() });
});

// --- Profile & lobby ------------------------------------------------------

router.get("/profile/me", requireAuth, (req, res) => {
  const request = req as AuthedRequest;
  res.json(GetMyProfileResponse.parse(profileResponse(request.player!)));
});

router.get("/lobby/summary", requireAuth, (_req, res) => {
  const openRooms = rooms.filter((room) => room.status === "در انتظار").length;
  res.json(
    GetLobbySummaryResponse.parse({
      onlinePlayers: Math.max(onlineCount(), rooms.reduce((sum, room) => sum + room.members.length, 0)),
      liveTables: liveMatchCount(),
      openRooms,
      quickMatchSeconds: 18,
      featuredEvent: {
        title: "جام پادشاهی یلدا",
        subtitle: "با هر برد، یک دانه انار به جام اضافه کن",
        daysLeft: 6,
        accent: "pomegranate",
      },
      recentActivity: [
        ...activityLog.slice(0, 2).map((entry) => ({ id: entry.id, text: entry.text, time: entry.time })),
        { id: "activity-rewards", text: "پاداش روزانه‌ات آماده‌ی دریافت است", time: "امروز" },
      ].slice(0, 3),
    }),
  );
});

// --- Rooms ---------------------------------------------------------------

router.get("/rooms", requireAuth, (_req, res) => {
  res.json(ListRoomsResponse.parse(rooms.map(roomSnapshot)));
});

router.post("/rooms", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const input = CreateRoomBody.parse(req.body);
  const player = request.player!;
  const room: Room = {
    id: `room-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    code: roomCode(),
    name: input.name,
    mode: input.mode,
    stake: input.stake,
    host: player.displayName,
    hostPlayerId: player.id,
    players: 1,
    maxPlayers: 4,
    status: "در انتظار",
    createdAt: new Date().toISOString(),
    members: [
      { playerId: player.id, displayName: player.displayName, seat: 0, ready: false, connected: true },
    ],
  };
  rooms.unshift(room);
  await persistRoom(room);
  pushActivity(`میز «${room.name}» ساخته شد`);
  res.status(201).json(CreateRoomResponse.parse(roomSnapshot(room)));
});

router.get("/rooms/:roomId", requireAuth, (req, res) => {
  const params = GetRoomParams.parse(req.params);
  const room = rooms.find((item) => item.id === params.roomId);
  if (!room) {
    res.status(404).json({ error: "Room not found" });
    return;
  }
  res.json(GetRoomResponse.parse(roomSnapshot(room)));
});

router.post("/rooms/:roomId/join", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const params = JoinRoomParams.parse(req.params);
  const room = rooms.find((item) => item.id === params.roomId);
  if (!room) {
    res.status(404).json({ error: "Room not found" });
    return;
  }
  const player = request.player!;
  if (room.members.some((member) => member.playerId === player.id)) {
    res.json(JoinRoomResponse.parse(roomSnapshot(room)));
    return;
  }
  if (room.status === "در حال بازی" || room.players >= room.maxPlayers) {
    res.status(400).json({ error: "Room is full or already started" });
    return;
  }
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
  await persistRoom(room);
  pushActivity(`${player.displayName} به «${room.name}» پیوست`);
  broadcastRoom(room.id, () => roomSnapshot(room));
  res.json(JoinRoomResponse.parse(roomSnapshot(room)));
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
  const match = createMatch({
    tableId: room.id,
    roomName: room.name,
    code: room.code,
    mode: room.mode,
    stake: room.stake,
    members: room.members,
  });
  putMatch(match);
  room.status = "در حال بازی";
  await persistRoom(room);
  pushActivity(`میز «${room.name}» شروع شد`);
  broadcastRoom(room.id, () => roomSnapshot(room));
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
  if (match && match.status !== "پایان دست") {
    res.status(400).json({ error: "بازی در جریان است؛ تا پایان دست نمی‌توانی خارج شوی." });
    return;
  }
  const [leaving] = room.members.splice(memberIndex, 1);
  await removeRoomMember(room.id, leaving.playerId);
  room.members.forEach((member, index) => { member.seat = index; });
  room.players = room.members.length;
  if (room.hostPlayerId === leaving.playerId) {
    room.hostPlayerId = room.members[0]?.playerId ?? "";
    room.host = room.members[0]?.displayName ?? "بدون میزبان";
  }
  if (room.status !== "در حال بازی") {
    room.status = "در انتظار";
    room.members.forEach((member) => { member.ready = false; });
  }
  if (room.members.length === 0) {
    rooms = rooms.filter((item) => item.id !== room.id);
    removeMatch(room.id);
    await deleteRoom(room.id);
    res.json({ ok: true });
    return;
  }
  await persistRoom(room);
  broadcastRoom(room.id, () => roomSnapshot(room));
  res.json(GetRoomResponse.parse(roomSnapshot(room)));
});

router.get("/rooms/:roomId/events", requireAuth, (req, res) => {
  const request = req as AuthedRequest;
  const params = GetRoomParams.parse(req.params);
  const room = rooms.find((item) => item.id === params.roomId);
  if (!room) {
    res.status(404).json({ error: "Room not found" });
    return;
  }
  const playerId = request.player!.id;
  attachRoomStream(room.id, playerId, res, (stream) => {
    stream.write(`event: room-state\ndata: ${JSON.stringify(roomSnapshot(room))}\n\n`);
  });
});

router.get("/lobby/events", requireAuth, (req, res) => {
  attachLobbyStream(res, (stream) => {
    stream.write(`event: rooms-state\ndata: ${JSON.stringify(rooms.map(roomSnapshot))}\n\n`);
  });
});

// --- Rankings --------------------------------------------------------------

router.get("/rankings", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const me = request.player!;
  const seen = new Set<string>();
  const all = [
    ...playerStore.list(),
    ...(await listPersistedProfiles()).map((profile) => ({
      ...profile,
      isGuest: profile.id.startsWith("guest-"),
      createdAt: "",
    })),
  ].filter((player) => {
    if (seen.has(player.id)) return false;
    seen.add(player.id);
    return true;
  });

  const fixtures = [
    { player: "سارا", title: "شاهنشاه", rating: 1840, wins: 306, trend: "up" },
    { player: "پارسا", title: "استاد بزرگ", rating: 1778, wins: 288, trend: "up" },
    { player: "مریم", title: "بُرش‌زن", rating: 1692, wins: 251, trend: "same" },
    { player: "نگار", title: "حکم‌خوان", rating: 1604, wins: 208, trend: "up" },
  ];

  const real = all
    .filter((player) => player.rating > 0)
    .sort((a, b) => b.rating - a.rating)
    .map((player) => ({
      player: player.displayName,
      title: player.levelTitle,
      rating: player.rating,
      wins: player.wins,
      trend: "up",
    }));

  const merged = [...real, ...fixtures]
    .sort((a, b) => b.rating - a.rating)
    .slice(0, 12)
    .map((entry, index) => ({ rank: index + 1, ...entry }));

  if (!merged.some((entry) => entry.player === me.displayName)) {
    merged.push({
      rank: merged.length + 1,
      player: me.displayName,
      title: me.levelTitle,
      rating: me.rating,
      wins: me.wins,
      trend: "up",
    });
  }

  res.json(ListRankingsResponse.parse(merged));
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
  if (!reward.claimed) {
    reward.claimed = true;
    reward.claimedDate = todayKey();
    player.coins += reward.rewardCoins;
    dailyRewards.set(player.id, reward);
    await saveRewardState({ playerId: player.id, day: reward.day, claimedDate: reward.claimedDate });
    await saveProfile(player);
    pushActivity(`${player.displayName} پاداش روز ${formatDayNumber(reward.day)} را گرفت`);
  }
  res.json(ClaimDailyRewardResponse.parse(reward));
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

router.get("/tables/:tableId/events", requireAuth, (req, res) => {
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
  const wasFinished = match.status === "پایان دست";
  try {
    playCard(match, player.id, body.cardId);
  } catch (error) {
    if (error instanceof PlayError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    throw error;
  }
  if (!wasFinished && match.status === "پایان دست" && match.winners) {
    await settleHand(match);
  }
  broadcastMatch(match);
  const room = rooms.find((item) => item.id === params.tableId);
  if (room) {
    room.status = match.status;
    await persistRoom(room);
    broadcastRoom(room.id, () => roomSnapshot(room));
  }
  res.json(GetTableStateResponse.parse(viewFor(match, player.id, isOnline)));
});

router.post("/tables/:tableId/trump", requireAuth, (req, res) => {
  const request = req as AuthedRequest;
  const params = ChooseTrumpParams.parse(req.params);
  const body = ChooseTrumpBody.parse(req.body);
  const match = getMatch(params.tableId);
  if (!match) {
    res.status(404).json({ error: "Table not found" });
    return;
  }
  try {
    chooseTrump(match, request.player!.id, body.suit);
  } catch (error) {
    if (error instanceof PlayError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    throw error;
  }
  broadcastMatch(match);
  res.json(GetTableStateResponse.parse(viewFor(match, request.player!.id, isOnline)));
});

router.post("/tables/:tableId/rematch", requireAuth, (req, res) => {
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
    rematch(match);
  } catch (error) {
    if (error instanceof PlayError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    throw error;
  }
  const room = rooms.find((item) => item.id === params.tableId);
  if (room) {
    room.status = "در حال بازی";
    void persistRoom(room);
    broadcastRoom(room.id, () => roomSnapshot(room));
  }
  broadcastMatch(match);
  res.json(GetTableStateResponse.parse(viewFor(match, player.id, isOnline)));
});

async function settleHand(match: MatchState) {
  const winnerTeam = match.winners;
  if (!winnerTeam) return;
  const isKoot =
    (winnerTeam === "blue" && match.teamScores.blue === 13) ||
    (winnerTeam === "red" && match.teamScores.red === 13);
  for (const seat of match.players) {
    const player = await playerStore.get(seat.playerId);
    if (!player) continue;
    const won = seat.team === winnerTeam;
    const coins = won ? Math.max(match.stake, 100) + (isKoot ? 500 : 0) : 40;
    player.coins += coins;
    await playerStore.awardXp(player, won ? 120 : 30);
    if (won) await playerStore.awardWin(player, isKoot);
    else await playerStore.awardLoss(player);
  }
  pushActivity(`دست «${match.roomName}» تمام شد؛ تیم ${winnerTeam === "blue" ? "آبی" : "قرمز"} برنده شد`);
}

// --- Shop ------------------------------------------------------------------

router.get("/shop/catalog", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const owned = await ownedItems(request.player!.id);
  res.json(
    GetShopCatalogResponse.parse(
      shopItems.map((item) => ({ ...item, owned: owned.has(item.id) })),
    ),
  );
});

router.post("/shop/items/:itemId/purchase", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const params = PurchaseShopItemParams.parse(req.params);
  const body = PurchaseShopItemBody.parse(req.body);
  const item = shopItems.find((candidate) => candidate.id === params.itemId);
  if (!item) {
    res.status(400).json({ error: "Item not found" });
    return;
  }
  const player = request.player!;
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
  if (body.currency === "coins") player.coins -= item.price;
  if (body.currency === "gems") player.gems -= item.price;
  owned.add(item.id);
  await saveInventoryItem(player.id, item.id);
  await saveProfile(player);
  res.json(
    PurchaseShopItemResponse.parse({
      item: { ...item, owned: true },
      coins: player.coins,
      gems: player.gems,
      message: `آیتم «${item.name}» به کلکسیون شما اضافه شد.`,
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

router.post("/tables/:tableId/chat", requireAuth, (req, res) => {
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
  const text = (body.text ?? "").trim().slice(0, CHAT_MAX_LENGTH);
  if (!text) {
    res.status(400).json({ error: "Chat message cannot be empty" });
    return;
  }
  if (!withinChatRate(player.id)) {
    res.status(429).json({ error: "آهسته‌تر! چند لحظه صبر کن و دوباره بنویس." });
    return;
  }
  pushChat(match, player.id, player.displayName, text);
  putMatch(match);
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
      host: host.playerName,
      hostPlayerId: host.playerId,
      players: batch.length,
      maxPlayers: 4,
      status: "در حال بازی",
      createdAt: new Date().toISOString(),
      members: batch.map((entry, index) => ({
        playerId: entry.playerId,
        displayName: entry.playerName,
        seat: index,
        ready: true,
        connected: isOnline(entry.playerId),
      })),
    };
    rooms.unshift(room);
    const match = createMatch({
      tableId: room.id,
      roomName: room.name,
      code: room.code,
      mode: room.mode,
      stake: room.stake,
      members: room.members,
    });
    putMatch(match);
    await persistRoom(room);
    markMatched(batch.map((entry) => entry.playerId), room.id);
    pushActivity(`یک بازی سریع با کد ${room.code} شروع شد`);
    broadcastRoom(room.id, () => roomSnapshot(room));
    broadcastLobby(() => rooms.map(roomSnapshot));
  }
  broadcastQueue();
}

router.post("/quick-match/join", requireAuth, async (req, res) => {
  const request = req as AuthedRequest;
  const player = request.player!;
  if (rooms.some((room) => room.members.some((member) => member.playerId === player.id))) {
    res.status(400).json({ error: "اول از اتاق فعلی‌ات خارج شو." });
    return;
  }
  joinQueue(player.id, player.displayName);
  await tryQuickMatch();
  res.json(JoinQuickMatchResponse.parse(statusFor(player.id)));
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

router.get("/quick-match/events", requireAuth, (req, res) => {
  const request = req as AuthedRequest;
  const playerId = request.player!.id;
  attachQuickMatchStream(playerId, res, (stream) => {
    stream.write(
      `event: quick-match\ndata: ${JSON.stringify(GetQuickMatchStatusResponse.parse(statusFor(playerId)))}\n\n`,
    );
  });
});

// --- Helper used by the Telegram bot ---------------------------------------

export function describeOpenRooms(): string {
  const open = rooms.filter((room) => room.status === "در انتظار" || room.status === "آماده‌ی شروع");
  if (open.length === 0) return "فعلاً اتاق بازی خالی نیست؛ با «بازی سریع» یک میز تازه بساز.";
  return open
    .slice(0, 5)
    .map((room) => `• ${room.name} — ${room.players} از ${room.maxPlayers} بازیکن · کد ${room.code}`)
    .join("\n");
}

export { PlayCardResponse };

export default router;
