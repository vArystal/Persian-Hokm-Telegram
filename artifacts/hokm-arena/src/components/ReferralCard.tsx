import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { UserPlus, Coins, Copy, Share2 } from 'lucide-react';
import { getGetMyProfileQueryKey, useGetMyProfile, useGetReferralState, useRedeemReferralCode, getGetReferralStateQueryKey } from '@workspace/api-client-react';
import { Skeleton } from './Skeleton';
import { errorText, formatNumber } from '../lib/format';
import { useT } from '../i18n';


export function ReferralCard({ onFeedback }: { onFeedback: (kind: 'success' | 'error', message: string) => void }) {
  const t = useT();
  const qc = useQueryClient();
  const referralQuery = useGetReferralState();
  const redeem = useRedeemReferralCode();
  const [code, setCode] = useState('');
  const state = referralQuery.data;
  const profileQuery = useGetMyProfile();
  const publicId = profileQuery.data?.publicId;
  const copyPlayerId = async () => {
    if (!publicId) return;
    try { await navigator.clipboard.writeText(publicId); onFeedback('success', t('player.id_copied')); }
    catch { onFeedback('error', t('player.id_copy_failed')); }
  };
  const copyCode = async () => {
    if (!state?.code) return;
    try { await navigator.clipboard.writeText(state.code); onFeedback('success', t('referral.copy_done')); }
    catch { onFeedback('error', t('referral.copy_fail', { code: state.code })); }
  };
  const share = async () => {
    const text = t('referral.share_text', { code: state?.code ?? '' });
    if (navigator.share) { try { await navigator.share({ text }); return; } catch { return; } }
    try { await navigator.clipboard.writeText(text); onFeedback('success', t('referral.share_done')); }
    catch { onFeedback('error', t('referral.share_fail')); }
  };
  const doRedeem = () => {
    const trimmed = code.trim();
    if (trimmed.length < 3) return;
    redeem.mutate({ data: { code: trimmed } }, {
      onSuccess: (redemption) => {
        qc.invalidateQueries({ queryKey: getGetReferralStateQueryKey() });
        qc.invalidateQueries({ queryKey: getGetMyProfileQueryKey() });
        setCode('');
        onFeedback('success', redemption.milestoneBonusCoins > 0
          ? t('referral.redeemed_bonus', { name: redemption.inviterDisplayName, coins: formatNumber(redemption.milestoneBonusCoins) })
          : t('referral.redeemed', { name: redemption.inviterDisplayName }));
      },
      onError: (error) => onFeedback('error', errorText(error)),
    });
  };
  return (
    <section data-testid="panel-referral" className="panel-night relative mt-7 overflow-hidden rounded-2xl border border-[hsl(42_82%_58%/.3)] p-5 text-[hsl(42_45%_93%)]">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[hsl(42_88%_62%/.65)] to-transparent" />
      <div className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.07]" />
      <div className="float-soft pointer-events-none absolute -left-8 -top-8 text-[hsl(42_82%_58%/.1)]"><UserPlus size={130} strokeWidth={1} /></div>
      <div className="relative">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <div className="mb-1 text-[10px] font-extrabold tracking-[.18em] text-[hsl(42_82%_58%)]">{t('referral.eyebrow')}</div>
            <h2 className="font-display text-2xl">{t('referral.title')}</h2>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[hsl(42_82%_58%/.15)] text-[hsl(42_88%_62%)]"><UserPlus size={21} /></div>
        </div>
        {referralQuery.isLoading ? <Skeleton className="h-36" /> : (
          <div className="space-y-4">
            <div className="flex items-center gap-2 rounded-xl border border-dashed border-[hsl(42_82%_58%/.45)] bg-[hsl(42_82%_58%/.08)] p-3">
              <div dir="ltr" className="flex-1 text-center font-mono text-lg font-extrabold tracking-[.2em] text-[hsl(42_88%_62%)]">{state?.code ?? '—'}</div>
              <button data-testid="button-copy-referral" onClick={copyCode} className="flex items-center gap-1 rounded-lg bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] px-3 py-1.5 text-[11px] font-extrabold text-[hsl(350_55%_12%)]"><Copy size={13} /> {t('referral.copy')}</button>
              <button data-testid="button-share-referral" onClick={share} className="flex items-center gap-1 rounded-lg border border-[hsl(42_45%_93%/.2)] px-3 py-1.5 text-[11px] font-extrabold text-[hsl(42_45%_93%/.85)] hover:bg-[hsl(42_45%_93%/.08)]"><Share2 size={13} /> {t('referral.invite')}</button>
            </div>
            <div className="rounded-xl border border-[hsl(42_45%_93%/.15)] bg-[hsl(351_60%_8%/.45)] p-3">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="text-[10px] font-extrabold tracking-[.12em] text-[hsl(42_82%_58%)]">{t('player.id_label')}</span>
                <button data-testid="button-copy-player-id" onClick={copyPlayerId} disabled={!publicId} className="flex items-center gap-1 rounded-lg border border-[hsl(42_45%_93%/.2)] px-2.5 py-1 text-[10px] font-extrabold text-[hsl(42_45%_93%/.85)] hover:bg-[hsl(42_45%_93%/.08)] disabled:opacity-40"><Copy size={12} /> {t('player.id_copy')}</button>
              </div>
              <div data-testid="text-player-id" dir="ltr" className="font-mono text-lg font-extrabold tracking-[.22em] text-[hsl(42_45%_93%)]">{publicId ?? '—'}</div>
              <p className="mt-1 text-[10px] leading-5 text-[hsl(42_45%_93%/.55)]">{t('player.id_hint')}</p>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[hsl(42_45%_93%/.6)]">{t('referral.invited_friends')}</span>
              <span className="flex items-center gap-1.5 font-extrabold"><UserPlus size={14} className="text-[hsl(42_88%_62%)]" /> {formatNumber(state?.referralCount)}</span>
            </div>
            <div className="space-y-1.5">{(state?.milestones ?? []).map((milestone) => (
              <div key={milestone.count} className={`flex items-center justify-between rounded-xl border px-3 py-2 text-[11px] ${(state?.referralCount ?? 0) >= milestone.count ? 'border-[hsl(150_60%_50%/.4)] bg-[hsl(150_60%_50%/.1)]' : 'border-[hsl(42_45%_93%/.1)] bg-[hsl(42_45%_93%/.06)]'}`}>
                <span className="text-[hsl(42_45%_93%/.6)]">{t('referral.invites_unit', { n: formatNumber(milestone.count) })}</span>
                <span className={`flex items-center gap-1 font-extrabold ${(state?.referralCount ?? 0) >= milestone.count ? 'text-[hsl(150_60%_65%)]' : 'text-[hsl(42_88%_62%)]'}`}><Coins size={12} /> {t('referral.milestone_reward', { n: formatNumber(milestone.bonusCoins) })}</span>
              </div>
            ))}</div>
            {!state?.alreadyReferred && (
              <div className="border-t border-[hsl(42_45%_93%/.12)] pt-4">
                <label className="mb-2 block text-[11px] font-bold text-[hsl(42_45%_93%/.6)]">{t('referral.redeem_label')}</label>
                <div className="flex gap-2">
                  <input dir="ltr" data-testid="input-redeem-referral" value={code} onChange={(event) => setCode(event.target.value)} placeholder="CODE" maxLength={32} className="h-10 flex-1 rounded-xl border border-[hsl(42_45%_93%/.15)] bg-[hsl(351_60%_8%/.6)] px-3 font-mono text-sm uppercase text-[hsl(42_45%_93%)] outline-none focus:ring-2 focus:ring-[hsl(42_88%_62%)]" />
                  <button data-testid="button-redeem-referral" disabled={code.trim().length < 3 || redeem.isPending} onClick={doRedeem} className="rounded-xl bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] px-4 py-2 text-xs font-extrabold text-[hsl(350_55%_12%)] disabled:cursor-not-allowed disabled:opacity-45">{redeem.isPending ? t('referral.redeem_pending') : t('referral.redeem_do')}</button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
