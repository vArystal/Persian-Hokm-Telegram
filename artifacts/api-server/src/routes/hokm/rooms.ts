// OPT-1 (ARCH-004): rooms routes, extracted verbatim from
// routes/hokm.ts — bodies byte-identical; the route-registry baseline
// (scripts/route-registry-test.mjs) asserts the mounted surface is unchanged.

import { playerStore } from "../../auth/players";
import { PlayError, getMatch, removeMatch } from "../../game/matches";
import { clearMatchedRoom, leaveQueue } from "../../game/quickmatch";
import { cancelAllTimers } from "../../game/timers";
import { logger } from "../../lib/logger";
import { moderateText } from "../../lib/moderation";
import { deleteRoom, removeRoomMember } from "../../lib/persistence";
import { friendIdsFor, notify } from "../../lib/progression";
import { AuthedRequest, requireAuth, requireSseTicket } from "../../middlewares/auth";
import { rateLimit } from "../../middlewares/rate-limit";
import { attachLobbyStream, attachRoomStream, broadcastRoom } from "../../realtime";
import { CloseRoomParams, CloseRoomResponse, CreateRoomBody, CreateRoomResponse, GetRoomInviteParams, GetRoomInviteResponse, GetRoomParams, GetRoomResponse, InviteFriendToRoomBody, InviteFriendToRoomParams, JoinRoomByCodeBody, JoinRoomByCodeResponse, JoinRoomByTokenParams, JoinRoomByTokenResponse, JoinRoomParams, JoinRoomResponse, KickRoomMemberBody, KickRoomMemberParams, KickRoomMemberResponse, LeaveRoomParams, ListRoomsResponse, SetRoomReadyBody, SetRoomReadyParams, StartRoomParams, TransferRoomHostBody, TransferRoomHostParams, TransferRoomHostResponse, VoteRoomBotFillBody, VoteRoomBotFillParams } from "@workspace/api-zod";
import {
  BOT_FILL_WAIT_SECONDS,
  ROOM_MAX_ACTIVE_PER_HOST,
  ROOM_WAITING_EXPIRY_MS,
  Room,
  WAITING_STATUSES,
  broadcastQueue,
  closeAndRemoveRoom,
  fillRoomWithBots,
  persistRoom,
  pushActivity,
  removeRoomById,
  roomAudit,
  roomBrowseable,
  roomCodeUnambiguous,
  roomCreateInFlight,
  roomDeepLink,
  roomJoinToken,
  roomJoinable,
  roomNotExpired,
  roomSnapshot,
  rooms,
  seatPlayerInRoom,
  sseConnectLimiter,
  startRoomMatch,
} from "./shared";
import { type IRouter } from "express";

export function registerRoomsRoutes(router: IRouter) {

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
    // OPT-3/API-002: this is the bot-fill vote, not a room join — parse the
    // dedicated VoteRoomBotFillParams instead of reusing JoinRoomParams.
    const params = VoteRoomBotFillParams.parse(req.params);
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

router.get("/rooms/:roomId/events", requireSseTicket, sseConnectLimiter, (req, res) => {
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

router.get("/lobby/events", requireSseTicket, sseConnectLimiter, (req, res) => {
  attachLobbyStream(res, (stream) => {
    stream.write(`event: rooms-state\ndata: ${JSON.stringify(rooms.map(roomSnapshot))}\n\n`);
  });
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
}
