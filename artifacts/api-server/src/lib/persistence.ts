import { eq } from "drizzle-orm";
import { logger } from "./logger";

type DbModule = typeof import("@workspace/db");
type ProfileSnapshot = {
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
};

let database: DbModule | null = null;

export async function initPersistence() {
  if (!process.env.DATABASE_URL) {
    logger.info("Database persistence disabled; using in-memory state");
    return false;
  }
  try {
    database = await import("@workspace/db");
    logger.info("Database persistence enabled");
    return true;
  } catch (error) {
    logger.warn({ err: error }, "Database unavailable; using in-memory state");
    database = null;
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
      await database.db.insert(database.playerProfiles).values(fallback);
      return fallback;
    }
    return { ...fallback, ...rows[0] } as T;
  } catch (error) {
    logger.warn({ err: error }, "Profile hydration failed");
    return fallback;
  }
}

export async function saveProfile(profile: ProfileSnapshot) {
  if (!database) return;
  try {
    await database.db
      .insert(database.playerProfiles)
      .values(profile)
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
          updatedAt: new Date(),
        },
      });
  } catch (error) {
    logger.warn({ err: error }, "Profile persistence failed");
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

export async function saveMatch<T extends { id: string; status: string }>(
  state: T,
) {
  if (!database) return;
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
    logger.warn({ err: error }, "Match persistence failed");
  }
}