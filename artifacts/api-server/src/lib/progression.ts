/**
 * Progression & social layer (Phase 5): achievements, daily missions,
 * notifications, match history, and friends.
 *
 * State lives in memory and is mirrored to PostgreSQL when DATABASE_URL is
 * configured, following the same pattern as the rest of the persistence layer.
 */
import type { Player } from "../auth/players";
import { recordTransaction } from "./economy";
import {
  deleteFriend,
  findWeeklyMissionProgress,
  saveWeeklyMissionProgress,
  saveProfile,
  findMissionProgress,
  listAchievements,
  listFriendIds,
  listInventory,
  listMatchRecords,
  listNotifications as listPersistedNotifications,
  markNotificationsRead as persistMarkRead,
  saveAchievement,
  saveFriend,
  saveMatchRecord,
  saveMissionProgress,
  saveNotification,
  type MatchRecordSnapshot,
} from "./persistence";

export type { MatchRecordSnapshot };

// ---------------------------------------------------------------------------
// Achievements
// ---------------------------------------------------------------------------

export type AchievementDef = {
  id: string;
  title: string;
  description: string;
  rewardCoins: number;
  target: number;
  metric: "wins" | "koots" | "streak" | "level" | "matchWon" | "quickJoined" | "collector";
};

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: "first-win", title: "نخستین شاه‌کاری", description: "اولین بازی کامل (۷ دست) را ببر", rewardCoins: 500, target: 1, metric: "wins" },
  { id: "wins-10", title: "ده‌بردی", description: "مجموعاً ۱۰ بازی کامل ببر", rewardCoins: 700, target: 10, metric: "wins" },
  { id: "wins-25", title: "بیست‌وپنج", description: "مجموعاً ۲۵ بازی کامل ببر", rewardCoins: 1200, target: 25, metric: "wins" },
  { id: "koot", title: "کوت‌کار", description: "حریف را کوت کن — ۷ دست به صفر", rewardCoins: 1000, target: 1, metric: "koots" },
  { id: "streak-3", title: "سه‌تایی", description: "سه برد پشت سر هم", rewardCoins: 300, target: 3, metric: "streak" },
  { id: "level-5", title: "پنج به بالا", description: "به سطح ۵ برس", rewardCoins: 300, target: 5, metric: "level" },
  { id: "quick-start", title: "جان‌سفار", description: "برای اولین‌بار وارد صف بازی سریع شو", rewardCoins: 150, target: 1, metric: "quickJoined" },
  { id: "collector", title: "کلکسیونر", description: "۳ آیتم از فروشگاه بخر", rewardCoins: 250, target: 3, metric: "collector" },
];

const unlockedCache = new Map<string, Map<string, string>>();

async function achievementCache(playerId: string): Promise<Map<string, string>> {
  let cache = unlockedCache.get(playerId);
  if (cache) return cache;
  cache = new Map();
  const persisted = await listAchievements(playerId);
  for (const row of persisted) cache.set(row.achievementId, row.unlockedAt);
  unlockedCache.set(playerId, cache);
  return cache;
}

export async function achievementsFor(player: Player): Promise<Array<AchievementDef & { unlocked: boolean; unlockedAt: string | null; progress: number }>> {
  const cache = await achievementCache(player.id);
  const progressByMetric = await currentMetrics(player);
  return ACHIEVEMENTS.map((def) => {
    const unlockedAt = cache.get(def.id) ?? null;
    return {
      ...def,
      unlocked: !!unlockedAt,
      unlockedAt,
      progress: Math.min(def.target, progressByMetric[def.metric] ?? 0),
    };
  });
}

async function currentMetrics(
  player: Player,
  flags: { matchWon?: boolean; quickJoined?: boolean; inventoryCount?: number } = {},
): Promise<Record<string, number>> {
  const inventory = await listInventory(player.id);
  const owned = flags.inventoryCount ?? inventory.length;
  return {
    wins: player.wins,
    koots: player.koots,
    streak: player.streak,
    level: player.level,
    matchWon: flags.matchWon ? 1 : 0,
    quickJoined: flags.quickJoined ? 1 : 0,
    collector: Math.max(0, owned - 1), // welcome gift frame does not count
  };
}

/** Unlock every achievement the player now qualifies for; returns newly unlocked defs. */
export async function evaluateAchievements(
  player: Player,
  flags: { matchWon?: boolean; quickJoined?: boolean } = {},
): Promise<AchievementDef[]> {
  const cache = await achievementCache(player.id);
  const metrics = await currentMetrics(player, flags);
  const newly: AchievementDef[] = [];
  for (const def of ACHIEVEMENTS) {
    if (cache.has(def.id)) continue;
    if ((metrics[def.metric] ?? 0) >= def.target) {
      const at = new Date().toISOString();
      cache.set(def.id, at);
      await saveAchievement(player.id, def.id);
      player.coins += def.rewardCoins;
      await recordTransaction(player, "coins", def.rewardCoins, `دستاورد: ${def.title}`);
      await notify(player.id, "achievement", `دستاورد باز شد: ${def.title}`, `${def.description} · +${def.rewardCoins} سکه`);
      newly.push(def);
    }
  }
  if (newly.length > 0) {
    await saveProfile(player);
  }
  return newly;
}

// ---------------------------------------------------------------------------
// Daily missions
// ---------------------------------------------------------------------------

export type MissionDef = {
  id: string;
  title: string;
  description: string;
  target: number;
  rewardCoins: number;
  event: "handWon" | "trickPlayed" | "chatSent" | "matchWon" | "quickJoined";
};

export const MISSION_POOL: MissionDef[] = [
  { id: "win-hands-2", title: "دو دست طلایی", description: "امروز دو دست ببر", target: 2, rewardCoins: 250, event: "handWon" },
  { id: "tricks-30", title: "سی برگ", description: "امروز ۳۰ برگ بازی کن", target: 30, rewardCoins: 200, event: "trickPlayed" },
  { id: "chat-5", title: "حواس جمع", description: "امروز ۵ پیام در میزها بفرست", target: 5, rewardCoins: 150, event: "chatSent" },
  { id: "match-1", title: "یک شاه‌کاری", description: "امروز یک بازی کامل ببر", target: 1, rewardCoins: 500, event: "matchWon" },
  { id: "quick-1", title: "تندپا", description: "امروز وارد صف بازی سریع شو", target: 1, rewardCoins: 150, event: "quickJoined" },
];

export type MissionState = {
  date: string;
  progress: Record<string, number>;
  claimed: string[];
};

const missionStates = new Map<string, MissionState>();

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function hash(input: string): number {
  let value = 0;
  for (let i = 0; i < input.length; i += 1) {
    value = (value * 31 + input.charCodeAt(i)) % 100000;
  }
  return value;
}

function missionsFor(playerId: string, date: string): MissionDef[] {
  const seed = hash(`${playerId}:${date}`);
  return [0, 1, 2].map((i) => MISSION_POOL[(seed + i * 7) % MISSION_POOL.length]).filter(
    (mission, index, all) => all.findIndex((candidate) => candidate.id === mission.id) === index,
  );
}

async function missionState(playerId: string): Promise<MissionState> {
  const cached = missionStates.get(playerId);
  const today = todayKey();
  if (cached && cached.date === today) return cached;
  const persisted = await findMissionProgress(playerId);
  let state: MissionState;
  if (persisted && persisted.date === today && !cached) {
    state = { date: today, progress: persisted.progress, claimed: Object.keys(persisted.progress).filter((key) => key.endsWith(":claimed")).map((key) => key.replace(":claimed", "")) };
  } else {
    state = { date: today, progress: {}, claimed: [] };
  }
  missionStates.set(playerId, state);
  return state;
}

export async function dailyMissions(playerId: string): Promise<MissionState & { defs: MissionDef[] }> {
  const state = await missionState(playerId);
  return { ...state, defs: missionsFor(playerId, state.date) };
}

export type MissionEvent = MissionDef["event"];

export async function trackMission(
  playerId: string,
  event: MissionEvent,
  amount = 1,
): Promise<void> {
  await trackWeeklyMission(playerId, event, amount);
  const state = await missionState(playerId);
  const defs = missionsFor(playerId, state.date);
  for (const def of defs) {
    if (def.event !== event || state.claimed.includes(def.id)) continue;
    const before = state.progress[def.id] ?? 0;
    const after = Math.min(def.target, before + amount);
    state.progress[def.id] = after;
    if (before < def.target && after >= def.target) {
      await notify(playerId, "mission", `مأموریت کامل شد: ${def.title}`, `${def.description} · پاداشش در صفحه‌ی پروفایل آماده است.`);
    }
  }
  await saveMissionProgress({
    playerId,
    date: state.date,
    progress: { ...state.progress, ...Object.fromEntries(state.claimed.map((id) => [`${id}:claimed`, 1])) },
  });
}

export async function claimMission(
  player: Player,
  missionId: string,
): Promise<MissionDef & { progress: number; claimed: boolean; done: boolean }> {
  const state = await missionState(player.id);
  const def = missionsFor(player.id, state.date).find((mission) => mission.id === missionId);
  if (!def) throw new Error("Mission not found");
  if (state.claimed.includes(missionId)) throw new Error("Mission reward already claimed");
  const progress = state.progress[missionId] ?? 0;
  if (progress < def.target) throw new Error("Mission is not complete yet");
  state.claimed.push(missionId);
  player.coins += def.rewardCoins;
  await recordTransaction(player, "coins", def.rewardCoins, `مأموریت روزانه: ${def.title}`);
  await saveProfile(player);
  await saveMissionProgress({
    playerId: player.id,
    date: state.date,
    progress: { ...state.progress, ...Object.fromEntries(state.claimed.map((id) => [`${id}:claimed`, 1])) },
  });
  return { ...def, progress: def.target, claimed: true, done: true };
}

// ---------------------------------------------------------------------------
// Weekly missions (Phase 6)
// ---------------------------------------------------------------------------

export const WEEKLY_MISSION_POOL: MissionDef[] = [
  { id: "w-hands-8", title: "هشت‌دستی", description: "این هفته ۸ دست ببر", target: 8, rewardCoins: 900, event: "handWon" },
  { id: "w-tricks-120", title: "صدوبیست برگ", description: "این هفته ۱۲۰ برگ بازی کن", target: 120, rewardCoins: 700, event: "trickPlayed" },
  { id: "w-match-3", title: "سه شاه‌کاری", description: "این هفته ۳ بازی کامل ببر", target: 3, rewardCoins: 1500, event: "matchWon" },
  { id: "w-quick-3", title: "تندپای هفته", description: "این هفته ۳ بار وارد صف بازی سریع شو", target: 3, rewardCoins: 600, event: "quickJoined" },
  { id: "w-chat-20", title: "بیست‌گفتا", description: "این هفته ۲۰ پیام در میزها بفرست", target: 20, rewardCoins: 500, event: "chatSent" },
];

export type WeeklyMissionState = MissionState & { week: string };

const weeklyStates = new Map<string, WeeklyMissionState>();

function weekKey(date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

function weeklyMissionsFor(playerId: string, week: string): MissionDef[] {
  const seed = hash(`${playerId}:${week}`);
  return [0, 1, 2].map((i) => WEEKLY_MISSION_POOL[(seed + i * 3) % WEEKLY_MISSION_POOL.length]).filter(
    (mission, index, all) => all.findIndex((candidate) => candidate.id === mission.id) === index,
  );
}

async function weeklyState(playerId: string): Promise<WeeklyMissionState> {
  const week = weekKey();
  const cached = weeklyStates.get(playerId);
  if (cached && cached.date === week) return cached;
  const persisted = cached ? null : await findWeeklyMissionProgress(playerId);
  const state: WeeklyMissionState =
    persisted && persisted.week === week
      ? {
          date: week,
          week,
          progress: persisted.progress,
          claimed: Object.keys(persisted.progress)
            .filter((key) => key.endsWith(":claimed"))
            .map((key) => key.replace(":claimed", "")),
        }
      : { date: week, week, progress: {}, claimed: [] };
  weeklyStates.set(playerId, state);
  return state;
}

export async function weeklyMissions(playerId: string): Promise<WeeklyMissionState & { defs: MissionDef[] }> {
  const state = await weeklyState(playerId);
  return { ...state, defs: weeklyMissionsFor(playerId, state.week) };
}

async function trackWeeklyMission(playerId: string, event: MissionEvent, amount: number): Promise<void> {
  const state = await weeklyState(playerId);
  const defs = weeklyMissionsFor(playerId, state.week);
  for (const def of defs) {
    if (def.event !== event || state.claimed.includes(def.id)) continue;
    const before = state.progress[def.id] ?? 0;
    const after = Math.min(def.target, before + amount);
    state.progress[def.id] = after;
    if (before < def.target && after >= def.target) {
      await notify(playerId, "mission", `مأموریت هفتگی کامل شد: ${def.title}`, `${def.description} · پاداشش در صفحه‌ی پروفایل آماده است.`);
    }
  }
  await saveWeeklyMissionProgress({
    playerId,
    week: state.week,
    progress: { ...state.progress, ...Object.fromEntries(state.claimed.map((id) => [`${id}:claimed`, 1])) },
  });
}

export async function claimWeeklyMission(
  player: Player,
  missionId: string,
): Promise<MissionDef & { progress: number; claimed: boolean; done: boolean }> {
  const state = await weeklyState(player.id);
  const def = weeklyMissionsFor(player.id, state.week).find((mission) => mission.id === missionId);
  if (!def) throw new Error("Mission not found");
  if (state.claimed.includes(missionId)) throw new Error("Mission reward already claimed");
  const progress = state.progress[missionId] ?? 0;
  if (progress < def.target) throw new Error("Mission is not complete yet");
  state.claimed.push(missionId);
  player.coins += def.rewardCoins;
  await recordTransaction(player, "coins", def.rewardCoins, `مأموریت هفتگی: ${def.title}`);
  await saveProfile(player);
  await saveWeeklyMissionProgress({
    playerId: player.id,
    week: state.week,
    progress: { ...state.progress, ...Object.fromEntries(state.claimed.map((id) => [`${id}:claimed`, 1])) },
  });
  return { ...def, progress: def.target, claimed: true, done: true };
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export type NotificationEntry = {
  id: string;
  type: string;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
};

const notificationCache = new Map<string, NotificationEntry[]>();
const hydrated = new Set<string>();

export async function notify(
  playerId: string,
  type: string,
  title: string,
  body = "",
): Promise<void> {
  const entry: NotificationEntry = {
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    type,
    title,
    body,
    read: false,
    createdAt: new Date().toISOString(),
  };
  const list = notificationCache.get(playerId) ?? [];
  list.unshift(entry);
  if (list.length > 30) list.length = 30;
  notificationCache.set(playerId, list);
  await saveNotification({
    id: entry.id,
    playerId,
    type,
    title,
    body,
    createdAt: entry.createdAt,
    readAt: null,
  });
}

export async function notificationsFor(playerId: string): Promise<NotificationEntry[]> {
  if (!hydrated.has(playerId)) {
    const persisted = await listPersistedNotifications(playerId);
    const seen = new Set<string>();
    const merged = [...(notificationCache.get(playerId) ?? []), ...persisted.map((row) => ({
      id: row.id,
      type: row.type,
      title: row.title,
      body: row.body,
      read: !!row.readAt,
      createdAt: row.createdAt,
    }))];
    const list = merged.filter((entry) => (seen.has(entry.id) ? false : (seen.add(entry.id), true)));
    list.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    notificationCache.set(playerId, list);
    hydrated.add(playerId);
  }
  return notificationCache.get(playerId) ?? [];
}

export async function markNotificationsRead(playerId: string): Promise<void> {
  for (const entry of notificationCache.get(playerId) ?? []) entry.read = true;
  await persistMarkRead(playerId);
}

// ---------------------------------------------------------------------------
// Match history
// ---------------------------------------------------------------------------

const matchRecordCache: MatchRecordSnapshot[] = [];
let matchRecordsHydrated = false;

/** Find one match record by record id, table id, or room code (newest first). */
export async function findMatchRecord(matchId: string): Promise<MatchRecordSnapshot | null> {
  const history = await matchHistory();
  return (
    history.find((record) => record.id === matchId) ??
    history.find((record) => record.tableId === matchId) ??
    history.find((record) => record.code === matchId) ??
    null
  );
}

async function matchHistory(): Promise<MatchRecordSnapshot[]> {
  if (!matchRecordsHydrated) {
    const persisted = await listMatchRecords(200);
    for (const row of persisted) {
      if (!matchRecordCache.some((item) => item.id === row.id)) matchRecordCache.push(row);
    }
    matchRecordsHydrated = true;
  }
  return [...matchRecordCache].sort((a, b) => (a.playedAt < b.playedAt ? 1 : -1));
}

export async function recordMatch(snapshot: MatchRecordSnapshot): Promise<void> {
  if (!matchRecordsHydrated) {
    const persisted = await listMatchRecords(200);
    for (const row of persisted) {
      if (!matchRecordCache.some((item) => item.id === row.id)) matchRecordCache.push(row);
    }
    matchRecordsHydrated = true;
  }
  matchRecordCache.unshift(snapshot);
  if (matchRecordCache.length > 200) matchRecordCache.length = 200;
  await saveMatchRecord(snapshot);
}

export type MatchHistoryEntry = {
  id: string;
  roomName: string;
  won: boolean;
  team: string;
  handsBlue: number;
  handsRed: number;
  playedAt: string;
  teammates: string[];
  opponents: string[];
};

export async function matchHistoryFor(playerId: string): Promise<MatchHistoryEntry[]> {
  if (!matchRecordsHydrated) {
    const persisted = await listMatchRecords(200);
    for (const row of persisted) {
      if (!matchRecordCache.some((item) => item.id === row.id)) matchRecordCache.push(row);
    }
    matchRecordsHydrated = true;
  }
  return matchRecordCache
    .filter(
      (record) =>
        record.bluePlayerIds.includes(playerId) || record.redPlayerIds.includes(playerId),
    )
    .slice(0, 20)
    .map((record) => {
      const onBlue = record.bluePlayerIds.includes(playerId);
      const namesById = new Map(record.playerNames.map((item) => [item.playerId, item.displayName]));
      const myTeamIds = onBlue ? record.bluePlayerIds : record.redPlayerIds;
      const otherTeamIds = onBlue ? record.redPlayerIds : record.bluePlayerIds;
      return {
        id: record.id,
        roomName: record.roomName,
        won: (onBlue && record.winner === "blue") || (!onBlue && record.winner === "red"),
        team: onBlue ? "blue" : "red",
        handsBlue: record.handsBlue,
        handsRed: record.handsRed,
        playedAt: record.playedAt,
        teammates: myTeamIds.filter((id) => id !== playerId).map((id) => namesById.get(id) ?? id),
        opponents: otherTeamIds.map((id) => namesById.get(id) ?? id),
      };
    });
}

export async function matchSummaryFor(playerId: string): Promise<{ wins: number; losses: number; handsWon: number; handsLost: number }> {
  const entries = await matchHistoryFor(playerId);
  return {
    wins: entries.filter((entry) => entry.won).length,
    losses: entries.filter((entry) => !entry.won).length,
    handsWon: entries.reduce((sum, entry) => sum + (entry.won ? (entry.team === "blue" ? entry.handsBlue : entry.handsRed) : entry.team === "blue" ? entry.handsBlue : entry.handsRed), 0),
    handsLost: entries.reduce((sum, entry) => sum + (entry.won ? (entry.team === "blue" ? entry.handsRed : entry.handsBlue) : entry.team === "blue" ? entry.handsRed : entry.handsBlue), 0),
  };
}

// ---------------------------------------------------------------------------
// Friends
// ---------------------------------------------------------------------------

const friendCache = new Map<string, Set<string>>();
const friendsHydrated = new Set<string>();

export async function friendIdsFor(playerId: string): Promise<string[]> {
  if (!friendsHydrated.has(playerId)) {
    const persisted = await listFriendIds(playerId);
    friendCache.set(playerId, new Set(persisted));
    friendsHydrated.add(playerId);
  }
  return [...(friendCache.get(playerId) ?? new Set<string>())];
}

export async function addFriendFor(playerId: string, friendId: string): Promise<void> {
  await friendIdsFor(playerId);
  const set = friendCache.get(playerId) ?? new Set<string>();
  set.add(friendId);
  friendCache.set(playerId, set);
  await saveFriend(playerId, friendId);
}

export async function removeFriendFor(playerId: string, friendId: string): Promise<void> {
  await friendIdsFor(playerId);
  friendCache.get(playerId)?.delete(friendId);
  await deleteFriend(playerId, friendId);
}
