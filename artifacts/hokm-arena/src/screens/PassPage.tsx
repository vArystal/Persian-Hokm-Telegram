import { useState } from 'react';
import { motion } from 'framer-motion';
import { sfx } from '../sfx';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Check, Clock3, Coins, Dices, Gift, Crown, Eye, Gem, Lock, Sparkles, Star, Target, Trophy, X } from 'lucide-react';
import { getGetDailyRewardQueryKey, getGetMyProfileQueryKey, useClaimDailyReward, useGetDailyReward, useListDailyMissions, useClaimDailyMission, useListWeeklyMissions, useClaimWeeklyMission, useGetWheelState, useSpinWheel, getGetWheelStateQueryKey, useGetSeasonPass, useClaimSeasonPassTier, useSubscribeVip, usePurchaseSeasonPassPremium, getGetSeasonPassQueryKey } from '@workspace/api-client-react';
import { useT } from '@/i18n';
import { Skeleton } from '../components/Skeleton';
import { Feedback } from '../components/Feedback';
import { Shell } from '../components/Shell';
import { errorText, formatNumber } from '../lib/format';
import { ReferralCard } from '../components/ReferralCard';


function WheelCard({ onFeedback }: { onFeedback: (kind: 'success' | 'error', message: string) => void }) {
  const t = useT();
  const qc = useQueryClient();
  const wheelQuery = useGetWheelState();
  const spinWheel = useSpinWheel();
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<number>();
  const wheel = wheelQuery.data;
  const prizes = wheel?.prizes ?? [];
  const busy = spinning || spinWheel.isPending;
  const canSpin = !!wheel?.canSpin && !busy;
  const gradient = prizes.length > 0
    ? `conic-gradient(${prizes.map((prize, i) => `hsl(42 ${i % 2 === 0 ? 88 : 62}% ${i % 2 === 0 ? 62 : 46}%) ${(i / prizes.length) * 360}deg ${((i + 1) / prizes.length) * 360}deg`).join(', ')}, hsl(351 44% 12%))`
    : undefined;
  const doSpin = () => {
    if (!canSpin) return;
    setSpinning(true);
    setResult(undefined);
    spinWheel.mutate(undefined, {
      onSuccess: (spinResult) =>
        setTimeout(() => {
          setSpinning(false);
          setResult(spinResult.prizeCoins);
          qc.invalidateQueries({ queryKey: getGetWheelStateQueryKey() });
          qc.invalidateQueries({ queryKey: getGetMyProfileQueryKey() });
          onFeedback('success', t('wheel.won', { coins: formatNumber(spinResult.prizeCoins) }));
        }, 950),
      onError: (error) => { setSpinning(false); onFeedback('error', errorText(error)); },
    });
  };
  return (
    <section data-testid="panel-wheel" className="reveal-3 carpet-night relative overflow-hidden rounded-2xl border border-[hsl(42_82%_58%/.3)] p-5 text-[hsl(42_45%_93%)]">
      <div className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.07]" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[hsl(42_88%_62%/.65)] to-transparent" />
      <div className="float-soft pointer-events-none absolute -left-6 -top-6 text-[hsl(42_82%_58%/.1)]"><Dices size={110} strokeWidth={1} /></div>
      <div className="relative">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <div className="mb-1 text-[10px] font-extrabold tracking-[.18em] text-[hsl(42_82%_58%)]">{t('wheel.eyebrow')}</div>
            <h2 className="font-display text-2xl">{t('wheel.title')}</h2>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[hsl(42_82%_58%/.15)] text-[hsl(42_88%_62%)]"><Dices size={21} /></div>
        </div>
        {wheelQuery.isLoading ? <Skeleton className="h-44" /> : (
          <div className="flex flex-col items-center gap-4">
            <div className="relative h-36 w-36">
              <div className="absolute left-1/2 top-0 z-20 -translate-x-1/2 -translate-y-1/2"><div className="h-0 w-0 border-x-[7px] border-t-[12px] border-x-transparent border-t-[hsl(42_88%_62%)]" /></div>
              <motion.div animate={{ rotate: spinning ? 1080 : 0 }} transition={{ duration: 1, ease: 'easeOut' }} className="h-full w-full rounded-full border-4 border-[hsl(42_82%_58%/.5)]" style={{ background: gradient }} />
              <button data-testid="button-spin-wheel" onClick={doSpin} disabled={!canSpin} className="absolute left-1/2 top-1/2 z-10 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-4 border-[hsl(351_44%_12%)] bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] text-[10px] font-extrabold text-[hsl(350_55%_12%)] shadow-lg disabled:cursor-not-allowed disabled:opacity-60">{busy ? '…' : t('wheel.spin')}</button>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-1.5">{prizes.map((prize) => <span key={prize.coins} className="flex items-center gap-1 rounded-lg bg-[hsl(42_45%_93%/.12)] px-2 py-1 text-[10px] font-bold"><Coins size={11} className="text-[hsl(42_88%_62%)]" /> {formatNumber(prize.coins)}</span>)}</div>
            {result !== undefined ? (
              <div className="flex w-full items-center justify-center gap-2 rounded-xl bg-[hsl(42_82%_58%/.16)] py-2.5 text-xs font-extrabold text-[hsl(42_88%_62%)]"><Sparkles size={14} /> {formatNumber(result)} {t('wheel.added')} </div>
            ) : !canSpin && !busy ? (
              <div className="flex w-full items-center justify-center gap-2 rounded-xl bg-[hsl(42_45%_93%/.1)] py-2.5 text-[11px] font-bold text-[hsl(42_45%_93%/.65)]"><Clock3 size={13} />{t('wheel.done_today')} {wheel?.nextSpinDate ? new Date(wheel.nextSpinDate).toLocaleDateString('fa-IR') : t('common.tomorrow')} {t('home.check_back')} </div>
            ) : (
              <div className="text-[11px] text-[hsl(42_45%_93%/.6)]">{t('wheel.hint')}</div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export function PassPage() {
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string }>();
  const onFeedback = (kind: 'success' | 'error', message: string) => setFeedback({ kind, message });
  return (
    <Shell onFeedback={onFeedback}>
      <SeasonPassPanel onFeedback={onFeedback} />
      <div className="mt-7 grid gap-7 lg:grid-cols-2">
        <DailyRewardPanel onFeedback={onFeedback} />
        <WheelCard onFeedback={onFeedback} />
      </div>
      <div className="mt-7 grid gap-7 lg:grid-cols-2">
        <MissionsPanel kind="daily" onFeedback={onFeedback} />
        <MissionsPanel kind="weekly" onFeedback={onFeedback} />
      </div>
      <ReferralCard onFeedback={onFeedback} />
      {feedback && <Feedback {...feedback} onClose={() => setFeedback(undefined)} />}
    </Shell>
  );
}

function SeasonPassPanel({ onFeedback }: { onFeedback: (kind: 'success' | 'error', message: string) => void }) {
  const t = useT();
  const qc = useQueryClient();
  // Live progression: refetch periodically so points earned in matches move the bar.
  const passQuery = useGetSeasonPass({ query: { queryKey: getGetSeasonPassQueryKey(), refetchInterval: 30000 } as any });
  const claim = useClaimSeasonPassTier();
  const vipSubscribe = useSubscribeVip();
  const premiumPurchase = usePurchaseSeasonPassPremium();
  const pass = passQuery.data;
  const [fullOpen, setFullOpen] = useState(false);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: getGetSeasonPassQueryKey() });
    qc.invalidateQueries({ queryKey: getGetMyProfileQueryKey() });
  };
  const doClaim = (tier: number, track: 'free' | 'premium') =>
    claim.mutate(
      { data: { tier, track } },
      {
        onSuccess: (result) => { refresh(); onFeedback('success', result.message); },
        onError: (error) => onFeedback('error', errorText(error)),
      },
    );
  const openInvoice = (
    mutate: { mutate: (vars: never, opts: { onSuccess: (result: { invoiceLink: string }) => void; onError: (error: unknown) => void }) => void },
  ) =>
    mutate.mutate(undefined as never, {
      onSuccess: (result) => {
        if (result.invoiceLink) window.open(result.invoiceLink, '_blank');
        onFeedback('success', t('pass.invoice_opened'));
      },
      onError: (error) => onFeedback('error', errorText(error)),
    });
  const tiers = pass?.tiers ?? [];
  const reached = pass ? tiers.filter((tier) => tier.threshold <= pass.points).length : 0;
  const nextTier = pass ? tiers.find((tier) => tier.threshold > pass.points) : undefined;
  // REAL data only: cumulative season points over the next tier threshold.
  const progressPct = pass && nextTier ? Math.min(100, (pass.points / nextTier.threshold) * 100) : pass ? 100 : 0;
  return (
    <div>
      <section data-testid="panel-season-pass" className="reveal carpet-night relative overflow-hidden rounded-[26px] border border-[hsl(42_82%_58%/.35)] p-5 text-[hsl(42_45%_93%)] sm:p-7">
        <div className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.07]" />
        <div className="float-soft pointer-events-none absolute -left-10 -top-12 text-[hsl(42_82%_58%/.12)]"><Crown size={150} strokeWidth={1} /></div>
        {passQuery.isLoading || !pass ? <Skeleton className="h-72" /> : (
          <div className="relative space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="mb-1.5 text-[10px] font-extrabold tracking-[.22em] text-[hsl(42_82%_58%)]">{t('pass.hero_eyebrow')}</div>
                <h1 className="foil-text font-display text-4xl leading-tight">{pass.seasonTitle}</h1>
                {pass.endsAt && <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-bold text-[hsl(42_45%_93%/.6)]"><CalendarDays size={12} /> {t('pass.season_ends', { date: new Date(pass.endsAt).toLocaleDateString('fa-IR') })}</div>}
              </div>
              <div data-testid="pass-level" className="flex flex-col items-center rounded-2xl border border-[hsl(42_82%_58%/.45)] bg-[hsl(351_60%_8%/.55)] px-5 py-3 text-center shadow-[inset_0_1px_0_hsl(45_90%_75%/.25)]">
                <div className="text-[9px] font-extrabold tracking-[.15em] text-[hsl(42_82%_58%)]">{t('pass.level_badge')}</div>
                <div className="font-display text-3xl text-[hsl(42_88%_62%)]">{formatNumber(reached)}</div>
                <div className="mt-0.5 text-[9px] font-bold text-[hsl(42_45%_93%/.6)]">{t('pass.of_tiers', { n: formatNumber(tiers.length) })}</div>
              </div>
            </div>
            <div className="rounded-2xl border border-[hsl(42_45%_93%/.12)] bg-[hsl(351_60%_8%/.45)] p-4">
              <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
                <span className="text-[11px] font-extrabold text-[hsl(42_45%_93%/.85)]">{t('pass.points', { points: formatNumber(pass.points) })}</span>
                <span className="text-[10px] font-bold text-[hsl(42_45%_93%/.6)]">{nextTier ? t('pass.next', { threshold: formatNumber(nextTier.threshold) }) : t('pass.maxed')}</span>
              </div>
              <div className="h-3.5 overflow-hidden rounded-full bg-[hsl(42_45%_93%/.12)]">
                <div data-testid="pass-progress-fill" className="relative h-full rounded-full bg-gradient-to-r from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] shadow-[inset_0_1px_0_hsl(45_90%_75%/.6)] transition-all duration-700" style={{ width: `${progressPct}%` }}>
                  <div className="btn-shine pointer-events-none absolute inset-0 rounded-full" />
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-[hsl(42_45%_93%/.65)]">
                <span data-testid="pass-progress-nums">{formatNumber(pass.points)} / {formatNumber(nextTier?.threshold ?? pass.points)}</span>
                {nextTier && <span data-testid="pass-next-reward" className="text-[hsl(42_82%_58%)]">{t('pass.next_reward', { n: formatNumber(nextTier.tier) })}</span>}
              </div>
            </div>
            <button data-testid="button-pass-view-full" onClick={() => setFullOpen(true)} className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] px-3 py-2.5 text-[11px] font-extrabold text-[hsl(350_55%_12%)] shadow-[0_10px_24px_-10px_hsl(42_80%_50%/.8)] transition-transform hover:-translate-y-0.5 active:scale-95"><Eye size={13} /> {t('pass.view_full')}</button>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[hsl(42_45%_93%/.12)] bg-[hsl(351_60%_8%/.45)] p-3">
              <div className="flex items-center gap-2 text-xs font-extrabold"><Crown size={15} className="text-[hsl(42_88%_62%)]" />{pass.vipActive ? t('pass.vip_active', { date: pass.vipUntil ? new Date(pass.vipUntil).toLocaleDateString() : '—' }) : t('pass.vip_pitch')}</div>
              {!pass.vipActive && (
                <button data-testid="button-vip-subscribe" onClick={() => openInvoice(vipSubscribe as never)} disabled={vipSubscribe.isPending} className="flex items-center gap-1.5 rounded-lg bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] px-3 py-2 text-[11px] font-extrabold text-[hsl(350_55%_12%)] shadow hover:opacity-90 disabled:opacity-60"><Star size={12} /> {t('pass.vip_cta', { price: formatNumber(pass.vipStarsPrice) })}</button>
              )}
            </div>
            {!pass.premiumUnlocked ? (
              <button data-testid="button-pass-premium" onClick={() => openInvoice(premiumPurchase as never)} disabled={premiumPurchase.isPending} className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[hsl(42_82%_58%/.45)] bg-[hsl(42_82%_58%/.12)] px-3 py-2.5 text-[11px] font-extrabold text-[hsl(42_88%_62%)] hover:bg-[hsl(42_82%_58%/.18)] disabled:opacity-60"><Sparkles size={13} /> {t('pass.premium_cta', { price: formatNumber(pass.premiumStarsPrice) })}</button>
            ) : (
              <div className="flex items-center justify-center gap-1.5 rounded-xl border border-[hsl(42_82%_58%/.45)] bg-[hsl(42_82%_58%/.14)] px-3 py-2.5 text-[11px] font-extrabold text-[hsl(42_88%_62%)]"><Check size={13} /> {t('pass.premium_on')}</div>
            )}
          </div>
        )}
      </section>
      <section data-testid="panel-pass-track" className="reveal-2 carpet-night relative mt-5 overflow-hidden rounded-2xl border border-[hsl(42_82%_58%/.3)] p-5 text-[hsl(42_45%_93%)]">
        <div className="relative mb-4 flex flex-wrap items-end justify-between gap-3">
          <div><div className="mb-1 text-[10px] font-extrabold tracking-[.2em] text-[hsl(42_82%_58%)]">{t('pass.eyebrow')}</div><h2 className="font-display text-2xl">{t('pass.track_title')}</h2></div>
          <div className="flex items-center gap-1.5 text-[10px] font-extrabold">
            <span className="rounded-lg border border-[hsl(150_60%_50%/.45)] bg-[hsl(150_60%_50%/.12)] px-2 py-1 text-[hsl(150_60%_65%)]">{t('pass.free_track')}</span>
            <span className="rounded-lg border border-[hsl(42_82%_58%/.45)] bg-[hsl(42_82%_58%/.12)] px-2 py-1 text-[hsl(42_88%_62%)]">{t('pass.premium_track')}</span>
          </div>
        </div>
        <div className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.07]" />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[hsl(42_88%_62%/.65)] to-transparent" />
          <div className="float-soft pointer-events-none absolute -left-8 -top-8 text-[hsl(42_82%_58%/.1)]"><Trophy size={140} strokeWidth={1} /></div>
        {passQuery.isLoading || !pass ? <Skeleton className="h-44" /> : (
          <div data-testid="pass-tier-track" className="relative -mx-1 overflow-x-auto px-1 pb-2">
            <div className="flex min-w-max gap-3 py-1">
              {tiers.map((tier, index) => {
                const tierReached = pass.points >= tier.threshold;
                return (
                  <div key={tier.tier} data-testid={`pass-tier-${tier.tier}`} className="relative flex w-[104px] shrink-0 flex-col items-center">
                    {index > 0 && <div className={`absolute right-[-13px] top-[84px] h-[3px] w-[13px] rounded-full ${tierReached ? 'bg-[hsl(42_82%_58%)]' : 'bg-[hsl(42_45%_93%/.15)]'}`} />}
                    <PassTrackCell reward={tier.free} claimed={tier.freeClaimed} reached={tierReached} premiumLocked={false} tier={tier.tier} track="free" onClaim={() => doClaim(tier.tier, 'free')} pending={claim.isPending} />
                    <div className={`relative z-10 mt-1.5 flex h-12 w-12 items-center justify-center rounded-full border-2 text-sm font-extrabold transition-all ${tierReached ? 'border-[hsl(42_82%_58%)] bg-[hsl(42_82%_58%/.16)] text-[hsl(42_88%_62%)] shadow-[0_0_16px_hsl(42_82%_58%/.35)]' : 'border-[hsl(42_45%_93%/.2)] bg-[hsl(42_45%_93%/.08)] text-[hsl(42_45%_93%/.55)]'}`}>{formatNumber(tier.tier)}</div>
                    <div className="mt-1 text-[10px] font-bold text-[hsl(42_45%_93%/.6)]">{formatNumber(tier.threshold)} {t('pass.pts')}</div>
                    <div className="mt-1.5 w-full">
                      <PassTrackCell reward={tier.premium} claimed={tier.premiumClaimed} reached={tierReached} premiumLocked={!pass.premiumUnlocked} tier={tier.tier} track="premium" onClaim={() => doClaim(tier.tier, 'premium')} pending={claim.isPending} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
      {fullOpen && pass && (
        <PassFullView pass={pass} onClose={() => setFullOpen(false)} onClaim={doClaim} pending={claim.isPending} />
      )}
    </div>
  );
}

/** One reward cell on the tier track: free row / premium row. */
/** Full-pass overlay — the whole 18-tier ladder on one premium scroll sheet. */
function PassFullView({ pass, onClose, onClaim, pending }: {
  pass: { seasonTitle: string; points: number; premiumUnlocked: boolean; tiers: { tier: number; threshold: number; free: { coins?: number; gems?: number }; premium: { coins?: number; gems?: number }; freeClaimed: boolean; premiumClaimed: boolean }[] };
  onClose: () => void; onClaim: (tier: number, track: 'free' | 'premium') => void; pending: boolean;
}) {
  const t = useT();
  return (
    <div data-testid="panel-pass-full" className="carpet-night fixed inset-0 z-50 overflow-y-auto text-[hsl(42_45%_93%)]">
      <div className="pattern-khatam pointer-events-none fixed inset-0 opacity-[.07]" />
      <div className="relative mx-auto max-w-2xl px-5 pb-16">
        <div className="sticky top-0 z-10 -mx-5 mb-4 flex items-center justify-between gap-3 border-b border-[hsl(42_45%_93%/.12)] bg-[hsl(351_44%_10%/.92)] px-5 py-4 backdrop-blur-md">
          <div>
            <div className="text-[10px] font-extrabold tracking-[.2em] text-[hsl(42_82%_58%)]">{pass.seasonTitle}</div>
            <h2 className="font-display text-2xl text-[hsl(42_88%_62%)]">{t('pass.full_title')}</h2>
          </div>
          <button data-testid="button-close-pass-full" onClick={onClose} aria-label={t('pass.close')} className="flex h-10 w-10 items-center justify-center rounded-xl border border-[hsl(42_45%_93%/.2)] text-[hsl(42_45%_93%/.8)] transition-transform hover:bg-[hsl(42_45%_93%/.08)] active:scale-95"><X size={18} /></button>
        </div>
        <div className="space-y-2">
          {pass.tiers.map((tier) => {
            const tierReached = pass.points >= tier.threshold;
            return (
              <div key={tier.tier} data-testid={`full-tier-${tier.tier}`} className={`flex items-center gap-3 rounded-2xl border p-3 ${tierReached ? 'border-[hsl(42_82%_58%/.4)] bg-[hsl(42_82%_58%/.07)]' : 'border-[hsl(42_45%_93%/.1)] bg-[hsl(351_60%_8%/.5)] opacity-75'}`}>
                <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 text-sm font-extrabold ${tierReached ? 'border-[hsl(42_82%_58%)] bg-[hsl(42_82%_58%/.15)] text-[hsl(42_88%_62%)] shadow-[0_0_14px_hsl(42_82%_58%/.35)]' : 'border-[hsl(42_45%_93%/.2)] text-[hsl(42_45%_93%/.6)]'}`}>{formatNumber(tier.tier)}</div>
                <div className="w-12 shrink-0 text-[10px] font-bold text-[hsl(42_45%_93%/.7)]">{formatNumber(tier.threshold)}<div className="text-[9px] font-normal text-[hsl(42_45%_93%/.45)]">{t('pass.pts')}</div></div>
                <div className="grid flex-1 grid-cols-2 gap-2">
                  <PassTrackCell reward={tier.free} claimed={tier.freeClaimed} reached={tierReached} premiumLocked={false} tier={tier.tier} track="free" onClaim={() => onClaim(tier.tier, 'free')} pending={pending} />
                  <PassTrackCell reward={tier.premium} claimed={tier.premiumClaimed} reached={tierReached} premiumLocked={!pass.premiumUnlocked} tier={tier.tier} track="premium" onClaim={() => onClaim(tier.tier, 'premium')} pending={pending} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function PassTrackCell({ reward, claimed, reached, premiumLocked, tier, track, onClaim, pending }: {
  reward: { coins?: number; gems?: number }; claimed: boolean; reached: boolean; premiumLocked: boolean; tier: number; track: 'free' | 'premium'; onClaim: () => void; pending: boolean;
}) {
  const t = useT();
  const claimable = reached && !claimed && !premiumLocked;
  return (
    <div className={`flex h-14 w-full flex-col items-center justify-center gap-0.5 rounded-xl border text-center transition-all ${claimed ? 'border-[hsl(150_60%_50%/.5)] bg-[hsl(150_60%_50%/.12)]' : claimable ? 'border-[hsl(42_82%_58%/.45)] bg-[hsl(42_82%_58%/.1)]' : 'border-[hsl(42_45%_93%/.14)] bg-[hsl(42_45%_93%/.06)] opacity-55'}`}>
      <span className="flex items-center gap-1 text-[11px] font-extrabold">
        {reward.coins ? <><Coins size={10} className="text-[hsl(42_88%_62%)]" />{formatNumber(reward.coins)}</> : null}
        {reward.gems ? <><Gem size={10} className="text-[hsl(350_75%_72%)]" />{formatNumber(reward.gems)}</> : null}
      </span>
      {claimed ? (
        <span className="flex items-center gap-0.5 text-[9px] font-extrabold text-[hsl(150_60%_65%)]"><Check size={11} />{t('pass.claimed')}</span>
      ) : claimable ? (
        <button data-testid={`button-claim-${tier}-${track}`} onClick={onClaim} disabled={pending} className="rounded-lg bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] px-2.5 py-0.5 text-[9px] font-extrabold text-[hsl(350_55%_12%)] disabled:cursor-not-allowed disabled:opacity-50 active:scale-95">{t('pass.claim')}</button>
      ) : (
        <span className="flex items-center gap-0.5 text-[9px] font-extrabold text-[hsl(42_45%_93%/.55)]"><Lock size={9} />{premiumLocked && track === 'premium' ? t('pass.premium_track') : ''}</span>
      )}
    </div>
  );
}

/** The daily gift — moved from Home, same endpoint and claim testid. */
/** The daily gift — moved from Home, same endpoint and claim testid. */
function DailyRewardPanel({ onFeedback }: { onFeedback: (kind: 'success' | 'error', message: string) => void }) {
  const t = useT();
  const qc = useQueryClient();
  const rewardQuery = useGetDailyReward();
  const claimReward = useClaimDailyReward();
  const reward = rewardQuery.data;
  const claim = () => claimReward.mutate(undefined, {
    onSuccess: () => { qc.invalidateQueries({ queryKey: getGetDailyRewardQueryKey() }); qc.invalidateQueries({ queryKey: getGetMyProfileQueryKey() }); onFeedback('success', t('home.reward_added')); },
    onError: (error) => onFeedback('error', errorText(error)),
  });
  return (
    <section data-testid="panel-daily-rewards" className="reveal-3 carpet-night relative overflow-hidden rounded-2xl border border-[hsl(42_82%_58%/.3)] p-5 text-[hsl(42_45%_93%)]">
      <div className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.07]" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[hsl(42_88%_62%/.65)] to-transparent" />
      <div className="float-soft pointer-events-none absolute -left-6 -top-6 text-[hsl(42_82%_58%/.1)]"><Gift size={110} strokeWidth={1} /></div>
      <div className="relative">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <div className="mb-1 text-[10px] font-extrabold tracking-[.18em] text-[hsl(42_82%_58%)]">{t('home.reward_eyebrow')}</div>
            <h2 className="font-display text-2xl">{t('home.reward_title')}</h2>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[hsl(42_82%_58%/.15)] text-[hsl(42_88%_62%)]"><Gift size={21} /></div>
        </div>
        {rewardQuery.isLoading ? <Skeleton className="h-32" /> : (
          <>
            <div className="mb-4 grid grid-cols-7 gap-1.5">
              {Array.from({ length: reward?.totalDays ?? 7 }, (_, i) => {
                const day = i + 1;
                const isToday = day === (reward?.day ?? 1);
                const done = day < (reward?.day ?? 1) || (isToday && reward?.claimed);
                return (
                  <div key={day} data-testid={`daily-slot-${day}`} className={`flex h-10 items-center justify-center rounded-lg text-[10px] font-bold ${done ? 'bg-emerald-100 text-emerald-700' : isToday ? 'border-2 border-[hsl(42_82%_58%)] bg-[hsl(42_82%_58%/.18)] text-[hsl(42_88%_62%)]' : 'bg-[hsl(42_45%_93%/.1)] text-[hsl(42_45%_93%/.5)]'}`}>
                    {isToday && !done ? <Target size={14} /> : done ? <Check size={13} /> : formatNumber(day)}
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-[hsl(42_45%_93%/.12)] pt-4">
              <div>
                <div className="text-xs font-bold text-[hsl(42_45%_93%/.65)]">{reward?.claimed ? t('home.reward_claimed') : reward?.label ?? t('home.today_reward')}</div>
                <div className="mt-1 flex items-center gap-1 text-base font-extrabold"><Coins size={15} className="text-[hsl(42_88%_62%)]" /> {formatNumber(reward?.rewardCoins)} <span className="text-[10px] font-bold text-[hsl(42_45%_93%/.55)]">{t('common.coins')}</span></div>
                {reward?.nextReward ? <div className="mt-1 text-[10px] text-[hsl(42_45%_93%/.55)]">{t('rewards.tomorrow', { coins: formatNumber(reward.nextReward) })}</div> : null}
              </div>
              <button data-testid="button-claim-reward" disabled={reward?.claimed || claimReward.isPending} onClick={() => { sfx.play('coin'); claim(); }} className="rounded-xl bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] px-4 py-2.5 text-xs font-extrabold text-[hsl(350_55%_12%)] shadow-[0_10px_24px_-10px_hsl(42_80%_50%/.8)] disabled:cursor-not-allowed disabled:opacity-45">{reward?.claimed ? t('home.reward_received') : claimReward.isPending ? t('home.reward_claiming') : t('home.reward_claim')}</button>
            </div>
            <p className="mt-3 text-center text-[10px] text-[hsl(42_45%_93%/.55)]">{t('rewards.earned_hint')}</p>
          </>
        )}
      </div>
    </section>
  );
}

/** Daily + weekly missions — moved from Profile, same endpoints and testids.
 * `kind` is constant per instance, so the hook order never changes. */
function MissionsPanel({ kind, onFeedback }: { kind: 'daily' | 'weekly'; onFeedback: (kind: 'success' | 'error', message: string) => void }) {
  const t = useT();
  const qc = useQueryClient();
  const missionsQuery = kind === 'daily' ? useListDailyMissions() : useListWeeklyMissions();
  const claimMutation = kind === 'daily' ? useClaimDailyMission() : useClaimWeeklyMission();
  const missions = missionsQuery.data?.missions ?? [];
  const doClaim = (missionId: string) => claimMutation.mutate(
    { missionId },
    {
      onSuccess: (entry) => {
        qc.invalidateQueries({ queryKey: ['missions'] });
        qc.invalidateQueries({ queryKey: getGetMyProfileQueryKey() });
        onFeedback('success', t('pass.reward_added', { title: entry.title }));
      },
      onError: (error) => onFeedback('error', errorText(error)),
    },
  );
  return (
    <section data-testid={`panel-${kind}-missions`} className="carpet-night relative overflow-hidden rounded-2xl border border-[hsl(42_82%_58%/.3)] p-5 text-[hsl(42_45%_93%)]">
      <div className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.07]" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[hsl(42_88%_62%/.65)] to-transparent" />
      <div className="float-soft pointer-events-none absolute -left-6 -top-6 text-[hsl(42_82%_58%/.1)]">{kind === 'daily' ? <CalendarDays size={110} strokeWidth={1} /> : <Sparkles size={110} strokeWidth={1} />}</div>
      <div className="relative">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <div className="mb-1 text-[10px] font-extrabold tracking-[.18em] text-[hsl(42_82%_58%)]">{kind === 'daily' ? t('rewards.today_eyebrow') : t('rewards.week_eyebrow')}</div>
            <h2 className="font-display text-2xl">{kind === 'daily' ? t('rewards.daily_missions') : t('rewards.weekly_missions')}</h2>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[hsl(42_82%_58%/.15)] text-[hsl(42_88%_62%)]"><CalendarDays size={20} /></div>
        </div>
        <div className="space-y-2.5">
          {missionsQuery.isLoading && [1, 2, 3].map((n) => <Skeleton key={n} className="h-20" />)}
          {missions.map((mission) => (
            <div key={mission.id} data-testid={kind === 'daily' ? `mission-${mission.id}` : `weekly-mission-${mission.id}`} className={`rounded-2xl border p-4 ${kind === 'weekly' ? 'border-[hsl(42_82%_58%/.35)]' : 'border-[hsl(42_45%_93%/.12)]'} bg-[hsl(351_60%_8%/.55)]`}>
              <div className="flex items-center justify-between"><div><div className="text-xs font-extrabold">{mission.title}</div><div className="mt-1 text-[10px] text-[hsl(42_45%_93%/.6)]">{mission.description}</div></div><span className="flex items-center gap-1 text-[10px] font-bold text-[hsl(42_88%_62%)]"><Coins size={11} /> {formatNumber(mission.rewardCoins)}</span></div>
              <div className="mt-3 flex items-center gap-3">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[hsl(42_45%_93%/.12)]"><div className="h-full rounded-full bg-gradient-to-r from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] transition-all duration-500" style={{ width: `${Math.min(100, (mission.progress / Math.max(mission.target, 1)) * 100)}%` }} /></div>
                <span className="text-[10px] font-bold text-[hsl(42_45%_93%/.65)]">{formatNumber(mission.progress)} / {formatNumber(mission.target)}</span>
                {mission.claimed ? <span className="rounded-lg bg-emerald-100 px-2.5 py-1 text-[9px] font-extrabold text-emerald-700">{t('pass.claimed')}</span> : mission.done ? <button data-testid={kind === 'daily' ? `button-claim-${mission.id}` : `button-claim-weekly-${mission.id}`} onClick={() => doClaim(mission.id)} disabled={claimMutation.isPending} className="rounded-lg bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] px-3 py-1 text-[9px] font-extrabold text-[hsl(350_55%_12%)] disabled:opacity-50">{t('pass.claim')}</button> : null}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
