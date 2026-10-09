/**
 * Clans (Phase 6): lightweight social groups with a shared points score.
 *
 * State lives in memory and is mirrored to PostgreSQL when DATABASE_URL is
 * configured, following the same pattern as the rest of the persistence layer.
 */
import type { Player } from "../auth/players";
import {
  deleteClan,
  deleteClanMember,
  listClanMembers,
  listPersistedClans,
  saveClan,
  saveClanMember,
  type ClanSnapshot,
} from "./persistence";
import { HydratedMap } from "./hydrated-map";

export type ClanEntry = {
  id: string;
  name: string;
  badge: string;
  description: string;
  members: number;
  points: number;
  mine: boolean;
};

export type ClanMemberEntry = {
  playerId: string;
  displayName: string;
  level: number;
  rating: number;
  wins: number;
};

export type ClanView = ClanEntry & {
  roster: ClanMemberEntry[];
  leaderPlayerId: string;
};

type ClanRecord = ClanSnapshot & { points: number };

const clanCache = new HydratedMap<ClanRecord>();
const memberCache = new HydratedMap<string>(); // playerId -> clanId

async function ensureHydrated(): Promise<void> {
  await Promise.all([
    clanCache.hydrateAll(async () =>
      (await listPersistedClans()).map((clan): [string, ClanRecord] => [clan.id, { ...clan, points: 0 }]),
    ),
    memberCache.hydrateAll(async () =>
      (await listClanMembers()).map((member): [string, string] => [member.playerId, member.clanId]),
    ),
  ]);
}

export function clanIdFor(playerId: string): string | null {
  return memberCache.get(playerId) ?? null;
}

export async function listClans(playerId: string): Promise<ClanEntry[]> {
  await ensureHydrated();
  const mine = memberCache.get(playerId);
  return [...clanCache.values()]
    .sort((a, b) => b.points - a.points || a.createdAt.localeCompare(b.createdAt))
    .map((clan) => ({
      id: clan.id,
      name: clan.name,
      badge: clan.badge,
      description: clan.description,
      members: [...memberCache.values()].filter((clanId) => clanId === clan.id).length,
      points: clan.points,
      mine: mine === clan.id,
    }));
}

export type PlayerResolver = (playerId: string) => Promise<Player | null> | Player | null;

export async function getClan(
  clanId: string,
  resolvePlayer: PlayerResolver,
  viewerId: string,
): Promise<ClanView | null> {
  await ensureHydrated();
  const clan = clanCache.get(clanId);
  if (!clan) return null;
  const memberIds = [...memberCache.entries()].filter(([, id]) => id === clanId).map(([playerId]) => playerId);
  const roster: ClanMemberEntry[] = [];
  for (const playerId of memberIds) {
    const player = await resolvePlayer(playerId);
    roster.push({
      playerId,
      displayName: player?.displayName ?? playerId,
      level: player?.level ?? 1,
      rating: player?.rating ?? 1000,
      wins: player?.wins ?? 0,
    });
  }
  roster.sort((a, b) => b.wins - a.wins);
  return {
    id: clan.id,
    name: clan.name,
    badge: clan.badge,
    description: clan.description,
    members: roster.length,
    points: clan.points,
    mine: memberCache.get(viewerId) === clanId,
    leaderPlayerId: clan.leaderPlayerId,
    roster,
  };
}

export async function createClan(
  player: Player,
  input: { name: string; description?: string; badge?: string },
): Promise<ClanView> {
  await ensureHydrated();
  if (memberCache.has(player.id)) throw new Error("اول از کلان فعلی‌ات خارج شو.");
  const name = input.name.trim();
  if (name.length < 2 || name.length > 24) throw new Error("نام کلان باید بین ۲ تا ۲۴ حرف باشد.");
  if ([...clanCache.values()].some((clan) => clan.name.toLowerCase() === name.toLowerCase())) {
    throw new Error("کلانی با این نام وجود دارد.");
  }
  const clan: ClanRecord = {
    id: `clan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    badge: input.badge?.trim() || "🛡️",
    description: input.description?.trim() ?? "",
    leaderPlayerId: player.id,
    points: 0,
    createdAt: new Date().toISOString(),
  };
  clanCache.set(clan.id, clan);
  memberCache.set(player.id, clan.id);
  await saveClan(clan);
  await saveClanMember(clan.id, player.id, player.displayName);
  return (await getClan(clan.id, () => player, player.id))!;
}

export async function joinClan(
  player: Player,
  clanId: string,
  resolvePlayer: PlayerResolver,
): Promise<ClanView> {
  await ensureHydrated();
  const clan = clanCache.get(clanId);
  if (!clan) throw new Error("کلان پیدا نشد.");
  const current = memberCache.get(player.id);
  if (current === clanId) throw new Error("عضو این کلان هستی.");
  if (current) throw new Error("اول از کلان فعلی‌ات خارج شو.");
  const size = [...memberCache.values()].filter((id) => id === clanId).length;
  if (size >= 20) throw new Error("این کلان پُر است (حداکثر ۲۰ عضو).");
  memberCache.set(player.id, clanId);
  await saveClanMember(clanId, player.id, player.displayName);
  return (await getClan(clanId, resolvePlayer, player.id))!;
}

export async function leaveClan(player: Player, clanId: string): Promise<void> {
  await ensureHydrated();
  if (memberCache.get(player.id) !== clanId) throw new Error("عضو این کلان نیستی.");
  memberCache.delete(player.id);
  await deleteClanMember(player.id);
  const clan = clanCache.get(clanId);
  if (!clan) return;
  const remaining = [...memberCache.entries()].filter(([, id]) => id === clanId);
  if (remaining.length === 0) {
    clanCache.delete(clanId);
    await deleteClan(clanId);
    return;
  }
  if (clan.leaderPlayerId === player.id) {
    clan.leaderPlayerId = remaining
      .sort((a, b) => a[0].localeCompare(b[0]))[0][0];
    await saveClan(clan);
  }
}

/** Add a point to the clan of every listed winner (called at settlement). */
export async function addClanPoints(winnerIds: string[]): Promise<void> {
  await ensureHydrated();
  for (const playerId of winnerIds) {
    const clanId = memberCache.get(playerId);
    const clan = clanId ? clanCache.get(clanId) : undefined;
    if (!clan) continue;
    clan.points += 1;
    await saveClan(clan);
  }
}
