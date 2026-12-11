import { useEffect, useState } from 'react';
import { apiBaseUrl } from '@/constants';
import { telegramSecurityHeaders } from '@/lib/security-headers';
import { useT } from '@/i18n';
export function ChannelMembershipGate() {
  const t = useT(); const [state, setState] = useState<{ member: boolean; inviteLink?: string } | null>(null);
  const check = (confirm = false) => { const token = localStorage.getItem('hokm_session_token'); if (!token) return; fetch(`${apiBaseUrl}/api/membership${confirm ? '/confirm' : ''}`, { method: confirm ? 'POST' : 'GET', headers: { authorization: `Bearer ${token}`, ...telegramSecurityHeaders() } }).then(r => r.json()).then(setState).catch(() => undefined); };
  useEffect(() => { check(); }, []); if (!state || state.member) return null;
  return <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-5"><div role="dialog" aria-modal="true" className="w-full max-w-sm rounded-2xl border border-[hsl(42_82%_58%/.5)] bg-[hsl(350_45%_14%)] p-6 text-center text-[hsl(42_45%_93%)]"><div className="text-lg font-extrabold text-[hsl(42_88%_62%)]">{t('membership.title')}</div><p className="mt-3 text-sm leading-7">{t('membership.body')}</p><a href={state.inviteLink} target="_blank" rel="noreferrer" className="mt-5 block rounded-xl bg-[hsl(42_88%_62%)] px-5 py-2 text-sm font-bold text-[hsl(350_45%_10%)]">{t('membership.join')}</a><button onClick={() => check(true)} className="mt-3 rounded-xl border border-[hsl(42_82%_58%/.4)] px-5 py-2 text-sm font-bold">{t('membership.confirm')}</button></div></div>;
}
