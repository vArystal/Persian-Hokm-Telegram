import { env } from "../lib/env";
import { createHash, randomBytes, randomInt } from "node:crypto";
import {
  findProfile,
  profileExistsByDisplayName,
  saveProfile,
  type ProfileSnapshot,
} from "../lib/persistence";
import { InvalidNameError, validateGameName } from "../lib/moderation";
import { logger } from "../lib/logger";

export type Player = ProfileSnapshot & {
  /** Cached copyable numeric id (see persistence.publicIdFor). */
  publicId?: string | null;
  isGuest: boolean;
  /** True for server bots — memory-only profiles, never persisted or rewarded. */
  isBot?: boolean;
  createdAt: string;
};

const LEVEL_TITLES = [
  "تازه‌وارد",
  "کارت‌باز",
  "حکم‌خوان",
  "بازی‌خوان",
  "استاد",
  "استاد بزرگ",
];

export function levelTitleFor(level: number): string {
  if (level >= 40) return "شاهنشاه";
  return LEVEL_TITLES[Math.min(level - 1, LEVEL_TITLES.length - 1)] ?? "تازه‌وارد";
}

/**
 * Phase 19: stable referral code derived deterministically from the player id.
 * Same id always yields the same code, so no extra storage is needed for it —
 * the derived value is simply mirrored onto the profile row on persist.
 */
export function referralCodeFor(playerId: string): string {
  return createHash("sha256")
    .update(`hokm-ref:${playerId}`)
    .digest("base64url")
    .replace(/[-_]/g, "")
    .slice(0, 8)
    .toUpperCase();
}

function freshProfile(id: string, displayName: string, handle: string): Player {
  return {
    id,
    displayName,
    handle,
    level: 1,
    levelTitle: "تازه‌وارد",
    xp: 0,
    xpToNext: 1000,
    coins: 500,
    gems: 5,
    rating: 1000,
    wins: 0,
    koots: 0,
    streak: 0,
    banned: false,
    sessionVersion: 0,
    isGuest: false,
    createdAt: new Date().toISOString(),
    // Phase 18 achievement counters
    handsPlayed: 0,
    matchesPlayed: 0,
    hakemCount: 0,
    bestHakemStreak: 0,
    perfectHands: 0,
    perfectHakemHands: 0,
    comebackWins: 0,
    kootLosses: 0,
    chatMessages: 0,
    quickJoins: 0,
    nightHands: 0,
    morningHands: 0,
    roomsCreated: 0,
    stakeWins: 0,
    rankedMatches: 0,
    partnerHandWins: {},
    // Phase 27 achievement counters
    handsWon: 0,
    hakemWins: 0,
    tricksPlayed: 0,
    quickPhrasesSent: 0,
    trumpDeclarations: {},
    trumpHandWins: {},
    referralCode: referralCodeFor(id),
    locale: "fa",
    vipUntil: null,
  };
}

/**
 * Registry of every player that has connected during this process. Profiles
 * are cached in memory and mirrored to PostgreSQL when a DATABASE_URL is
 * configured, so progression survives restarts.
 */
export class PlayerStore {
  private players = new Map<string, Player>();

  /**
   * REM-005: RNG for the HokmTestXXXXX suffix. crypto.randomInt in
   * production (SEC-005 — Math.random is not cryptographically secure);
   * injectable only so the restart-collision test can force candidates.
   */
  constructor(private readonly nameRng: () => number = () => randomInt(0, 100000)) {}

  /** Phase 18: counter fields are newer than some DB rows — never let a
   * missing/null value reach game logic. */
  private normalizeCounters<T extends {
    partnerHandWins?: Record<string, number> | null;
    trumpDeclarations?: Record<string, number> | null;
    trumpHandWins?: Record<string, number> | null;
  }>(profile: T): T {
    profile.partnerHandWins = profile.partnerHandWins ?? {};
    profile.trumpDeclarations = profile.trumpDeclarations ?? {};
    profile.trumpHandWins = profile.trumpHandWins ?? {};
    return profile;
  }

  /** Create a runtime bot profile (isBot flag is derived from the bot- id on
   * every load, so persisted bot rows can never pollute leaderboards). */
  createBot(displayName: string): Player {
    const id = `bot-${Date.now()}-${randomBytes(4).toString("hex")}`;
    const bot = freshProfile(id, displayName, `bot_${randomBytes(3).toString("hex")}`);
    bot.isBot = true;
    this.players.set(id, bot);
    return bot;
  }

  /** Phase 25: GDPR delete — evict the in-memory cache entry so a deleted
   * profile can never authenticate again (sessions are stateless tokens). */
  forget(playerId: string): void {
    this.players.delete(playerId);
  }

  async get(playerId: string): Promise<Player | null> {
    const cached = this.players.get(playerId);
    if (cached) return cached;
    const persisted = await findProfile(playerId);
    if (!persisted) return null;
    // bot-* rows are persisted at settlement but the flag is runtime-only —
    // always derive it from the id so restored bots can never leak onto
    // leaderboards (they'd re-enter as "fake data" after every restart).
    const player: Player = { ...this.normalizeCounters(persisted), isGuest: playerId.startsWith("guest-"), isBot: playerId.startsWith("bot-"), createdAt: "" };
    this.players.set(playerId, player);
    return player;
  }

  /** Batched get(): cache hits cost nothing, misses hydrate from the DB in
   * parallel. Per-id semantics mirror get() exactly — a miss stays a miss
   * (nothing is cached or persisted for it) and the bot- and guest- flags are
   * derived from the id prefix, so restored bot rows can never pollute
   * leaderboards either way. */
  async getMany(ids: string[]): Promise<Map<string, Player>> {
    const found = new Map<string, Player>();
    const missing: string[] = [];
    const seen = new Set<string>();
    for (const id of ids) {
      const cached = this.players.get(id);
      if (cached) {
        found.set(id, cached);
        continue;
      }
      if (!seen.has(id)) {
        seen.add(id);
        missing.push(id);
      }
    }
    if (missing.length === 0) return found;
    const persisted = await Promise.all(missing.map((id) => findProfile(id)));
    missing.forEach((id, index) => {
      const profile = persisted[index];
      if (!profile) return; // "no such profile" — never cache or re-persist
      const player: Player = { ...this.normalizeCounters(profile), isGuest: id.startsWith("guest-"), isBot: id.startsWith("bot-"), createdAt: "" };
      this.players.set(id, player); // warm the cache exactly like get()
      found.set(id, player);
    });
    return found;
  }

  async touch(playerId: string): Promise<Player> {
    const player = await this.get(playerId);
    if (!player) throw new Error(`Player ${playerId} not found`);
    return player;
  }

  /**
   * Find-or-create the player bound to a Telegram identity.
   *
   * NEW accounts get a unique generated identifier `HokmTestXXXXX` (5 random
   * digits) as their initial in-game name — never the Telegram name, which
   * is returned separately as a *suggestion* the client confirms. Existing
   * accounts keep their chosen name forever (the Telegram name no longer
   * overwrites it).
   */
  async upsertTelegramUser(user: {
    id: number;
    first_name?: string;
    last_name?: string;
    username?: string;
    photo_url?: string;
  }): Promise<{ player: Player; isNew: boolean; suggestedName: string | null }> {
    const id = `tg-${user.id}`;
    const suggestedName = [user.first_name?.trim(), user.last_name?.trim()].filter(Boolean).join(" ") || user.username?.trim() || null;
    const existing = await this.get(id);
    if (existing) {
      return { player: existing, isNew: false, suggestedName };
    }
    const player = freshProfile(id, await this.generateHokmTestId(), user.username ? `@${user.username}` : `@tg_${user.id}`);
    this.players.set(id, player);
    await this.persist(player);
    return { player, isNew: true, suggestedName };
  }

  /** In-memory half of the uniqueness check (warm cache). */
  private isDisplayNameTaken(name: string): boolean {
    for (const player of this.players.values()) {
      if (player.displayName === name) return true;
    }
    return false;
  }

  /**
   * `HokmTest` + 5 random digits from crypto.randomInt (REM-005/SEC-005),
   * unique against BOTH the warm in-memory cache and every PERSISTED
   * profile (REM-005/BUG-002: after a restart the cache is cold, so the DB
   * check is what actually stops two accounts sharing a name). 12 tries,
   * then a deterministic time-based suffix as a last resort. Designed to be
   * replaced later by a full user-chosen-username system.
   */
  private async generateHokmTestId(): Promise<string> {
    let warnedNoDb = false;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const candidate = `HokmTest${String(this.nameRng()).padStart(5, "0")}`;
      if (this.isDisplayNameTaken(candidate)) continue; // warm cache
      const takenInDb = await profileExistsByDisplayName(candidate);
      if (takenInDb === null) {
        // DB unavailable (documented dev-only in-memory mode): fall back to
        // the in-memory check, which already passed above.
        if (!warnedNoDb) {
          warnedNoDb = true;
          logger.warn("HokmTest name check: database unavailable — falling back to in-memory uniqueness (dev-only mode)");
        }
        return candidate;
      }
      if (!takenInDb) return candidate;
    }
    return `HokmTest${String(Date.now() % 100000).padStart(5, "0")}`;
  }

  async createGuest(displayName: string): Promise<Player> {
    const validation = validateGameName(displayName);
    if (!validation.ok) throw new InvalidNameError(validation);
    const suffix = randomBytes(3).toString("hex");
    const id = `guest-${suffix}`;
    const player = freshProfile(id, displayName.trim().replace(/\s+/g, " "), `@مهمان_${suffix}`);
    player.isGuest = true;
    this.players.set(id, player);
    await this.persist(player);
    return player;
  }

  async persist(player: Player) {
    await saveProfile(player);
  }

  /** Phase 7 moderation: ban/unban a player and persist the flag. */
  async setBanned(playerId: string, banned: boolean): Promise<Player | null> {
    const player = await this.get(playerId);
    if (!player) return null;
    player.banned = banned;
    if (banned) {
      // #6: a ban is an account-level event — revoke every live session.
      player.sessionVersion = (player.sessionVersion ?? 0) + 1;
    }
    this.players.set(playerId, player);
    await saveProfile(player);
    return player;
  }

  /** Pure in-memory XP/level math (no persist) — shared by awardXp and the
   * batch settlement path, which persists once per player at the end. */
  applyXp(player: Player, amount: number): void {
    player.xp += amount;
    while (player.xp >= player.xpToNext) {
      player.xp -= player.xpToNext;
      player.level += 1;
      player.levelTitle = levelTitleFor(player.level);
      player.xpToNext = Math.round(player.xpToNext * 1.35);
    }
  }

  applyWin(player: Player, isKoot: boolean): void {
    player.wins += 1;
    if (isKoot) player.koots += 1;
    player.streak += 1;
    player.rating += 12;
  }

  applyLoss(player: Player): void {
    player.streak = 0;
    player.rating = Math.max(0, player.rating - 8);
  }

  /** Apply XP/level progression to a player and persist. */
  async awardXp(player: Player, amount: number) {
    this.applyXp(player, amount);
    await this.persist(player);
  }

  async awardWin(player: Player, isKoot: boolean) {
    this.applyWin(player, isKoot);
    await this.persist(player);
  }

  async awardLoss(player: Player) {
    this.applyLoss(player);
    await this.persist(player);
  }

  /** Pre-warm the cache with a profile loaded from PostgreSQL at boot. */
  registerPersisted(profile: ProfileSnapshot) {
    if (this.players.has(profile.id)) return;
    // Phase 19: pre-phase-19 rows carry an empty referral_code — derive the
    // deterministic value so lookups work before the row is re-persisted.
    profile.referralCode = profile.referralCode || referralCodeFor(profile.id);
    const player: Player = {
      ...this.normalizeCounters(profile),
      isGuest: profile.id.startsWith("guest-"),
      createdAt: "",
    };
    this.players.set(profile.id, player);
  }

  list(): Player[] {
    return [...this.players.values()];
  }
}

export const playerStore = new PlayerStore();

/** Phase 7 admin check: ADMIN_IDS env holds player ids or Telegram ids. */
export function isAdminPlayer(player: { id: string }): boolean {
  const adminIds = env.adminIds;
  if (adminIds.length === 0) return false;
  const telegramId = player.id.startsWith("tg-") ? player.id.slice(3) : null;
  return adminIds.includes(player.id) || (telegramId !== null && adminIds.includes(telegramId));
}
