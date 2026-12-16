// OPT-1 (ARCH-004): social routes, extracted verbatim from
// routes/hokm.ts — bodies byte-identical; the route-registry baseline
// (scripts/route-registry-test.mjs) asserts the mounted surface is unchanged.

import { Player, playerStore } from "../../auth/players";
import { createClan, getClan, joinClan, leaveClan, listClans } from "../../lib/clans";
import { acceptPartnership, declinePartnership, dissolvePartnership, invitePartnership, listPartnerships, pendingInvitationsFor } from "../../lib/partners";
import { ReportSnapshot, findProfile, listPersistedProfiles, playerIdByPublicId, saveReport } from "../../lib/persistence";
import { respondWithCaughtError } from "../../lib/persistence-error";
import { addFriendFor, friendIdsFor, markNotificationsRead, notificationsFor, notify, removeFriendFor } from "../../lib/progression";
import { AuthedRequest, requireAuth } from "../../middlewares/auth";
import { rateLimit } from "../../middlewares/rate-limit";
import { isOnline } from "../../presence";
import { AcceptPartnerInvitationParams, AcceptPartnerInvitationResponse, AddFriendBody, AddFriendResponse, CreateClanBody, CreateClanResponse, DeclinePartnerInvitationParams, DeclinePartnerInvitationResponse, DissolvePartnershipResponse, GetClanParams, GetClanResponse, GetMyPartnershipResponse, InvitePartnerBody, InvitePartnerResponse, JoinClanParams, JoinClanResponse, LeaveClanParams, LeaveClanResponse, ListClansResponse, ListMyFriendsResponse, ListMyNotificationsResponse, ListPartnerRankingsResponse, RemoveFriendParams, ReportAbuseBody, ReportAbuseResponse } from "@workspace/api-zod";
import {
  abuseReportsStore,
  invitationView,
  partnerNameFor,
  partnerWinRate,
  partnershipView,
} from "./shared";
import { type IRouter } from "express";

export function registerSocialRoutes(router: IRouter) {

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
  // Numeric public id is the unambiguous handle (names are not unique).
  const numeric = /^\d{6,12}$/.test(query) ? query : null;
  const resolvedByPublicId = numeric ? await playerIdByPublicId(numeric) : null;
  // Exact id match wins; otherwise the first live player with that display name.
  let target: Player | null =
    (resolvedByPublicId ? await playerStore.get(resolvedByPublicId) : null) ??
    playerStore.list().find((candidate) => candidate.id === query) ??
    playerStore.list().find((candidate) => candidate.displayName === query) ??
    null;
  if (!target) {
    const persisted = (await listPersistedProfiles()).find(
      (candidate) =>
        candidate.id === query ||
        candidate.displayName === query ||
        (resolvedByPublicId ? candidate.id === resolvedByPublicId : false),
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
}
