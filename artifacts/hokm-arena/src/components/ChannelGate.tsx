import { useCallback, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { setChannelGateListener, type ChannelGateInfo } from '@workspace/api-client-react';
import { apiBaseUrl } from '@/constants';
import { telegramSecurityHeaders } from '@/lib/security-headers';
import { useT } from '@/i18n';
import { Loader2, Send } from 'lucide-react';

/**
 * Blocking "join the channel" sheet.
 *
 * The API refuses Telegram sessions whose account is not a member of the
 * announcement channel (403 CHANNEL_MEMBERSHIP_REQUIRED + inviteLink). Before
 * this component existed that refusal surfaced as a generic load error with no
 * way forward. The sheet explains the requirement in Persian and English,
 * offers the invite link, and re-verifies on Confirm through
 * POST /membership/confirm, which invalidates the 5-minute membership cache so
 * a player who just joined gets in immediately instead of waiting.
 */
export function ChannelGate() {
  const t = useT();
  const qc = useQueryClient();
  const [gate, setGate] = useState<ChannelGateInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const [stillBlocked, setStillBlocked] = useState(false);

  useEffect(() => {
    setChannelGateListener((info) => {
      setStillBlocked(false);
      setGate(info);
    });
    return () => setChannelGateListener(null);
  }, []);

  const confirm = useCallback(async () => {
    setChecking(true);
    setStillBlocked(false);
    try {
      const token = localStorage.getItem('hokm_session_token');
      const response = await fetch(`${apiBaseUrl}/api/membership/confirm`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...telegramSecurityHeaders(),
        },
      });
      const data = (await response.json().catch(() => null)) as { member?: boolean } | null;
      if (response.ok && data?.member) {
        setGate(null);
        // Every request that failed behind the gate has to run again.
        await qc.invalidateQueries();
      } else {
        setStillBlocked(true);
      }
    } catch {
      setStillBlocked(true);
    } finally {
      setChecking(false);
    }
  }, [qc]);

  if (!gate) return null;
  return (
    <div data-testid="channel-gate" role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-5 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-3xl border border-[hsl(42_82%_58%/.4)] bg-[hsl(350_45%_12%)] p-6 text-center text-[hsl(42_45%_93%)] shadow-2xl">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[hsl(42_82%_58%/.15)] text-[hsl(42_88%_62%)]"><Send size={22} /></div>
        <h2 className="font-display text-xl">{t('channel.title')}</h2>
        <p dir="rtl" className="mt-2 text-[11px] leading-6 text-[hsl(42_45%_93%/.75)]">{t('channel.body_fa')}</p>
        <p dir="ltr" className="mt-1 text-[10px] leading-5 text-[hsl(42_45%_93%/.55)]">{t('channel.body_en')}</p>
        {gate.inviteLink && (
          <a
            data-testid="link-channel-join"
            href={gate.inviteLink}
            target="_blank"
            rel="noreferrer"
            className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] px-5 py-3 text-xs font-extrabold text-[hsl(350_55%_12%)] active:scale-[.98]"
          >
            <Send size={14} /> {t('channel.join')}
          </a>
        )}
        <button
          type="button"
          data-testid="button-channel-confirm"
          onClick={confirm}
          disabled={checking}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-[hsl(42_45%_93%/.25)] px-5 py-3 text-xs font-extrabold text-[hsl(42_45%_93%/.9)] active:scale-[.98] disabled:opacity-50"
        >
          {checking ? <Loader2 size={14} className="animate-spin" /> : null} {t('channel.confirm')}
        </button>
        {stillBlocked && <p data-testid="text-channel-still-blocked" className="mt-3 text-[10px] leading-5 text-[hsl(353_75%_72%)]">{t('channel.still_blocked')}</p>}
      </div>
    </div>
  );
}
