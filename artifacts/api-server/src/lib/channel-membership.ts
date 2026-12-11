import { env } from './env';

const cache = new Map<string, { ok: boolean; until: number }>();
const TTL = 5 * 60_000;

export function invalidateMembership(telegramId: string) { cache.delete(telegramId); }

export async function checkChannelMembership(telegramId: string, force = false) {
  if (!env.telegramBotToken || !env.channelId || !telegramId) return { member: false, inviteLink: env.channelInviteLink };
  const cached = cache.get(telegramId);
  if (!force && cached && cached.until > Date.now()) return { member: cached.ok, inviteLink: env.channelInviteLink };
  try {
    const response = await fetch(`https://api.telegram.org/bot${env.telegramBotToken}/getChatMember`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: env.channelId, user_id: Number(telegramId) }) });
    const payload = await response.json() as { ok?: boolean; result?: { status?: string } };
    const member = Boolean(payload.ok && payload.result && ['member', 'administrator', 'creator'].includes(payload.result.status ?? ''));
    cache.set(telegramId, { ok: member, until: Date.now() + TTL });
    return { member, inviteLink: env.channelInviteLink };
  } catch {
    return { member: false, inviteLink: env.channelInviteLink };
  }
}
