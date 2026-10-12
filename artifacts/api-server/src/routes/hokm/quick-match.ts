// OPT-1 (ARCH-004): quick-match routes, extracted verbatim from
// routes/hokm.ts — bodies byte-identical; the route-registry baseline
// (scripts/route-registry-test.mjs) asserts the mounted surface is unchanged.

import { playerStore } from "../../auth/players";
import { getMatch } from "../../game/matches";
import { clearMatchedRoom, joinQueue, leaveQueue, markMatched, restoreBotOffer, statusFor, takeBotOffer } from "../../game/quickmatch";
import { deleteRoom } from "../../lib/persistence";
import { evaluateAchievements, trackMission } from "../../lib/progression";
import { AuthedRequest, requireAuth, requireSseTicket } from "../../middlewares/auth";
import { rateLimit } from "../../middlewares/rate-limit";
import { isOnline } from "../../presence";
import { attachQuickMatchStream } from "../../realtime";
import { GetQuickMatchStatusResponse, JoinQuickMatchBody, JoinQuickMatchResponse, LeaveQuickMatchResponse } from "@workspace/api-zod";
import {
  Room,
  broadcastQueue,
  fillRoomWithBots,
  nextQuickMatchCounter,
  quickBotStartPending,
  quickMatchCounter,
  removeRoomById,
  roomCode,
  rooms,
  sseConnectLimiter,
  startRoomMatch,
  tryQuickMatch,
} from "./shared";
import { type IRouter } from "express";

export function registerQuickMatchRoutes(router: IRouter) {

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

router.get("/quick-match/events", requireSseTicket, sseConnectLimiter, (req, res) => {
  const request = req as AuthedRequest;
  const playerId = request.player!.id;
  attachQuickMatchStream(playerId, res, (stream) => {
    stream.write(
      `event: quick-match\ndata: ${JSON.stringify(GetQuickMatchStatusResponse.parse(statusFor(playerId)))}\n\n`,
    );
  });
});
}
