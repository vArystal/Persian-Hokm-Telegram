import type { NextFunction, Request, Response } from "express";
import { playerStore, isAdminPlayer, type Player } from "../auth/players";
import { verifySessionToken, type SessionPayload } from "../auth/tokens";
import { consumeSseTicket } from "../lib/sse-tickets";
import { env } from "../lib/env";
import { checkChannelMembership } from "../lib/channel-membership";
import { markSeen } from "../presence";
import { validateTelegramInitDataDetailed } from "../auth/telegram";
import { emitEvent } from "../lib/activity-events";
import { touchPlayerLastSeen } from "../lib/persistence";

/**
 * last_seen throttle: one write per player per 60s no matter how many requests
 * they make. The roadmap "real players" metric reads this column, and an
 * unbounded write per request would hammer Postgres for no extra accuracy.
 */
const LAST_SEEN_TOUCH_MS = 60_000;
const lastSeenTouchedAt = new Map<string, number>();
function touchLastSeenThrottled(playerId: string) {
  const now = Date.now();
  const previous = lastSeenTouchedAt.get(playerId) ?? 0;
  if (now - previous < LAST_SEEN_TOUCH_MS) return;
  if (lastSeenTouchedAt.size > 5000) lastSeenTouchedAt.clear();
  lastSeenTouchedAt.set(playerId, now);
  void touchPlayerLastSeen(playerId).catch(() => undefined);
}

export type AuthedRequest = Request & {
  player?: Player;
  session?: SessionPayload;
  telegramUserId?: string;
};

export function extractToken(req: Request): string | null {
  // EventSource cannot send Authorization headers, so SSE clients pass the
  // Finding #7 removed the ?access_token= query fallback entirely — SSE
  // endpoints authenticate with short-lived tickets via requireSseTicket,
  // so long-lived session tokens never ride in a URL anymore.
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) {
    return header.slice("Bearer ".length).trim() || null;
  }
  const cookie = req.headers.cookie;
  if (cookie) {
    for (const part of cookie.split(";")) {
      const [name, ...rest] = part.trim().split("=");
      if (name === "hokm_session") {
        return decodeURIComponent(rest.join("=")) || null;
      }
    }
  }
  return null;
}

/**
 * Mandatory WebApp boundary. Static assets and health are outside the API
 * router. Every other Mini App request must carry fresh Telegram initData and
 * belong to the configured channel.
 */
export async function requireMiniAppSecurity(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!env.telegramBotToken) { res.status(503).json({ error: "TELEGRAM_AUTH_NOT_CONFIGURED" }); return; }
  if (req.path === "/auth/telegram") {
    const raw = typeof req.body?.initData === "string" ? req.body.initData : "";
    const result = validateTelegramInitDataDetailed(raw, env.telegramBotToken!);
    if (!result.identity) {
      res.status(401).json({ error: "TELEGRAM_INIT_DATA_REQUIRED" });
      return;
    }
    const membership = await checkChannelMembership(String(result.identity.user.id));
    if (!membership.member) {
      res.status(403).json({ error: "CHANNEL_MEMBERSHIP_REQUIRED", inviteLink: membership.inviteLink });
      return;
    }
    req.telegramUserId = String(result.identity.user.id);
    next();
    return;
  }
  if (req.path === "/auth/guest") {
    // Browser guest login is intentionally allowed. Telegram-authenticated
    // sessions still take the initData + channel-membership path below.
    next();
    return;
  }
  if (req.path.endsWith("/events") && typeof req.query.ticket === "string") {
    next();
    return;
  }
  const session = verifySessionToken(extractToken(req));
  if (session?.sub.startsWith("guest-")) {
    // Web guests have no Telegram identity to validate or look up in the
    // channel. Their session remains protected by the existing bearer token.
    next();
    return;
  }
  const initData = typeof req.headers["x-telegram-init-data"] === "string" ? req.headers["x-telegram-init-data"] : "";
  const result = validateTelegramInitDataDetailed(initData, env.telegramBotToken!);
  if (!result.identity) {
    res.status(401).json({ error: "TELEGRAM_INIT_DATA_REQUIRED" });
    return;
  }
  const token = session;
  if (!token || token.sub !== `tg-${result.identity.user.id}`) {
    res.status(401).json({ error: "TELEGRAM_INIT_DATA_REQUIRED" });
    return;
  }
  const membership = await checkChannelMembership(String(result.identity.user.id));
  if (!membership.member) {
    res.status(403).json({ error: "CHANNEL_MEMBERSHIP_REQUIRED", inviteLink: membership.inviteLink });
    return;
  }
  req.telegramUserId = String(result.identity.user.id);
  next();
}

/**
 * Resolve the authenticated player from the session token (Authorization
 * header or hokm_session cookie). Attaches `req.player` / `req.session`.
 */
export async function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  const token = extractToken(req);
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: "Missing or expired session. Please sign in again." });
    return;
  }
  try {
    const player = await playerStore.get(payload.sub);
    if (!player) {
      res.status(401).json({ error: "Unknown player. Please sign in again." });
      return;
    }
    if (player.banned) {
      res.status(403).json({ error: "حساب شما توسط مدیریت مسدود شده است." });
      return;
    }
    // #6 session revocation: a mismatched ver means the token predates a
    // logout/ban/recovery bump — reject on the next request, all devices.
    if ((payload.ver ?? 0) !== (player.sessionVersion ?? 0)) {
      res.status(401).json({ error: "Missing or expired session. Please sign in again." });
      return;
    }
    req.player = player;
    req.session = payload;
    touchLastSeenThrottled(player.id);
    // CP62: presence used to be written only by an SSE socket or a heartbeat, so a player who was actively using the
    // room (creating it, joining it, polling state) showed as offline to everyone else. Any authenticated request is
    // real liveness, so it refreshes presence too. Bots never authenticate, so they cannot leak in here.
    markSeen(player.id);
    const path = req.path;
    const category = path.startsWith("/admin") ? "admin" : path.startsWith("/shop") || path.startsWith("/purchases") || path.startsWith("/vip") ? "purchase" : path.startsWith("/tables") || path.startsWith("/rooms") || path.startsWith("/quick-match") ? "game_action" : null;
    if (category) await emitEvent({ type: category, action: `${req.method} ${path}`, userId: player.id, telegramId: player.id.startsWith("tg-") ? player.id.slice(3) : undefined, username: player.handle, ip: req.ip, payload: req.body });
    next();
  } catch (error) {
    res.status(500).json({ error: "Authentication failed" });
  }
}


/** Phase 7: require the caller to be an admin (ADMIN_IDS env). */
export function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  const player = req.player;
  if (!player || !isAdminPlayer(player)) {
    res.status(403).json({ error: "این عملیات فقط برای مدیران مجاز است." });
    return;
  }
  next();
}

/**
 * SSE-only auth (finding #7): redeem a single-use ?ticket= minted by
 * POST /sse/ticket. EventSource cannot send headers, and the old
 * ?access_token= fallback put the 30-day session token in the URL; the
 * ticket carries nothing reusable and expires within a minute.
 */
export async function requireSseTicket(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  const raw = req.query.ticket;
  const ticket = typeof raw === "string" ? raw : "";
  const playerId = ticket ? consumeSseTicket(ticket) : null;
  if (!playerId) {
    res.status(401).json({ error: "Missing or expired session. Please sign in again." });
    return;
  }
  try {
    const player = await playerStore.get(playerId);
    if (!player) {
      res.status(401).json({ error: "Unknown player. Please sign in again." });
      return;
    }
    if (player.banned) {
      res.status(403).json({ error: "حساب شما توسط مدیریت مسدود شده است." });
      return;
    }
    req.player = player;
    await emitEvent({ type: "game_action", action: `SSE ${req.path}`, userId: player.id, telegramId: player.id.startsWith("tg-") ? player.id.slice(3) : undefined, username: player.handle, ip: req.ip });
    next();
  } catch (error) {
    res.status(500).json({ error: "Authentication failed" });
  }
}
