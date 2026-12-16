import { useState } from 'react';
import { sfx } from '../sfx';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'wouter';
import { Accessibility, ArrowLeft, ArrowUpLeft, Coins, Copy, Crown, Gem, Medal, Play, Settings, ShieldAlert, Download, Trash2, Swords, Target, Trophy, Zap } from 'lucide-react';
import { getGetMyProfileQueryKey, useGetMyProfile, useUpdateMyProfile, useListMyMatchHistory, useListMyAchievements, useListMyTransactions, useDeleteMyAccount, exportMyData } from '@workspace/api-client-react';
import { AccountLinkPanel } from '@/account-security';
import { useT } from '@/i18n';
import { useAccessibilitySettings, useUpdateAccessibilitySettings } from '@/settings';
import { Switch as UiSwitch } from '@/components/ui/switch';
import { Skeleton } from '../components/Skeleton';
import { Feedback } from '../components/Feedback';
import { Avatar } from '../components/Avatar';
import { Shell } from '../components/Shell';
import { SectionHeader } from '../components/SectionHeader';
import { errorText, formatNumber } from '../lib/format';
import { PartnerCard } from '../components/PartnerCard';
import { Panel, EmptyBlock, GhostButton } from '@/components/ui-system';
import { ErrorBanner } from '../components/ErrorBanner';

/*
 * UI-4 panel decision: Profile = surface variant (settings/account hub).
 * The hero identity card (sidebar-tinted, rounded-[26px]) stays bespoke —
 * it is the page identity, like Home's full-bleed hero. Stat cards render
 * via Panel surface; achievement cells, match-history rows and the
 * transactions ledger stay bespoke stateful rows; the delete-account
 * destructive flow stays bespoke (bg-destructive).
 */


function LocaleToggle() {
  const t = useT();
  const profileQuery = useGetMyProfile();
  const qc = useQueryClient();
  const updateProfile = useUpdateMyProfile({
    mutation: { onSuccess: () => qc.invalidateQueries({ queryKey: getGetMyProfileQueryKey() }) },
  });
  const locale = profileQuery.data?.locale === 'en' ? 'en' : 'fa';
  const setLocale = (next: 'fa' | 'en') => {
    if (next === locale || updateProfile.isPending) return;
    updateProfile.mutate({ data: { locale: next } });
  };
  return (
    <div className="flex items-center gap-2">
      {(['fa', 'en'] as const).map((code) => (
        <button
          key={code}
          type="button"
          data-testid={`button-locale-${code}`}
          disabled={updateProfile.isPending}
          onClick={() => setLocale(code)}
          className={`h-8 rounded-lg border px-3.5 text-[11px] font-extrabold transition-colors ${locale === code ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]' : 'border-[hsl(var(--border))] bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]'}`}
        >
          {code === 'fa' ? t('profile.locale_fa') : t('profile.locale_en')}
        </button>
      ))}
    </div>
  );
}

function PrivacyCard({ onFeedback }: { onFeedback: (kind: 'success' | 'error', message: string) => void }) {
  const t = useT();
  const [confirming, setConfirming] = useState(false);
  const [exporting, setExporting] = useState(false);
  const deleteAccount = useDeleteMyAccount();

  const doExport = async () => {
    setExporting(true);
    try {
      const dump = await exportMyData();
      const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `hokm-data-${dump.playerId}.json`;
      link.click();
      URL.revokeObjectURL(url);
      onFeedback('success', t('privacy.exported'));
    } catch (error) {
      onFeedback('error', errorText(error));
    } finally {
      setExporting(false);
    }
  };

  const doDelete = () =>
    deleteAccount.mutate(undefined, {
      // the account is gone server-side: drop the local token so the app
      // boots back into the anonymous login gate
      onSuccess: () => {
        localStorage.removeItem('hokm_session_token');
        window.location.assign('/');
      },
      onError: (error) => onFeedback('error', errorText(error)),
    });

  return (
    <Panel testid="section-privacy" variant="surface" className="reveal mb-7">
      <div className="mb-1 flex items-center gap-2.5 text-sm font-extrabold"><ShieldAlert size={17} className="text-[hsl(var(--accent))]" /><span>{t('privacy.title')}</span></div>
      <p className="mb-4 text-[11px] leading-6 text-[hsl(var(--muted-foreground))]">{t('privacy.hint')}</p>
      <div className="flex flex-wrap items-center gap-2.5">
        <GhostButton testid="button-export-data" disabled={exporting} onClick={doExport} className="text-[11px]"><Download size={14} />{exporting ? t('privacy.exporting') : t('privacy.export')}</GhostButton>
        {confirming ? (
          <>
            <button data-testid="button-delete-account" onClick={doDelete} disabled={deleteAccount.isPending} className="inline-flex items-center gap-1.5 rounded-xl bg-destructive px-3 py-2 text-[11px] font-extrabold text-white disabled:opacity-45"><Trash2 size={14} />{deleteAccount.isPending ? t('privacy.deleting') : t('privacy.delete_confirm')}</button>
            <button data-testid="button-delete-cancel" onClick={() => setConfirming(false)} className="rounded-xl border border-[hsl(var(--border))] px-3 py-2 text-[11px] font-bold">{t('privacy.cancel')}</button>
          </>
        ) : (
          <button data-testid="button-delete-start" onClick={() => setConfirming(true)} className="py-1 text-[11px] font-bold text-destructive underline decoration-dotted underline-offset-4">{t('privacy.delete')}</button>
        )}
      </div>
    </Panel>
  );
}

export function Profile() {
  const t = useT();
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string }>();
  const query = useGetMyProfile();
  const profile = query.data;
  const achievementsQuery = useListMyAchievements();
  const historyQuery = useListMyMatchHistory();
  const transactionsQuery = useListMyTransactions();
  const qc = useQueryClient();
  const achievements = achievementsQuery.data ?? [];
  const history = historyQuery.data?.matches ?? [];
  const summary = historyQuery.data?.summary;
  const transactions = (transactionsQuery.data ?? []).slice(0, 8);
  const progress = profile ? Math.min(100, (profile.xp / Math.max(profile.xp + profile.xpToNext, 1)) * 100) : 0;
  const copyPlayerId = async () => {
    if (!profile?.publicId) return;
    try { await navigator.clipboard.writeText(profile.publicId); setFeedback({ kind: 'success', message: t('player.id_copied') }); }
    catch { setFeedback({ kind: 'error', message: t('player.id_copy_failed') }); }
  };

  return <Shell onFeedback={(kind, message) => setFeedback({ kind, message })}>{query.isError && <ErrorBanner message={t('error.load')} onRetry={() => query.refetch()} />}{profile?.equippedBanner && <div data-testid="profile-banner" data-banner={profile.equippedBanner} className={`reveal mb-2 h-3 rounded-full bg-gradient-to-r ${profile.equippedBanner === 'banner-naqsh' ? 'from-sky-300 via-indigo-400 to-sky-300' : 'from-amber-200 via-orange-400 to-amber-200'}`} title={t('shop.banner_title')} />}<div className="reveal mb-7 flex flex-col gap-5 rounded-[26px] bg-[hsl(var(--sidebar))] p-6 text-[hsl(var(--sidebar-foreground))] sm:flex-row sm:items-center sm:p-8"><Avatar name={profile?.displayName ?? t('shell.guest_name')} size="lg" online /><div className="flex-1"><div className="mb-1 text-[10px] font-bold tracking-[.2em] text-[hsl(var(--primary))]">{t('profile.eyebrow')}</div><h1 data-testid="text-profile-name" className="font-display text-3xl">{profile?.displayName ?? t('shell.guest_name')}</h1><div className="mt-1 text-xs text-[hsl(var(--sidebar-foreground)/.6)]">{profile?.handle ?? '@arena_player'} · {profile?.levelTitle ?? t('profile.newcomer_title')}</div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-extrabold tracking-[.12em] text-[hsl(var(--primary))]">{t('player.id_label')}</span>
            <span data-testid="text-profile-id" dir="ltr" className="font-mono text-sm font-extrabold tracking-[.18em]">{profile?.publicId ?? '—'}</span>
            <button data-testid="button-copy-profile-id" onClick={copyPlayerId} disabled={!profile?.publicId} className="inline-flex items-center gap-1 rounded-lg border border-[hsl(var(--sidebar-border))] px-2 py-1 text-[10px] font-extrabold disabled:opacity-40"><Copy size={11} /> {t('player.id_copy')}</button>
          </div>{profile && <div data-testid="achievements-collection" className="mt-1 text-xs text-[hsl(var(--sidebar-foreground)/.6)]">{t('profile.achievements_count', { unlocked: formatNumber(profile.achievementsUnlocked ?? 0), total: formatNumber(profile.achievementsTotal ?? 0), percent: formatNumber(profile.achievementsPercent ?? 0) })}</div>}<div className="mt-5 max-w-md"><div className="mb-1.5 flex justify-between text-[10px] text-[hsl(var(--sidebar-foreground)/.6)]"><span>{t('profile.level_label', { n: formatNumber(profile?.level) })}</span><span>{t('profile.xp_label', { xp: formatNumber(profile?.xp), total: formatNumber((profile?.xp ?? 0) + (profile?.xpToNext ?? 0)) })}</span></div><div className="h-2 overflow-hidden rounded-full bg-[hsl(var(--sidebar-foreground)/.14)]"><div className="h-full rounded-full bg-[hsl(var(--primary))] transition-all" style={{ width: `${progress}%` }} /></div></div></div><div className="flex gap-2"><div className="rounded-2xl border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--sidebar-accent)/.8)] px-4 py-3 text-center"><Coins size={17} className="mx-auto mb-1 text-[hsl(var(--primary))]" /><div className="text-sm font-extrabold">{formatNumber(profile?.coins)}</div><div className="text-[9px] text-[hsl(var(--sidebar-foreground)/.55)]">{t('common.coins')}</div></div><div className="rounded-2xl border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--sidebar-accent)/.8)] px-4 py-3 text-center"><Gem size={17} className="mx-auto mb-1 text-[hsl(var(--accent))]" /><div className="text-sm font-extrabold">{formatNumber(profile?.gems)}</div><div className="text-[9px] text-[hsl(var(--sidebar-foreground)/.55)]">{t('profile.gems')}</div></div></div></div>
      <Panel testid="section-settings" variant="surface" className="reveal mb-7 flex flex-wrap items-center justify-between gap-4"><div className="flex items-center gap-2.5 text-sm font-extrabold"><Settings size={17} className="text-[hsl(var(--accent))]" /><span>{t('settings.language')}</span></div><LocaleToggle /></Panel>
      <Panel testid="section-accessibility" variant="surface" className="reveal mb-7 flex flex-col gap-4">
        <div className="flex items-center gap-2.5 text-sm font-extrabold"><Accessibility size={17} className="text-[hsl(var(--accent))]" /><span>{t('settings.accessibility')}</span></div>
        <AccessibilityToggleRow setting="colorblind" testid="switch-colorblind" label={t('settings.colorblind')} hint={t('settings.colorblind_hint')} />
        <AccessibilityToggleRow setting="leftHanded" testid="switch-left-handed" label={t('settings.left_handed')} hint={t('settings.left_handed_hint')} />
        <SoundToggleRow label={t('settings.sfx')} hint={t('settings.sfx_hint')} />
      </Panel>
      <PrivacyCard onFeedback={(kind, message) => setFeedback({ kind, message })} />
      <div className="mt-4">
        <h2 className="mb-2 font-display text-lg text-foreground">{t('profile.security_title')}</h2>
        <AccountLinkPanel mode="settings" />
      </div>
<div className="mb-7 grid grid-cols-2 gap-3 sm:grid-cols-4">{[{ id: 'rating', label: t('profile.stat_rating'), value: profile?.rating, icon: Trophy }, { id: 'wins', label: t('profile.stat_wins'), value: profile?.wins, icon: Swords }, { id: 'koots', label: t('profile.stat_koot'), value: profile?.koots, icon: Target }, { id: 'streak', label: t('profile.stat_streak'), value: profile?.streak, icon: Zap }].map(({ id, label, value, icon: Icon }) => <Panel key={id} variant="surface" padding="p-4"><Icon size={17} className="mb-4 text-[hsl(var(--accent))]" /><div data-testid={`profile-stat-${id}`} className="text-xl font-extrabold">{query.isLoading ? <Skeleton className="h-6 w-14" /> : formatNumber(value)}</div><div className="mt-1 text-[11px] text-[hsl(var(--muted-foreground))]">{label}</div></Panel>)}</div>
      <div className="grid gap-7 lg:grid-cols-[1fr_1.3fr]">
        <PartnerCard onFeedback={(kind, message) => setFeedback({ kind, message })} />
        <section>
          <SectionHeader eyebrow={t('profile.achievements_eyebrow')} title={t('profile.achievements_title')} />
          <div className="grid grid-cols-2 gap-3">
            {achievementsQuery.isError && <div className="col-span-2"><ErrorBanner message={t('error.load')} onRetry={() => achievementsQuery.refetch()} /></div>}
            {achievementsQuery.isLoading && [1, 2, 3, 4].map((n) => <Skeleton key={n} className="h-32 rounded-2xl" />)}
            {!achievementsQuery.isLoading && !achievementsQuery.isError && achievements.length === 0 && <div className="col-span-2"><EmptyBlock className="p-6 text-xs text-[hsl(var(--muted-foreground))]">{t('profile.achievements_empty')}</EmptyBlock></div>}
            {achievements.map((achievement) => (
              <div key={achievement.id} data-testid={`achievement-${achievement.id}`} className={`rounded-2xl border p-4 ${achievement.unlocked ? 'border-[hsl(var(--primary)/.4)] bg-[hsl(var(--primary)/.09)]' : 'border-[hsl(var(--border))] bg-[hsl(var(--card))] opacity-80'}`}>
                <div className="mb-3 flex items-center justify-between"><Medal size={20} className={achievement.unlocked ? 'text-[hsl(var(--primary))]' : 'text-[hsl(var(--muted-foreground))]'} />{achievement.unlocked && <span className="rounded-lg bg-[hsl(var(--primary))] px-2 py-0.5 text-[9px] font-extrabold text-[hsl(var(--primary-foreground))]">{t('profile.unlocked_badge')}</span>}</div>
                <div className="text-xs font-extrabold">{achievement.title}</div>
                <div className="mt-1 text-[10px] leading-5 text-[hsl(var(--muted-foreground))]">{achievement.description}</div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[hsl(var(--muted))]"><div className="h-full rounded-full bg-[hsl(var(--primary))]" style={{ width: `${Math.min(100, (achievement.progress / Math.max(achievement.target, 1)) * 100)}%` }} /></div>
                <div className="mt-1.5 flex justify-between text-[9px] text-[hsl(var(--muted-foreground))]"><span>{t('profile.progress_of', { current: formatNumber(achievement.progress), target: formatNumber(achievement.target) })}</span><span className="flex items-center gap-1"><Coins size={10} /> {formatNumber(achievement.rewardCoins)}</span></div>
              </div>
            ))}
          </div>
        </section>
        <section>
          <SectionHeader eyebrow={summary ? t('profile.history_eyebrow', { wins: formatNumber(summary.wins), losses: formatNumber(summary.losses) }) : undefined} title={t('profile.history_title')} action={<Link href="/rooms" data-testid="link-profile-play" className="inline-flex min-h-[24px] items-center text-xs font-bold text-[hsl(var(--accent))]">{t('profile.play_new')}</Link>} />
          <div className="space-y-2">
            {historyQuery.isError && <ErrorBanner message={t('error.load')} onRetry={() => historyQuery.refetch()} />}
            {historyQuery.isLoading && [1, 2, 3].map((n) => <Skeleton key={n} className="h-16 rounded-2xl" />)}
            {!historyQuery.isLoading && history.length === 0 && <EmptyBlock className="p-6 text-xs text-[hsl(var(--muted-foreground))]">{t('profile.history_empty')}</EmptyBlock>}
            {history.map((match) => <MatchHistory key={match.id} matchId={match.id} won={match.won} room={match.roomName} score={`${match.handsBlue} — ${match.handsRed}`} time={new Date(match.playedAt).toLocaleDateString('fa-IR')} />)}
          </div>
        </section>
      </div>
      
      <section className="mt-7">
        <SectionHeader eyebrow={t('profile.wallet_eyebrow')} title={t('profile.transactions_title')} action={<span className="text-xs font-bold text-[hsl(var(--muted-foreground))]">{t('profile.last_n_transactions', { n: formatNumber(transactions.length) })}</span>} />
        <div className="overflow-hidden rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))]">
          {transactionsQuery.isError && <div className="p-4"><ErrorBanner message={t('error.load')} onRetry={() => transactionsQuery.refetch()} /></div>}
          {transactionsQuery.isLoading && <div className="p-4"><Skeleton className="h-12 rounded-2xl" /></div>}
          {!transactionsQuery.isLoading && !transactionsQuery.isError && transactions.length === 0 && <div className="p-6"><EmptyBlock className="text-xs text-[hsl(var(--muted-foreground))]">{t('profile.transactions_empty')}</EmptyBlock></div>}
          {transactions.map((entry) => (
            <div key={entry.id} data-testid={`transaction-${entry.kind}`} className="flex items-center justify-between border-b border-[hsl(var(--border))] p-3.5 last:border-b-0">
              <div className="flex items-center gap-2.5 text-xs font-bold">{entry.kind === 'gems' ? <Gem size={14} className="text-[hsl(var(--accent))]" /> : <Coins size={14} className="text-[hsl(var(--primary))]" />}{entry.reason}</div>
              <div className="flex items-center gap-3">
                <span className={`text-xs font-extrabold ${entry.delta >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>{entry.delta >= 0 ? '+' : ''}{formatNumber(entry.delta)}</span>
                <span className="text-[10px] text-[hsl(var(--muted-foreground))]">{new Date(entry.createdAt).toLocaleDateString('fa-IR')}</span>
              </div>
            </div>
          ))}
        </div>
      </section>
      {feedback && <Feedback {...feedback} onClose={() => setFeedback(undefined)} />}
    </Shell>;
}

function Achievement({ icon: Icon, title, detail, active }: { icon: typeof Crown; title: string; detail: string; active: boolean }) {
  return <div data-testid={`achievement-${title}`} className={`rounded-2xl border p-4 ${active ? 'border-[hsl(var(--primary)/.4)] bg-[hsl(var(--primary)/.09)]' : 'border-[hsl(var(--border))] bg-[hsl(var(--card))] opacity-55'}`}><Icon size={21} className={active ? 'mb-5 text-[hsl(var(--primary))]' : 'mb-5 text-[hsl(var(--muted-foreground))]'} /><div className="text-xs font-extrabold">{title}</div><div className="mt-1 text-[10px] text-[hsl(var(--muted-foreground))]">{detail}</div></div>;
}

function MatchHistory({ won, room, score, time, matchId }: { won: boolean; room: string; score: string; time: string; matchId?: string }) {
  const t = useT();
  return <div data-testid={`match-history-${room}`} className="flex items-center gap-3 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3.5"><div className={`flex h-9 w-9 items-center justify-center rounded-xl ${won ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>{won ? <ArrowUpLeft size={16} /> : <ArrowLeft size={16} />}</div><div className="min-w-0 flex-1"><div className="truncate text-xs font-bold">{room}</div><div className="mt-1 text-[10px] text-[hsl(var(--muted-foreground))]">{time}</div></div><div className="text-left"><div className={`text-xs font-extrabold ${won ? 'text-emerald-700' : 'text-red-700'}`}>{won ? t('profile.result_win') : t('profile.result_loss')}</div><div className="mt-1 text-[10px] font-bold text-[hsl(var(--muted-foreground))]">{score}</div></div>{matchId && <Link href={`/replay/${matchId}`} data-testid={`button-replay-${room}`} className="flex items-center gap-1 rounded-lg border border-[hsl(var(--border))] px-2 py-1.5 text-[9px] font-bold text-[hsl(var(--accent))]"><Play size={11} /> {t('profile.watch_replay')}</Link>}</div>;
}

function SoundToggleRow({ label, hint }: { label: string; hint: string }) {
  const [on, setOn] = useState(sfx.enabled());
  return (
    <div className="flex items-center justify-between gap-3">
      <label className="flex-1"><div className="text-sm font-bold">{label}</div><div className="text-[10px] text-[hsl(var(--muted-foreground))]">{hint}</div></label>
      <button
        data-testid="switch-sfx"
        role="switch"
        aria-checked={on}
        onClick={() => { const next = sfx.toggle(); setOn(next); if (next) sfx.play('coin'); }}
        className={`relative h-6 w-11 rounded-full transition-colors ${on ? 'bg-[hsl(var(--primary))]' : 'bg-[hsl(var(--muted))]'}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-[hsl(var(--card))] shadow transition-all ${on ? 'left-0.5' : 'right-0.5'}`} />
      </button>
    </div>
  );
}

function AccessibilityToggleRow({ setting, label, hint, testid }: { setting: 'colorblind' | 'leftHanded'; label: string; hint: string; testid: string }) {
  const settings = useAccessibilitySettings();
  const update = useUpdateAccessibilitySettings();
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <div className="text-xs font-bold">{label}</div>
        <div className="mt-0.5 text-[10px] text-[hsl(var(--muted-foreground))]">{hint}</div>
      </div>
      <UiSwitch data-testid={testid} checked={settings[setting]} onCheckedChange={(checked) => update({ [setting]: !!checked })} />
    </div>
  );
}
