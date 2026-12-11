import { verify } from "@node-rs/argon2";
import { env } from "./env";
import { persistencePool } from "./persistence";

export async function matchesOwnerDisplayName(displayName: string): Promise<boolean> {
  if (!env.secretCodeHash || !displayName) return false;
  return verify(env.secretCodeHash, displayName, { algorithm: 2 });
}

export async function protectOwnerProfile(playerId: string, telegramId: string) {
  if (!env.ownerTgId || telegramId !== env.ownerTgId) return false;
  const pool = persistencePool();
  if (!pool) throw new Error("database unavailable");
  await pool.query("UPDATE player_profiles SET protected=1, telegram_id=$1, last_seen=now(), updated_at=now() WHERE id=$2", [telegramId, playerId]);
  return true;
}

export async function isProtectedPlayer(playerId: string) {
  const pool = persistencePool();
  if (!pool) return false;
  const result = await pool.query("SELECT protected FROM player_profiles WHERE id=$1", [playerId]);
  return result.rows[0]?.protected === 1;
}
