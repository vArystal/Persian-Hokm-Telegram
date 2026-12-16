import { env } from "./env";
import { PersistenceWriteError } from "./persistence-error";

// --- REM-002: DB failure injection (TEST-004) ------------------------------
// Test-only switch: when enabled, saveProfile/saveMatch throw BEFORE touching
// the database, simulating a dead Postgres without corrupting real data.
// Boot default comes from HOKM_FORCE_DB_FAILURE; the admin test route can
// toggle it at runtime for the smoke suite.
let forceDbFailure = env.dbFailureInjection;
/** Toggle the test failure-injection switch (admin-gated route only). */
export function setDbFailureInjection(enabled: boolean): void {
  forceDbFailure = Boolean(enabled);
  logger.warn({ enabled: forceDbFailure }, "DB failure injection toggled (test only)");
}
/** Read back the switch (used by health diagnostics and the smoke suite). */
export function isDbFailureInjectionEnabled(): boolean {
  return forceDbFailure;
}
const refuseWrite = (action: string, subjectId: string | undefined): PersistenceWriteError => {
  logger.error({ action, subjectId, code: "INJECTED" }, "Write refused by failure injection");
  return new PersistenceWriteError(action, subjectId, "INJECTED");
};
import { and, desc, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import { logger } from "./logger";

type DbModule = typeof import("@workspace/db");
export type ProfileSnapshot = {
  id: string;
  displayName: string;
  handle: string;
  level: number;
  levelTitle: string;
  xp: number;
  xpToNext: number;
  coins: number;
  gems: number;
  rating: number;
  wins: number;
  koots: number;
  streak: number;
  banned: boolean;
  /** Session revocation version (#6): tokens embed the value at mint; a bump rejects all devices. */
  sessionVersion?: number;
  /** Equipped cosmetic ids (null = default skin). Mirrored to Postgres. */
  equippedCardBack?: string | null;
  equippedCardDeck?: string | null;
  equippedTable?: string | null;
  equippedFrame?: string | null;
  equippedChatBubble?: string | null;
  equippedKootEffect?: string | null;
  /** Phase 26 cosmetic slots (table prop / quick-phrase pack / profile banner). */
  equippedTableProp?: string | null;
  equippedPhrasePack?: string | null;
  equippedBanner?: string | null;
  /** Phase 18 achievement counters (0/absent on pre-Phase-18 rows). */
  handsPlayed?: number;
  matchesPlayed?: number;
  hakemCount?: number;
  bestHakemStreak?: number;
  perfectHands?: number;
  perfectHakemHands?: number;
  comebackWins?: number;
  kootLosses?: number;
  chatMessages?: number;
  quickJoins?: number;
  nightHands?: number;
  morningHands?: number;
  roomsCreated?: number;
  stakeWins?: number;
  rankedMatches?: number;
  /** playerId -> hands won together as teammates (null on old rows). */
  partnerHandWins?: Record<string, number> | null;
  /** Phase 27 achievement counters (0/absent on pre-Phase-27 rows). */
  handsWon?: number;
  hakemWins?: number;
  tricksPlayed?: number;
  quickPhrasesSent?: number;
  /** suit -> times declared as hakem (null on old rows). */
  trumpDeclarations?: Record<string, number> | null;
  /** suit -> hands won with that trump (null on old rows). */
  trumpHandWins?: Record<string, number> | null;
  /** Phase 19: stable referral code derived from the player id. */
  referralCode?: string;
  /** Phase 20: UI language preference ("fa" default, "en"). */
  locale?: string;
  /** Phase 24: VIP subscription expiry (ISO instant; null = never subscribed). */
  vipUntil?: string | null;
};

export type SessionSnapshot = {
  id: string;
  playerId: string;
  isGuest: boolean;
  issuedAt: Date;
  expiresAt: Date;
};

export type RoomMemberSnapshot = {
  playerId: string;
  displayName: string;
  seat: number;
  ready: boolean;
  connected: boolean;
};

export type RewardStateSnapshot = {
  playerId: string;
  day: number;
  claimedDate: string;
};

export type RoomSnapshot = {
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
  /** Bot-fill proposal state (null = none); proposals never survive restarts. */
  botFill: { proposedAt: string; votes: Record<string, boolean> } | null;
  botFillCooldownUntil: string | null;
  members: RoomMemberSnapshot[];
  // --- Friends-room lobby rewrite (2026-09-21) ----------------------------
  /** FRIENDS | QUICK_MATCH | RANKED. */
  roomType: "FRIENDS" | "QUICK_MATCH" | "RANKED";
  /** PUBLIC = browsable; PRIVATE = code/deep-link only. */
  visibility: "PUBLIC" | "PRIVATE";
  /** Deep-link token (FRIENDS rooms only). persistence-only; never include in API responses. */
  joinToken: string | null;
  /** Short public description. */
  description: string;
  /** Last genuine user action (ISO). */
  lastActivityAt: string;
  /** Lifecycle deadline (ISO, null = none yet). */
  expiresAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  closedAt: string | null;
  /** HOST | INACTIVITY_TIMEOUT | EMPTY_TIMEOUT | FINISHED_TIMEOUT | ADMIN. */
  closeReason: string | null;
};

let database: DbModule | null = null;

/** Every table the runtime expects to exist once migrations have run. */
export const EXPECTED_TABLES = [
  "player_profiles",
  "player_sessions",
  "game_rooms",
  "room_members",
  "game_matches",
  "match_records",
  "shop_inventory",
  "player_transactions",
  "player_rewards",
  "player_missions",
  "player_missions_weekly",
  "player_achievements",
  "player_notifications",
  "player_friends",
  "player_partnerships",
  "player_identities",
  "otp_challenges",
  "season_pass_progress",
  "season_pass_claims",
  "season_pass_premium",
  "clans",
  "clan_members",
  "tournament_entries",
  "abuse_reports",
  "audit_logs",
  "purchase_requests",
  "purchase_request_messages",
  "ladder_payouts",
] as const;

const isProduction = () => env.isProduction;

/** Fail loudly in production; in dev we may keep booting for iteration. */
const failStartup = (message: string, err?: unknown) => {
  if (isProduction()) {
    logger.error({ err }, message);
    process.exit(1);
  }
  if (err) logger.warn({ err }, message);
  else logger.warn(message);
};

/**
 * Startup database health check: connectivity plus a full table census.
 * In production a missing table or unreachable database is fatal — the API
 * must never silently serve from memory.
 */
export async function verifyDatabaseReady(): Promise<boolean> {
  if (!database) return false;
  const client = await database.pool.connect();
  try {
    await client.query("SELECT 1");

    const census = await client.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'",
    );
    const present = new Set(census.rows.map((row) => row.table_name));
    const missing = EXPECTED_TABLES.filter((table) => !present.has(table));
    if (missing.length > 0) {
      failStartup(
        `Database health check FAILED: ${missing.length} expected table(s) missing: ${missing.join(", ")}. ` +
          "Run `pnpm --filter @workspace/api-server run migrate` to apply the schema.",
      );
      return false;
    }
    logger.info(
      `Database health check passed: ${EXPECTED_TABLES.length}/${EXPECTED_TABLES.length} tables present`,
    );
    return true;
  } finally {
    client.release();
  }
}

/** Phase 25: analytics + GDPR need raw SQL — expose the live pool (or null
 * when the server runs without a database). REM-004: connect() is part of
 * the contract so deletePlayerData can open a per-request transaction. */
export function persistencePool(): {
  query<Row extends Record<string, unknown>>(sql: string, values?: unknown[]): Promise<{ rows: Row[] }>;
  connect(): Promise<{
    query<Row extends Record<string, unknown>>(sql: string, values?: unknown[]): Promise<{ rows: Row[] }>;
    release(): void;
  }>;
} | null {
  return database ? database.pool : null;
}

/** Ids of persisted bot-seat profiles (bot-%). These are synthetic filler
 * accounts, not players: they are purged at boot so they can never surface
 * on leaderboards or pile up as fake data. */
export async function listBotProfileIds(): Promise<string[]> {
  if (!database) return [];
  try {
    const rows = await database.pool.query<{ id: string }>(
      "SELECT id FROM player_profiles WHERE id LIKE 'bot-%'",
    );
    return rows.rows.map((row) => row.id);
  } catch (error) {
    logger.warn({ err: error }, "Bot profile listing failed");
    return [];
  }
}

export async function initPersistence() {
  if (!env.databaseUrl) {
    if (isProduction()) {
      logger.error(
        "FATAL: DATABASE_URL is not set. Production requires Postgres persistence " +
          "(e.g. Neon free tier). The API will not start in in-memory mode. " +
          "| در پروداکشن باید DATABASE_URL تنظیم شود.",
      );
      process.exit(1);
    }
    logger.info("Database persistence disabled; using in-memory state");
    return false;
  }
  try {
    database = await import("@workspace/db");
    const healthy = await verifyDatabaseReady();
    if (!healthy) {
      if (isProduction()) process.exit(1);
      logger.warn("Continuing in in-memory mode (development only)");
    }
    logger.info("Database persistence enabled");
    return true;
  } catch (error) {
    database = null;
    failStartup(
      "FATAL: database is unreachable — persistence is required in production. " +
        "Check DATABASE_URL. In development the API continues in in-memory mode.",
      error,
    );
    if (isProduction()) process.exit(1);
    return false;
  }
}

export async function hydrateProfile<T extends ProfileSnapshot>(
  fallback: T,
): Promise<T> {
  if (!database) return fallback;
  try {
    const rows = await database.db
      .select()
      .from(database.playerProfiles)
      .where(eq(database.playerProfiles.id, fallback.id))
      .limit(1);
    if (!rows[0]) {
      await database.db
        .insert(database.playerProfiles)
        .values({ ...fallback, banned: fallback.banned ? 1 : 0 });
      return fallback;
    }
    const merged = { ...fallback, ...rows[0] } as T & { partnerHandWins?: Record<string, number> | null };
    // pre-Phase-18 rows store NULL in partner_hand_wins; never let it shadow
    // the in-memory default with null
    merged.partnerHandWins = merged.partnerHandWins ?? {};
    return merged;
  } catch (error) {
    logger.warn({ err: error }, "Profile hydration failed");
    return fallback;
  }
}

/** Load a persisted profile by id without inserting anything. */
export async function findProfile(playerId: string): Promise<ProfileSnapshot | null> {
  if (!database) return null;
  try {
    const rows = await database.db
      .select()
      .from(database.playerProfiles)
      .where(eq(database.playerProfiles.id, playerId))
      .limit(1);
    if (!rows[0]) return null;
    const row = rows[0];
    return {
      id: row.id,
      displayName: row.displayName,
      handle: row.handle,
      level: row.level,
      levelTitle: row.levelTitle,
      xp: row.xp,
      xpToNext: row.xpToNext,
      coins: row.coins,
      gems: row.gems,
      rating: row.rating,
      wins: row.wins,
      koots: row.koots,
      streak: row.streak,
      banned: Boolean(row.banned),
      sessionVersion: row.sessionVersion ?? 0,
      equippedCardBack: row.equippedCardBack ?? null,
      equippedCardDeck: row.equippedCardDeck ?? null,
      equippedTable: row.equippedTable ?? null,
      equippedFrame: row.equippedFrame ?? null,
      equippedChatBubble: row.equippedChatBubble ?? null,
      equippedKootEffect: row.equippedKootEffect ?? null,
      equippedTableProp: row.equippedTableProp ?? null,
      equippedPhrasePack: row.equippedPhrasePack ?? null,
      equippedBanner: row.equippedBanner ?? null,
      handsPlayed: row.handsPlayed ?? 0,
      matchesPlayed: row.matchesPlayed ?? 0,
      hakemCount: row.hakemCount ?? 0,
      bestHakemStreak: row.bestHakemStreak ?? 0,
      perfectHands: row.perfectHands ?? 0,
      perfectHakemHands: row.perfectHakemHands ?? 0,
      comebackWins: row.comebackWins ?? 0,
      kootLosses: row.kootLosses ?? 0,
      chatMessages: row.chatMessages ?? 0,
      quickJoins: row.quickJoins ?? 0,
      nightHands: row.nightHands ?? 0,
      morningHands: row.morningHands ?? 0,
      roomsCreated: row.roomsCreated ?? 0,
      stakeWins: row.stakeWins ?? 0,
      rankedMatches: row.rankedMatches ?? 0,
      partnerHandWins: (row.partnerHandWins as Record<string, number> | null) ?? {},
      handsWon: row.handsWon ?? 0,
      hakemWins: row.hakemWins ?? 0,
      tricksPlayed: row.tricksPlayed ?? 0,
      quickPhrasesSent: row.quickPhrasesSent ?? 0,
      trumpDeclarations: (row.trumpDeclarations as Record<string, number> | null) ?? {},
      trumpHandWins: (row.trumpHandWins as Record<string, number> | null) ?? {},
      referralCode: row.referralCode ?? "",
      locale: row.locale ?? "fa",
      vipUntil: row.vipUntil ?? null,
    };
  } catch (error) {
    logger.warn({ err: error }, "Profile lookup failed");
    return null;
  }
}

/**
 * REM-005 (BUG-002): does ANY persisted profile already use this display
 * name? Targeted lookup, NOT listPersistedProfiles (which would load every
 * row). Returns null when the server runs without a database (documented
 * dev-only in-memory mode) or when the query fails, so callers can fall
 * back to their in-memory uniqueness check.
 */
export async function profileExistsByDisplayName(displayName: string): Promise<boolean | null> {
  if (!database) return null;
  try {
    const rows = await database.db
      .select({ id: database.playerProfiles.id })
      .from(database.playerProfiles)
      .where(eq(database.playerProfiles.displayName, displayName))
      .limit(1);
    return rows.length > 0;
  } catch (error) {
    logger.warn({ err: error, displayName }, "Persisted display-name lookup failed");
    return null;
  }
}

export async function listPersistedProfiles(): Promise<ProfileSnapshot[]> {
  if (!database) return [];
  try {
    const rows = await database.db.select().from(database.playerProfiles);
    return rows.map((row) => ({
      ...row,
      banned: Boolean(row.banned),
      partnerHandWins: (row.partnerHandWins as Record<string, number> | null) ?? {},
      trumpDeclarations: (row.trumpDeclarations as Record<string, number> | null) ?? {},
      trumpHandWins: (row.trumpHandWins as Record<string, number> | null) ?? {},
    }));
  } catch (error) {
    logger.warn({ err: error }, "Profile listing failed");
    return [];
  }
}

/**
 * Must be awaited by callers in mutation paths. Fire-and-forget is a bug — see docs/persistence-policy.md.
 */
export async function saveProfile(profile: ProfileSnapshot) {
  if (!database) return;
  if (forceDbFailure) throw refuseWrite("saveProfile", profile.id);
  try {
    // The in-memory Player type carries createdAt as an ISO string, but the
    // drizzle timestamp columns expect Date objects (or DB defaults). Strip
    // the string timestamps so the insert uses the column defaults instead of
    // throwing `value.toISOString is not a function`.
    const { createdAt: _c, updatedAt: _u, ...fields } = profile as ProfileSnapshot & {
      createdAt?: unknown;
      updatedAt?: unknown;
    };
    await database.db
      .insert(database.playerProfiles)
      .values({ ...fields, banned: fields.banned ? 1 : 0 })
      .onConflictDoUpdate({
        target: database.playerProfiles.id,
        set: {
          displayName: profile.displayName,
          handle: profile.handle,
          level: profile.level,
          levelTitle: profile.levelTitle,
          xp: profile.xp,
          xpToNext: profile.xpToNext,
          coins: profile.coins,
          gems: profile.gems,
          rating: profile.rating,
          wins: profile.wins,
          koots: profile.koots,
          streak: profile.streak,
          banned: profile.banned ? 1 : 0,
          sessionVersion: profile.sessionVersion ?? 0,
          equippedCardBack: profile.equippedCardBack ?? null,
          equippedCardDeck: profile.equippedCardDeck ?? null,
          equippedTable: profile.equippedTable ?? null,
          equippedFrame: profile.equippedFrame ?? null,
          equippedChatBubble: profile.equippedChatBubble ?? null,
          equippedKootEffect: profile.equippedKootEffect ?? null,
          equippedTableProp: profile.equippedTableProp ?? null,
          equippedPhrasePack: profile.equippedPhrasePack ?? null,
          equippedBanner: profile.equippedBanner ?? null,
          handsPlayed: profile.handsPlayed ?? 0,
          matchesPlayed: profile.matchesPlayed ?? 0,
          hakemCount: profile.hakemCount ?? 0,
          bestHakemStreak: profile.bestHakemStreak ?? 0,
          perfectHands: profile.perfectHands ?? 0,
          perfectHakemHands: profile.perfectHakemHands ?? 0,
          comebackWins: profile.comebackWins ?? 0,
          kootLosses: profile.kootLosses ?? 0,
          chatMessages: profile.chatMessages ?? 0,
          quickJoins: profile.quickJoins ?? 0,
          nightHands: profile.nightHands ?? 0,
          morningHands: profile.morningHands ?? 0,
          roomsCreated: profile.roomsCreated ?? 0,
          stakeWins: profile.stakeWins ?? 0,
          rankedMatches: profile.rankedMatches ?? 0,
          partnerHandWins: profile.partnerHandWins ?? {},
          handsWon: profile.handsWon ?? 0,
          hakemWins: profile.hakemWins ?? 0,
          tricksPlayed: profile.tricksPlayed ?? 0,
          quickPhrasesSent: profile.quickPhrasesSent ?? 0,
          trumpDeclarations: profile.trumpDeclarations ?? {},
          trumpHandWins: profile.trumpHandWins ?? {},
          referralCode: profile.referralCode ?? "",
          locale: profile.locale ?? "fa",
          // P29 fix: vipUntil was missing from the conflict-update set, so any
          // profile UPDATE after a VIP purchase silently dropped the paid
          // subscription on restart (the insert path was fine).
          vipUntil: profile.vipUntil ?? null,
          updatedAt: new Date(),
        },
      });
  } catch (error) {
    // REM-002: a failed profile write must NOT be swallowed. In-memory state
    // the player already saw would silently diverge from Postgres and be lost
    // on restart. Log a structured error (playerId + action + pg code, never
    // tokens or DSNs) and re-throw so route callers answer with a 503 and
    // background callers catch deliberately — see docs/persistence-policy.md.
    const code = (error as { code?: string })?.code;
    logger.error({ playerId: profile.id, action: "saveProfile", code }, "Profile persistence FAILED — re-throwing");
    throw new PersistenceWriteError("saveProfile", profile.id, code, error);
  }
}

export async function saveSession(session: SessionSnapshot) {
  if (!database) return;
  try {
    await database.db
      .insert(database.playerSessions)
      .values({
        id: session.id,
        playerId: session.playerId,
        isGuest: session.isGuest ? 1 : 0,
        issuedAt: session.issuedAt,
        expiresAt: session.expiresAt,
      })
      .onConflictDoNothing();
  } catch (error) {
    logger.warn({ err: error }, "Session persistence failed");
  }
}

/**
 * The player's copyable numeric id. Sequence-assigned in Postgres, so it is
 * read back once and cached on the in-memory profile; profiles created before
 * migration 0018 were backfilled, so every row has one.
 */
export async function publicIdFor(playerId: string): Promise<string | null> {
  const pool = persistencePool();
  if (!pool) return null;
  try {
    const result = await pool.query<{ public_id: string | null }>(
      "SELECT public_id FROM player_profiles WHERE id=$1",
      [playerId],
    );
    return result.rows[0]?.public_id ?? null;
  } catch (error) {
    logger.warn({ err: error, playerId }, "public id lookup failed");
    return null;
  }
}

/** Resolve a numeric public id to the internal player id (friend invites). */
export async function playerIdByPublicId(publicId: string): Promise<string | null> {
  const pool = persistencePool();
  if (!pool) return null;
  if (!/^\d{6,12}$/.test(publicId)) return null;
  try {
    const result = await pool.query<{ id: string }>(
      "SELECT id FROM player_profiles WHERE public_id=$1 LIMIT 1",
      [publicId],
    );
    return result.rows[0]?.id ?? null;
  } catch (error) {
    logger.warn({ err: error }, "public id reverse lookup failed");
    return null;
  }
}

/**
 * Stamp player_profiles.last_seen. The real-player metric depends on this
 * column (active accounts), and before this helper nothing ever wrote it, so
 * the roadmap progress bar always read 0. Called on session open and from a
 * throttled hook in requireAuth — never per-request, to keep write load flat.
 */
export async function touchPlayerLastSeen(playerId: string) {
  if (!database) return;
  try {
    await database.db
      .update(database.playerProfiles)
      .set({ lastSeen: new Date() })
      .where(eq(database.playerProfiles.id, playerId));
  } catch (error) {
    logger.warn({ err: error, playerId }, "last_seen touch failed");
  }
}

export async function touchSession(sessionId: string) {
  if (!database) return;
  try {
    await database.db
      .update(database.playerSessions)
      .set({ lastSeenAt: new Date() })
      .where(and(eq(database.playerSessions.id, sessionId), isNull(database.playerSessions.revokedAt)));
  } catch (error) {
    logger.warn({ err: error }, "Session touch failed");
  }
}

export async function revokeSession(sessionId: string) {
  if (!database) return;
  try {
    await database.db
      .update(database.playerSessions)
      .set({ revokedAt: new Date() })
      .where(eq(database.playerSessions.id, sessionId));
  } catch (error) {
    logger.warn({ err: error }, "Session revoke failed");
  }
}

export async function listInventory(playerId: string): Promise<string[]> {
  if (!database) return [];
  try {
    const rows = await database.db
      .select()
      .from(database.shopInventory)
      .where(eq(database.shopInventory.playerId, playerId));
    return rows.map((row) => row.itemId);
  } catch (error) {
    logger.warn({ err: error }, "Inventory lookup failed");
    throw error; // never show "not owned" when the DB could not be read
  }
}

export async function saveInventoryItem(playerId: string, itemId: string) {
  if (!database) return;
  try {
    await database.db
      .insert(database.shopInventory)
      .values({ playerId, itemId })
      .onConflictDoNothing();
  } catch (error) {
    logger.warn({ err: error }, "Inventory persistence failed");
    throw error; // admin must not mark a manual delivery completed without ownership
  }
}

export async function hydrateMatch<T extends { id: string; status: string }>(
  fallback: T,
): Promise<T> {
  if (!database) return fallback;
  try {
    const rows = await database.db
      .select()
      .from(database.gameMatches)
      .where(eq(database.gameMatches.id, fallback.id))
      .limit(1);
    if (!rows[0]) {
      await saveMatch(fallback);
      return fallback;
    }
    return { ...fallback, ...(rows[0].state as Partial<T>) };
  } catch (error) {
    logger.warn({ err: error }, "Match hydration failed");
    return fallback;
  }
}

/** Load every non-finished match snapshot persisted before a restart. */
export async function hydrateAllMatches<T extends { id: string; status: string }>(): Promise<T[]> {
  if (!database) return [];
  try {
    const rows = await database.db
      .select()
      .from(database.gameMatches)
      .where(inArray(database.gameMatches.status, ["در جریان", "در انتظار حکم"]))
      .orderBy(desc(database.gameMatches.updatedAt));
    return rows.map((row) => ({ ...(row.state as T), id: row.id, status: row.status }));
  } catch (error) {
    logger.warn({ err: error }, "Match list hydration failed");
    return [];
  }
}

/**
 * Must be awaited by callers in mutation paths. Fire-and-forget is a bug — see docs/persistence-policy.md.
 */
export async function saveMatch<T extends { id: string; status: string }>(
  state: T,
) {
  if (!database) return;
  if (forceDbFailure) throw refuseWrite("saveMatch", state.id);
  try {
    await database.db
      .insert(database.gameMatches)
      .values({
        id: state.id,
        tableId: state.id,
        status: state.status,
        state,
      })
      .onConflictDoUpdate({
        target: database.gameMatches.id,
        set: {
          status: state.status,
          state,
          updatedAt: new Date(),
        },
      });
  } catch (error) {
    // REM-002: same contract as saveProfile — a lost match snapshot must be
    // visible, not silently warn-logged. Timer/bot contexts catch this
    // deliberately (background paths cannot answer HTTP); route contexts
    // propagate it to the central handler's 503.
    const code = (error as { code?: string })?.code;
    logger.error({ matchId: state.id, action: "saveMatch", code }, "Match persistence FAILED — re-throwing");
    throw new PersistenceWriteError("saveMatch", state.id, code, error);
  }
}

export async function deleteMatch(matchId: string) {
  if (!database) return;
  try {
    await database.db
      .delete(database.gameMatches)
      .where(eq(database.gameMatches.id, matchId));
  } catch (error) {
    logger.warn({ err: error }, "Match deletion failed");
  }
}

export async function hydrateRooms<T extends RoomSnapshot>(fallback: T[]): Promise<T[]> {
  if (!database) return fallback;
  try {
    const rows = await database.db.select().from(database.gameRooms);
    if (rows.length === 0) {
      for (const room of fallback) await saveRoom(room);
      return fallback;
    }
    const hydrated = await Promise.all(
      rows.map(async (room) => {
        const members = await database!.db
          .select()
          .from(database!.roomMembers)
          .where(eq(database!.roomMembers.roomId, room.id));
        return {
          id: room.id,
          code: room.code,
          name: room.name,
          mode: room.mode,
          stake: room.stake,
          host: members.find((member) => member.playerId === room.hostPlayerId)?.displayName ?? room.hostPlayerId,
          hostPlayerId: room.hostPlayerId,
          players: members.length,
          maxPlayers: room.maxPlayers,
          status: room.status,
          createdAt: room.createdAt.toISOString(),
          roomType: (room.roomType ?? "FRIENDS") as "FRIENDS" | "QUICK_MATCH" | "RANKED",
          visibility: (room.visibility ?? "PUBLIC") as "PUBLIC" | "PRIVATE",
          joinToken: room.joinToken ?? null,
          description: room.description ?? "",
          lastActivityAt: (room.lastActivityAt ?? room.updatedAt).toISOString(),
          expiresAt: room.expiresAt ? room.expiresAt.toISOString() : null,
          startedAt: room.startedAt ? room.startedAt.toISOString() : null,
          finishedAt: room.finishedAt ? room.finishedAt.toISOString() : null,
          closedAt: room.closedAt ? room.closedAt.toISOString() : null,
          closeReason: room.closeReason ?? null,
          // bot-fill proposals never survive a restart; keep the Room shape valid
          botFill: null,
          botFillCooldownUntil: null,
          members: members
            .sort((a, b) => a.seat - b.seat)
            .map((member) => ({
              playerId: member.playerId,
              displayName: member.displayName,
              seat: member.seat,
              ready: Boolean(member.ready),
              // nobody is connected right after a restart; presence rebuilds via SSE/heartbeat
              connected: false,
            })),
        } as T;
      }),
    );
    return hydrated;
  } catch (error) {
    logger.warn({ err: error }, "Room hydration failed");
    return fallback;
  }
}

export async function saveRoom(room: RoomSnapshot) {
  if (!database) return;
  try {
    await database.db
      .insert(database.gameRooms)
      .values({
        id: room.id,
        code: room.code,
        name: room.name,
        mode: room.mode,
        stake: room.stake,
        hostPlayerId: room.hostPlayerId,
        status: room.status,
        maxPlayers: room.maxPlayers,
        createdAt: new Date(room.createdAt),
        updatedAt: new Date(),
        roomType: room.roomType ?? "FRIENDS",
        visibility: room.visibility ?? "PUBLIC",
        joinToken: room.joinToken ?? null,
        description: room.description ?? "",
        lastActivityAt: new Date(room.lastActivityAt ?? room.createdAt),
        expiresAt: room.expiresAt ? new Date(room.expiresAt) : null,
        startedAt: room.startedAt ? new Date(room.startedAt) : null,
        finishedAt: room.finishedAt ? new Date(room.finishedAt) : null,
        closedAt: room.closedAt ? new Date(room.closedAt) : null,
        closeReason: room.closeReason ?? null,
      })
      .onConflictDoUpdate({
        target: database.gameRooms.id,
        set: {
          code: room.code,
          name: room.name,
          mode: room.mode,
          stake: room.stake,
          hostPlayerId: room.hostPlayerId,
          status: room.status,
          maxPlayers: room.maxPlayers,
          updatedAt: new Date(),
          roomType: room.roomType ?? "FRIENDS",
          visibility: room.visibility ?? "PUBLIC",
          joinToken: room.joinToken ?? null,
          description: room.description ?? "",
          lastActivityAt: new Date(room.lastActivityAt ?? room.createdAt),
          expiresAt: room.expiresAt ? new Date(room.expiresAt) : null,
          startedAt: room.startedAt ? new Date(room.startedAt) : null,
          finishedAt: room.finishedAt ? new Date(room.finishedAt) : null,
          closedAt: room.closedAt ? new Date(room.closedAt) : null,
          closeReason: room.closeReason ?? null,
        },
      });
    for (const member of room.members) {
      await database.db
        .insert(database.roomMembers)
        .values({
          roomId: room.id,
          playerId: member.playerId,
          displayName: member.displayName,
          seat: member.seat,
          ready: member.ready ? 1 : 0,
          connected: member.connected ? 1 : 0,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [database.roomMembers.roomId, database.roomMembers.playerId],
          set: {
            displayName: member.displayName,
            seat: member.seat,
            ready: member.ready ? 1 : 0,
            connected: member.connected ? 1 : 0,
            updatedAt: new Date(),
          },
        });
    }
  } catch (error) {
    logger.warn({ err: error }, "Room persistence failed");
  }
}

export async function deleteRoom(roomId: string) {
  if (!database) return;
  try {
    await database.db.delete(database.roomMembers).where(eq(database.roomMembers.roomId, roomId));
    await database.db.delete(database.gameRooms).where(eq(database.gameRooms.id, roomId));
  } catch (error) {
    logger.warn({ err: error }, "Room deletion failed");
  }
}

export async function removeRoomMember(roomId: string, playerId: string) {
  if (!database) return;
  try {
    await database.db
      .delete(database.roomMembers)
      .where(and(eq(database.roomMembers.roomId, roomId), eq(database.roomMembers.playerId, playerId)));
  } catch (error) {
    logger.warn({ err: error }, "Room member removal failed");
  }
}

/** Load the persisted daily-reward streak for a player (last claim). */
export async function findRewardState(
  playerId: string,
): Promise<RewardStateSnapshot | null> {
  if (!database) return null;
  try {
    const rows = await database.db
      .select()
      .from(database.playerRewards)
      .where(eq(database.playerRewards.playerId, playerId))
      .limit(1);
    if (!rows[0]) return null;
    return {
      playerId: rows[0].playerId,
      day: rows[0].day,
      claimedDate: rows[0].claimedDate,
    };
  } catch (error) {
    logger.warn({ err: error }, "Reward state lookup failed");
    return null;
  }
}

/** Persist the daily-reward streak so it survives restarts. */
export async function saveRewardState(state: RewardStateSnapshot) {
  if (!database) return;
  try {
    await database.db
      .insert(database.playerRewards)
      .values(state)
      .onConflictDoUpdate({
        target: database.playerRewards.playerId,
        set: { day: state.day, claimedDate: state.claimedDate, updatedAt: new Date() },
      });
  } catch (error) {
    logger.warn({ err: error }, "Reward state save failed");
  }
}

// ---------------------------------------------------------------------------
// Lucky wheel & referrals (Phase 19)
// ---------------------------------------------------------------------------

export type WheelSpinSnapshot = {
  playerId: string;
  spinDate: string; // YYYY-MM-DD (Asia/Tehran)
  prizeCoins: number;
};

/** Load the persisted lucky-wheel claim for a player (may be stale/absent). */
export async function findWheelSpin(playerId: string): Promise<WheelSpinSnapshot | null> {
  if (!database) return null;
  try {
    const rows = await database.db
      .select()
      .from(database.wheelSpins)
      .where(eq(database.wheelSpins.playerId, playerId))
      .limit(1);
    if (!rows[0]) return null;
    return {
      playerId: rows[0].playerId,
      spinDate: rows[0].spinDate,
      prizeCoins: rows[0].prizeCoins,
    };
  } catch (error) {
    logger.warn({ err: error }, "Wheel spin lookup failed");
    return null;
  }
}

/** Persist the lucky-wheel claim so the once-per-day rule survives restarts. */
export async function saveWheelSpin(spin: WheelSpinSnapshot) {
  if (!database) return;
  try {
    await database.db
      .insert(database.wheelSpins)
      .values({ ...spin, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: database.wheelSpins.playerId,
        set: { spinDate: spin.spinDate, prizeCoins: spin.prizeCoins, updatedAt: new Date() },
      });
  } catch (error) {
    logger.warn({ err: error }, "Wheel spin save failed");
  }
}

export type ReferralSnapshot = {
  id: string;
  referrerId: string;
  inviteeId: string;
  createdAt: string;
};

/** A referral redemption is unique per invitee — the DB enforces it too. */
export async function findReferralByInvitee(inviteeId: string): Promise<ReferralSnapshot | null> {
  if (!database) return null;
  try {
    const rows = await database.db
      .select()
      .from(database.referrals)
      .where(eq(database.referrals.inviteeId, inviteeId))
      .limit(1);
    if (!rows[0]) return null;
    return {
      id: rows[0].id,
      referrerId: rows[0].referrerId,
      inviteeId: rows[0].inviteeId,
      createdAt: rows[0].createdAt.toISOString(),
    };
  } catch (error) {
    logger.warn({ err: error }, "Referral lookup failed");
    return null;
  }
}

export async function countReferralsByReferrer(referrerId: string): Promise<number> {
  if (!database) return 0;
  try {
    const rows = await database.db
      .select({ id: database.referrals.id })
      .from(database.referrals)
      .where(eq(database.referrals.referrerId, referrerId));
    return rows.length;
  } catch (error) {
    logger.warn({ err: error }, "Referral count failed");
    return 0;
  }
}

export async function saveReferral(referral: ReferralSnapshot) {
  if (!database) return;
  try {
    await database.db.insert(database.referrals).values({
      ...referral,
      createdAt: new Date(referral.createdAt),
    });
  } catch (error) {
    logger.warn({ err: error }, "Referral save failed");
  }
}

/** Resolve a referral code back to its owner's profile (Phase 19 lookup). */
export async function findProfileByReferralCode(
  code: string,
): Promise<{ id: string; displayName: string } | null> {
  if (!database) return null;
  try {
    const rows = await database.db
      .select({ id: database.playerProfiles.id, displayName: database.playerProfiles.displayName })
      .from(database.playerProfiles)
      .where(eq(database.playerProfiles.referralCode, code))
      .limit(1);
    return rows[0] ? { id: rows[0].id, displayName: rows[0].displayName } : null;
  } catch (error) {
    logger.warn({ err: error }, "Referral code lookup failed");
    return null;
  }
}

// ---------------------------------------------------------------------------
// Match records (Phase 5)
// ---------------------------------------------------------------------------

export type ReplayPlaySnapshot = {
  handNumber: number;
  trickNumber: number;
  seat: number;
  playerName: string;
  cardId: string;
  suit: string;
  rank: string;
};

export type MatchRecordSnapshot = {
  id: string;
  tableId: string;
  roomName: string;
  mode: string;
  code: string;
  bluePlayerIds: string[];
  redPlayerIds: string[];
  playerNames: Array<{ playerId: string; displayName: string }>;
  handsBlue: number;
  handsRed: number;
  winner: string;
  playedAt: string;
  seasonId?: string;
  ranked?: number;
  stakeCoins?: number;
  playLog?: ReplayPlaySnapshot[];
};

export async function saveMatchRecord(record: MatchRecordSnapshot) {
  if (!database) return;
  try {
    await database.db
      .insert(database.matchRecords)
      .values({ ...record, playedAt: new Date(record.playedAt) })
      .onConflictDoUpdate({
        target: database.matchRecords.id,
        set: { ...record, playedAt: new Date(record.playedAt) },
      });
  } catch (error) {
    logger.warn({ err: error }, "Match record save failed");
  }
}

/**
 * Paginated match-record listing (OPT-2 / DB-005). Meta columns only — the
 * play_log jsonb (~30 KB/match) is deliberately NOT selected here; the
 * replay endpoint loads it per-record via loadMatchPlayLog. Callers that
 * need the log (replay) must fetch it separately.
 */
export async function listMatchRecords(limit = 50, offset = 0): Promise<MatchRecordSnapshot[]> {
  if (!database) return [];
  try {
    const rows = await database.db
      .select({
        id: database.matchRecords.id,
        tableId: database.matchRecords.tableId,
        roomName: database.matchRecords.roomName,
        mode: database.matchRecords.mode,
        code: database.matchRecords.code,
        bluePlayerIds: database.matchRecords.bluePlayerIds,
        redPlayerIds: database.matchRecords.redPlayerIds,
        playerNames: database.matchRecords.playerNames,
        handsBlue: database.matchRecords.handsBlue,
        handsRed: database.matchRecords.handsRed,
        winner: database.matchRecords.winner,
        seasonId: database.matchRecords.seasonId,
        ranked: database.matchRecords.ranked,
        stakeCoins: database.matchRecords.stakeCoins,
        playedAt: database.matchRecords.playedAt,
      })
      .from(database.matchRecords)
      .orderBy(desc(database.matchRecords.playedAt))
      .limit(limit)
      .offset(offset);
    return rows.map((row) => ({
      id: row.id,
      tableId: row.tableId,
      roomName: row.roomName,
      mode: row.mode,
      code: row.code,
      bluePlayerIds: (row.bluePlayerIds as string[]) ?? [],
      redPlayerIds: (row.redPlayerIds as string[]) ?? [],
      playerNames: (row.playerNames as Array<{ playerId: string; displayName: string }>) ?? [],
      handsBlue: row.handsBlue,
      handsRed: row.handsRed,
      winner: row.winner,
      playedAt: row.playedAt.toISOString(),
      seasonId: row.seasonId,
      ranked: row.ranked,
      stakeCoins: row.stakeCoins,
    }));
  } catch (error) {
    logger.warn({ err: error }, "Match record listing failed");
    return [];
  }
}

/**
 * Single-row play_log fetch for the replay endpoint (OPT-2 / DB-005).
 * Returns null when the database is off or the record has no row at all,
 * so callers can fall back to an in-memory snapshot; an existing row with
 * a null/empty log comes back as an empty array.
 */
export async function loadMatchPlayLog(matchRecordId: string): Promise<ReplayPlaySnapshot[] | null> {
  if (!database) return null;
  try {
    const rows = await database.db
      .select({ playLog: database.matchRecords.playLog })
      .from(database.matchRecords)
      .where(eq(database.matchRecords.id, matchRecordId))
      .limit(1);
    if (rows.length === 0) return null;
    return (rows[0].playLog as ReplayPlaySnapshot[] | null) ?? [];
  } catch (error) {
    logger.warn({ err: error, matchRecordId }, "Match play log load failed");
    return null;
  }
}

// ---------------------------------------------------------------------------
// Achievements (Phase 5)
// ---------------------------------------------------------------------------

export async function listAchievements(playerId: string): Promise<Array<{ achievementId: string; unlockedAt: string }>> {
  if (!database) return [];
  try {
    const rows = await database.db
      .select()
      .from(database.playerAchievements)
      .where(eq(database.playerAchievements.playerId, playerId));
    return rows.map((row) => ({
      achievementId: row.achievementId,
      unlockedAt: row.unlockedAt.toISOString(),
    }));
  } catch (error) {
    logger.warn({ err: error }, "Achievement listing failed");
    return [];
  }
}

export async function saveAchievement(playerId: string, achievementId: string) {
  if (!database) return;
  try {
    await database.db
      .insert(database.playerAchievements)
      .values({ playerId, achievementId })
      .onConflictDoNothing();
  } catch (error) {
    logger.warn({ err: error }, "Achievement save failed");
  }
}

// ---------------------------------------------------------------------------
// Daily missions (Phase 5)
// ---------------------------------------------------------------------------

export type MissionProgressSnapshot = {
  playerId: string;
  date: string;
  progress: Record<string, number>;
};

export async function findMissionProgress(playerId: string): Promise<MissionProgressSnapshot | null> {
  if (!database) return null;
  try {
    const rows = await database.db
      .select()
      .from(database.playerMissions)
      .where(eq(database.playerMissions.playerId, playerId))
      .limit(1);
    if (!rows[0]) return null;
    return {
      playerId: rows[0].playerId,
      date: rows[0].date,
      progress: (rows[0].progress as Record<string, number>) ?? {},
    };
  } catch (error) {
    logger.warn({ err: error }, "Mission progress lookup failed");
    return null;
  }
}

export async function saveMissionProgress(state: MissionProgressSnapshot) {
  if (!database) return;
  try {
    await database.db
      .insert(database.playerMissions)
      .values({ playerId: state.playerId, date: state.date, progress: state.progress })
      .onConflictDoUpdate({
        target: database.playerMissions.playerId,
        set: { date: state.date, progress: state.progress, updatedAt: new Date() },
      });
  } catch (error) {
    logger.warn({ err: error }, "Mission progress save failed");
  }
}

// ---------------------------------------------------------------------------
// Notifications (Phase 5)
// ---------------------------------------------------------------------------

export type NotificationSnapshot = {
  id: string;
  playerId: string;
  type: string;
  title: string;
  body: string;
  createdAt: string;
  readAt: string | null;
};

export async function saveNotification(entry: NotificationSnapshot) {
  if (!database) return;
  try {
    await database.db
      .insert(database.playerNotifications)
      .values({
        id: entry.id,
        playerId: entry.playerId,
        type: entry.type,
        title: entry.title,
        body: entry.body,
        createdAt: new Date(entry.createdAt),
        readAt: entry.readAt ? new Date(entry.readAt) : null,
      });
  } catch (error) {
    logger.warn({ err: error }, "Notification save failed");
  }
}

export async function listNotifications(playerId: string, limit = 30): Promise<NotificationSnapshot[]> {
  if (!database) return [];
  try {
    const rows = await database.db
      .select()
      .from(database.playerNotifications)
      .where(eq(database.playerNotifications.playerId, playerId))
      .orderBy(desc(database.playerNotifications.createdAt))
      .limit(limit);
    return rows.map((row) => ({
      id: row.id,
      playerId: row.playerId,
      type: row.type,
      title: row.title,
      body: row.body,
      createdAt: row.createdAt.toISOString(),
      readAt: row.readAt ? row.readAt.toISOString() : null,
    }));
  } catch (error) {
    logger.warn({ err: error }, "Notification listing failed");
    return [];
  }
}

export async function markNotificationsRead(playerId: string) {
  if (!database) return;
  try {
    await database.db
      .update(database.playerNotifications)
      .set({ readAt: new Date() })
      .where(eq(database.playerNotifications.playerId, playerId));
  } catch (error) {
    logger.warn({ err: error }, "Notification read update failed");
  }
}

// ---------------------------------------------------------------------------
// Friends (Phase 5)
// ---------------------------------------------------------------------------

export async function listFriendIds(playerId: string): Promise<string[]> {
  if (!database) return [];
  try {
    const rows = await database.db
      .select()
      .from(database.playerFriends)
      .where(eq(database.playerFriends.playerId, playerId));
    return rows.map((row) => row.friendId);
  } catch (error) {
    logger.warn({ err: error }, "Friend listing failed");
    return [];
  }
}

export async function saveFriend(playerId: string, friendId: string) {
  if (!database) return;
  try {
    await database.db
      .insert(database.playerFriends)
      .values({ playerId, friendId })
      .onConflictDoNothing();
  } catch (error) {
    logger.warn({ err: error }, "Friend save failed");
  }
}

export async function deleteFriend(playerId: string, friendId: string) {
  if (!database) return;
  try {
    await database.db
      .delete(database.playerFriends)
      .where(and(eq(database.playerFriends.playerId, playerId), eq(database.playerFriends.friendId, friendId)));
  } catch (error) {
    logger.warn({ err: error }, "Friend delete failed");
  }
}

// ---------------------------------------------------------------------------
// Partnerships ("Yar", Phase 23)
// ---------------------------------------------------------------------------

export type PartnershipRow = {
  id: string;
  playerAId: string;
  playerBId: string;
  status: "pending" | "active";
  invitedById: string;
  partnerRating: number;
  wins: number;
  losses: number;
  createdAt: string;
  updatedAt: string;
};

export async function listPartnershipRows(): Promise<PartnershipRow[]> {
  if (!database) return [];
  try {
    const rows = await database.db.select().from(database.playerPartnerships);
    return rows.map((row) => ({
      id: row.id,
      playerAId: row.playerAId,
      playerBId: row.playerBId,
      status: row.status as "pending" | "active",
      invitedById: row.invitedById,
      partnerRating: row.partnerRating,
      wins: row.wins,
      losses: row.losses,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
  } catch (error) {
    logger.warn({ err: error }, "Partnership listing failed");
    return [];
  }
}

export async function savePartnershipRow(row: Omit<PartnershipRow, "createdAt" | "updatedAt">): Promise<void> {
  if (!database) return;
  try {
    const now = new Date();
    await database.db
      .insert(database.playerPartnerships)
      .values({ ...row, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({
        target: database.playerPartnerships.id,
        set: {
          status: row.status,
          invitedById: row.invitedById,
          partnerRating: row.partnerRating,
          wins: row.wins,
          losses: row.losses,
          updatedAt: now,
        },
      });
  } catch (error) {
    logger.warn({ err: error }, "Partnership save failed");
  }
}

export async function deletePartnershipRow(id: string): Promise<void> {
  if (!database) return;
  try {
    await database.db.delete(database.playerPartnerships).where(eq(database.playerPartnerships.id, id));
  } catch (error) {
    logger.warn({ err: error }, "Partnership delete failed");
  }
}

// ---------------------------------------------------------------------------
// Transactions ledger, weekly missions, clans, tournaments (Phase 6)
// ---------------------------------------------------------------------------

export type TransactionSnapshot = {
  id: string;
  playerId: string;
  kind: "coins" | "gems";
  delta: number;
  reason: string;
  balanceAfter: number;
  createdAt: string;
};

export async function saveTransaction(entry: TransactionSnapshot): Promise<void> {
  if (!database) return;
  try {
    await database.db
      .insert(database.playerTransactions)
      .values({ ...entry, createdAt: new Date(entry.createdAt) })
      .onConflictDoUpdate({
        target: database.playerTransactions.id,
        set: { delta: entry.delta, balanceAfter: entry.balanceAfter, reason: entry.reason },
      });
  } catch (error) {
    logger.warn({ err: error }, "Transaction save failed");
  }
}

export async function listTransactions(playerId: string, limit = 50): Promise<TransactionSnapshot[]> {
  if (!database) return [];
  try {
    const rows = await database.db
      .select()
      .from(database.playerTransactions)
      .where(eq(database.playerTransactions.playerId, playerId))
      .orderBy(desc(database.playerTransactions.createdAt))
      .limit(limit);
    return rows.map((row) => ({
      id: row.id,
      playerId: row.playerId,
      kind: row.kind as "coins" | "gems",
      delta: row.delta,
      reason: row.reason,
      balanceAfter: row.balanceAfter,
      createdAt: row.createdAt.toISOString(),
    }));
  } catch (error) {
    logger.warn({ err: error }, "Transaction listing failed");
    return [];
  }
}

export type WeeklyMissionSnapshot = {
  playerId: string;
  week: string;
  progress: Record<string, number>;
};

export async function findWeeklyMissionProgress(playerId: string): Promise<WeeklyMissionSnapshot | null> {
  if (!database) return null;
  try {
    const rows = await database.db
      .select()
      .from(database.playerMissionsWeekly)
      .where(eq(database.playerMissionsWeekly.playerId, playerId))
      .limit(1);
    if (!rows[0]) return null;
    return { playerId, week: rows[0].week, progress: (rows[0].progress as Record<string, number>) ?? {} };
  } catch (error) {
    logger.warn({ err: error }, "Weekly mission lookup failed");
    return null;
  }
}

export async function saveWeeklyMissionProgress(state: WeeklyMissionSnapshot): Promise<void> {
  if (!database) return;
  try {
    await database.db
      .insert(database.playerMissionsWeekly)
      .values({ playerId: state.playerId, week: state.week, progress: state.progress })
      .onConflictDoUpdate({
        target: database.playerMissionsWeekly.playerId,
        set: { week: state.week, progress: state.progress, updatedAt: new Date() },
      });
  } catch (error) {
    logger.warn({ err: error }, "Weekly mission save failed");
  }
}

export type ClanSnapshot = {
  id: string;
  name: string;
  badge: string;
  description: string;
  leaderPlayerId: string;
  createdAt: string;
};

export async function listPersistedClans(): Promise<ClanSnapshot[]> {
  if (!database) return [];
  try {
    const rows = await database.db.select().from(database.clans);
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      badge: row.badge,
      description: row.description,
      leaderPlayerId: row.leaderPlayerId,
      createdAt: row.createdAt.toISOString(),
    }));
  } catch (error) {
    logger.warn({ err: error }, "Clan listing failed");
    return [];
  }
}

export async function saveClan(clan: ClanSnapshot): Promise<void> {
  if (!database) return;
  try {
    await database.db
      .insert(database.clans)
      .values({ ...clan, createdAt: new Date(clan.createdAt) })
      .onConflictDoUpdate({
        target: database.clans.id,
        set: { name: clan.name, badge: clan.badge, description: clan.description, leaderPlayerId: clan.leaderPlayerId },
      });
  } catch (error) {
    logger.warn({ err: error }, "Clan save failed");
  }
}

export async function deleteClan(clanId: string): Promise<void> {
  if (!database) return;
  try {
    await database.db.delete(database.clans).where(eq(database.clans.id, clanId));
    await database.db.delete(database.clanMembers).where(eq(database.clanMembers.clanId, clanId));
  } catch (error) {
    logger.warn({ err: error }, "Clan delete failed");
  }
}

export async function listClanMembers(clanId?: string): Promise<Array<{ clanId: string; playerId: string; displayName: string }>> {
  if (!database) return [];
  try {
    const rows = clanId
      ? await database.db.select().from(database.clanMembers).where(eq(database.clanMembers.clanId, clanId))
      : await database.db.select().from(database.clanMembers);
    return rows.map((row) => ({ clanId: row.clanId, playerId: row.playerId, displayName: row.displayName }));
  } catch (error) {
    logger.warn({ err: error }, "Clan member listing failed");
    return [];
  }
}

export async function saveClanMember(clanId: string, playerId: string, displayName: string): Promise<void> {
  if (!database) return;
  try {
    await database.db
      .insert(database.clanMembers)
      .values({ clanId, playerId, displayName })
      .onConflictDoNothing();
  } catch (error) {
    logger.warn({ err: error }, "Clan member save failed");
  }
}

export async function deleteClanMember(playerId: string): Promise<void> {
  if (!database) return;
  try {
    await database.db.delete(database.clanMembers).where(eq(database.clanMembers.playerId, playerId));
  } catch (error) {
    logger.warn({ err: error }, "Clan member delete failed");
  }
}

export type TournamentEntrySnapshot = {
  playerId: string;
  seasonId: string;
  points: number;
  joinedAt: string;
};

export async function listTournamentEntries(seasonId?: string): Promise<TournamentEntrySnapshot[]> {
  if (!database) return [];
  try {
    const rows = seasonId
      ? await database.db.select().from(database.tournamentEntries).where(eq(database.tournamentEntries.seasonId, seasonId))
      : await database.db.select().from(database.tournamentEntries);
    return rows.map((row) => ({
      playerId: row.playerId,
      seasonId: row.seasonId,
      points: row.points,
      joinedAt: row.joinedAt.toISOString(),
    }));
  } catch (error) {
    logger.warn({ err: error }, "Tournament entry listing failed");
    return [];
  }
}

export async function saveTournamentEntry(entry: TournamentEntrySnapshot): Promise<void> {
  if (!database) return;
  try {
    await database.db
      .insert(database.tournamentEntries)
      .values({ ...entry, joinedAt: new Date(entry.joinedAt) })
      .onConflictDoUpdate({
        target: [database.tournamentEntries.playerId, database.tournamentEntries.seasonId],
        set: { seasonId: entry.seasonId, points: entry.points },
      });
  } catch (error) {
    logger.warn({ err: error }, "Tournament entry save failed");
  }
}

// ---------------------------------------------------------------------------
// Abuse reports & audit logs (Phase 7)
// ---------------------------------------------------------------------------

export type ReportSnapshot = {
  id: string;
  reporterId: string;
  targetType: string;
  targetId: string;
  reason: string;
  note: string;
  status: string;
  resolution: string;
  resolvedBy: string | null;
  createdAt: string;
  resolvedAt: string | null;
};

export type AuditSnapshot = {
  id: string;
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  meta: Record<string, unknown>;
  createdAt: string;
};

export async function saveReport(entry: ReportSnapshot) {
  if (!database) return;
  try {
    await database.db
      .insert(database.abuseReports)
      .values({
        id: entry.id,
        reporterId: entry.reporterId,
        targetType: entry.targetType,
        targetId: entry.targetId,
        reason: entry.reason,
        note: entry.note,
        status: entry.status,
        resolution: entry.resolution,
        resolvedBy: entry.resolvedBy,
        createdAt: new Date(entry.createdAt),
        resolvedAt: entry.resolvedAt ? new Date(entry.resolvedAt) : null,
      });
  } catch (error) {
    logger.warn({ err: error }, "Report save failed");
  }
}

export async function updateReport(entry: ReportSnapshot) {
  if (!database) return;
  try {
    await database.db
      .update(database.abuseReports)
      .set({
        status: entry.status,
        resolution: entry.resolution,
        resolvedBy: entry.resolvedBy,
        resolvedAt: entry.resolvedAt ? new Date(entry.resolvedAt) : null,
      })
      .where(eq(database.abuseReports.id, entry.id));
  } catch (error) {
    logger.warn({ err: error }, "Report update failed");
  }
}

export async function listReports(limit = 100): Promise<ReportSnapshot[]> {
  if (!database) return [];
  try {
    const rows = await database.db
      .select()
      .from(database.abuseReports)
      .orderBy(desc(database.abuseReports.createdAt))
      .limit(limit);
    return rows.map(reportFromRow);
  } catch (error) {
    logger.warn({ err: error }, "Report listing failed");
    return [];
  }
}

export async function findReport(id: string): Promise<ReportSnapshot | null> {
  if (!database) return null;
  try {
    const rows = await database.db
      .select()
      .from(database.abuseReports)
      .where(eq(database.abuseReports.id, id))
      .limit(1);
    return rows[0] ? reportFromRow(rows[0]) : null;
  } catch (error) {
    logger.warn({ err: error }, "Report lookup failed");
    return null;
  }
}

function reportFromRow(row: import("@workspace/db").AbuseReport): ReportSnapshot {
  return {
    id: row.id,
    reporterId: row.reporterId,
    targetType: row.targetType,
    targetId: row.targetId,
    reason: row.reason,
    note: row.note,
    status: row.status,
    resolution: row.resolution,
    resolvedBy: row.resolvedBy,
    createdAt: row.createdAt.toISOString(),
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
  };
}

export async function recordAudit(entry: AuditSnapshot) {
  if (!database) return;
  try {
    await database.db.insert(database.auditLogs).values({
      id: entry.id,
      actorId: entry.actorId,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId,
      meta: entry.meta,
      createdAt: new Date(entry.createdAt),
    });
  } catch (error) {
    logger.warn({ err: error }, "Audit save failed");
  }
}

export async function listAudit(limit = 100): Promise<AuditSnapshot[]> {
  if (!database) return [];
  try {
    const rows = await database.db
      .select()
      .from(database.auditLogs)
      .orderBy(desc(database.auditLogs.createdAt))
      .limit(limit);
    return rows.map((row) => ({
      id: row.id,
      actorId: row.actorId,
      action: row.action,
      targetType: row.targetType,
      targetId: row.targetId,
      meta: (row.meta ?? {}) as Record<string, unknown>,
      createdAt: row.createdAt.toISOString(),
    }));
  } catch (error) {
    logger.warn({ err: error }, "Audit listing failed");
    return [];
  }
}


// ---------------------------------------------------------------------------
// VIP + Season Pass (Phase 24)
// ---------------------------------------------------------------------------

export type PassProgressSnapshot = {
  playerId: string;
  seasonId: string;
  points: number;
};

export type PassClaimSnapshot = {
  id: string;
  playerId: string;
  seasonId: string;
  tier: number;
  track: "free" | "premium";
  claimedAt: string;
};

export type PassPremiumSnapshot = {
  playerId: string;
  seasonId: string;
  unlockedAt: string;
};

export async function findPassProgress(
  playerId: string,
  seasonId: string,
): Promise<PassProgressSnapshot | null> {
  if (!database) return null;
  try {
    const rows = await database.db
      .select()
      .from(database.seasonPassProgress)
      .where(
        and(
          eq(database.seasonPassProgress.playerId, playerId),
          eq(database.seasonPassProgress.seasonId, seasonId),
        ),
      )
      .limit(1);
    if (!rows[0]) return null;
    return { playerId, seasonId, points: rows[0].points };
  } catch (error) {
    logger.warn({ err: error }, "Season pass progress lookup failed");
    return null;
  }
}

export async function savePassProgress(progress: PassProgressSnapshot) {
  if (!database) return;
  try {
    await database.db
      .insert(database.seasonPassProgress)
      .values({ ...progress, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: [database.seasonPassProgress.playerId, database.seasonPassProgress.seasonId],
        set: { points: progress.points, updatedAt: new Date() },
      });
  } catch (error) {
    logger.warn({ err: error }, "Season pass progress save failed");
  }
}

export async function listPassClaims(
  playerId: string,
  seasonId: string,
): Promise<PassClaimSnapshot[]> {
  if (!database) return [];
  try {
    const rows = await database.db
      .select()
      .from(database.seasonPassClaims)
      .where(
        and(
          eq(database.seasonPassClaims.playerId, playerId),
          eq(database.seasonPassClaims.seasonId, seasonId),
        ),
      );
    return rows.map((row) => ({
      id: row.id,
      playerId: row.playerId,
      seasonId: row.seasonId,
      tier: row.tier,
      track: row.track as "free" | "premium",
      claimedAt: row.claimedAt.toISOString(),
    }));
  } catch (error) {
    logger.warn({ err: error }, "Season pass claims lookup failed");
    return [];
  }
}

export async function savePassClaim(claim: PassClaimSnapshot) {
  if (!database) return;
  try {
    await database.db.insert(database.seasonPassClaims).values({
      id: claim.id,
      playerId: claim.playerId,
      seasonId: claim.seasonId,
      tier: claim.tier,
      track: claim.track,
      claimedAt: new Date(claim.claimedAt),
    });
  } catch (error) {
    logger.warn({ err: error }, "Season pass claim save failed");
  }
}

export async function findPassPremium(
  playerId: string,
  seasonId: string,
): Promise<PassPremiumSnapshot | null> {
  if (!database) return null;
  try {
    const rows = await database.db
      .select()
      .from(database.seasonPassPremium)
      .where(
        and(
          eq(database.seasonPassPremium.playerId, playerId),
          eq(database.seasonPassPremium.seasonId, seasonId),
        ),
      )
      .limit(1);
    if (!rows[0]) return null;
    return { playerId, seasonId, unlockedAt: rows[0].unlockedAt.toISOString() };
  } catch (error) {
    logger.warn({ err: error }, "Season pass premium lookup failed");
    return null;
  }
}

/** Refund support (2026-10-12): remove a premium unlock. Returns true when a row was deleted. */
export async function deletePassPremium(playerId: string, seasonId: string): Promise<boolean> {
  if (!database) return false;
  try {
    const result = await database.db
      .delete(database.seasonPassPremium)
      .where(and(
        eq(database.seasonPassPremium.playerId, playerId),
        eq(database.seasonPassPremium.seasonId, seasonId),
      ));
    return (result.rowCount ?? 0) > 0;
  } catch (error) {
    logger.warn({ err: error, playerId, seasonId }, "Season pass premium delete failed");
    return false;
  }
}

export async function savePassPremium(entry: PassPremiumSnapshot) {
  if (!database) return;
  try {
    await database.db
      .insert(database.seasonPassPremium)
      .values({ ...entry, unlockedAt: new Date(entry.unlockedAt) })
      .onConflictDoNothing({
        target: [database.seasonPassPremium.playerId, database.seasonPassPremium.seasonId],
      });
  } catch (error) {
    logger.warn({ err: error }, "Season pass premium save failed");
  }
}

// ---------------------------------------------------------------------------
// Ladder & Store (2026-09-21) — period match queries, purchase requests,
// admin<->user threads, ladder payout idempotency ledger.
// ---------------------------------------------------------------------------

export async function listMatchRecordsBetween(
  startISO: string,
  endISO: string,
): Promise<MatchRecordSnapshot[]> {
  if (!database) return [];
  try {
    const rows = await database.db
      .select()
      .from(database.matchRecords)
      .where(
        and(
          gte(database.matchRecords.playedAt, new Date(startISO)),
          lt(database.matchRecords.playedAt, new Date(endISO)),
        ),
      )
      .orderBy(desc(database.matchRecords.playedAt));
    return rows.map((row) => ({
      id: row.id,
      tableId: row.tableId,
      roomName: row.roomName,
      mode: row.mode,
      code: row.code,
      bluePlayerIds: (row.bluePlayerIds as string[]) ?? [],
      redPlayerIds: (row.redPlayerIds as string[]) ?? [],
      playerNames: (row.playerNames as Array<{ playerId: string; displayName: string }>) ?? [],
      handsBlue: row.handsBlue,
      handsRed: row.handsRed,
      winner: row.winner,
      playedAt: row.playedAt.toISOString(),
      seasonId: row.seasonId,
      ranked: row.ranked,
      stakeCoins: row.stakeCoins,
      playLog: (row.playLog as ReplayPlaySnapshot[]) ?? [],
    }));
  } catch (error) {
    logger.warn({ err: error }, "Match record window listing failed");
    return [];
  }
}

export type PurchaseRequestSnapshot = {
  id: string;
  requestCode: string;
  playerId: string;
  telegramId: string | null;
  displayName: string;
  username: string;
  productKey: string;
  productName: string;
  category: string;
  price: number;
  currency: string;
  status: string;
  note: string;
  createdAt: string;
  updatedAt: string;
};

export type PurchaseRequestMessageSnapshot = {
  id: string;
  requestId: string;
  sender: string;
  text: string;
  createdAt: string;
};

export async function savePurchaseRequest(request: PurchaseRequestSnapshot): Promise<void> {
  if (!database) return;
  try {
    const values = {
      id: request.id,
      requestCode: request.requestCode,
      playerId: request.playerId,
      telegramId: request.telegramId,
      displayName: request.displayName,
      username: request.username,
      productKey: request.productKey,
      productName: request.productName,
      category: request.category,
      price: request.price,
      currency: request.currency,
      status: request.status,
      note: request.note,
      createdAt: new Date(request.createdAt),
      updatedAt: new Date(request.updatedAt),
    };
    await database.db
      .insert(database.purchaseRequests)
      .values(values)
      .onConflictDoUpdate({
        target: database.purchaseRequests.id,
        set: {
          telegramId: values.telegramId,
          username: values.username,
          displayName: values.displayName,
          status: values.status,
          note: values.note,
          updatedAt: values.updatedAt,
        },
      });
  } catch (error) {
    logger.warn({ err: error }, "Purchase request save failed");
  }
}

export async function listPurchaseRequestsByPlayer(
  playerId: string,
): Promise<PurchaseRequestSnapshot[]> {
  if (!database) return [];
  try {
    const rows = await database.db
      .select()
      .from(database.purchaseRequests)
      .where(eq(database.purchaseRequests.playerId, playerId))
      .orderBy(desc(database.purchaseRequests.createdAt))
      .limit(50);
    return rows.map((row) => ({
      id: row.id,
      requestCode: row.requestCode,
      playerId: row.playerId,
      telegramId: row.telegramId,
      displayName: row.displayName,
      username: row.username,
      productKey: row.productKey,
      productName: row.productName,
      category: row.category,
      price: row.price,
      currency: row.currency,
      status: row.status,
      note: row.note,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
  } catch (error) {
    logger.warn({ err: error }, "Purchase request listing failed");
    return [];
  }
}

export async function listPurchaseRequestsAll(limit = 200): Promise<PurchaseRequestSnapshot[]> {
  if (!database) return [];
  try {
    const rows = await database.db
      .select()
      .from(database.purchaseRequests)
      .orderBy(desc(database.purchaseRequests.createdAt))
      .limit(limit);
    return rows.map((row) => ({
      id: row.id,
      requestCode: row.requestCode,
      playerId: row.playerId,
      telegramId: row.telegramId,
      displayName: row.displayName,
      username: row.username,
      productKey: row.productKey,
      productName: row.productName,
      category: row.category,
      price: row.price,
      currency: row.currency,
      status: row.status,
      note: row.note,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
  } catch (error) {
    logger.warn({ err: error }, "Purchase request admin listing failed");
    return [];
  }
}

export async function findPurchaseRequestByCode(
  code: string,
): Promise<PurchaseRequestSnapshot | null> {
  if (!database) return null;
  try {
    const rows = await database.db
      .select()
      .from(database.purchaseRequests)
      .where(eq(database.purchaseRequests.requestCode, code))
      .limit(1);
    if (rows.length === 0) return null;
    const row = rows[0];
    return {
      id: row.id,
      requestCode: row.requestCode,
      playerId: row.playerId,
      telegramId: row.telegramId,
      displayName: row.displayName,
      username: row.username,
      productKey: row.productKey,
      productName: row.productName,
      category: row.category,
      price: row.price,
      currency: row.currency,
      status: row.status,
      note: row.note,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  } catch (error) {
    logger.warn({ err: error }, "Purchase request lookup failed");
    return null;
  }
}

/**
 * Idempotency probe for the admin "completed" transition: true once this
 * request_code has a committed row with status='completed'. Checked BEFORE
 * granting so a retried transition can never double-deliver the product.
 */
export async function hasPurchaseRequestCompleted(requestCode: string): Promise<boolean> {
  if (!database) return false;
  try {
    const rows = await database.db
      .select({ id: database.purchaseRequests.id })
      .from(database.purchaseRequests)
      .where(
        and(
          eq(database.purchaseRequests.requestCode, requestCode),
          eq(database.purchaseRequests.status, "completed"),
        ),
      )
      .limit(1);
    return rows.length > 0;
  } catch (error) {
    logger.warn({ err: error }, "Purchase request completion probe failed");
    return false;
  }
}

export async function savePurchaseRequestMessage(
  message: PurchaseRequestMessageSnapshot,
): Promise<void> {
  if (!database) return;
  try {
    await database.db.insert(database.purchaseRequestMessages).values({
      id: message.id,
      requestId: message.requestId,
      sender: message.sender,
      text: message.text,
      createdAt: new Date(message.createdAt),
    });
  } catch (error) {
    logger.warn({ err: error }, "Purchase request message save failed");
  }
}

export async function listPurchaseRequestMessages(
  requestId: string,
): Promise<PurchaseRequestMessageSnapshot[]> {
  if (!database) return [];
  try {
    const rows = await database.db
      .select()
      .from(database.purchaseRequestMessages)
      .where(eq(database.purchaseRequestMessages.requestId, requestId))
      .orderBy(database.purchaseRequestMessages.createdAt)
      .limit(200);
    return rows.map((row) => ({
      id: row.id,
      requestId: row.requestId,
      sender: row.sender,
      text: row.text,
      createdAt: row.createdAt.toISOString(),
    }));
  } catch (error) {
    logger.warn({ err: error }, "Purchase request message listing failed");
    return [];
  }
}

export type LadderPayoutSnapshot = {
  periodKey: string;
  periodType: string;
  paidAt: string;
  recipients: Array<{ playerId: string; rank: number; coins: number; gems: number }>;
};

export async function findLadderPayout(periodKey: string): Promise<LadderPayoutSnapshot | null> {
  if (!database) return null;
  try {
    const rows = await database.db
      .select()
      .from(database.ladderPayouts)
      .where(eq(database.ladderPayouts.periodKey, periodKey))
      .limit(1);
    if (rows.length === 0) return null;
    const row = rows[0];
    return {
      periodKey: row.periodKey,
      periodType: row.periodType,
      paidAt: row.paidAt.toISOString(),
      recipients: row.recipients as LadderPayoutSnapshot["recipients"],
    };
  } catch (error) {
    logger.warn({ err: error }, "Ladder payout lookup failed");
    return null;
  }
}

export async function saveLadderPayout(payout: LadderPayoutSnapshot): Promise<void> {
  if (!database) return;
  try {
    await database.db.insert(database.ladderPayouts).values({
      periodKey: payout.periodKey,
      periodType: payout.periodType,
      paidAt: new Date(payout.paidAt),
      recipients: payout.recipients,
    });
  } catch (error) {
    logger.warn({ err: error }, "Ladder payout save failed");
  }
}

// ---------------------------------------------------------------------------
// Orphan sweeps (OPT-2 / DB-001) — docs/database-policy.md §2.
// No FKs by design: these hand-rolled sweeps are the reconciliation layer.
// Each returns the number of rows removed and never deletes an id present in
// the live in-memory registries passed in by the orchestrator.
// ---------------------------------------------------------------------------

export async function sweepOrphanRoomMembers(liveRoomIds: Set<string>): Promise<number> {
  if (!database) return 0;
  try {
    const orphans = await database.db
      .select({ roomId: database.roomMembers.roomId, playerId: database.roomMembers.playerId })
      .from(database.roomMembers)
      .leftJoin(database.gameRooms, eq(database.roomMembers.roomId, database.gameRooms.id))
      .where(isNull(database.gameRooms.id));
    const targets = [...new Set(orphans.map((row) => row.roomId))].filter((roomId) => !liveRoomIds.has(roomId));
    if (targets.length === 0) return 0;
    // delete member rows of the dead rooms only — a live-room member row can
    // never match the join above, but the guard is defense in depth.
    const dead = orphans.filter((row) => targets.includes(row.roomId));
    if (dead.length === 0) return 0;
    await database.db.delete(database.roomMembers).where(inArray(database.roomMembers.roomId, targets));
    return dead.length;
  } catch (error) {
    logger.warn({ err: error }, "Orphan room_members sweep failed");
    return 0;
  }
}

export async function sweepOrphanMatchRecords(
  retentionDays: number,
  liveMatchIds: Set<string>,
): Promise<number> {
  if (!database) return 0;
  try {
    const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60_000);
    const rows = await database.db
      .select({ id: database.matchRecords.id, tableId: database.matchRecords.tableId })
      .from(database.matchRecords)
      .where(
        and(
          lt(database.matchRecords.playedAt, cutoff),
          // "no play_log reference": null or empty jsonb array — such a record
          // has no replay and is outside the top-200 serving window.
          sql`(${database.matchRecords.playLog} IS NULL OR ${database.matchRecords.playLog} = '[]'::jsonb)`,
        ),
      );
    const targets = rows.filter((row) => !liveMatchIds.has(row.tableId)).map((row) => row.id);
    if (targets.length === 0) return 0;
    await database.db.delete(database.matchRecords).where(inArray(database.matchRecords.id, targets));
    return targets.length;
  } catch (error) {
    logger.warn({ err: error }, "Orphan match_records sweep failed");
    return 0;
  }
}

export async function sweepOrphanClanMembers(): Promise<number> {
  if (!database) return 0;
  try {
    const rows = await database.db
      .select({ clanId: database.clanMembers.clanId, playerId: database.clanMembers.playerId })
      .from(database.clanMembers)
      .leftJoin(
        database.playerProfiles,
        eq(database.clanMembers.playerId, database.playerProfiles.id),
      )
      .where(
        and(
          isNull(database.playerProfiles.id),
          // bots are intentionally unpersisted (bot-* ids) — keep them.
          sql`${database.clanMembers.playerId} NOT LIKE 'bot-%'`,
        ),
      );
    if (rows.length === 0) return 0;
    await database.db
      .delete(database.clanMembers)
      .where(
        inArray(
          database.clanMembers.playerId,
          [...new Set(rows.map((row) => row.playerId))],
        ),
      );
    return rows.length;
  } catch (error) {
    logger.warn({ err: error }, "Orphan clan_members sweep failed");
    return 0;
  }
}

export async function sweepOrphanAbuseReports(liveRoomIds: Set<string>): Promise<number> {
  if (!database) return 0;
  let removed = 0;
  try {
    // player-targeted reports whose player is gone (GDPR delete) and was
    // never a bot — the report's moderation surface no longer exists.
    const playerRows = await database.db
      .select({ id: database.abuseReports.id })
      .from(database.abuseReports)
      .leftJoin(
        database.playerProfiles,
        eq(database.abuseReports.targetId, database.playerProfiles.id),
      )
      .where(
        and(
          eq(database.abuseReports.targetType, "player"),
          isNull(database.playerProfiles.id),
          sql`${database.abuseReports.targetId} NOT LIKE 'bot-%'`,
        ),
      );
    // room-targeted reports whose room row is gone and is not live in
    // memory (in-memory mode keeps rooms only in the registry).
    const roomRows = await database.db
      .select({ id: database.abuseReports.id, targetId: database.abuseReports.targetId })
      .from(database.abuseReports)
      .leftJoin(database.gameRooms, eq(database.abuseReports.targetId, database.gameRooms.id))
      .where(and(eq(database.abuseReports.targetType, "room"), isNull(database.gameRooms.id)));
    const ids = [
      ...playerRows.map((row) => row.id),
      ...roomRows.filter((row) => !liveRoomIds.has(row.targetId)).map((row) => row.id),
    ];
    if (ids.length === 0) return 0;
    await database.db.delete(database.abuseReports).where(inArray(database.abuseReports.id, ids));
    removed = ids.length;
    return removed;
  } catch (error) {
    logger.warn({ err: error }, "Orphan abuse_reports sweep failed");
    return removed;
  }
}

// ---------------------------------------------------------------------------
// OPT-4 (PERF-002): batched achievement-metrics inputs.
//
// currentMetrics used to run listInventory + listFriendIds +
// countReferralsByReferrer + listPassClaims for EVERY player at EVERY
// hand/match settlement — up to 4 queries × 4 seats = 16 round-trips per
// settled hand. loadAchievementMetricsInputs loads all four counts for all
// seats of a settlement in ONE round-trip with a single UNION ALL over
// player_id = ANY($1). (A 4-parallel-drizzle-query variant was benchmarked
// against this in scripts/test-opt4-batch-metrics.mjs: at P3 scale — a
// 4-seat settlement — the UNION wins on latency and uses one pooled
// connection instead of four; numbers in the test output.)
//
// Error semantics: settlements need trustworthy counts — listInventory
// already threw on DB failure, so the combined query throws too. The old
// friend/referral/pass-claim error-swallowing was only reachable when the
// inventory query had already failed (which threw anyway), so net
// settlement semantics are unchanged.
// ---------------------------------------------------------------------------
export type AchievementMetricsInputs = {
  inventoryCount: number;
  friendCount: number;
  referralCount: number;
  passClaimCount: number;
};

const METRICS_BATCH_SQL = `/* opt4-metrics-batch */
  SELECT x.player_id AS "playerId", x.kind, COUNT(*)::int AS n FROM (
    SELECT player_id, 'inv' AS kind FROM shop_inventory WHERE player_id = ANY($1)
    UNION ALL
    SELECT referrer_id, 'ref' FROM referrals WHERE referrer_id = ANY($1)
    UNION ALL
    SELECT player_id, 'friend' FROM player_friends WHERE player_id = ANY($1)
    UNION ALL
    SELECT player_id, 'pass' FROM season_pass_claims WHERE player_id = ANY($1) AND season_id = $2
  ) x
  GROUP BY x.player_id, x.kind`;

/** One round-trip for the four achievement-metric counts of every seat of a
 *  settlement. Ids absent from all four tables still get a zeroed entry, so
 *  callers can rely on `map.get(id)` being defined for every requested id. */
export async function loadAchievementMetricsInputs(
  playerIds: string[],
  seasonId: string,
): Promise<Map<string, AchievementMetricsInputs>> {
  const byId = new Map<string, AchievementMetricsInputs>();
  if (!database) return byId;
  const ids = [...new Set(playerIds.filter((id) => typeof id === "string" && id.length > 0))];
  if (ids.length === 0) return byId;
  for (const id of ids) {
    byId.set(id, { inventoryCount: 0, friendCount: 0, referralCount: 0, passClaimCount: 0 });
  }
  try {
    const result = await database.pool.query<{
      playerId: string;
      kind: "inv" | "ref" | "friend" | "pass";
      n: number;
    }>(METRICS_BATCH_SQL, [ids, seasonId]);
    for (const row of result.rows) {
      const entry = byId.get(row.playerId);
      if (!entry) continue;
      if (row.kind === "inv") entry.inventoryCount = row.n;
      else if (row.kind === "ref") entry.referralCount = row.n;
      else if (row.kind === "friend") entry.friendCount = row.n;
      else entry.passClaimCount = row.n;
    }
    return byId;
  } catch (error) {
    logger.warn({ err: error }, "Achievement metrics batch load failed");
    throw error;
  }
}
