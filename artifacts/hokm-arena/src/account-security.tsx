import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ShieldCheck, Link2, Phone, Send, Check, Unlink, Loader2, AlertTriangle, KeyRound } from 'lucide-react';
import { useT } from '@/i18n';

type Identity = { id: string; provider: string; display: string | null; username: string | null; maskedPhone: string | null };

async function api(path: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: any }> {
  const token = localStorage.getItem('hokm_session_token');
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  return { ok: res.ok, status: res.status, data: await res.json().catch(() => null) };
}

function tgInitData(): string | undefined {
  return (window as unknown as { Telegram?: { WebApp?: { initData?: string } } }).Telegram?.WebApp?.initData || undefined;
}

function parseTgUser(): { username?: string; first_name?: string } | null {
  const d = tgInitData();
  if (!d) return null;
  try {
    return JSON.parse(new URLSearchParams(d).get('user') ?? 'null');
  } catch {
    return null;
  }
}

const chip = 'flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold';
const input = 'w-full rounded-xl bg-[hsl(350_45%_12%)] px-4 py-3 text-sm text-[hsl(42_45%_93%)] outline-none ring-1 ring-[hsl(42_70%_55%/.25)] focus:ring-[hsl(42_82%_58%)]';
const goldBtn = 'flex items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] px-4 py-2.5 text-sm font-extrabold text-[hsl(350_55%_12%)] disabled:opacity-50';

export function AccountLinkPanel({ mode }: { mode: 'entry' | 'settings' }) {
  const reduced = useReducedMotion();
  const t = useT();
  const [identities, setIdentities] = useState<Identity[] | null>(null);
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [stage, setStage] = useState<'idle' | 'otp'>('idle');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmTg, setConfirmTg] = useState(false);

  const refresh = async () => {
    const r = await api('/account/identities');
    if (r.ok) setIdentities(r.data.identities ?? []);
    else setIdentities([]);
  };
  useEffect(() => { void refresh(); }, []);

  const tg = identities?.find((i) => i.provider === 'telegram');
  const ph = identities?.find((i) => i.provider === 'phone');
  const tgUser = parseTgUser();
  const tgName = tgUser?.username ? `@${tgUser.username}` : (tgUser?.first_name ?? t('account.tg'));

  const linkTelegram = async () => {
    const initData = tgInitData();
    if (!initData) { setError(t('account.tg_need_telegram')); return; }
    setBusy(true); setError('');
    const r = await api('/account/telegram/link', { method: 'POST', body: JSON.stringify({ initData }) });
    setBusy(false); setConfirmTg(false);
    if (r.ok && r.data?.identities) setIdentities(r.data.identities);
    else setError(r.data?.error ?? t('account.error_generic'));
  };

  const requestOtp = async () => {
    setBusy(true); setError('');
    const r = await api('/account/phone/request-otp', { method: 'POST', body: JSON.stringify({ phone }) });
    setBusy(false);
    if (r.ok) setStage('otp');
    else setError(r.data?.error ?? t('account.error_generic'));
  };

  const verifyOtp = async () => {
    setBusy(true); setError('');
    const r = await api('/account/phone/verify', { method: 'POST', body: JSON.stringify({ phone, code }) });
    setBusy(false);
    if (r.ok && r.data?.identities) { setIdentities(r.data.identities); setStage('idle'); setPhone(''); setCode(''); }
    else setError(r.data?.error ?? t('account.error_generic'));
  };

  const unlink = async (id: string, isLast: boolean) => {
    if (mode === 'settings' && isLast && !window.confirm(t('account.last_method_warning'))) return;
    if (mode === 'settings' && !window.confirm(t('account.unlink_confirm'))) return;
    setBusy(true); setError('');
    const r = await api(`/account/identities/${id}`, { method: 'DELETE' });
    setBusy(false);
    if (r.ok) { void refresh(); } else setError(r.data?.error ?? t('account.error_generic'));
  };

  if (identities === null) {
    return <div className="flex justify-center py-6"><Loader2 className="animate-spin text-[hsl(42_82%_58%)]" size={20} /></div>;
  }

  return (
    <div className="flex w-full flex-col gap-3 text-right">
      {/* Telegram */}
      <div className="rounded-2xl bg-[hsl(350_45%_12%)] p-3 ring-1 ring-[hsl(42_70%_55%/.2)]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm text-[hsl(42_45%_93%)]">
            <Link2 size={16} className="text-[hsl(42_82%_58%)]" />
            {t('account.tg')}
          </div>
          {tg ? (
            <span className={chip + ' bg-[hsl(151_40%_25%)] text-[hsl(120_50%_80%)]'}><Check size={13} />{t('account.connected')}</span>
          ) : (
            <span className="text-[10px] text-[hsl(42_45%_93%/.5)]">{t('account.not_connected')}</span>
          )}
        </div>
        {tg ? (
          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="text-xs text-[hsl(42_45%_93%/.7)]">{tg.username ? `@${tg.username}` : tg.display ?? '—'}</div>
            {mode === 'settings' && (
              <button onClick={() => unlink(tg.id, identities.length === 1)} className="text-[10px] text-[hsl(4_70%_65%)]" disabled={busy}>
                <Unlink size={12} className="inline" /> {t('account.unlink')}
              </button>
            )}
          </div>
        ) : confirmTg ? (
          <motion.div initial={reduced ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="mt-2 rounded-xl bg-[hsl(351_55%_8%)] p-3">
            <div className="text-xs font-bold text-[hsl(42_45%_93%)]">{t('account.tg_confirm_title')}</div>
            <div className="mt-1 text-[11px] leading-5 text-[hsl(42_45%_93%/.65)]">{t('account.tg_confirm_desc')}</div>
            <div className="mt-1 text-xs font-bold text-[hsl(42_82%_58%)]">{tgName}</div>
            <div className="mt-2 flex gap-2">
              <button onClick={linkTelegram} disabled={busy} className={goldBtn + ' flex-1 text-xs'}>{t('account.tg_confirm_yes')}</button>
              <button onClick={() => setConfirmTg(false)} className="rounded-xl px-3 py-2 text-xs text-[hsl(42_45%_93%/.7)] ring-1 ring-[hsl(42_70%_55%/.2)]">{t('account.tg_confirm_no')}</button>
            </div>
          </motion.div>
        ) : tgInitData() ? (
          <button onClick={() => setConfirmTg(true)} disabled={busy} className="mt-2 w-full rounded-xl py-2 text-xs font-bold text-[hsl(42_82%_58%)] ring-1 ring-[hsl(42_70%_55%/.35)]">
            {t('account.tg_connect')}
          </button>
        ) : (
          <div className="mt-2 text-[10px] leading-5 text-[hsl(42_45%_93%/.5)]">{t('account.tg_need_telegram')}</div>
        )}
      </div>

      {/* Phone */}
      <div className="rounded-2xl bg-[hsl(350_45%_12%)] p-3 ring-1 ring-[hsl(42_70%_55%/.2)]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm text-[hsl(42_45%_93%)]">
            <Phone size={16} className="text-[hsl(42_82%_58%)]" />
            {t('account.phone')}
          </div>
          {ph ? (
            <span className={chip + ' bg-[hsl(151_40%_25%)] text-[hsl(120_50%_80%)]'}><Check size={13} />{t('account.verified')}</span>
          ) : (
            <span className="text-[10px] text-[hsl(42_45%_93%/.5)]">{t('account.not_verified')}</span>
          )}
        </div>
        {ph ? (
          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="text-xs text-[hsl(42_45%_93%/.7)]" dir="ltr">{ph.maskedPhone}</div>
            {mode === 'settings' && (
              <button onClick={() => unlink(ph.id, identities.length === 1)} className="text-[10px] text-[hsl(4_70%_65%)]" disabled={busy}>
                <Unlink size={12} className="inline" /> {t('account.unlink')}
              </button>
            )}
          </div>
        ) : stage === 'idle' ? (
          <div className="mt-2 flex gap-2">
            <input dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="09121234567" className={input} inputMode="tel" />
            <button onClick={requestOtp} disabled={busy || phone.trim().length < 10} className={goldBtn}>
              <Send size={14} />
            </button>
          </div>
        ) : (
          <div className="mt-2 flex flex-col gap-2">
            <div className="text-[11px] text-[hsl(42_45%_93%/.65)]">{t('account.otp_title')}</div>
            <div className="flex gap-2">
              <input dir="ltr" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="------" className={input + ' text-center tracking-[.5em]'} inputMode="numeric" />
              <button onClick={verifyOtp} disabled={busy || code.length !== 6} className={goldBtn}>
                <KeyRound size={14} />
              </button>
            </div>
          </div>
        )}
      </div>

      {error && <div className="flex items-center gap-1.5 rounded-xl bg-[hsl(4_50%_16%)] px-3 py-2 text-[11px] text-[hsl(10_80%_75%)]"><AlertTriangle size={13} />{error}</div>}

      {tg && ph && (
        <motion.div initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} className="flex items-center gap-2 rounded-xl bg-[hsl(151_25%_14%)] px-3 py-2.5 text-[11px] font-bold text-[hsl(120_45%_80%)]">
          <ShieldCheck size={15} />
          {t('account.protected')}
        </motion.div>
      )}
    </div>
  );
}

/** Anonymous recovery: verify ownership of a previously linked phone. */
export function AccountRecoveryInline() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [stage, setStage] = useState<'idle' | 'otp'>('idle');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const requestOtp = async () => {
    setBusy(true); setError('');
    const r = await api('/auth/phone/request-otp', { method: 'POST', body: JSON.stringify({ phone }) });
    setBusy(false);
    if (r.ok) setStage('otp'); else setError(r.data?.error ?? t('account.error_generic'));
  };
  const verifyOtp = async () => {
    setBusy(true); setError('');
    const r = await api('/auth/phone/verify', { method: 'POST', body: JSON.stringify({ phone, code }) });
    setBusy(false);
    if (r.ok && r.data?.token) {
      localStorage.setItem('hokm_session_token', r.data.token);
      window.location.reload();
    } else setError(r.data?.error ?? t('account.error_generic'));
  };

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="mt-2 text-[11px] text-[hsl(42_82%_58%/.8)] underline underline-offset-4">
        {t('account.recover_link')}
      </button>
    );
  }
  return (
    <div className="mt-3 w-full rounded-2xl bg-[hsl(350_45%_12%)] p-3 ring-1 ring-[hsl(42_70%_55%/.25)]">
      <div className="text-xs font-bold text-[hsl(42_45%_93%)]">{t('account.recover_title')}</div>
      {stage === 'idle' ? (
        <div className="mt-2 flex gap-2">
          <input dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="09121234567" className={input} inputMode="tel" />
          <button onClick={requestOtp} disabled={busy || phone.trim().length < 10} className={goldBtn}><Send size={14} /></button>
        </div>
      ) : (
        <div className="mt-2 flex gap-2">
          <input dir="ltr" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="------" className={input + ' text-center tracking-[.5em]'} inputMode="numeric" />
          <button onClick={verifyOtp} disabled={busy || code.length !== 6} className={goldBtn}><KeyRound size={14} /></button>
        </div>
      )}
      {error && <div className="mt-2 text-[11px] text-[hsl(10_80%_75%)]">{error}</div>}
    </div>
  );
}
