import { FestivalTournament } from '../festival-tournament';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { BarChart3, Coins, Handshake, Crown, Flag, Gem, Medal, Minus, Plus, RefreshCw, TrendingDown, Sparkles, Target, TrendingUp, Trophy } from 'lucide-react';
import { getGetMyProfileQueryKey, useGetMyProfile, useListRankings, useGetWeeklyTournament, useJoinWeeklyTournament, useListClans, useCreateClan, useJoinClan, useLeaveClan, useGetLadderRewards, getListClansQueryKey, getGetWeeklyTournamentQueryKey, useListPartnerRankings } from '@workspace/api-client-react';
import { useT } from '@/i18n';
import { Skeleton } from '../components/Skeleton';
import { Feedback } from '../components/Feedback';
import { Avatar } from '../components/Avatar';
import { Shell } from '../components/Shell';
import { errorText, formatNumber } from '../lib/format';
import { LADDER_PERIODS, LadderPeriodKey } from '../constants';


/** REAL trend chip — up/down/same/new deltas computed server-side. */
function TrendChip({ trend }: { trend: string }) {
  if (!trend) return null;
  if (trend === 'up') return <span className="flex items-center gap-0.5 rounded-md bg-emerald-100 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400"><TrendingUp size={10} /> صعود</span>;
  if (trend === 'down') return <span className="flex items-center gap-0.5 rounded-md bg-red-100 px-1.5 py-0.5 text-[9px] font-extrabold text-red-700 dark:bg-red-950 dark:text-red-400"><TrendingDown size={10} /> نزول</span>;
  if (trend === 'same') return <span className="flex items-center gap-0.5 rounded-md bg-[hsl(var(--muted))] px-1.5 py-0.5 text-[9px] font-extrabold text-[hsl(var(--muted-foreground))]"><Minus size={10} /> ثابت</span>;
  return <span className="flex items-center gap-0.5 rounded-md bg-[hsl(var(--accent)/.15)] px-1.5 py-0.5 text-[9px] font-extrabold text-[hsl(var(--accent))]"><Sparkles size={10} /> تازه‌وارد</span>;
}

export function RankingRow({ entry, highlight = false, period = 'all', dark = false }: { entry: any; highlight?: boolean; period?: LadderPeriodKey; dark?: boolean }) {
  const winsLabel = period === 'all' ? formatNumber(entry.wins) : formatNumber(entry.periodWins ?? entry.wins);
  const soft = dark ? 'text-[hsl(42_45%_93%/.6)]' : 'text-[hsl(var(--muted-foreground))]';
  return <div data-testid={`row-ranking-${entry.rank}`} className={`flex items-center gap-3 rounded-xl px-2 py-2.5 ${highlight ? (dark ? 'bg-[hsl(42_88%_62%/.14)]' : 'bg-[hsl(var(--primary)/.11)]') : ''}`}><div className={`w-5 text-center text-xs font-extrabold ${entry.rank <= 3 ? (dark ? 'text-[hsl(42_88%_62%)]' : 'text-[hsl(var(--primary))]') : soft}`}>{formatNumber(entry.rank)}</div><Avatar name={entry.player} size="sm" /><div className="min-w-0 flex-1"><div className="flex items-center gap-2"><div className="truncate text-xs font-bold">{entry.player}</div><TrendChip trend={entry.trend} /></div><div className={`truncate text-[10px] ${soft}`}>{entry.title}</div></div><div className="text-left"><div className="text-xs font-extrabold">{winsLabel} برد</div><div className={`text-[10px] ${soft}`}>{formatNumber(entry.rating)} امتیاز</div></div></div>;
}

/** Top-3 podium — the hero moment of the ladder (spec §2). */
function PodiumCards({ entries }: { entries: any[] }) {
  const podium = entries.filter((entry) => entry.rank <= 3);
  if (podium.length === 0) return null;
  const first = podium.find((entry) => entry.rank === 1);
  const second = podium.find((entry) => entry.rank === 2);
  const third = podium.find((entry) => entry.rank === 3);
  const Card = ({ entry, place }: { entry?: any; place: 1 | 2 | 3 }) => {
    if (!entry) return <div className="flex-1 rounded-3xl border border-dashed border-[hsl(var(--border))] p-5 text-center text-[10px] text-[hsl(var(--muted-foreground))]">این پله خالی است</div>;
    const ring = place === 1 ? 'border-[hsl(var(--primary)/.6)] bg-[hsl(var(--primary)/.08)]' : 'border-[hsl(var(--border))] bg-[hsl(var(--card))]';
    return <div className={`flex-1 rounded-3xl border p-5 text-center ${ring}`}><div className={`mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl ${place === 1 ? 'bg-[hsl(var(--primary)/.2)]' : 'bg-[hsl(var(--muted))]'}`}>{place === 1 ? <Crown size={26} className="text-[hsl(var(--primary))]" /> : <span className="text-lg font-black text-[hsl(var(--muted-foreground))]">{formatNumber(place)}</span>}</div><div className="flex items-center justify-center gap-2"><Avatar name={entry.player} size="md" /><TrendChip trend={entry.trend} /></div><div className="mt-2 truncate text-sm font-extrabold">{entry.player}</div><div className="text-[10px] text-[hsl(var(--muted-foreground))]">{entry.title}</div><div className="mt-3 flex items-center justify-center gap-3 text-xs font-extrabold"><span className="flex items-center gap-1"><Trophy size={12} className="text-[hsl(var(--accent))]" /> {formatNumber(entry.periodWins ?? entry.wins)} برد</span><span className="text-[hsl(var(--muted-foreground))]">·</span><span>{formatNumber(entry.rating)} امتیاز</span></div></div>;
  };
  return <div className="grid items-end gap-3 sm:grid-cols-3">{second ? <Card entry={second} place={2} /> : <div className="hidden sm:block" />}{first && <Card entry={first} place={1} />}{third ? <Card entry={third} place={3} /> : <div className="hidden sm:block" />}</div>;
}

/** Top-5 weekly/monthly reward tiers — server config, shown up-front (spec §3). */
function RewardStrip({ rewards }: { rewards?: { weekly: any[]; monthly: any[] } }) {
  if (!rewards || (rewards.weekly.length === 0 && rewards.monthly.length === 0)) return null;
  const Line = ({ label, tiers }: { label: string; tiers: any[] }) => tiers.length === 0 ? null : <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3.5"><span className="flex items-center gap-1.5 text-[10px] font-extrabold text-[hsl(var(--accent))]"><Trophy size={12} /> {label}</span>{tiers.map((tier) => <span key={tier.rank} className="flex items-center gap-1 rounded-lg bg-[hsl(var(--muted))] px-2 py-1 text-[10px] font-bold"><span className="text-[hsl(var(--primary))]">رتبه {formatNumber(tier.rank)}</span>{tier.coins > 0 && <span className="flex items-center gap-0.5"><Coins size={10} className="text-[hsl(var(--primary))]" />{formatNumber(tier.coins)}</span>}{tier.gems > 0 && <span className="flex items-center gap-0.5"><Gem size={10} className="text-[hsl(var(--accent))]" />{formatNumber(tier.gems)}</span>}</span>)}</div>;
  return <div className="grid gap-2 sm:grid-cols-2"><Line label="پاداش ۵ نفر برتر هفتگی" tiers={rewards.weekly} /><Line label="پاداش ۵ نفر برتر ماهانه" tiers={rewards.monthly} /></div>;
}

export function Rankings() {
  const t = useT();
  const [period, setPeriod] = useState<LadderPeriodKey>('all');
  const query = useListRankings({ period });
  const rewardsQuery = useGetLadderRewards();
  const profileQuery = useGetMyProfile();
  const partnersQuery = useListPartnerRankings();
  const tournamentQuery = useGetWeeklyTournament({ query: { queryKey: getGetWeeklyTournamentQueryKey(), refetchInterval: 60000 } });
  const joinTournament = useJoinWeeklyTournament();
  const clansQuery = useListClans();
  const createClan = useCreateClan();
  const joinClan = useJoinClan();
  const leaveClan = useLeaveClan();
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string }>();
  const [clanName, setClanName] = useState('');
  const qc = useQueryClient();
  const entries = query.data ?? [];
  const tournament = tournamentQuery.data;
  const clans = clansQuery.data ?? [];
  const myEntry = entries.find((entry: any) => entry.playerId && entry.playerId === profileQuery.data?.id);
  const periodLabel = LADDER_PERIODS.find((item) => item.key === period)?.label ?? '';
  const doJoinTournament = () => joinTournament.mutate(undefined, {
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: getGetWeeklyTournamentQueryKey() });
      qc.invalidateQueries({ queryKey: getGetMyProfileQueryKey() });
      setFeedback({ kind: 'success', message: 'ثبت‌نام انجام شد. بازی کن و با هر برد امتیاز جمع کن!' });
    },
    onError: (error) => setFeedback({ kind: 'error', message: errorText(error) }),
  });
  const doCreateClan = () => {
    if (!clanName.trim()) return;
    createClan.mutate({ data: { name: clanName.trim() } }, {
      onSuccess: (clan) => {
        setClanName('');
        qc.invalidateQueries({ queryKey: getListClansQueryKey() });
        setFeedback({ kind: 'success', message: `کلن «${clan.name}» ساخته شد؛ تو رهبری آن هستی.` });
      },
      onError: (error) => setFeedback({ kind: 'error', message: errorText(error) }),
    });
  };
  const doJoinClan = (clanId: string) => joinClan.mutate({ clanId }, {
    onSuccess: () => { qc.invalidateQueries({ queryKey: getListClansQueryKey() }); setFeedback({ kind: 'success', message: 'به کلن پیوستی.' }); },
    onError: (error) => setFeedback({ kind: 'error', message: errorText(error) }),
  });
  const doLeaveClan = (clanId: string) => leaveClan.mutate({ clanId }, {
    onSuccess: () => { qc.invalidateQueries({ queryKey: getListClansQueryKey() }); setFeedback({ kind: 'success', message: 'از کلن خارج شدی.' }); },
    onError: (error) => setFeedback({ kind: 'error', message: errorText(error) }),
  });
  return <Shell><div className="reveal mb-8 flex flex-col justify-between gap-5 lg:flex-row lg:items-end"><div><div className="mb-2 text-[10px] font-extrabold tracking-[.2em] text-[hsl(var(--accent))]">داده‌های واقعی · به‌روزرسانی لحظه‌ای</div><h1 className="font-display text-4xl">نردبان نام‌آوران</h1><p className="mt-2 text-sm text-[hsl(var(--muted-foreground))]">هر بردِ واقعی، یک پله. پاداش ۵ نفر برتر هر هفته و هر ماه.</p></div><div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-1.5">{LADDER_PERIODS.map((item) => <button key={item.key} data-testid={`button-ladder-${item.key}`} onClick={() => setPeriod(item.key)} className={`rounded-xl px-3 py-2 text-xs font-extrabold transition-colors ${period === item.key ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]' : 'text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))]'}`}>{item.label}</button>)}</div></div>
      <div className="grid gap-7 lg:grid-cols-[1.25fr_1fr]"><section className="rounded-3xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5 sm:p-7"><div className="mb-6 flex items-center justify-between"><div><div className="text-[10px] font-bold tracking-[.18em] text-[hsl(var(--accent))]">دوره {periodLabel}</div><h2 className="mt-1 font-display text-2xl">برترین‌ها</h2></div><button data-testid="button-refresh-rankings" onClick={() => query.refetch()} className="rounded-xl border border-[hsl(var(--border))] p-2 text-[hsl(var(--muted-foreground))]"><RefreshCw size={16} /></button></div>{query.isLoading ? [1, 2, 3, 4, 5].map((n) => <Skeleton key={n} className="mb-2 h-14" />) : <>{entries.length === 0 && <div className="rounded-xl border border-dashed border-[hsl(var(--border))] p-6 text-center text-xs text-[hsl(var(--muted-foreground))]">هنوز بازی ثبت‌شده‌ای در این دوره نیست؛ اولین برد را تو ثبت کن.</div>}<PodiumCards entries={entries} />{entries.filter((entry: any) => entry.rank > 3).length > 0 && <div className="mt-4 space-y-1">{entries.filter((entry: any) => entry.rank > 3).map((entry: any) => <RankingRow key={`${entry.rank}-${entry.player}`} entry={entry} period={period} highlight={entry.playerId === profileQuery.data?.id} />)}</div>}</>}</section><section className="rounded-3xl bg-[hsl(var(--sidebar))] p-6 text-[hsl(var(--sidebar-foreground))]"><div className="mb-8 flex h-12 w-12 items-center justify-center rounded-2xl bg-[hsl(var(--primary)/.16)] text-[hsl(var(--primary))]"><Trophy size={24} /></div><h2 className="font-display text-3xl">جای تو اینجاست</h2><p className="mt-3 text-sm leading-7 text-[hsl(var(--sidebar-foreground)/.65)]">این نردبان از بازی‌های واقعی ساخته می‌شود؛ هر برد تازه پله‌ات را بالا می‌برد.</p><div className="mt-9 grid grid-cols-2 gap-3"><div className="rounded-2xl border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--sidebar-accent))] p-4"><BarChart3 size={16} className="mb-3 text-[hsl(var(--primary))]" /><div className="text-lg font-extrabold">{myEntry ? `رتبه ${formatNumber(myEntry.rank)}` : '—'}</div><div className="mt-1 text-[10px] text-[hsl(var(--sidebar-foreground)/.55)]">جایگاه تو در {periodLabel}</div></div><div className="rounded-2xl border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--sidebar-accent))] p-4"><Target size={16} className="mb-3 text-[hsl(var(--accent))]" /><div className="text-lg font-extrabold">{formatNumber(period === 'all' ? (myEntry?.wins ?? 0) : (myEntry?.periodWins ?? 0))} برد</div><div className="mt-1 text-[10px] text-[hsl(var(--sidebar-foreground)/.55)]">بردِ تو در این دوره</div></div></div><div className="mt-7"><div className="mb-3 text-[10px] font-bold tracking-[.18em] text-[hsl(var(--sidebar-foreground)/.55)]">پاداش‌های دوره</div><RewardStrip rewards={rewardsQuery.data} /></div></section></div>
      <div className="mt-7 grid gap-7 lg:grid-cols-2">
        <FestivalTournament tournament={tournament} loading={tournamentQuery.isLoading} error={tournamentQuery.isError} retry={() => tournamentQuery.refetch()} pending={joinTournament.isPending} onJoin={doJoinTournament} />
        <section data-testid="section-partner-rankings" className="rounded-3xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5 sm:p-7">
          <div className="mb-5">
            <div className="mb-1 flex items-center gap-2 text-[10px] font-bold tracking-[.18em] text-[hsl(var(--accent))]"><Handshake size={13} /> {t('rankings.partner_title')}</div>
            <h2 className="font-display text-2xl">{t('rankings.partner_title')}</h2>
          </div>
          <div className="space-y-1.5">
            {(partnersQuery.data ?? []).map((pair, index) => (
              <div key={`${pair.playerA}-${pair.playerB}`} data-testid={`partner-ranking-${index}`} className="flex items-center justify-between rounded-xl bg-[hsl(var(--muted))] px-3 py-2 text-xs font-bold">
                <span className="flex items-center gap-2">{index < 3 ? <Medal size={13} className="text-[hsl(var(--accent))]" /> : <span className="w-4 text-center text-[hsl(var(--muted-foreground))]">{formatNumber(index + 1)}</span>}{pair.playerA} <Handshake size={11} className="text-[hsl(var(--primary))]" /> {pair.playerB}</span>
                <span className="flex items-center gap-3"><span>{formatNumber(pair.rating)} {t('rankings.partner_rating')}</span><span data-testid={`partner-win-rate-${index}`}>{formatNumber(Math.round(pair.winRate * 100))}٪ {t('rankings.partner_win_rate')}</span></span>
              </div>
            ))}
            {(partnersQuery.data ?? []).length === 0 && !partnersQuery.isLoading && <div className="rounded-xl border border-dashed border-[hsl(var(--border))] p-5 text-center text-xs text-[hsl(var(--muted-foreground))]">{t('rankings.partner_empty')}</div>}
            {partnersQuery.isLoading && <Skeleton className="h-12" />}
          </div>
        </section>
        <section className="rounded-3xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5 sm:p-7">
          <div className="mb-5">
            <div className="mb-1 flex items-center gap-2 text-[10px] font-bold tracking-[.18em] text-[hsl(var(--accent))]"><Flag size={13} /> کلن‌ها</div>
            <h2 className="font-display text-2xl">گروه‌های میدان</h2>
            <p className="mt-2 text-xs text-[hsl(var(--muted-foreground))]">با هر برد، امتیاز کلنت بالا می‌رود. هر بازیکن یک کلن.</p>
          </div>
          <div className="mb-4 flex gap-2">
            <input data-testid="input-clan-name" value={clanName} onChange={(event) => setClanName(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && doCreateClan()} placeholder="نام کلن تازه..." className="h-11 flex-1 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-3 text-sm outline-none focus:ring-2 focus:ring-[hsl(var(--primary))]" />
            <button data-testid="button-create-clan" onClick={doCreateClan} disabled={createClan.isPending || !clanName.trim()} className="flex items-center gap-2 rounded-xl bg-[hsl(var(--primary))] px-4 text-xs font-extrabold text-[hsl(var(--primary-foreground))] disabled:opacity-50"><Plus size={15} /> بساز</button>
          </div>
          <div className="max-h-80 space-y-2 overflow-y-auto">
            {clansQuery.isLoading && <Skeleton className="h-12" />}
            {clans.map((clan) => (
              <div key={clan.id} data-testid={`clan-${clan.id}`} className="flex items-center justify-between rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3.5">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[hsl(var(--primary)/.12)] text-base">{clan.badge}</div>
                  <div><div className="text-xs font-extrabold">{clan.name}</div><div className="mt-0.5 text-[10px] text-[hsl(var(--muted-foreground))]">{formatNumber(clan.members)} عضو · {formatNumber(clan.points)} امتیاز</div></div>
                </div>
                {clan.mine ? (
                  <button onClick={() => doLeaveClan(clan.id)} className="rounded-lg border border-[hsl(var(--border))] px-3 py-1.5 text-[10px] font-bold text-[hsl(var(--muted-foreground))]">خروج</button>
                ) : (
                  <button data-testid={`button-join-clan-${clan.id}`} onClick={() => doJoinClan(clan.id)} disabled={joinClan.isPending} className="rounded-lg bg-[hsl(var(--primary))] px-3 py-1.5 text-[10px] font-extrabold text-[hsl(var(--primary-foreground))] disabled:opacity-50">پیوستن</button>
                )}
              </div>
            ))}
            {!clansQuery.isLoading && clans.length === 0 && <div className="rounded-xl border border-dashed border-[hsl(var(--border))] p-5 text-center text-xs text-[hsl(var(--muted-foreground))]">هنوز کلنی نیست؛ اولین کلن میدان را تو بساز.</div>}
          </div>
        </section>
      </div>
      {feedback && <Feedback {...feedback} onClose={() => setFeedback(undefined)} />}
    </Shell>;
}
