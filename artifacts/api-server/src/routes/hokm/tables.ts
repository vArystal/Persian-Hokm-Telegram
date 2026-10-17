// OPT-1 (ARCH-004): tables routes, extracted verbatim from
// routes/hokm.ts — bodies byte-identical; the route-registry baseline
// (scripts/route-registry-test.mjs) asserts the mounted surface is unchanged.

import { isAdminPlayer, playerStore } from "../../auth/players";
import { replaceSeatWithBot } from "../../game/bot";
import { PlayError, chooseTrump, getMatch, isSeated, playCard, pushChat, putMatch, rematch, viewFor } from "../../game/matches";
import { placeBid } from "../../game/shelem";
import { armTurnTimer, cancelAllTimers, cancelTurnTimer, scheduleNextHand } from "../../game/timers";
import { moderateText } from "../../lib/moderation";
import { evaluateAchievements, findMatchRecord, matchPlayLogFor, trackMission } from "../../lib/progression";
import { resolveQuickPhrase } from "../../lib/quickphrases";
import { AuthedRequest, requireAuth, requireSseTicket } from "../../middlewares/auth";
import { isOnline } from "../../presence";
import { attachTableStream, broadcastRoom } from "../../realtime";
import { ChooseTrumpBody, ChooseTrumpParams, GetMatchReplayParams, GetMatchReplayResponse, GetTableStateParams, GetTableStateResponse, ListLiveTablesResponse, PlaceBidBody, PlaceBidParams, PlayCardBody, PlayCardParams, SendTableChatBody, SendTableChatResponse } from "@workspace/api-zod";
import {
  BOT_NAMES,
  CHAT_MAX_LENGTH,
  audit,
  broadcastMatch,
  endAbandonedBotMatch,
  persistRoom,
  roomSnapshot,
  rooms,
  settleHand,
  settleMatch,
  sseConnectLimiter,
  withinChatRate,
} from "./shared";
import { type IRouter } from "express";

export function registerTablesRoutes(router: IRouter) {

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

router.get("/tables/:tableId/events", requireSseTicket, sseConnectLimiter, (req, res) => {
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
  // BUG-LOBBY: if that was the LAST human at the table, the match is now a
  // bot-only husk. It must not keep auto-playing as a fake live table —
  // end and delete it (timers, match, owning room) right away instead of
  // waiting for the reconnect-grace sweep to notice.
  if (match.players.length > 0 && match.players.every((entry) => entry.isBot)) {
    await endAbandonedBotMatch(match);
    await audit(player.id, "table.leave", "table", tableId, { replacedWithBot: true, abandonedByLastHuman: true });
    res.json({ ok: true, replacedWithBot: true, matchOver: true });
    return;
  }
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
  // OPT-3/API-003: the auction endpoint owns its params schema — parsing
  // GetTableStateParams here worked but misdescribed the route.
  const params = PlaceBidParams.parse(req.params);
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
  // OPT-2 / DB-004+005: the meta-only record is located first; the play_log
  // is loaded here per record (read-time capped, full log below the cap).
  res.json(GetMatchReplayResponse.parse({
    matchId: record.tableId,
    code: record.code,
    matchWinner: record.winner as "blue" | "red",
    handsBlue: record.handsBlue,
    handsRed: record.handsRed,
    plays: await matchPlayLogFor(record),
  }));
});
}
