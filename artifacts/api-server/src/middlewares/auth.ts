import type { NextFunction, Request, Response } from "express";
import { playerStore, type Player } from "../auth/players";
import { verifySessionToken, type SessionPayload } from "../auth/tokens";

export type AuthedRequest = Request & {
  player?: Player;
  session?: SessionPayload;
};

function extractToken(req: Request): string | null {
  // EventSource cannot send Authorization headers, so SSE clients pass the
  // session token as an `access_token` query parameter.
  if (typeof req.query?.access_token === "string" && req.query.access_token) {
    return req.query.access_token;
  }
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
    req.player = player;
    req.session = payload;
    next();
  } catch (error) {
    res.status(500).json({ error: "Authentication failed" });
  }
}
