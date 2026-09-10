import { and, desc, eq, inArray, isNull } from "drizzle-orm";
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
  members: RoomMemberSnapshot[];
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
    };
  } catch (error) {
    logger.warn({ err: error }, "Profile lookup failed");
    return null;
  }
}

export async function listPersistedProfiles(): Promise<ProfileSnapshot[]> {
  if (!database) return [];
  try {
    return await database.db.select().from(database.playerProfiles);
  } catch (error) {
    logger.warn({ err: error }, "Profile listing failed");
    return [];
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
    return [];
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
