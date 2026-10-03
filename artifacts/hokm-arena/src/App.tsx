import { FestivalTournament } from './festival-tournament';
import { useState } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { Route, Switch, useLocation, Router as WouterRouter } from 'wouter';
import { BarChart3, CalendarDays, Coins, Handshake, Crown, Flag, Gem, Medal, MessageCircle, Minus, Plus, RefreshCw, ShieldCheck, TrendingDown, Sparkles, Star, Target, TrendingUp, Trophy } from 'lucide-react';
import { getGetMyProfileQueryKey, getGetShopCatalogQueryKey, useGetMyProfile, useGetShopCatalog, useListRankings, useGetMyInventory, useEquipItem, getGetMyInventoryQueryKey, usePurchaseShopItem, useGetWeeklyTournament, useJoinWeeklyTournament, useListClans, useCreateClan, useJoinClan, useLeaveClan, usePurchaseWithStars, useGetLadderRewards, useCreatePurchaseRequest, useListMyPurchaseRequests, useCancelMyPurchaseRequest, useListAllPurchaseRequests, useTransitionPurchaseRequest, getListMyPurchaseRequestsQueryKey, getListAllPurchaseRequestsQueryKey, getListClansQueryKey, getGetWeeklyTournamentQueryKey, useListPartnerRankings, setBaseUrl, setAuthTokenGetter } from '@workspace/api-client-react';
import { AuthProvider, readStoredToken, useAuth } from '@/auth';
import { WelcomeFlow } from '@/welcome';
import { LocaleProvider, useT } from '@/i18n';
import { AccessibilitySettingsProvider } from '@/settings';
import { ErrorBoundary } from '@/components/error-boundary';
import NotFound from '@/pages/not-found';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ErrorBanner } from './components/ErrorBanner';
import { Skeleton } from './components/Skeleton';
import { Feedback } from './components/Feedback';
import { Avatar } from './components/Avatar';
import { Shell } from './components/Shell';
import { errorText, formatNumber } from './lib/format';
import { apiBaseUrl, LADDER_PERIODS, LadderPeriodKey, EQUIP_SLOT_BY_CATEGORY, EQUIPPABLE_CATEGORIES, SHOP_SECTION_TABS, REQUEST_STATE_LABELS } from './constants';
import './index.css';
import { Home } from './screens/Home';
import { PlayPage } from './screens/PlayPage';
import { Rooms, DeepLinkHandler } from './screens/Rooms';
import { Table } from './screens/Table';
import { Replay } from './screens/Replay';
import { Profile } from './screens/Profile';
import { PassPage } from './screens/PassPage';
import { Social } from './screens/Social';


const queryClient = new QueryClient();
setBaseUrl(apiBaseUrl || null);
setAuthTokenGetter(() => readStoredToken());


// ===== Ladder (2026-09-21) — real period boards, real trend chips ============

/** REAL trend chip — up/down/same/new deltas computed server-side. */
function TrendChip({ trend }: { trend: string }) {
  if (!trend) return null;
  if (trend === 'up') return <span className="flex items-center gap-0.5 rounded-md bg-emerald-100 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400"><TrendingUp size={10} /> صعود</span>;
  if (trend === 'down') return <span className="flex items-center gap-0.5 rounded-md bg-red-100 px-1.5 py-0.5 text-[9px] font-extrabold text-red-700 dark:bg-red-950 dark:text-red-400"><TrendingDown size={10} /> نزول</span>;
  if (trend === 'same') return <span className="flex items-center gap-0.5 rounded-md bg-[hsl(var(--muted))] px-1.5 py-0.5 text-[9px] font-extrabold text-[hsl(var(--muted-foreground))]"><Minus size={10} /> ثابت</span>;
  return <span className="flex items-center gap-0.5 rounded-md bg-[hsl(var(--accent)/.15)] px-1.5 py-0.5 text-[9px] font-extrabold text-[hsl(var(--accent))]"><Sparkles size={10} /> تازه‌وارد</span>;
}

function RankingRow({ entry, highlight = false, period = 'all', dark = false }: { entry: any; highlight?: boolean; period?: LadderPeriodKey; dark?: boolean }) {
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

function Rankings() {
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

// ===== Store expansion (2026-09-21) — sections, artwork, payment sheet ======

function RequestStateChip({ status }: { status: string }) {
  const state = REQUEST_STATE_LABELS[status] ?? { label: status, cls: 'bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]' };
  return <span className={`rounded-lg px-2 py-0.5 text-[9px] font-extrabold ${state.cls}`}>{state.label}</span>;
}

/** Payment sheet (spec §5-§12): Stars direct, TON, or contact-admin. */
function PaymentSheet({ item, onClose, onStars, onRequest, pending }: { item: any; onClose: () => void; onStars: () => void; onRequest: (currency: 'TON' | 'MANUAL') => void; pending: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[hsl(var(--sidebar)/.55)] p-5 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-sm rounded-3xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-6 shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <div className="mb-1 text-[10px] font-bold tracking-[.18em] text-[hsl(var(--accent))]">پرداخت</div>
        <h2 className="font-display text-2xl">{item.name}</h2>
        {item.image && <img src={item.image} alt={item.name} className="mt-3 h-52 w-full rounded-xl object-contain" />}
        <p className="mt-2 text-xs leading-6 text-[hsl(var(--muted-foreground))]">{item.description}</p>
        {item.starsPrice ? (
          <button data-testid={`sheet-stars-${item.id}`} disabled={pending} onClick={onStars} className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 px-4 py-3 text-sm font-extrabold text-amber-950 disabled:opacity-50"><Star size={16} className="fill-amber-900" /> پرداخت با ستاره تلگرام · {formatNumber(item.starsPrice)} ستاره</button>
        ) : null}
        <button data-testid={`sheet-ton-${item.id}`} disabled={pending} onClick={() => onRequest('TON')} className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-2xl border border-[hsl(var(--border))] px-4 py-3 text-sm font-bold disabled:opacity-50"><Gem size={15} className="text-[hsl(var(--accent))]" /> پرداخت با TON (توکن تلگرام)</button>
        <button data-testid={`sheet-manual-${item.id}`} disabled={pending} onClick={() => onRequest('MANUAL')} className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-2xl border border-[hsl(var(--border))] px-4 py-3 text-sm font-bold disabled:opacity-50"><MessageCircle size={15} className="text-[hsl(var(--accent))]" /> تماس با مدیریت برای پرداخت</button>
        <p className="mt-4 text-[10px] leading-5 text-[hsl(var(--muted-foreground))]">با انتخاب TON یا تماس با مدیریت، یک درخواست رسمی با کد پیگیری ساخته می‌شود و مدیریت در تلگرام پیگیری می‌کند. کالید فقط بعد از تأیید پرداخت تحویل داده می‌شود.</p>
        <button onClick={onClose} className="mt-4 w-full rounded-xl border border-[hsl(var(--border))] px-4 py-2.5 text-xs font-bold text-[hsl(var(--muted-foreground))]">بستن</button>
      </div>
    </div>
  );
}

function Shop() {
  const t = useT();
  const catalogQuery = useGetShopCatalog();
  const profileQuery = useGetMyProfile();
  const purchase = usePurchaseShopItem();
  const starsPurchase = usePurchaseWithStars();
  const createRequest = useCreatePurchaseRequest();
  const myRequestsQuery = useListMyPurchaseRequests();
  const cancelRequest = useCancelMyPurchaseRequest();
  const allRequestsQuery = useListAllPurchaseRequests();
  const transitionRequest = useTransitionPurchaseRequest();
  // Manual grants can complete while the shop is already open. Refresh the
  // same inventory the equip endpoint checks, rather than trusting cached catalog flags.
  const inventoryQuery = useGetMyInventory({ query: { queryKey: getGetMyInventoryQueryKey(), refetchOnMount: 'always', refetchOnWindowFocus: 'always', refetchInterval: 5000 } as any });
  const equip = useEquipItem();
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string }>();
  const [section, setSection] = useState<string>('all');
  const [sheet, setSheet] = useState<any | null>(null);
  const catalog = (catalogQuery.data ?? []).map((item: any) => ({
    ...item,
    owned: (!item.kind || item.kind === 'cosmetic')
      ? inventoryQuery.data?.items?.find((ownedItem: any) => ownedItem.id === item.id)?.owned ?? item.owned
      : item.owned,
  }));
  const myRequests = myRequestsQuery.data ?? [];
  const isAdmin = !!(profileQuery.data as any)?.isAdmin;
  const adminRequests = allRequestsQuery.data ?? [];
  const visibleCatalog = section === 'all' ? catalog : catalog.filter((item: any) => item.section === section);
  const featured = catalog.filter((item: any) => item.featured);
  const buyWithStars = (item: any) => starsPurchase.mutate(
    { data: { itemId: item.id } },
    {
      onSuccess: (result) => {
        if (result.invoiceLink) window.open(result.invoiceLink, '_blank');
        setFeedback({ kind: 'success', message: t('shop.star_invoice') });
      },
      onError: (error) => setFeedback({ kind: 'error', message: errorText(error) }),
    },
  );
  const isEquipped = (item: any) => {
    const slot = EQUIP_SLOT_BY_CATEGORY[item.category];
    return !!slot && (inventoryQuery.data?.equipped as any)?.[slot] === item.id;
  };
  const equipItem = (item: any) => {
    equip.mutate(
      { data: { itemId: item.id } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getGetMyInventoryQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetMyProfileQueryKey() });
          setFeedback({ kind: 'success', message: t('shop.equipped', { item: item.name }) });
        },
        onError: (error) => setFeedback({ kind: 'error', message: errorText(error) }),
      },
    );
  };
  const buy = (item: any) => {
    if (item.owned) {
      setFeedback({ kind: 'success', message: t('shop.owned_msg') });
      return;
    }
    purchase.mutate(
      { itemId: item.id, data: { currency: item.currency as 'coins' | 'gems' } },
      {
        onSuccess: (result) => {
          queryClient.invalidateQueries({ queryKey: getGetShopCatalogQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetMyInventoryQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetMyProfileQueryKey() });
          setFeedback({ kind: 'success', message: result.message });
        },
        onError: (error) => setFeedback({ kind: 'error', message: errorText(error) }),
      },
    );
  };
  const requestPurchase = (item: any, currency: 'TON' | 'MANUAL') => {
    createRequest.mutate(
      { data: { productKey: item.id, currency } },
      {
        onSuccess: (request) => {
          setSheet(null);
          queryClient.invalidateQueries({ queryKey: getListMyPurchaseRequestsQueryKey() });
          setFeedback({ kind: 'success', message: `درخواست #${request.requestCode} ساخته شد. مدیریت در تلگرام پیگیری می‌کند و وضعیت را همین‌جا می‌بینی.` });
        },
        onError: (error) => setFeedback({ kind: 'error', message: errorText(error) }),
      },
    );
  };
  const cancelMyRequest = (requestCode: string) => {
    cancelRequest.mutate(
      { requestCode },
      {
        onSuccess: (result) => {
          queryClient.invalidateQueries({ queryKey: getListMyPurchaseRequestsQueryKey() });
          setFeedback({ kind: 'success', message: result.message });
        },
        onError: (error) => setFeedback({ kind: 'error', message: errorText(error) }),
      },
    );
  };
  const transition = (requestCode: string, status: string) => {
    transitionRequest.mutate(
      { requestCode, data: { status } },
      {
        onSuccess: (result) => {
          queryClient.invalidateQueries({ queryKey: getListAllPurchaseRequestsQueryKey() });
          queryClient.invalidateQueries({ queryKey: getListMyPurchaseRequestsQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetShopCatalogQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetMyInventoryQueryKey() });
          setFeedback({ kind: 'success', message: result.message });
        },
        onError: (error) => setFeedback({ kind: 'error', message: errorText(error) }),
      },
    );
  };
  return (
    <Shell>
      <div className="reveal mb-8 flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
        <div><div className="mb-2 text-[10px] font-extrabold tracking-[.2em] text-[hsl(var(--accent))]">{t('shop.eyebrow')}</div><h1 className="font-display text-4xl">{t('shop.hero_title')}</h1><p className="mt-2 max-w-xl text-sm leading-7 text-[hsl(var(--muted-foreground))]">{t('shop.hero_desc')}</p></div>
        <div className="flex items-center gap-2 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-4 py-3 text-xs font-bold"><Coins size={16} className="text-[hsl(var(--primary))]" /> {formatNumber(profileQuery.data?.coins)} <span className="mx-1 text-[hsl(var(--border))]">·</span><Gem size={16} className="text-[hsl(var(--accent))]" /> {formatNumber(profileQuery.data?.gems)}</div>
      </div>
      <section className="reveal-2 mb-7 rounded-[26px] bg-[hsl(var(--sidebar))] p-6 text-[hsl(var(--sidebar-foreground))] sm:p-8"><div className="pattern-girih absolute opacity-10" /><div className="relative flex flex-col justify-between gap-5 sm:flex-row sm:items-end"><div><div className="mb-2 flex items-center gap-2 text-xs font-bold text-[hsl(var(--primary))]"><Sparkles size={15} />{t('home.today_picks')}</div><h2 className="font-display text-3xl">{featured.length > 0 ? featured[0].name : t('home.hero_headline')}</h2><p className="mt-2 max-w-md text-sm leading-7 text-[hsl(var(--sidebar-foreground)/.6)]">{featured.length > 0 ? featured[0].description : t('shop.limited_desc')}</p></div><div className="flex items-center gap-2 text-xs text-[hsl(var(--sidebar-foreground)/.55)]"><CalendarDays size={15} />{t('home.event_refresh')}</div></div></section>
      <div className="mb-6 flex flex-wrap gap-1.5 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-1.5">{SHOP_SECTION_TABS.map((tab) => <button key={tab.key} data-testid={`tab-shop-${tab.key}`} onClick={() => setSection(tab.key)} className={`rounded-xl px-3.5 py-2 text-xs font-extrabold transition-colors ${section === tab.key ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]' : 'text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))]'}`}>{tab.label}</button>)}</div>
      {catalogQuery.isError ? <ErrorBanner message="اتصال برقرار نشد؛ فروشگاه را دوباره بخوان." onRetry={() => catalogQuery.refetch()} /> : catalogQuery.isLoading ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[1, 2, 3, 4, 5, 6].map((n) => <Skeleton key={n} className="h-64" />)}</div> : (
        <>
          {section === 'all' && visibleCatalog.some((item: any) => item.kind && item.kind !== 'cosmetic') && <div className="mb-6"><div className="mb-2 text-[10px] font-extrabold tracking-[.18em] text-[hsl(var(--accent))]">بسته‌های ویژه و ارز میدان</div><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{visibleCatalog.filter((item: any) => item.kind && item.kind !== 'cosmetic').map((item: any) => <ProductCard key={item.id} item={item} onOpenSheet={() => setSheet(item)} />)}</div></div>}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{visibleCatalog.filter((item: any) => !(section === 'all' && item.kind && item.kind !== 'cosmetic')).map((item: any) => <ProductCard key={item.id} item={item} isEquipped={isEquipped(item)} onEquip={() => equipItem(item)} onBuy={() => buy(item)} onBuyStars={() => buyWithStars(item)} onOpenSheet={() => setSheet(item)} purchasePending={purchase.isPending} starsPending={starsPurchase.isPending} />)}</div>
        </>
      )}
      <section className="reveal-2 mt-9 rounded-3xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5 sm:p-7">
        <div className="mb-4"><div className="mb-1 flex items-center gap-2 text-[10px] font-bold tracking-[.18em] text-[hsl(var(--accent))]"><MessageCircle size={13} /> درخواست‌های خرید من</div><h2 className="font-display text-2xl">پیگیری خریدها</h2><p className="mt-2 text-xs text-[hsl(var(--muted-foreground))]">پرداخت‌های TON و مدیریت-محور این‌جا دنبال می‌شوند؛ وضعیت هر درخواست واقعی است.</p></div>
        {myRequestsQuery.isLoading && <Skeleton className="h-16" />}
        {myRequests.length === 0 && !myRequestsQuery.isLoading && <div className="rounded-xl border border-dashed border-[hsl(var(--border))] p-5 text-center text-xs text-[hsl(var(--muted-foreground))]">هنوز درخواست خریدی نداری. برای پرداخت با TON یا کمک مدیریت، از دکمه‌ی «گزینه‌های پرداخت» روی هر محصول شروع کن.</div>}
        <div className="space-y-2">{myRequests.map((request: any) => <div key={request.id} data-testid={`request-${request.requestCode}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3.5"><div className="min-w-0"><div className="flex items-center gap-2"><span className="rounded-lg bg-[hsl(var(--muted))] px-2 py-0.5 text-[10px] font-black">#{request.requestCode}</span><RequestStateChip status={request.status} /></div><div className="mt-1.5 truncate text-xs font-bold">{request.productName}</div><div className="mt-0.5 text-[10px] text-[hsl(var(--muted-foreground))]">{request.currency} · {formatNumber(request.price)} · {new Date(request.createdAt).toLocaleDateString('fa-IR')}</div></div>{['pending', 'contacted'].includes(request.status) && <button data-testid={`button-cancel-request-${request.requestCode}`} disabled={cancelRequest.isPending} onClick={() => cancelMyRequest(request.requestCode)} className="rounded-xl border border-[hsl(var(--border))] px-3 py-2 text-[10px] font-bold text-[hsl(var(--muted-foreground))] disabled:opacity-50">لغو</button>}</div>)}</div>
      </section>
      {isAdmin && <section className="reveal-2 mt-7 rounded-3xl border border-[hsl(var(--accent)/.4)] bg-[hsl(var(--card))] p-5 sm:p-7">
        <div className="mb-4"><div className="mb-1 flex items-center gap-2 text-[10px] font-bold tracking-[.18em] text-[hsl(var(--accent))]"><ShieldCheck size={13} /> پنل مدیریت خریدها</div><h2 className="font-display text-2xl">درخواست‌های همه‌ی بازیکنان</h2><p className="mt-2 text-xs text-[hsl(var(--muted-foreground))]">وضعیت‌ها همان ماشین حالت تلگرام‌بات هستند؛ «تحویل شد» کالا را به بازیکن می‌دهد.</p></div>
        <div className="space-y-2">{adminRequests.length === 0 && <div className="rounded-xl border border-dashed border-[hsl(var(--border))] p-5 text-center text-xs text-[hsl(var(--muted-foreground))]">درخواستی نیست.</div>}{adminRequests.map((request: any) => <div key={request.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[hsl(var(--border))] p-3.5"><div className="min-w-0"><div className="flex items-center gap-2"><span className="rounded-lg bg-[hsl(var(--muted))] px-2 py-0.5 text-[10px] font-black">#{request.requestCode}</span><RequestStateChip status={request.status} /></div><div className="mt-1.5 truncate text-xs font-bold">{request.productName} · {request.displayName}</div><div className="mt-0.5 text-[10px] text-[hsl(var(--muted-foreground))]">{request.currency} · {formatNumber(request.price)} · {request.username ? `@${request.username}` : '—'}</div></div>{['pending', 'contacted', 'approved'].includes(request.status) && <div className="flex flex-wrap gap-1.5">{[['contacted', 'پیگیری'], ['approved', 'تأیید'], ['completed', 'تحویل'], ['rejected', 'رد'], ['cancelled', 'لغو']] .filter(([next]) => next !== request.status).map(([next, label]) => <button key={next} data-testid={`button-admin-${next}-${request.requestCode}`} disabled={transitionRequest.isPending} onClick={() => transition(request.requestCode, next)} className={`rounded-lg px-2.5 py-1.5 text-[10px] font-extrabold ${next === 'completed' ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]' : 'border border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))]'} disabled:opacity-50`}>{label}</button>)}</div>}</div>)}</div>
      </section>}
      {sheet && <PaymentSheet item={sheet} pending={createRequest.isPending || starsPurchase.isPending} onClose={() => setSheet(null)} onStars={() => { buyWithStars(sheet); setSheet(null); }} onRequest={(currency) => requestPurchase(sheet, currency)} />}
      {feedback && <Feedback {...feedback} onClose={() => setFeedback(undefined)} />}
    </Shell>
  );
}

function ProductCard({ item, isEquipped, onEquip, onBuy, onBuyStars, onOpenSheet, purchasePending, starsPending }: { item: any; isEquipped?: boolean; onEquip?: () => void; onBuy?: () => void; onBuyStars?: () => void; onOpenSheet: () => void; purchasePending?: boolean; starsPending?: boolean }) {
  const t = useT();
  const isCosmetic = !item.kind || item.kind === 'cosmetic';
  return <article data-item-id={item.id} className="group overflow-hidden rounded-3xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] shadow-sm transition-transform hover:-translate-y-1">
    <div className={`relative flex h-36 items-center justify-center ${item.category === 'میز' ? 'table-felt' : 'shop-art-stage'}`}>
      {item.image ? <img src={item.image} alt={item.name} className="h-full w-full object-contain" loading="lazy" /> : <span className="px-4 text-center text-xs text-[hsl(var(--muted-foreground))]">{t('shop.asset_unavailable')}</span>}
      <div className="absolute right-3 top-3 rounded-lg bg-[hsl(var(--card)/.88)] px-2 py-1 text-[9px] font-bold text-[hsl(var(--accent))]">{item.rarity}</div>
      {item.featured && <div className="absolute left-3 top-3 rounded-lg bg-[hsl(var(--primary))] px-2 py-1 text-[9px] font-extrabold text-[hsl(var(--primary-foreground))]">{t('home.today_picks')}</div>}
      {item.kind === 'bundle' && item.originalStarsPrice ? <div className="absolute bottom-3 left-3 rounded-lg bg-emerald-600 px-2 py-1 text-[9px] font-extrabold text-white">٪{formatNumber(Math.round((1 - item.starsPrice / item.originalStarsPrice) * 100))} تخفیف</div> : null}
    </div>
    <div className="p-4">
      <div className="text-[10px] font-bold text-[hsl(var(--muted-foreground))]">{item.category}</div>
      <h2 className="mt-1 text-sm font-extrabold">{item.name}</h2>
      <p className="mt-2 min-h-10 text-xs leading-5 text-[hsl(var(--muted-foreground))]">{item.description}</p>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[hsl(var(--border))] pt-3">
        <div className="flex flex-wrap items-center gap-1.5 text-sm font-extrabold">
          {item.currency === 'coins' && isCosmetic && <span className="flex items-center gap-1"><Coins size={15} className="text-[hsl(var(--primary))]" />{formatNumber(item.price)}</span>}
          {item.currency === 'gems' && isCosmetic && <span className="flex items-center gap-1"><Gem size={15} className="text-[hsl(var(--accent))]" />{formatNumber(item.price)}</span>}
          {item.coinsAmount ? <span className="flex items-center gap-1"><Coins size={15} className="text-[hsl(var(--primary))]" />{formatNumber(item.coinsAmount)}</span> : null}
          {item.gemsAmount ? <span className="flex items-center gap-1"><Gem size={15} className="text-[hsl(var(--accent))]" />{formatNumber(item.gemsAmount)}</span> : null}
          {item.starsPrice ? <span className={`flex items-center gap-1 text-[11px] font-extrabold ${item.kind === 'bundle' && item.originalStarsPrice ? '' : 'text-amber-600 dark:text-amber-400'}`}><Star size={12} className="fill-amber-400 text-amber-500" />{item.kind === 'bundle' && item.originalStarsPrice ? <span className="mr-1 text-[10px] font-bold text-[hsl(var(--muted-foreground))] line-through">{formatNumber(item.originalStarsPrice)}</span> : null}{formatNumber(item.starsPrice)}</span> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isCosmetic && item.currency !== 'xtr' && <button data-testid={`button-buy-${item.id}`} disabled={purchasePending || item.owned} onClick={onBuy} className="rounded-xl bg-[hsl(var(--primary))] px-3 py-2 text-xs font-extrabold text-[hsl(var(--primary-foreground))] disabled:cursor-not-allowed disabled:opacity-45">{item.owned ? t('shop.owned') : purchasePending ? t('home.reward_claiming') : t('room.add')}</button>}
          {isCosmetic && item.owned && EQUIPPABLE_CATEGORIES.includes(item.category) && <button data-testid={`button-equip-${item.id}`} disabled={isEquipped} onClick={onEquip} className="rounded-xl border border-[hsl(var(--accent)/.5)] bg-[hsl(var(--accent)/.12)] px-3 py-2 text-xs font-extrabold text-[hsl(var(--accent))] disabled:cursor-not-allowed disabled:opacity-60">{isEquipped ? t('shop.worn') : t('shop.wear')}</button>}
          {(item.starsPrice || item.kind !== undefined) && !item.owned && <button data-testid={`button-buy-stars-${item.id}`} disabled={starsPending} onClick={item.starsPrice ? onBuyStars : undefined} className="rounded-xl border border-amber-400/60 bg-amber-50 px-2.5 py-2 text-[10px] font-extrabold text-amber-700 disabled:opacity-50 dark:bg-amber-950 dark:text-amber-300"><Star size={12} className="inline fill-amber-400 text-amber-500" /> {t('common.star')}</button>}
          {!item.owned && <button data-testid={`button-pay-options-${item.id}`} onClick={onOpenSheet} className="rounded-xl border border-[hsl(var(--border))] px-2.5 py-2 text-[10px] font-bold text-[hsl(var(--muted-foreground))]">گزینه‌های پرداخت</button>}
        </div>
      </div>
    </div>
  </article>;
}


function Router() {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}><Switch><Route path="/" component={() => <Home RankingRow={RankingRow} />} /><Route path="/play" component={PlayPage} /><Route path="/social" component={Social} /><Route path="/rooms" component={Rooms} /><Route path="/shop" component={Shop} /><Route path="/pass" component={PassPage} /><Route path="/rankings" component={Rankings} /><Route path="/profile" component={Profile} /><Route path="/table/:id" component={Table} /><Route path="/replay/:id" component={Replay} /><Route component={NotFound} /></Switch></ErrorBoundary>;
}

function Gate() {
  const { status, needsNameChoice, needsOnboarding } = useAuth();
  // Sticky while the welcome flow is mid-run: once it mounts, flag flips
  // (login success, name choice) must not unmount it, or the onboarding
  // chapter gets skipped on devices whose walkthrough flag is already set.
  const [flowActive, setFlowActive] = useState(false);
  if (status === 'connecting') {
    return (
      <div dir="rtl" className="carpet-night grain flex min-h-[100dvh] items-center justify-center text-[hsl(var(--foreground))]">
        <div className="flex flex-col items-center gap-3">
          <div className="font-display text-4xl text-[hsl(42_45%_93%)] drop-shadow-[0_4px_24px_hsl(351_60%_4%)]">حُکم</div>
          <div className="text-xs text-[hsl(42_45%_93%/.6)]">در حال ورود به میدان...</div>
        </div>
      </div>
    );
  }
  // First entry: the carpet welcome — for brand-new Telegram accounts too,
  // so the first impression is the game, never a form.
  if (status === 'anonymous' || needsNameChoice || needsOnboarding || flowActive) {
    const startAt =
      status === 'authenticated' && !needsNameChoice && !flowActive ? 'onboarding' : 'intro';
    return (
      <WelcomeFlow
        startAt={startAt}
        onFlowStart={() => setFlowActive(true)}
        onFlowDone={() => setFlowActive(false)}
      />
    );
  }
  return <><DeepLinkHandler /><Router /></>;
}

function App() {
  return <QueryClientProvider client={queryClient}><TooltipProvider><AuthProvider><WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}><AccessibilitySettingsProvider><LocaleProvider><Gate /></LocaleProvider></AccessibilitySettingsProvider></WouterRouter></AuthProvider><Toaster /></TooltipProvider></QueryClientProvider>;
}

export default App;