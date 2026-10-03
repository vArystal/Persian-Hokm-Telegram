import { FestivalTournament, FestivalArtwork } from './festival-tournament';
import { useEffect, useRef, useState } from 'react';
import { animate, AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { sfx } from './sfx';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { Link, Route, Switch, useLocation, useParams, Router as WouterRouter } from 'wouter';
import {
  Accessibility, ArrowLeft, ArrowRight, ArrowUpLeft, BarChart3, Bell, CalendarDays, Check, ChevronDown, ChevronRight, ChevronUp, Clock3, UserPlus,
  CircleHelp, Coins, Copy, Dices, Gift, Handshake, Share2, Crown, Eye, Flag, Gem, Home as HomeIcon, Info, LayoutGrid, Medal,
  Coffee, Flame,
  MessageCircle, Minus, MoreHorizontal, Play, Plus, RefreshCw, Search, Settings, ShieldAlert, ShieldCheck, Lock, Globe, KeyRound, UserMinus, TrendingDown,
  Download, Trash2,
  ShoppingBag, Spade, Sparkles, Star, Swords, Target, TrendingUp, Trophy, Users, X, Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  getGetDailyRewardQueryKey, getGetLobbySummaryQueryKey, getGetMyProfileQueryKey,
  getGetRoomQueryKey, getGetShopCatalogQueryKey, getGetTableStateQueryKey, getListRankingsQueryKey, getListRoomsQueryKey,
  useClaimDailyReward, useCreateRoom, useGetDailyReward, useGetLobbySummary,
  useGetMyProfile, useGetRoom, useGetShopCatalog, useGetTableState, useJoinRoom, useListRankings, useListRooms,
  useUpdateMyProfile,
  useGetMyInventory, useEquipItem, getGetMyInventoryQueryKey,
  useLeaveRoom, usePlayCard, usePurchaseShopItem, useRematchTable, useSetRoomReady, useStartRoom, useVoteRoomBotFill,
  useChooseTrump,
  usePlaceBid,
  useGetQuickMatchStatus, useJoinQuickMatch, useLeaveQuickMatch, usePlayQuickMatchWithBots, useListLiveTables, useSendTableChat,
  getGetQuickMatchStatusQueryKey,
  useListMyMatchHistory, useListMyAchievements, useListDailyMissions, useClaimDailyMission,
  useListMyNotifications, useMarkAllNotificationsRead, useListMyFriends, useAddFriend, useRemoveFriend,
  useListMyTransactions, useListWeeklyMissions, useClaimWeeklyMission, useGetCurrentSeason,
  useGetWeeklyTournament, useJoinWeeklyTournament, useListClans, useCreateClan, useJoinClan, useLeaveClan,
  useGetMatchReplay, usePurchaseWithStars, useGetLadderRewards, useCreatePurchaseRequest, useListMyPurchaseRequests, useCancelMyPurchaseRequest, useListAllPurchaseRequests, useTransitionPurchaseRequest, getListMyPurchaseRequestsQueryKey, getListAllPurchaseRequestsQueryKey, getListClansQueryKey, getListMyTransactionsQueryKey,
  getGetWeeklyTournamentQueryKey,
  getListMyNotificationsQueryKey,
  useGetWheelState, useSpinWheel, getGetWheelStateQueryKey,
  useGetSeasonPass, useClaimSeasonPassTier, useSubscribeVip, usePurchaseSeasonPassPremium,
  getGetSeasonPassQueryKey,
  useGetReferralState, useRedeemReferralCode, getGetReferralStateQueryKey,
  useGetMyPartnership, useInvitePartner, useAcceptPartnerInvitation, useDeclinePartnerInvitation,
  useDissolvePartnership, useListPartnerRankings, getGetMyPartnershipQueryKey, getListPartnerRankingsQueryKey,
  useDeleteMyAccount, exportMyData,
  useJoinRoomByCode, useJoinRoomByToken, useGetRoomInvite, useCloseRoom, useTransferRoomHost, useKickRoomMember,
  setBaseUrl, setAuthTokenGetter,
} from '@workspace/api-client-react';
import { AuthProvider, readStoredToken, useAuth } from '@/auth';
import { WelcomeFlow } from '@/welcome';
import { AccountLinkPanel } from '@/account-security';
import { LocaleProvider, useT } from '@/i18n';
import { AccessibilitySettingsProvider, SUIT_SYMBOLS, useAccessibilitySettings, useUpdateAccessibilitySettings } from '@/settings';
import { Switch as UiSwitch } from '@/components/ui/switch';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import './index.css';

const queryClient = new QueryClient();
const apiBaseUrl = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '') ?? '';
setBaseUrl(apiBaseUrl || null);
setAuthTokenGetter(() => readStoredToken());

const navItems = [
  { href: '/', label: 'میدان اصلی', icon: HomeIcon },
  { href: '/rooms', label: 'اتاق‌ها', icon: LayoutGrid },
  { href: '/shop', label: 'بازارچه', icon: ShoppingBag },
  { href: '/rankings', label: 'نردبان', icon: Trophy },
  { href: '/profile', label: 'پروفایل من', icon: Medal },
];

function initials(value = 'ه') { return value.split(' ').map((part) => part[0]).slice(0, 2).join(''); }
function errorText(error: unknown) { return error instanceof Error ? error.message : 'خطایی پیش آمد. دوباره تلاش کنید.'; }
function formatNumber(value: number | undefined) { return new Intl.NumberFormat('fa-IR').format(value ?? 0); }

// Phase 29: numbers that count up/down instead of jumping (snaps instantly
// when prefers-reduced-motion is set). Persian digits via formatNumber.
function AnimatedNumber({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const [reduced] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (reduced || shown === value) { setShown(value); return; }
    const controls = animate(shown, value, { duration: 0.5, ease: 'easeOut', onUpdate: (v) => setShown(Math.round(v)) });
    return () => controls.stop();
  }, [value, reduced, shown]);
  return <>{formatNumber(shown)}</>;
}

// Phase 29: 7-slot tile tally for hands won — a real visual score, not just digits.
function Pips({ n, tone }: { n: number; tone: 'primary' | 'accent' }) {
  return (
    <div className="mt-1.5 flex justify-center gap-1" data-testid={`pips-${tone}`} aria-label={`${n}/7`}>
      {Array.from({ length: 7 }, (_, i) => (
        <span key={i} className={`pip ${i < n ? `pip-on${tone === 'accent' ? '-accent' : ''}` : ''}`} />
      ))}
    </div>
  );
}

// Phase 29: calm, actionable network error state — not a raw error dump.
function ErrorBanner({ onRetry, message }: { onRetry: () => void; message: string }) {
  return (
    <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-4 text-sm">
      <span className="text-[hsl(var(--muted-foreground))]">{message}</span>
      <button onClick={onRetry} className="rounded-xl bg-[hsl(var(--primary))] px-4 py-2 text-xs font-extrabold text-[hsl(var(--primary-foreground))]">تلاش دوباره</button>
    </div>
  );
}

function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-[hsl(var(--muted))] ${className}`} />;
}

function Feedback({ kind, message, onClose }: { kind: 'success' | 'error'; message: string; onClose: () => void }) {
  return (
    <div data-testid="status-feedback" className={`fixed bottom-5 left-5 z-50 flex max-w-sm items-center gap-3 rounded-2xl border px-4 py-3 text-sm shadow-xl ${kind === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`}>
      {kind === 'success' ? <Check size={17} /> : <Info size={17} />}
      <span className="flex-1">{message}</span>
      <button data-testid="button-close-feedback" onClick={onClose} aria-label="بستن"><X size={16} /></button>
    </div>
  );
}

function Avatar({ name, size = 'md', online = false }: { name?: string; size?: 'sm' | 'md' | 'lg'; online?: boolean }) {
  const sizes = { sm: 'h-8 w-8 text-[10px]', md: 'h-10 w-10 text-xs', lg: 'h-16 w-16 text-lg' };
  return (
    <div className="relative shrink-0">
      <div data-testid={`img-avatar-${name ?? 'player'}`} className={`flex items-center justify-center rounded-full bg-[hsl(var(--primary))] font-extrabold text-[hsl(var(--primary-foreground))] ${sizes[size]}`}>{initials(name)}</div>
      {online && <span className="pulse-dot absolute bottom-0 left-0 h-2.5 w-2.5 rounded-full border-2 border-[hsl(var(--card))] bg-emerald-500" />}
    </div>
  );
}

function Shell({ children, onFeedback }: { children: React.ReactNode; onFeedback?: (kind: 'success' | 'error', message: string) => void }) {
  const [location] = useLocation();
  const [notifOpen, setNotifOpen] = useState(false);
  const profileQuery = useGetMyProfile();
  const profile = profileQuery.data;
  const notifQuery = useListMyNotifications();
  const markRead = useMarkAllNotificationsRead();
  const notifications = notifQuery.data ?? [];
  const unread = notifications.filter((entry) => !entry.read).length;
  const toggleNotifications = () => {
    if (!notifOpen && unread > 0) markRead.mutate(undefined, { onSuccess: () => notifQuery.refetch() });
    setNotifOpen(!notifOpen);
  };
  return (
    <div dir="rtl" className="arena-shell grain text-[hsl(var(--foreground))]">
      <main className="min-h-[100dvh] ">
        <header className="sticky top-0 z-10 flex h-[74px] items-center justify-between border-b border-[hsl(var(--border)/.65)] bg-[hsl(var(--background)/.88)] px-5 backdrop-blur-xl sm:px-8">
          <div className="hidden text-sm font-semibold text-[hsl(var(--muted-foreground))] sm:block">چهارشنبه، شبِ بازی</div>
          <div className="mr-auto flex items-center gap-2 sm:mr-0"><Link href="/shop" data-testid="link-shop-top" className="flex items-center gap-1.5 rounded-xl border border-[hsl(var(--primary)/.35)] bg-[hsl(var(--primary)/.1)] px-3 py-1.5 text-xs font-extrabold text-[hsl(var(--primary))]"><ShoppingBag size={14} /><span className="hidden sm:inline">بازارچه</span></Link><button data-testid="button-help" onClick={() => onFeedback?.('success', 'راهنمای بازی به‌زودی در دسترس است.')} className="rounded-xl border border-[hsl(var(--border))] p-2 text-[hsl(var(--muted-foreground))]" aria-label="راهنما"><CircleHelp size={15} /></button>
            <div className="relative">
            <button data-testid="button-notifications" onClick={toggleNotifications} className="relative rounded-xl p-2.5 text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))]"><Bell size={19} />{unread > 0 && <span data-testid="badge-notification-count" className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[hsl(var(--primary))] px-1 text-[9px] font-extrabold text-[hsl(var(--primary-foreground))]">{formatNumber(unread)}</span>}</button>
            {notifOpen && <div data-testid="panel-notifications" className="absolute left-0 top-12 z-30 w-80 max-h-96 overflow-y-auto rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3 shadow-2xl">
              <div className="mb-2 flex items-center justify-between px-1 text-[10px] font-extrabold tracking-[.15em] text-[hsl(var(--muted-foreground))]"><span>اعلان‌ها</span><span>{formatNumber(notifications.length)}</span></div>
              {notifications.length === 0 && <div className="px-1 py-6 text-center text-xs text-[hsl(var(--muted-foreground))]">هنوز اعلانی نداری.</div>}
              <div className="space-y-1.5">{notifications.slice(0, 12).map((entry) => <div key={entry.id} className={`rounded-xl border p-2.5 ${entry.type === 'achievement' ? 'border-[hsl(var(--primary)/.35)] bg-[hsl(var(--primary)/.07)]' : entry.type === 'mission' ? 'border-emerald-200 bg-emerald-50' : 'border-[hsl(var(--border))] bg-[hsl(var(--muted)/.4)]'}`}><div className="text-[11px] font-extrabold">{entry.title}</div>{entry.body && <div className="mt-0.5 text-[10px] text-[hsl(var(--muted-foreground))]">{entry.body}</div>}<div className="mt-1 text-[9px] text-[hsl(var(--muted-foreground)/.7)]">{new Date(entry.createdAt).toLocaleString('fa-IR')}</div></div>)}</div>
            </div>}
          </div>
            <div className="mx-1 hidden h-7 w-px bg-[hsl(var(--border))] sm:block" />
            <Link href="/profile" data-testid="link-header-profile" className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 hover:bg-[hsl(var(--muted))]"><div className="hidden text-left sm:block"><div className="text-xs font-bold">{profile?.displayName ?? 'بازیکن میدان'}</div><div className="text-[10px] text-[hsl(var(--muted-foreground))]">{profile?.handle ?? '@arena_player'}</div></div><Avatar name={profile?.displayName ?? 'بازیکن میدان'} size="sm" online /></Link>
          </div>
        </header>
        <div className="mx-auto max-w-[1420px] px-5 py-7 sm:px-8 lg:px-10"><div className="pb-24">{children}</div><BottomNav /></div>
      </main>
    </div>
  );
}

function SectionHeader({ eyebrow, title, action, dark = false }: { eyebrow?: string; title: string; action?: React.ReactNode; dark?: boolean }) {
  return <div className="mb-5 flex items-end justify-between gap-4"><div>{eyebrow && <div className={`mb-1 text-[10px] font-extrabold tracking-[.2em] ${dark ? 'text-[hsl(42_88%_62%)]' : 'text-[hsl(var(--accent))]'}`}>{eyebrow}</div>}<h2 className={`font-display text-2xl font-normal ${dark ? 'text-[hsl(42_45%_93%)]' : 'text-[hsl(var(--foreground))]'}`}>{title}</h2></div>{action}</div>;
}

type QuickMatchShape = {
  ranked: boolean;
  inQueue: boolean;
  playersInQueue: number;
  playersNeeded: number;
  position: number | null;
  roomId: string | null;
  joinedAt: string | null;
};

function QuickMatch({ onFeedback, variant = 'full', autoJoin = false, dark = false }: { onFeedback: (kind: 'success' | 'error', message: string) => void; variant?: 'full' | 'casual' | 'ranked'; autoJoin?: boolean; dark?: boolean }) {
  const t = useT();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const statusQuery = useGetQuickMatchStatus({ query: { queryKey: getGetQuickMatchStatusQueryKey(), refetchInterval: 10000 } as any });
  const join = useJoinQuickMatch();
  const leave = useLeaveQuickMatch();
  const playWithBots = usePlayQuickMatchWithBots();
  const navigatingToMatch = useRef(false);
  const [ranked, setRanked] = useState(variant === 'ranked');
  const [live, setLive] = useState<QuickMatchShape | undefined>();
  const status: QuickMatchShape | undefined = live ?? statusQuery.data;
  // The five seconds start when this page receives the queue entry. Using a
  // local monotonic wait avoids relying on the phone's clock matching the server.
  const [queueReceipt, setQueueReceipt] = useState<{ joinedAt: string; at: number } | null>(null);
  const [queueClock, setQueueClock] = useState(performance.now());
  useEffect(() => {
    setQueueReceipt(status?.inQueue && status.joinedAt && !status.ranked
      ? { joinedAt: status.joinedAt, at: performance.now() } : null);
  }, [status?.inQueue, status?.joinedAt, status?.ranked]);
  useEffect(() => {
    if (!status?.inQueue || status.ranked) return;
    const tick = setInterval(() => setQueueClock(performance.now()), 250);
    return () => clearInterval(tick);
  }, [status?.inQueue, status?.ranked]);
  const showBotOffer = !!status?.inQueue && !status.ranked
    && queueReceipt?.joinedAt === status.joinedAt && queueClock - queueReceipt.at >= 5000;

  const applyStatus = (next: QuickMatchShape) => {
    setLive(next);
    queryClient.setQueryData(getGetQuickMatchStatusQueryKey(), next);
  };

  const enterMatch = (next: QuickMatchShape) => {
    if (!next.roomId || navigatingToMatch.current) return;
    navigatingToMatch.current = true;
    const roomId = next.roomId;
    leave.mutate(undefined, {
      onSuccess: () => queryClient.setQueryData(getGetQuickMatchStatusQueryKey(), { ...next, roomId: null }),
      onSettled: () => setLocation(`/table/${roomId}`),
    });
  };

  useEffect(() => {
    const token = readStoredToken();
    const query = token ? `?access_token=${encodeURIComponent(token)}` : '';
    const source = new EventSource(`${apiBaseUrl}/api/quick-match/events${query}`);
    source.addEventListener('quick-match', (event) => {
      const next = JSON.parse((event as MessageEvent).data) as QuickMatchShape;
      applyStatus(next);
      if (!next.inQueue && next.roomId) {
        source.close();
        enterMatch(next);
      }
    });
    return () => source.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const doJoin = () => join.mutate({ data: { ranked } }, {
    onSuccess: (next) => { applyStatus(next); onFeedback('success', ranked ? t('qm.joined_ranked') : t('qm.joined')); },
    onError: (error) => onFeedback('error', errorText(error)),
  });
  const doPlayWithBots = () => playWithBots.mutate(undefined, {
    onSuccess: (next) => { applyStatus(next); enterMatch(next); },
    onError: (error) => onFeedback('error', errorText(error)),
  });
  // The Play-page "Find game" action starts matchmaking itself. Do not
  // require a second tap on the nested queue panel, or a second join on remount.
  const autoJoinAttempted = useRef(false);
  useEffect(() => {
    if (!autoJoin || !statusQuery.isSuccess || autoJoinAttempted.current) return;
    autoJoinAttempted.current = true;
    if (!statusQuery.data?.inQueue && !statusQuery.data?.roomId) doJoin();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoJoin, statusQuery.isSuccess]);
  const doLeave = () => leave.mutate(undefined, {
    onSuccess: (next) => applyStatus(next),
    onError: (error) => onFeedback('error', errorText(error)),
  });

  const matched = !status?.inQueue && !!status?.roomId;
  const mutedText = dark ? 'text-[hsl(42_45%_93%/.6)]' : 'text-[hsl(var(--muted-foreground))]';
  const mutedBg = dark ? 'bg-[hsl(351_60%_8%/.65)]' : 'bg-[hsl(var(--muted))]';
  const goldTile = dark ? 'bg-[hsl(42_88%_62%/.12)] text-[hsl(42_88%_62%)]' : 'bg-[hsl(var(--primary)/.16)] text-[hsl(var(--primary))]';
  const ghostBtn = dark ? 'border border-[hsl(42_82%_58%/.35)]' : 'border border-[hsl(var(--border))]';
  return (
    <section data-testid="panel-quick-match" className={`reveal-2 ${dark ? 'carpet-night relative overflow-hidden rounded-2xl border border-[hsl(42_82%_58%/.3)] p-5 text-[hsl(42_45%_93%)]' : 'rounded-2xl border border-[hsl(var(--primary)/.4)] bg-[hsl(var(--card))] p-5 shadow-lg shadow-[hsl(var(--primary)/.08)]'}`}>
      {dark && <><div className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.07]" /><div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[hsl(42_88%_62%/.65)] to-transparent" /><div className="float-soft pointer-events-none absolute -left-6 -top-6 text-[hsl(42_82%_58%/.1)]"><Zap size={110} strokeWidth={1} /></div></>}
      <div className="relative mb-4 flex items-start justify-between">
        <div>
          <div className={`mb-1 text-[10px] font-extrabold tracking-[.18em] ${dark ? 'text-[hsl(42_88%_62%)]' : 'text-[hsl(var(--accent))]'}`}>{t('qm.quick_entry')}</div>
          <h2 className="font-display text-2xl">{t('qm.title')}</h2>
        </div>
        <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${goldTile}`}><Zap size={20} /></div>
      </div>
      {status?.inQueue ? (
        <div className="space-y-3">
          <div className={`flex items-center justify-between rounded-xl ${mutedBg} px-3 py-2.5 text-xs font-bold`}>
            <span data-testid="text-quick-match-position">{t('qm.queue_pos')} {formatNumber(status.position ?? 0)}</span>
            <span className={`flex items-center gap-1.5 ${mutedText}`}><span className="pulse-dot h-2 w-2 rounded-full bg-[hsl(var(--primary))]" />{t('qm.searching')}</span>
          </div>
          <div className={`h-2 overflow-hidden rounded-full ${mutedBg}`}><div className="h-full rounded-full bg-[hsl(var(--primary))] transition-all" style={{ width: `${Math.min(100, ((status.playersInQueue ?? 0) / (status.playersNeeded ?? 4)) * 100)}%` }} /></div>
          <div className={`text-[10px] ${mutedText}`}>{formatNumber(status.playersInQueue ?? 0)} {t('common.of')} {formatNumber(status.playersNeeded ?? 4)} {t('qm.queue_ready')} </div>
          {showBotOffer && <div data-testid="quick-bot-offer" role="status" className="rounded-xl border border-[hsl(var(--primary)/.35)] bg-[hsl(var(--primary)/.08)] p-3">
            <p className="mb-2 text-xs font-bold">{t('qm.bot_offer')}</p>
            <button data-testid="button-quick-match-play-bots" onClick={doPlayWithBots} disabled={playWithBots.isPending} className="w-full rounded-xl bg-[hsl(var(--primary))] px-4 py-2.5 text-xs font-extrabold text-[hsl(var(--primary-foreground))] disabled:opacity-50">{t('qm.bot_start')}</button>
          </div>}
          <button data-testid="button-quick-match-leave" onClick={doLeave} disabled={leave.isPending} className={`w-full rounded-xl ${ghostBtn} px-4 py-2.5 text-xs font-bold ${mutedText} disabled:opacity-50`}>{t('qm.leave')}</button>
        </div>
      ) : matched ? (
        <div className="space-y-3">
          <div className="rounded-xl bg-[hsl(var(--primary)/.12)] px-3 py-2.5 text-xs font-bold text-[hsl(var(--primary))]">{t('qm.found')}</div>
          <Link href={`/table/${status?.roomId}`} data-testid="link-quick-match-table" className="block rounded-xl bg-[hsl(var(--primary))] px-4 py-2.5 text-center text-xs font-extrabold text-[hsl(var(--primary-foreground))]">{t('qm.enter_table')}</Link>
        </div>
      ) : (
        <div className="space-y-3">
          <p className={`text-xs leading-6 ${mutedText}`}>{t('qm.desc')}</p>
          <label className={`flex cursor-pointer items-center justify-between rounded-xl ${mutedBg} px-3 py-2.5 text-xs font-bold`}>
            <span className={"flex items-center gap-2 " + (variant === 'full' ? '' : 'hidden')}><Swords size={14} className="text-[hsl(var(--primary))]" />{t('qm.ranked_full')}</span>
            <span
              data-testid="toggle-ranked"
              role="switch"
              aria-checked={ranked}
              onClick={() => setRanked((value) => !value)}
              className={"relative h-5 w-9 rounded-full transition-colors " + (variant === 'full' ? '' : 'hidden ') + (ranked ? "bg-[hsl(var(--primary))]" : dark ? "bg-[hsl(42_82%_58%/.25)]" : "bg-[hsl(var(--border))]")}
            >
              <span className={"absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all " + (ranked ? "right-0.5" : "right-4.5")} />
            </span>
          </label>
          <button data-testid="button-quick-match-join" onClick={doJoin} disabled={join.isPending} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[hsl(var(--primary))] px-4 py-2.5 text-xs font-extrabold text-[hsl(var(--primary-foreground))] disabled:opacity-50"><Zap size={14} /> {join.isPending ? t('common.connecting') : t('qm.join_label')}</button>
        </div>
      )}
    </section>
  );
}

function SeasonBanner() {
  const t = useT();
  const seasonQuery = useGetCurrentSeason();
  const season = seasonQuery.data;
  if (seasonQuery.isLoading || !season) return null;
  return (
    <div data-testid="panel-season" className="reveal carpet-night relative mb-7 flex flex-col justify-between gap-4 overflow-hidden rounded-2xl border border-[hsl(42_82%_58%/.3)] p-4 text-[hsl(42_45%_93%)] sm:flex-row sm:items-center">
      <div className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.07]" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[hsl(42_88%_62%/.65)] to-transparent" />
      <div className="float-soft pointer-events-none absolute -left-6 -top-6 text-[hsl(42_82%_58%/.1)]"><Trophy size={110} strokeWidth={1} /></div>
      <div className="relative flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[hsl(42_88%_62%/.12)] text-[hsl(42_88%_62%)]"><Trophy size={19} /></div>
        <div>
          <div className="text-[10px] font-extrabold tracking-[.18em] text-[hsl(42_88%_62%)]">{t('season.eyebrow')}</div>
          <div className="text-sm font-extrabold">{season.title} {t('season.note')} </div>
        </div>
      </div>
      {season.eventTitle && (
        <div className="relative flex items-center gap-2 rounded-xl bg-[hsl(42_88%_62%/.12)] px-3 py-2 text-xs font-extrabold text-[hsl(42_88%_62%)]">
          <Star size={14} /> {season.eventTitle}
        </div>
      )}
    </div>
  );
}


// --- Phase 19: lucky wheel & referral ------------------------------------------------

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

function PassPage() {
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
        onFeedback('success', `پاداش «${entry.title}» به کیف شما اضافه شد.`);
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
                {mission.claimed ? <span className="rounded-lg bg-emerald-100 px-2.5 py-1 text-[9px] font-extrabold text-emerald-700">گرفته شد</span> : mission.done ? <button data-testid={kind === 'daily' ? `button-claim-${mission.id}` : `button-claim-weekly-${mission.id}`} onClick={() => doClaim(mission.id)} disabled={claimMutation.isPending} className="rounded-lg bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] px-3 py-1 text-[9px] font-extrabold text-[hsl(350_55%_12%)] disabled:opacity-50">{t('pass.claim')}</button> : null}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function PartnerCard({ onFeedback }: { onFeedback: (kind: 'success' | 'error', message: string) => void }) {
  const t = useT();
  const qc = useQueryClient();
  const partnersQuery = useGetMyPartnership();
  const invite = useInvitePartner();
  const accept = useAcceptPartnerInvitation();
  const decline = useDeclinePartnerInvitation();
  const dissolve = useDissolvePartnership();
  const [name, setName] = useState('');
  const state = partnersQuery.data;
  const refresh = () => {
    qc.invalidateQueries({ queryKey: getGetMyPartnershipQueryKey() });
    qc.invalidateQueries({ queryKey: getListPartnerRankingsQueryKey() });
  };
  const doInvite = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    invite.mutate({ data: { query: trimmed } }, {
      onSuccess: (result) => {
        refresh();
        setName('');
        onFeedback('success', t('partner.invited', { name: result.toName }));
      },
      onError: (error) => onFeedback('error', errorText(error)),
    });
  };
  const doAccept = (id: string) => accept.mutate({ id }, { onSuccess: refresh, onError: (error) => onFeedback('error', errorText(error)) });
  const doDecline = (id: string) => decline.mutate({ id }, { onSuccess: refresh, onError: (error) => onFeedback('error', errorText(error)) });
  const doDissolve = () => dissolve.mutate(undefined, {
    onSuccess: () => { refresh(); onFeedback('success', t('partner.dissolve')); },
    onError: (error) => onFeedback('error', errorText(error)),
  });
  const inbound = state?.invitations.inbound ?? [];
  const outbound = state?.invitations.outbound ?? [];
  return (
    <section data-testid="section-partner" className="carpet-night relative overflow-hidden rounded-2xl border border-[hsl(42_82%_58%/.3)] p-5 text-[hsl(42_45%_93%)]">
      <div className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.07]" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[hsl(42_88%_62%/.65)] to-transparent" />
      <div className="float-soft pointer-events-none absolute -left-6 -top-6 text-[hsl(42_82%_58%/.1)]"><Handshake size={110} strokeWidth={1} /></div>
      <div className="relative">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <div className="mb-1 text-[10px] font-extrabold tracking-[.18em] text-[hsl(42_82%_58%)]">{t('partner.kicker')}</div>
            <h2 className="font-display text-2xl">{t('partner.title')}</h2>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[hsl(42_82%_58%/.15)] text-[hsl(42_88%_62%)]"><Handshake size={21} /></div>
        </div>
        {partnersQuery.isLoading ? <Skeleton className="h-36" /> : state?.partnership ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[hsl(42_82%_58%/.45)] bg-[hsl(42_82%_58%/.1)] p-3">
              <div className="text-lg font-extrabold" data-testid="partner-name">{state.partnership.partnerName}</div>
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <span className="flex items-center gap-1.5 font-extrabold"><TrendingUp size={14} className="text-[hsl(42_88%_62%)]" /> {t('partner.rating')}: {formatNumber(state.partnership.partnerRating)}</span>
                <span className="font-extrabold">{t('partner.record')}: {formatNumber(state.partnership.wins)}–{formatNumber(state.partnership.losses)}</span>
                <span className="font-extrabold" data-testid="partner-win-rate">{t('partner.win_rate')}: {formatNumber(Math.round(state.partnership.winRate * 100))}٪</span>
              </div>
            </div>
            <p className="text-[11px] leading-5 text-[hsl(42_45%_93%/.6)]">{t('partner.hint')}</p>
            <button data-testid="button-dissolve-partner" disabled={dissolve.isPending} onClick={doDissolve} className="rounded-xl border border-[hsl(42_45%_93%/.2)] px-4 py-2 text-xs font-extrabold text-[hsl(0_70%_68%)] disabled:cursor-not-allowed disabled:opacity-45">{dissolve.isPending ? '…' : t('partner.dissolve')}</button>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-[11px] leading-5 text-[hsl(42_45%_93%/.6)]">{t('partner.empty')}</p>
            <label className="mb-2 block text-[11px] font-bold text-[hsl(42_45%_93%/.6)]">{t('partner.invite_label')}</label>
            <div className="flex gap-2">
              <input data-testid="input-invite-partner" value={name} onChange={(event) => setName(event.target.value)} placeholder="…" maxLength={40} className="h-10 flex-1 rounded-xl border border-[hsl(42_45%_93%/.15)] bg-[hsl(351_60%_8%/.6)] px-3 text-sm text-[hsl(42_45%_93%)] outline-none focus:ring-2 focus:ring-[hsl(42_88%_62%)]" />
              <button data-testid="button-invite-partner" disabled={!name.trim() || invite.isPending} onClick={doInvite} className="rounded-xl bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] px-4 py-2 text-xs font-extrabold text-[hsl(350_55%_12%)] disabled:cursor-not-allowed disabled:opacity-45">{invite.isPending ? '…' : t('partner.invite_button')}</button>
            </div>
            {(inbound.length > 0 || outbound.length > 0) && (
              <div className="space-y-3 border-t border-[hsl(42_45%_93%/.12)] pt-4">
                {inbound.length > 0 && (
                  <div>
                    <div className="mb-1.5 text-[11px] font-extrabold text-[hsl(42_88%_62%)]">{t('partner.inbound')}</div>
                    <div className="space-y-1.5">{inbound.map((row) => (
                      <div key={row.id} className="flex items-center justify-between rounded-xl bg-[hsl(42_45%_93%/.08)] px-3 py-2 text-xs">
                        <span className="font-extrabold">{row.fromName}</span>
                        <span className="flex gap-1.5">
                          <button data-testid={`button-accept-${row.id}`} disabled={accept.isPending} onClick={() => doAccept(row.id)} className="rounded-lg bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] px-3 py-1 text-[11px] font-extrabold text-[hsl(350_55%_12%)] disabled:opacity-45">{t('partner.accept')}</button>
                          <button data-testid={`button-decline-${row.id}`} disabled={decline.isPending} onClick={() => doDecline(row.id)} className="rounded-lg border border-[hsl(42_45%_93%/.2)] px-3 py-1 text-[11px] font-extrabold text-[hsl(42_45%_93%/.85)] disabled:opacity-45">{t('partner.decline')}</button>
                        </span>
                      </div>
                    ))}</div>
                  </div>
                )}
                {outbound.length > 0 && (
                  <div>
                    <div className="mb-1.5 text-[11px] font-extrabold text-[hsl(42_45%_93%/.6)]">{t('partner.outbound')}</div>
                    <div className="space-y-1.5">{outbound.map((row) => (
                      <div key={row.id} className="flex items-center justify-between rounded-xl bg-[hsl(42_45%_93%/.08)] px-3 py-2 text-xs">
                        <span className="font-extrabold">{row.toName}</span>
                        <button data-testid={`button-cancel-${row.id}`} disabled={decline.isPending} onClick={() => doDecline(row.id)} className="rounded-lg border border-[hsl(42_45%_93%/.2)] px-3 py-1 text-[11px] font-extrabold text-[hsl(42_45%_93%/.85)] disabled:opacity-45">{t('partner.decline')}</button>
                      </div>
                    ))}</div>
                  </div>
                )}
              </div>
            )}
            <p className="text-[10px] leading-5 text-[hsl(42_45%_93%/.5)]">{t('partner.hint')}</p>
          </div>
        )}
      </div>
    </section>
  );
}

/** Friends list + add/remove — moved from Profile into the rofagha hub. */
function FriendsPanel({ onFeedback }: { onFeedback: (kind: 'success' | 'error', message: string) => void }) {
  const qc = useQueryClient();
  const friendsQuery = useListMyFriends();
  const addFriend = useAddFriend();
  const removeFriend = useRemoveFriend();
  const [query, setQuery] = useState('');
  const friends = friendsQuery.data ?? [];
  const doAddFriend = () => {
    if (!query.trim()) return;
    addFriend.mutate(
      { data: { query: query.trim() } },
      {
        onSuccess: (friend) => {
          qc.invalidateQueries({ queryKey: getListMyNotificationsQueryKey() });
          friendsQuery.refetch();
          setQuery('');
          onFeedback('success', `${friend.displayName} به دوستانت اضافه شد.`);
        },
        onError: (error) => onFeedback('error', errorText(error)),
      },
    );
  };
  const doRemoveFriend = (playerId: string) => removeFriend.mutate(
    { playerId },
    {
      onSuccess: () => friendsQuery.refetch(),
      onError: (error) => onFeedback('error', errorText(error)),
    },
  );
  return (
    <section data-testid="panel-friends" className="reveal carpet-night relative overflow-hidden rounded-2xl border border-[hsl(42_82%_58%/.3)] p-5 text-[hsl(42_45%_93%)]">
      <div className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.07]" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[hsl(42_88%_62%/.65)] to-transparent" />
      <div className="float-soft pointer-events-none absolute -left-6 -top-6 text-[hsl(42_82%_58%/.1)]"><Users size={110} strokeWidth={1} /></div>
      <div className="relative">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <div className="mb-1 text-[10px] font-extrabold tracking-[.18em] text-[hsl(42_82%_58%)]">هم‌بازی‌ها</div>
            <h2 className="font-display text-2xl">دوستان</h2>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[hsl(42_82%_58%/.15)] text-[hsl(42_88%_62%)]"><UserPlus size={21} /></div>
        </div>
        <div className="mb-3 flex gap-2">
          <input data-testid="input-add-friend" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && doAddFriend()} placeholder="نام دقیق بازیکن را بنویس..." className="h-11 flex-1 rounded-xl border border-[hsl(42_45%_93%/.15)] bg-[hsl(351_60%_8%/.6)] px-3 text-sm text-[hsl(42_45%_93%)] outline-none focus:ring-2 focus:ring-[hsl(42_88%_62%)]" />
          <button data-testid="button-add-friend" onClick={doAddFriend} disabled={addFriend.isPending || !query.trim()} className="flex items-center gap-2 rounded-xl bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] px-4 text-xs font-extrabold text-[hsl(350_55%_12%)] disabled:opacity-50"><UserPlus size={15} /> اضافه</button>
        </div>
        <div className="space-y-2">
          {friendsQuery.isLoading && <Skeleton className="h-14" />}
          {!friendsQuery.isLoading && friends.length === 0 && <div className="rounded-2xl border border-dashed border-[hsl(42_45%_93%/.2)] p-6 text-center text-xs text-[hsl(42_45%_93%/.55)]">هنوز دوستی اضافه نکرده‌ای.</div>}
          {friends.map((friend) => (
            <div key={friend.playerId} data-testid={`friend-${friend.playerId}`} className="flex items-center gap-3 rounded-2xl border border-[hsl(42_45%_93%/.12)] bg-[hsl(351_60%_8%/.55)] p-3.5">
              <Avatar name={friend.displayName} size="sm" online={friend.online} />
              <div className="flex-1"><div className="text-xs font-extrabold">{friend.displayName}</div><div className="mt-0.5 text-[10px] text-[hsl(42_45%_93%/.55)]">{friend.levelTitle} · امتیاز {formatNumber(friend.rating)} · {formatNumber(friend.wins)} برد</div></div>
              <span className={`text-[9px] font-extrabold ${friend.online ? 'text-emerald-300' : 'text-[hsl(42_45%_93%/.45)]'}`}>{friend.online ? 'آنلاین' : 'آفلاین'}</span>
              <button onClick={() => doRemoveFriend(friend.playerId)} aria-label={`حذف ${friend.displayName}`} className="rounded-lg p-1.5 text-[hsl(42_45%_93%/.5)] hover:bg-[hsl(42_45%_93%/.08)]"><X size={13} /></button>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function ReferralCard({ onFeedback }: { onFeedback: (kind: 'success' | 'error', message: string) => void }) {
  const qc = useQueryClient();
  const referralQuery = useGetReferralState();
  const redeem = useRedeemReferralCode();
  const [code, setCode] = useState('');
  const state = referralQuery.data;
  const copyCode = async () => {
    if (!state?.code) return;
    try { await navigator.clipboard.writeText(state.code); onFeedback('success', 'کد معرف شما کپی شد.'); }
    catch { onFeedback('error', `کپی نشد؛ دستی کپی کن: ${state.code}`); }
  };
  const share = async () => {
    const text = `به حکم آرنا بپیوند! با کد معرف «${state?.code ?? ''}» وارد شو تا هر دو سکه بگیریم.`;
    if (navigator.share) { try { await navigator.share({ text }); return; } catch { return; } }
    try { await navigator.clipboard.writeText(text); onFeedback('success', 'پیام دعوت کپی شد؛ برای رفقت بفرست.'); }
    catch { onFeedback('error', 'کپی کلیپ‌بورد در دسترس نیست.'); }
  };
  const doRedeem = () => {
    const trimmed = code.trim();
    if (trimmed.length < 3) return;
    redeem.mutate({ data: { code: trimmed } }, {
      onSuccess: (redemption) => {
        qc.invalidateQueries({ queryKey: getGetReferralStateQueryKey() });
        qc.invalidateQueries({ queryKey: getGetMyProfileQueryKey() });
        setCode('');
        onFeedback('success', `کد «${redemption.inviterDisplayName}» ثبت شد${redemption.milestoneBonusCoins > 0 ? ` و ${formatNumber(redemption.milestoneBonusCoins)} سکه پاداش پلکانی گرفتی` : ''}.`);
      },
      onError: (error) => onFeedback('error', errorText(error)),
    });
  };
  return (
    <section data-testid="panel-referral" className="carpet-night relative mt-7 overflow-hidden rounded-2xl border border-[hsl(42_82%_58%/.3)] p-5 text-[hsl(42_45%_93%)]">
      <div className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.07]" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[hsl(42_88%_62%/.65)] to-transparent" />
      <div className="float-soft pointer-events-none absolute -left-8 -top-8 text-[hsl(42_82%_58%/.1)]"><UserPlus size={130} strokeWidth={1} /></div>
      <div className="relative">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <div className="mb-1 text-[10px] font-extrabold tracking-[.18em] text-[hsl(42_82%_58%)]">رفیق بیار، سکه ببر</div>
            <h2 className="font-display text-2xl">دعوت دوستان</h2>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[hsl(42_82%_58%/.15)] text-[hsl(42_88%_62%)]"><UserPlus size={21} /></div>
        </div>
        {referralQuery.isLoading ? <Skeleton className="h-36" /> : (
          <div className="space-y-4">
            <div className="flex items-center gap-2 rounded-xl border border-dashed border-[hsl(42_82%_58%/.45)] bg-[hsl(42_82%_58%/.08)] p-3">
              <div dir="ltr" className="flex-1 text-center font-mono text-lg font-extrabold tracking-[.2em] text-[hsl(42_88%_62%)]">{state?.code ?? '—'}</div>
              <button data-testid="button-copy-referral" onClick={copyCode} className="flex items-center gap-1 rounded-lg bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] px-3 py-1.5 text-[11px] font-extrabold text-[hsl(350_55%_12%)]"><Copy size={13} /> کپی</button>
              <button data-testid="button-share-referral" onClick={share} className="flex items-center gap-1 rounded-lg border border-[hsl(42_45%_93%/.2)] px-3 py-1.5 text-[11px] font-extrabold text-[hsl(42_45%_93%/.85)] hover:bg-[hsl(42_45%_93%/.08)]"><Share2 size={13} /> دعوت</button>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[hsl(42_45%_93%/.6)]">دوستان دعوت‌شده</span>
              <span className="flex items-center gap-1.5 font-extrabold"><UserPlus size={14} className="text-[hsl(42_88%_62%)]" /> {formatNumber(state?.referralCount)}</span>
            </div>
            <div className="space-y-1.5">{(state?.milestones ?? []).map((milestone) => (
              <div key={milestone.count} className={`flex items-center justify-between rounded-xl border px-3 py-2 text-[11px] ${(state?.referralCount ?? 0) >= milestone.count ? 'border-[hsl(150_60%_50%/.4)] bg-[hsl(150_60%_50%/.1)]' : 'border-[hsl(42_45%_93%/.1)] bg-[hsl(42_45%_93%/.06)]'}`}>
                <span className="text-[hsl(42_45%_93%/.6)]">{formatNumber(milestone.count)} دعوت</span>
                <span className={`flex items-center gap-1 font-extrabold ${(state?.referralCount ?? 0) >= milestone.count ? 'text-[hsl(150_60%_65%)]' : 'text-[hsl(42_88%_62%)]'}`}><Coins size={12} /> {formatNumber(milestone.bonusCoins)} پاداش پلکانی</span>
              </div>
            ))}</div>
            {!state?.alreadyReferred && (
              <div className="border-t border-[hsl(42_45%_93%/.12)] pt-4">
                <label className="mb-2 block text-[11px] font-bold text-[hsl(42_45%_93%/.6)]">کد معرف رفقت را دارید؟ ثبتش کن و سکه بگیر.</label>
                <div className="flex gap-2">
                  <input dir="ltr" data-testid="input-redeem-referral" value={code} onChange={(event) => setCode(event.target.value)} placeholder="CODE" maxLength={32} className="h-10 flex-1 rounded-xl border border-[hsl(42_45%_93%/.15)] bg-[hsl(351_60%_8%/.6)] px-3 font-mono text-sm uppercase text-[hsl(42_45%_93%)] outline-none focus:ring-2 focus:ring-[hsl(42_88%_62%)]" />
                  <button data-testid="button-redeem-referral" disabled={code.trim().length < 3 || redeem.isPending} onClick={doRedeem} className="rounded-xl bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] px-4 py-2 text-xs font-extrabold text-[hsl(350_55%_12%)] disabled:cursor-not-allowed disabled:opacity-45">{redeem.isPending ? 'در حال ثبت...' : 'ثبت کد'}</button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function Home() {
  const t = useT();
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string }>();
  const profileQuery = useGetMyProfile();
  const lobbyQuery = useGetLobbySummary();
  const roomsQuery = useListRooms();
  const rankingsQuery = useListRankings();
  const liveTablesQuery = useListLiveTables();
  const profile = profileQuery.data;
  const lobby = lobbyQuery.data;
  const rooms = roomsQuery.data ?? [];
  const rankings = rankingsQuery.data ?? [];
  const liveTables = liveTablesQuery.data ?? [];
  // Main carpet identity: pinned dark panels (never theme tokens on the dark felt).
  const panel = 'carpet-night relative overflow-hidden rounded-2xl border border-[hsl(42_82%_58%/.3)] p-5 text-[hsl(42_45%_93%)]';
  const crest = 'pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[hsl(42_88%_62%/.65)] to-transparent';
  const khatam = 'pattern-khatam pointer-events-none absolute inset-0 opacity-[.07]';
  const watermark = (Icon: any) => <div className="float-soft pointer-events-none absolute -left-6 -top-6 text-[hsl(42_82%_58%/.1)]"><Icon size={110} strokeWidth={1} /></div>;
  const stats = [
    { label: t('home.stat_online'), value: lobby?.onlinePlayers, icon: Users },
    { label: t('home.stat_live'), value: lobby?.liveTables, icon: Spade },
    { label: t('home.stat_open_rooms'), value: lobby?.openRooms, icon: LayoutGrid },
    { label: t('qm.quick_entry'), value: lobby?.quickMatchSeconds ? t('common.seconds_value', { v: lobby.quickMatchSeconds }) : undefined, icon: Zap },
  ];
  return (
    <Shell onFeedback={(kind, message) => setFeedback({ kind, message })}>
      {/* Full-bleed carpet hero (margins exactly cancel the Shell's px-5 py-7 / sm:px-8 / lg:px-10) */}
      <div className="reveal carpet-night carpet-vignette relative -mx-5 -mt-7 mb-8 overflow-hidden px-6 pb-14 pt-12 text-center sm:-mx-8 lg:-mx-10">
        <div className="play-aura absolute inset-0" />
        <div className="medallion absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" />
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {HERO_MOTES.map((m, i) => (
            <span key={i} className="carpet-mote" style={{ left: m.l, width: m.w, height: m.w, opacity: m.o, animationDuration: `${m.d}s`, animationDelay: `${-i * 1.7}s` }} />
          ))}
        </div>
        <div className="relative">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[hsl(42_82%_58%/.35)] bg-[hsl(351_60%_8%/.6)] px-3.5 py-1.5 text-[10px] font-extrabold tracking-[.14em] text-[hsl(42_88%_62%)]"><span className="pulse-dot h-2 w-2 rounded-full bg-[hsl(42_88%_62%)]" />{t('home.live_badge')}</div>
          <h1 data-testid="text-greeting" className="font-display text-4xl leading-[1.25] text-[hsl(42_45%_93%)] sm:text-5xl">{t('home.welcome_prefix')} {profile?.displayName?.split(' ')[0] ?? t('common.friend')}.</h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-7 text-[hsl(42_45%_93%/.62)]">{t('home.hero_sub')}</p>
          <Link href="/rooms" data-testid="link-start-playing" className="btn-shine mt-7 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] px-6 py-3 text-sm font-extrabold text-[hsl(350_55%_12%)] shadow-[0_14px_34px_-8px_hsl(42_80%_50%/.55)] transition-transform hover:-translate-y-0.5 active:scale-95"><Zap size={17} />{t('home.start_playing')}<ArrowLeft size={16} /></Link>
        </div>
      </div>
      <SeasonBanner />
      <div className="reveal-2 mb-7 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(({ label, value, icon: Icon }) => (
          <div key={label} className={`${panel} p-4`}>
            <div className={crest} /><div className={khatam} />
            <div className="relative mb-3 flex items-center justify-between"><span className="text-[11px] font-semibold text-[hsl(42_45%_93%/.6)]">{label}</span><Icon size={17} className="text-[hsl(42_88%_62%)]" /></div>
            <div data-testid={`stat-${label}`} className="relative text-2xl font-extrabold text-[hsl(42_45%_93%)]">{value === undefined ? <Skeleton className="h-7 w-16" /> : formatNumber(value as number)}</div>
          </div>
        ))}
      </div>
      <div className="grid gap-7 xl:grid-cols-[1.45fr_1fr]">
        <div className="space-y-7">
          <section className="reveal-2 relative overflow-hidden rounded-[26px] border border-[hsl(42_82%_58%/.3)] bg-[hsl(351_50%_11%)] p-6 text-[hsl(42_45%_93%)] sm:p-8">
            <div className={crest} /><div className={khatam} />{watermark(Crown)}
            <div className="relative max-w-xl"><div className="mb-7 flex items-center gap-2 text-xs font-bold text-[hsl(42_88%_62%)]"><Sparkles size={15} />{t('home.event_eyebrow')}</div><h2 data-testid="text-featured-event" className="foil-text font-display text-3xl leading-tight sm:text-4xl">{lobby?.featuredEvent?.title ?? 'جام جشن‌های ایرانی'}</h2><p className="mt-3 max-w-md text-sm leading-7 text-[hsl(42_45%_93%/.65)]">{lobby?.featuredEvent?.subtitle ?? t('home.event_desc')}</p><div className="mt-7 flex flex-wrap items-center gap-3"><Link href="/rankings#iran-tournaments" data-testid="button-join-event" className="btn-shine rounded-xl bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] px-4 py-2.5 text-xs font-extrabold text-[hsl(350_55%_12%)]">مشاهده جام و تقویم</Link><span className="flex items-center gap-1.5 text-xs text-[hsl(42_45%_93%/.6)]"><CalendarDays size={14} /> {formatNumber(lobby?.featuredEvent?.daysLeft)} {t('home.days_left')} </span></div></div>
          </section>
          <QuickMatch dark onFeedback={(kind, message) => setFeedback({ kind, message })} />
          <section className="reveal-3">
            <SectionHeader dark eyebrow={t('home.spectate_eyebrow')} title={t('home.live_title')} />
            {liveTables.length > 0 ? <div className="space-y-3">{liveTables.map((table) => (
              <Link key={table.id} href={`/table/${table.id}`} data-testid={`card-live-table-${table.id}`} className={`${panel} flex items-center justify-between gap-3 p-3.5 transition-transform hover:-translate-y-0.5`}>
                <div className={crest} />
                <div className="relative flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[hsl(42_88%_62%/.12)] text-[hsl(42_88%_62%)]"><Eye size={17} /></div>
                  <div className="min-w-0"><div className="truncate text-sm font-bold">{table.roomName}</div><div className="mt-1 truncate text-[10px] text-[hsl(42_45%_93%/.6)]">{table.playerNames.join(' · ')} {t('common.hand_dot')} {formatNumber(table.trick ?? 0)}</div></div>
                </div>
                <div className="relative text-left"><div className="text-[10px] font-bold text-[hsl(42_88%_62%)]">{t('home.watch')}</div><div className="text-[10px] text-[hsl(42_45%_93%/.6)]">{t('common.blue')} {formatNumber(table.teamScores?.blue ?? 0)} — {t('common.red')} {formatNumber(table.teamScores?.red ?? 0)}</div></div>
              </Link>
            ))}</div> : <div className="rounded-2xl border border-dashed border-[hsl(42_82%_58%/.35)] p-6 text-center text-xs text-[hsl(42_45%_93%/.6)]">{t('home.live_empty')}</div>}
          </section>
          <section className="reveal-3">
            <SectionHeader dark eyebrow={t('home.rooms_eyebrow')} title={t('home.rooms_title')} action={<Link href="/rooms" data-testid="link-view-all-rooms" className="flex items-center gap-1 text-xs font-bold text-[hsl(42_88%_62%)]">{t('home.all_rooms')}<ArrowLeft size={14} /></Link>} />
            <div className="space-y-3">{rooms.slice(0, 3).map((room) => <RoomRow dark key={room.id} room={room} onFeedback={(kind, message) => setFeedback({ kind, message })} />)}{!roomsQuery.isLoading && rooms.length === 0 && <EmptyState dark icon={LayoutGrid} title={t('home.rooms_empty_title')} detail={t('home.rooms_empty_detail')} href="/rooms" action={t('home.create_room')} />}{roomsQuery.isLoading && [1, 2, 3].map((n) => <Skeleton key={n} className="h-[74px]" />)}</div>
          </section>
        </div>
        <div className="space-y-7">
          <Link href="/pass" data-testid="link-pass-home" className="reveal-3 relative flex items-center justify-between gap-3 overflow-hidden rounded-2xl border border-[hsl(42_82%_58%/.35)] bg-[hsl(351_50%_11%)] p-4 text-[hsl(42_45%_93%)] transition-transform hover:-translate-y-0.5">
            <div className={crest} /><div className={khatam} />
            <div className="relative flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[hsl(42_88%_62%/.16)] text-[hsl(42_88%_62%)]"><Gift size={19} /></div><div><div className="text-xs font-extrabold">{t('rewards.teaser_title')}</div><div className="mt-0.5 text-[10px] text-[hsl(42_45%_93%/.6)]">{t('rewards.teaser_sub')}</div></div></div>
            <ArrowLeft size={16} className="relative text-[hsl(42_88%_62%)]" />
          </Link>
          <section className="reveal-4 relative overflow-hidden rounded-2xl border border-[hsl(42_82%_58%/.3)] bg-[hsl(351_50%_11%)] p-5 text-[hsl(42_45%_93%)]">
            <div className={crest} /><div className={khatam} />{watermark(Trophy)}
            <div className="relative"><SectionHeader dark eyebrow={t('common.this_week')} title={t('home.rank_title')} action={<Link href="/rankings" data-testid="link-view-rankings" className="text-xs font-bold text-[hsl(42_88%_62%)]">{t('home.view_all')}</Link>} /><div className="space-y-1">{rankings.slice(0, 4).map((entry, i) => <RankingRow dark key={`${entry.rank}-${entry.player}`} entry={entry} highlight={i === 0} />)}{rankingsQuery.isLoading && [1, 2, 3].map((n) => <Skeleton key={n} className="h-12" />)}</div></div>
          </section>
        </div>
      </div>
      {feedback && <Feedback {...feedback} onClose={() => setFeedback(undefined)} />}
    </Shell>
  );
}

function RoomRow({ room, onFeedback, dark = false }: { room: any; onFeedback: (kind: 'success' | 'error', message: string) => void; dark?: boolean }) {
  const t = useT();
  const { player } = useAuth();
  const myId = player?.id;
  const join = useJoinRoom();
  const ready = useSetRoomReady();
  const leave = useLeaveRoom();
  const start = useStartRoom();
  const botVote = useVoteRoomBotFill();
  const closeRoom = useCloseRoom();
  const kickMember = useKickRoomMember();
  const transferHost = useTransferRoomHost();
  const qc = useQueryClient();
  const [shareOpen, setShareOpen] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const handleJoin = () => join.mutate({ roomId: room.id }, { onSuccess: (joined) => { qc.invalidateQueries({ queryKey: getListRoomsQueryKey() }); qc.invalidateQueries({ queryKey: getGetRoomQueryKey(room.id) }); onFeedback('success', t('room.joined', { name: joined.name ?? room.name })); }, onError: (error) => onFeedback('error', errorText(error)) });
  const member = room.members?.find((item: any) => item.playerId === myId);
  const isHost = member && member.playerId === room.hostPlayerId;
  const updateRoom = (updated: any) => { qc.invalidateQueries({ queryKey: getListRoomsQueryKey() }); qc.setQueryData(getGetRoomQueryKey(room.id), updated); };
  const toggleReady = () => ready.mutate({ roomId: room.id, data: { ready: !member?.ready } }, { onSuccess: (updated) => { updateRoom(updated); onFeedback('success', updated.members?.find((item: any) => item.playerId === myId)?.ready ? t('room.ready_on') : t('room.ready_off')); }, onError: (error) => onFeedback('error', errorText(error)) });
  const leaveRoom = () => leave.mutate({ roomId: room.id }, { onSuccess: (updated) => { updateRoom(updated); onFeedback('success', t('room.left_room')); }, onError: (error) => onFeedback('error', errorText(error)) });
  const startRoom = () => start.mutate({ roomId: room.id }, { onSuccess: (updated) => { updateRoom(updated); onFeedback('success', t('room.all_ready')); }, onError: (error) => onFeedback('error', errorText(error)) });
  const allReady = room.members?.length === room.maxPlayers && room.members.every((item: any) => item.ready);
  const botFill = (room as any).botFill as { proposedAt: string; votes: Record<string, boolean> } | null | undefined;
  const myVote = botFill?.votes?.[myId as string];
  const approvals = botFill ? Object.keys(botFill.votes ?? {}).filter((id) => botFill.votes[id]).length : 0;
  const castBotVote = (approve: boolean) => botVote.mutate({ roomId: room.id, data: { approve } }, { onSuccess: (updated) => { updateRoom(updated); onFeedback('success', approve ? t('room.vote_recorded') : t('room.bot_declined')); }, onError: (error) => onFeedback('error', errorText(error)) });
  const isPrivate = (room as any).visibility === 'PRIVATE';
  const isFriendsRoom = (room as any).roomType === 'FRIENDS' || !(room as any).roomType;
  const waiting = room.status === 'در انتظار' || room.status === 'آماده‌ی شروع';
  const expiresAt = (room as any).expiresAt as string | null | undefined;
  const expiringSoon = !!expiresAt && waiting && new Date(expiresAt).getTime() - Date.now() < 5 * 60_000;
  const doCloseRoom = () => closeRoom.mutate({ roomId: room.id }, { onSuccess: () => { setConfirmClose(false); qc.invalidateQueries({ queryKey: getListRoomsQueryKey() }); onFeedback('success', t('rooms.close_room')); }, onError: (error) => onFeedback('error', errorText(error)) });
  const doKick = (playerId: string) => kickMember.mutate({ roomId: room.id, data: { playerId } }, { onSuccess: (updated) => { updateRoom(updated); onFeedback('success', t('rooms.kick')); }, onError: (error) => onFeedback('error', errorText(error)) });
  const doTransferHost = (playerId: string) => transferHost.mutate({ roomId: room.id, data: { playerId } }, { onSuccess: (updated) => { updateRoom(updated); onFeedback('success', t('rooms.make_host')); }, onError: (error) => onFeedback('error', errorText(error)) });
  const meta = dark ? 'text-[hsl(42_45%_93%/.6)]' : 'text-[hsl(var(--muted-foreground))]';
  const ghost = dark ? 'border border-[hsl(42_82%_58%/.35)]' : 'border border-[hsl(var(--border))]';
  return (
    <div data-testid={`card-room-${room.id}`} className={`flex flex-col gap-3 rounded-2xl border p-3.5 transition-transform hover:-translate-y-0.5 ${dark ? 'carpet-night relative overflow-hidden border-[hsl(42_82%_58%/.25)] text-[hsl(42_45%_93%)]' : 'border-[hsl(var(--border))] bg-[hsl(var(--card))] shadow-sm'}`}>
      {dark && <><div className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.07]" /><div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[hsl(42_88%_62%/.55)] to-transparent" /></>}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${dark ? 'bg-[hsl(42_88%_62%/.12)] text-[hsl(42_88%_62%)]' : 'bg-[hsl(var(--muted))] text-[hsl(var(--accent))]'}`}><Spade size={17} /></div>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold">{room.name}</div>
            <div className={`mt-1 flex flex-wrap items-center gap-2 text-[10px] ${meta}`}>
              <span>{room.mode === 'classic' ? t('room.mode_classic') : room.mode === 'shelem' ? t('room.mode_shelem') : room.mode}</span>
              <span className="h-1 w-1 rounded-full bg-[hsl(var(--border))]" />
              <span>{formatNumber(room.stake)} {t('room.entry_fee')}</span>
              {(room as any).description ? <span className="truncate">· {(room as any).description}</span> : null}
            </div>
          </div>
        </div>
        <div className="text-left">
          <div className="flex items-center justify-end gap-1.5 text-[10px] text-[hsl(var(--muted-foreground))]">
            {isPrivate && <span className="inline-flex items-center gap-1 rounded-md bg-[hsl(var(--accent)/.1)] px-1.5 py-0.5 font-extrabold text-[hsl(var(--accent))]"><Lock size={10} />{t('rooms.private_badge')}</span>}
            {!isPrivate && isFriendsRoom && <span className="inline-flex items-center gap-1 rounded-md bg-[hsl(var(--primary)/.08)] px-1.5 py-0.5 font-extrabold text-[hsl(var(--primary))]"><Globe size={10} />{t('rooms.public_badge')}</span>}
            <span>{t('status.' + room.status)}</span>
          </div>
          <div className="text-xs font-bold">{formatNumber(room.players)} / {formatNumber(room.maxPlayers)}</div>
        </div>
      </div>
      {expiringSoon && <div data-testid={`text-room-expiry-${room.id}`} className="rounded-lg bg-[hsl(var(--accent)/.08)] px-3 py-1.5 text-[10px] font-bold text-[hsl(var(--accent))]">⚠ {t('rooms.expiring_soon')}</div>}
      {botFill && room.status !== 'در حال بازی' && <div data-testid={`banner-bot-fill-${room.id}`} className='flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[hsl(var(--primary)/.4)] bg-[hsl(var(--primary)/.08)] px-3 py-2.5'><div className='text-[11px] font-bold text-[hsl(var(--primary))]'>{t('room.bot_fill_question', { approvals: formatNumber(approvals), total: formatNumber(room.members?.length ?? 0) })}</div>{myVote !== undefined ? <div className={`text-[10px] ${meta}`}>{t('room.awaiting_votes')}</div> : <div className='flex items-center gap-2'><button data-testid={`button-bot-approve-${room.id}`} onClick={() => castBotVote(true)} disabled={botVote.isPending} className='rounded-lg bg-[hsl(var(--primary))] px-3 py-1.5 text-[11px] font-extrabold text-[hsl(var(--primary-foreground))] disabled:opacity-50'>{t('common.approve')}</button><button data-testid={`button-bot-decline-${room.id}`} onClick={() => castBotVote(false)} disabled={botVote.isPending} className={`rounded-lg ${ghost} px-3 py-1.5 text-[11px] font-bold ${meta} disabled:opacity-50`}>{t('common.reject')}</button></div>}</div>}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[hsl(var(--border))] pt-3">
        <div className="flex -space-x-2 space-x-reverse">
          {(room.members ?? []).map((item: any) => (
            <div key={item.playerId} className="group relative">
              <div title={`${item.displayName}${item.ready ? t('common.ready_dot') : ''}`} className={`flex h-7 w-7 items-center justify-center rounded-full border-2 text-[9px] font-extrabold ${dark ? 'border-[hsl(350_44%_10%)]' : 'border-[hsl(var(--card))]'} ${item.ready ? (dark ? 'bg-emerald-400/10 text-emerald-300' : 'bg-emerald-100 text-emerald-700') : (dark ? 'bg-[hsl(351_60%_8%/.65)] text-[hsl(42_45%_93%/.7)]' : 'bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]')}`}>{item.displayName.slice(0, 1)}</div>
              {item.playerId === room.hostPlayerId && <div title={t('rooms.host_tag')} className="absolute -right-1 -top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[hsl(var(--accent))] text-white"><Crown size={9} /></div>}
              {isHost && waiting && item.playerId !== myId && (
                <div className="absolute -bottom-1 left-1/2 z-10 hidden -translate-x-1/2 gap-0.5 group-hover:flex">
                  <button data-testid={`button-kick-${item.playerId}-room-${room.id}`} title={t('rooms.kick')} onClick={() => doKick(item.playerId)} className="flex h-5 w-5 items-center justify-center rounded-full bg-destructive text-white"><UserMinus size={10} /></button>
                  <button data-testid={`button-makehost-${item.playerId}-room-${room.id}`} title={t('rooms.make_host')} onClick={() => doTransferHost(item.playerId)} className="flex h-5 w-5 items-center justify-center rounded-full bg-[hsl(var(--accent))] text-white"><Crown size={10} /></button>
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!member && <button data-testid={`button-join-room-${room.id}`} onClick={handleJoin} disabled={join.isPending || room.players >= room.maxPlayers || room.status === 'در حال بازی'} className="rounded-xl bg-[hsl(var(--primary))] px-3 py-2 text-xs font-extrabold text-[hsl(var(--primary-foreground))] disabled:opacity-45">{join.isPending ? '...' : t('room.join')}</button>}
          {member && isFriendsRoom && waiting && <button data-testid={`button-share-room-${room.id}`} onClick={() => setShareOpen(true)} className={`inline-flex items-center gap-1.5 rounded-xl ${ghost} px-3 py-2 text-xs font-bold ${meta}`}><Share2 size={13} />{t('rooms.share_room')}</button>}
          {member && isHost && waiting && (confirmClose
            ? <span className="inline-flex items-center gap-1.5">
                <button data-testid={`button-confirm-close-room-${room.id}`} onClick={doCloseRoom} disabled={closeRoom.isPending} className="rounded-xl bg-destructive px-3 py-2 text-xs font-extrabold text-white disabled:opacity-50">{closeRoom.isPending ? '...' : t('rooms.close_do')}</button>
                <button data-testid={`button-cancel-close-room-${room.id}`} onClick={() => setConfirmClose(false)} className={`rounded-xl ${ghost} px-3 py-2 text-xs font-bold ${meta}`}>{t('rooms.cancel')}</button>
              </span>
            : <button data-testid={`button-close-room-${room.id}`} onClick={() => setConfirmClose(true)} className="inline-flex items-center gap-1.5 rounded-xl border border-[hsl(var(--accent)/.4)] px-3 py-2 text-xs font-bold text-[hsl(var(--accent))]"><X size={13} />{t('rooms.close_room')}</button>)}
          {member && room.status !== 'در حال بازی' && <>
            <button data-testid={`button-ready-room-${room.id}`} onClick={toggleReady} disabled={ready.isPending} className={`rounded-xl px-3 py-2 text-xs font-extrabold ${member.ready ? (dark ? 'border border-emerald-400/40 bg-emerald-400/10 text-emerald-300' : 'border border-emerald-200 bg-emerald-50 text-emerald-700') : 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]'}`}>{ready.isPending ? '...' : member.ready ? t('room.cancel_ready') : t('common.im_ready')}</button>
            {member.playerId === room.hostPlayerId && <button data-testid={`button-start-room-${room.id}`} onClick={startRoom} disabled={start.isPending || !allReady} className="rounded-xl border border-[hsl(var(--accent)/.4)] px-3 py-2 text-xs font-extrabold text-[hsl(var(--accent))] disabled:opacity-40">{start.isPending ? '...' : t('room.start')}</button>}
            <button data-testid={`button-leave-room-${room.id}`} onClick={leaveRoom} disabled={leave.isPending} className={`rounded-xl ${ghost} px-3 py-2 text-xs font-bold ${meta}`}>{t('room.leave')}</button>
          </>}
          {member && room.status === 'در حال بازی' && <Link href={`/table/${room.id}`} className="rounded-xl bg-[hsl(var(--primary))] px-3 py-2 text-xs font-extrabold text-[hsl(var(--primary-foreground))]">{t('qm.enter_table')}</Link>}
        </div>
      </div>
      {shareOpen && <PrivateRoomInviteModal roomId={room.id} roomName={room.name} onClose={() => setShareOpen(false)} onFeedback={onFeedback} />}
    </div>
  );
}

function EmptyState({ icon: Icon, title, detail, href, action, dark = false }: { icon: typeof LayoutGrid; title: string; detail: string; href: string; action: string; dark?: boolean }) {
  return <div className={`flex flex-col items-center rounded-2xl border border-dashed p-8 text-center ${dark ? 'border-[hsl(42_82%_58%/.35)] text-[hsl(42_45%_93%)]' : 'border-[hsl(var(--border))]'}`}><Icon size={24} className={`mb-3 ${dark ? 'text-[hsl(42_88%_62%)]' : 'text-[hsl(var(--muted-foreground))]'}`} /><div className="text-sm font-bold">{title}</div><div className={`mt-1 text-xs ${dark ? 'text-[hsl(42_45%_93%/.6)]' : 'text-[hsl(var(--muted-foreground))]'}`}>{detail}</div><Link href={href} data-testid={`link-empty-${action}`} className={`mt-4 text-xs font-bold ${dark ? 'text-[hsl(42_88%_62%)]' : 'text-[hsl(var(--accent))]'}`}>{action}</Link></div>;
}

function PrivateRoomInviteModal({ roomId, roomName, onClose, onFeedback }: { roomId: string; roomName: string; onClose: () => void; onFeedback: (kind: 'success' | 'error', message: string) => void }) {
  const t = useT();
  const inviteQuery = useGetRoomInvite(roomId);
  const invite = inviteQuery.data;
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const copyValue = async (value: string, which: 'code' | 'link') => {
    try { await navigator.clipboard.writeText(value); setCopied(which); setTimeout(() => setCopied(null), 1800); }
    catch { onFeedback('error', t('rooms.copy_fail')); }
  };
  const doShare = async () => {
    if (!invite?.link) { onFeedback('error', t('rooms.copy_fail')); return; }
    const text = `${t('rooms.share_text', { name: roomName })}\n${invite.link}`;
    if (navigator.share) { try { await navigator.share({ text }); } catch { /* dismissed by user */ } }
    else { await copyValue(invite.link, 'link'); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[hsl(var(--sidebar)/.55)] p-5 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-3xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-6 shadow-2xl">
        <div className="mb-5 flex items-start justify-between">
          <div>
            <div className="mb-1 text-[10px] font-bold tracking-[.18em] text-[hsl(var(--accent))]">INVITE</div>
            <h2 className="font-display text-2xl">{t('rooms.invite_title')}</h2>
          </div>
          <button data-testid="button-close-share" onClick={onClose}><X size={19} /></button>
        </div>
        <p className="mb-4 text-[11px] leading-relaxed text-[hsl(var(--muted-foreground))]">{roomName} · {t('rooms.invite_hint')}</p>
        <div className="mb-3">
          <div className="mb-1.5 text-[10px] font-bold text-[hsl(var(--muted-foreground))]">{t('rooms.room_code')}</div>
          <div data-testid="text-private-room-code" className="mb-2 rounded-xl border border-dashed border-[hsl(var(--primary)/.5)] bg-[hsl(var(--primary)/.07)] px-3 py-2.5 text-center font-mono text-xl font-extrabold tracking-[.25em] text-[hsl(var(--primary))]">{invite?.code ?? '...'}</div>
          <button data-testid="button-copy-code" onClick={() => invite && copyValue(invite.code, 'code')} className="w-full rounded-xl border border-[hsl(var(--border))] px-3 py-2 text-xs font-bold">{copied === 'code' ? t('rooms.copied') : t('rooms.copy_code')}</button>
        </div>
        {invite?.link && (
          <div className="mb-3">
            <div className="mb-1.5 text-[10px] font-bold text-[hsl(var(--muted-foreground))]">{t('rooms.invite_link')}</div>
            <div className="mb-2 truncate rounded-xl bg-[hsl(var(--muted)/.6)] px-3 py-2 text-[10px] text-[hsl(var(--muted-foreground))]">{invite.link}</div>
            <div className="grid grid-cols-2 gap-2">
              <button data-testid="button-copy-link" onClick={() => copyValue(invite.link, 'link')} className="rounded-xl border border-[hsl(var(--border))] px-3 py-2 text-xs font-bold">{copied === 'link' ? t('rooms.copied') : t('rooms.copy_link')}</button>
              <button data-testid="button-share-telegram" onClick={doShare} className="rounded-xl bg-[hsl(var(--primary))] px-3 py-2 text-xs font-extrabold text-[hsl(var(--primary-foreground))]">{t('rooms.share_telegram')}</button>
            </div>
          </div>
        )}
        <button data-testid="button-enter-room" onClick={onClose} className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[hsl(var(--primary))] text-sm font-extrabold text-[hsl(var(--primary-foreground))]"><Play size={16} />{t('rooms.enter_room')}</button>
      </div>
    </div>
  );
}

function JoinByCodeModal({ onClose, onFeedback }: { onClose: () => void; onFeedback: (kind: 'success' | 'error', message: string) => void }) {
  const t = useT();
  const qc = useQueryClient();
  const [code, setCode] = useState('');
  const join = useJoinRoomByCode();
  const submit = () => {
    if (!code.trim()) return;
    join.mutate({ data: { code: code.trim() } }, {
      onSuccess: (room) => {
        qc.invalidateQueries({ queryKey: getListRoomsQueryKey() });
        onFeedback('success', t('room.joined', { name: room.name }));
        onClose();
      },
      onError: (error) => onFeedback('error', errorText(error)),
    });
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[hsl(var(--sidebar)/.55)] p-5 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-3xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-6 shadow-2xl">
        <div className="mb-5 flex items-start justify-between">
          <div>
            <div className="mb-1 text-[10px] font-bold tracking-[.18em] text-[hsl(var(--accent))]">ACCESS</div>
            <h2 className="font-display text-2xl">{t('rooms.join_by_code_title')}</h2>
          </div>
          <button data-testid="button-close-join-code" onClick={onClose}><X size={19} /></button>
        </div>
        <p className="mb-4 text-[11px] leading-relaxed text-[hsl(var(--muted-foreground))]">{t('rooms.join_by_code_hint')}</p>
        <input
          data-testid="input-join-code"
          value={code}
          onChange={(event) => setCode(event.target.value.toUpperCase())}
          onKeyDown={(event) => { if (event.key === 'Enter') submit(); }}
          maxLength={12}
          placeholder={t('rooms.code_placeholder')}
          className="mb-4 h-12 w-full rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-3 text-center font-mono text-lg font-extrabold tracking-[.25em] outline-none focus:ring-2 focus:ring-[hsl(var(--primary))]"
        />
        <button data-testid="button-join-by-code" disabled={join.isPending || !code.trim()} onClick={submit} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[hsl(var(--primary))] text-sm font-extrabold text-[hsl(var(--primary-foreground))] disabled:opacity-45">
          <KeyRound size={16} />{join.isPending ? '...' : t('rooms.join_by_code')}
        </button>
      </div>
    </div>
  );
}

/** Telegram deep link (?startapp=room_<token>): auto-join after auth (spec §33). */
function DeepLinkHandler() {
  const t = useT();
  const qc = useQueryClient();
  const [, setLocation] = useLocation();
  const join = useJoinRoomByToken();
  const handledRef = useRef(false);
  useEffect(() => {
    if (handledRef.current) return;
    const raw = String((window as unknown as { Telegram?: { WebApp?: { initDataUnsafe?: { start_param?: string } } } })?.Telegram?.WebApp?.initDataUnsafe?.start_param ?? '').trim();
    const match = /^room_([A-Za-z0-9_-]{8,})$/.exec(raw);
    if (!match) return;
    handledRef.current = true;
    const token = match[1];
    if (localStorage.getItem(`hokm_dl_${token}`)) return;
    localStorage.setItem(`hokm_dl_${token}`, '1');
    join.mutate({ token }, {
      onSuccess: (room) => {
        qc.invalidateQueries({ queryKey: getListRoomsQueryKey() });
        toast.success(t('room.joined', { name: room.name }));
        setLocation('/rooms');
      },
      onError: () => {
        toast.error(t('rooms.deep_link_invalid'));
        setLocation('/rooms');
      },
    });
  }, [join, qc, setLocation, t]);
  return null;
}

function Rooms() {
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string }>();
  const [openCreate, setOpenCreate] = useState(false);
  const [joinCodeOpen, setJoinCodeOpen] = useState(false);
  const [inviteRoom, setInviteRoom] = useState<{ id: string; name: string } | null>(null);
  const [name, setName] = useState('');
  const [mode, setMode] = useState('classic');
  const [stake, setStake] = useState('50');
  const [visibility, setVisibility] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  const [description, setDescription] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'classic'>('all');
  const t = useT();
  const { player } = useAuth();
  const myId = player?.id;
  const roomsQuery = useListRooms({ mine: true });
  const create = useCreateRoom();
  const qc = useQueryClient();
  const allRooms = roomsQuery.data ?? [];
  const matchesFilter = (room: any) => {
    if (filter === 'classic' && room.mode !== 'classic') return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return room.name.toLowerCase().includes(q) || String(room.code ?? '').toLowerCase().includes(q);
  };
  const myRooms = allRooms.filter((room: any) => room.members?.some((item: any) => item.playerId === myId));
  const openRooms = allRooms.filter((room: any) => !room.members?.some((item: any) => item.playerId === myId)).filter(matchesFilter);
  const createRoom = () => {
    if (!name.trim()) { setFeedback({ kind: 'error', message: 'نام اتاق را وارد کنید.' }); return; }
    create.mutate(
      { data: { name: name.trim(), mode, stake: Number(stake), visibility, ...(description.trim() ? { description: description.trim() } : {}) } },
      {
        onSuccess: (room) => {
          qc.invalidateQueries({ queryKey: getListRoomsQueryKey() });
          setOpenCreate(false);
          setName('');
          setDescription('');
          if ((room as any).visibility === 'PRIVATE') {
            setInviteRoom({ id: room.id, name: room.name });
          } else {
            setFeedback({ kind: 'success', message: `اتاق «${room.name}» ساخته شد.` });
          }
        },
        onError: (error) => setFeedback({ kind: 'error', message: errorText(error) }),
      },
    );
  };
  const roomSection = (rooms: any[], title: string, testid: string) => (
    <div className="mb-7" data-testid={testid}>
      <div className="mb-3 flex items-center gap-2 text-xs font-extrabold text-[hsl(var(--muted-foreground))]"><span className="h-1.5 w-1.5 rounded-full bg-[hsl(var(--accent))]" />{title}<span className="text-[10px] font-bold">({formatNumber(rooms.length)})</span></div>
      <div className="grid gap-3 lg:grid-cols-2">{rooms.map((room) => <RoomRow key={room.id} room={room} onFeedback={(kind, message) => setFeedback({ kind, message })} />)}</div>
    </div>
  );
  return (
    <Shell onFeedback={(kind, message) => setFeedback({ kind, message })}>
      <div className="reveal mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-2 text-[10px] font-extrabold tracking-[.2em] text-[hsl(var(--accent))]">{t('rooms.browser_kicker')}</div>
          <h1 className="font-display text-4xl">جای خودت را پیدا کن</h1>
          <p className="mt-2 text-sm text-[hsl(var(--muted-foreground))]">از بین میزهای باز دوستانه انتخاب کن، با کد بپیوند، یا رفقایت را دعوت کن.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button data-testid="button-join-by-code-open" onClick={() => setJoinCodeOpen(true)} className="flex items-center justify-center gap-2 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-4 py-3 text-sm font-extrabold text-[hsl(var(--foreground))]"><KeyRound size={16} />{t('rooms.join_by_code')}</button>
          <button data-testid="button-open-create-room" onClick={() => setOpenCreate(true)} className="flex items-center justify-center gap-2 rounded-xl bg-[hsl(var(--primary))] px-4 py-3 text-sm font-extrabold text-[hsl(var(--primary-foreground))]"><Plus size={18} /> ساخت اتاق جدید</button>
        </div>
      </div>
      <div className="mb-6"><QuickMatch onFeedback={(kind, message) => setFeedback({ kind, message })} /></div>
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 sm:max-w-xs">
          <Search size={16} className="absolute right-3 top-3 text-[hsl(var(--muted-foreground))]" />
          <input data-testid="input-search-rooms" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="جست‌وجوی اتاق یا کد..." className="h-11 w-full rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] pr-9 pl-3 text-sm outline-none ring-[hsl(var(--primary))] focus:ring-2" />
        </div>
        <button data-testid="button-filter-classic" onClick={() => setFilter(filter === 'classic' ? 'all' : 'classic')} className={'rounded-xl px-4 py-2.5 text-xs font-bold transition-colors ' + (filter === 'classic' ? 'border border-[hsl(var(--primary)/.45)] bg-[hsl(var(--primary)/.1)] text-[hsl(var(--primary))]' : 'border border-[hsl(var(--border))] bg-[hsl(var(--card))] text-[hsl(var(--muted-foreground))]')}>کلاسیک</button>
        <button data-testid="button-filter-all" onClick={() => setFilter('all')} className={'rounded-xl px-4 py-2.5 text-xs font-bold transition-colors ' + (filter === 'all' ? 'border border-[hsl(var(--primary)/.45)] bg-[hsl(var(--primary)/.1)] text-[hsl(var(--primary))]' : 'border border-[hsl(var(--border))] bg-[hsl(var(--card))] text-[hsl(var(--muted-foreground))]')}>همه میزها</button>
      </div>
      {roomsQuery.isError ? <ErrorBanner message="اتصال برقرار نشد؛ میزها را دوباره بخوان." onRetry={() => roomsQuery.refetch()} /> : <>
        {roomsQuery.isLoading ? <div className="grid gap-3 lg:grid-cols-2">{[1, 2, 3, 4].map((n) => <Skeleton key={n} className="h-[105px]" />)}</div> : <>
          {myRooms.length > 0 && roomSection(myRooms.filter((room: any) => !(room as any).closedAt), t('rooms.my_rooms'), 'section-my-rooms')}
          {roomSection(openRooms, t('rooms.open_rooms'), 'section-open-rooms')}
          {!roomsQuery.isLoading && allRooms.length === 0 && <div className="mt-3"><EmptyState icon={Spade} title={t('rooms.empty_title')} detail={t('rooms.empty_detail')} href="/rooms" action="ساخت اتاق" /></div>}
        </>}
      </>}
      {joinCodeOpen && <JoinByCodeModal onClose={() => setJoinCodeOpen(false)} onFeedback={(kind, message) => setFeedback({ kind, message })} />}
      {inviteRoom && <PrivateRoomInviteModal roomId={inviteRoom.id} roomName={inviteRoom.name} onClose={() => setInviteRoom(null)} onFeedback={(kind, message) => setFeedback({ kind, message })} />}
      {openCreate && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[hsl(var(--sidebar)/.55)] p-5 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-6 shadow-2xl">
            <div className="mb-6 flex items-start justify-between">
              <div>
                <div className="mb-1 text-[10px] font-bold tracking-[.18em] text-[hsl(var(--accent))]">میز تازه</div>
                <h2 className="font-display text-2xl">اتاقت را بچین</h2>
              </div>
              <button data-testid="button-close-create-room" onClick={() => setOpenCreate(false)}><X size={19} /></button>
            </div>
            <label className="mb-4 block text-xs font-bold">نام اتاق<input data-testid="input-room-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="مثلاً دورهمی پنجشنبه" className="mt-2 h-11 w-full rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-3 text-sm outline-none focus:ring-2 focus:ring-[hsl(var(--primary))]" /></label>
            <div className="mb-4 grid grid-cols-2 gap-3">
              <label className="text-xs font-bold">نوع بازی<select data-testid="select-room-mode" value={mode} onChange={(event) => setMode(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-3 text-sm"><option value="classic">کلاسیک</option><option value="quick">سریع</option><option value="shelem">شلم</option></select></label>
              <label className="text-xs font-bold">ورودی<select data-testid="select-room-stake" value={stake} onChange={(event) => setStake(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-3 text-sm"><option value="0">رایگان</option><option value="50">۵۰ سکه</option><option value="100">۱۰۰ سکه</option></select></label>
            </div>
            <div className="mb-2 text-xs font-bold">{t('rooms.visibility')}</div>
            <div className="mb-4 grid grid-cols-2 gap-2">
              <button type="button" data-testid="input-room-visibility-public" onClick={() => setVisibility('PUBLIC')} className={'flex items-start gap-2 rounded-xl border p-3 text-right transition-all active:scale-[.98] ' + (visibility === 'PUBLIC' ? 'border-[hsl(var(--primary)/.6)] bg-[hsl(var(--primary)/.1)]' : 'border-[hsl(var(--border))] bg-[hsl(var(--background))]')}>
                <Globe size={15} className={visibility === 'PUBLIC' ? 'text-[hsl(var(--primary))]' : 'text-[hsl(var(--muted-foreground))]'} />
                <span><span className="block text-xs font-extrabold">{t('rooms.vis_public_title')}</span><span className="mt-0.5 block text-[10px] text-[hsl(var(--muted-foreground))]">{t('rooms.vis_public_desc')}</span></span>
              </button>
              <button type="button" data-testid="input-room-visibility-private" onClick={() => setVisibility('PRIVATE')} className={'flex items-start gap-2 rounded-xl border p-3 text-right transition-all active:scale-[.98] ' + (visibility === 'PRIVATE' ? 'border-[hsl(var(--primary)/.6)] bg-[hsl(var(--primary)/.1)]' : 'border-[hsl(var(--border))] bg-[hsl(var(--background))]')}>
                <Lock size={15} className={visibility === 'PRIVATE' ? 'text-[hsl(var(--primary))]' : 'text-[hsl(var(--muted-foreground))]'} />
                <span><span className="block text-xs font-extrabold">{t('rooms.vis_private_title')}</span><span className="mt-0.5 block text-[10px] text-[hsl(var(--muted-foreground))]">{t('rooms.vis_private_desc')}</span></span>
              </button>
            </div>
            <label className="mb-4 block text-xs font-bold">{t('rooms.description_label')}<input data-testid="input-room-description" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={120} placeholder={t('rooms.description_placeholder')} className="mt-2 h-11 w-full rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-3 text-sm font-normal outline-none focus:ring-2 focus:ring-[hsl(var(--primary))]" /></label>
            {mode === 'shelem' && <div data-testid="section-shelem-rules" className="mb-4 rounded-xl border border-[hsl(var(--accent)/.35)] bg-[hsl(var(--accent)/.07)] p-3.5"><div className="mb-2 flex items-center gap-1.5 text-[11px] font-extrabold text-[hsl(var(--accent))]"><Sparkles size={13} />{t('shelem.rules_title')}</div><ul className="space-y-1.5 text-[11px] leading-relaxed text-[hsl(var(--muted-foreground))]">{[t('shelem.rules_bid'), t('shelem.rules_beat'), t('shelem.rules_hakem'), t('shelem.rules_contract')].map((line) => <li key={line} className="flex gap-2"><span className="text-[hsl(var(--accent))]">•</span><span>{line}</span></li>)}</ul></div>}
            <button data-testid="button-submit-create-room" disabled={create.isPending} onClick={createRoom} className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[hsl(var(--primary))] text-sm font-extrabold text-[hsl(var(--primary-foreground))]">{create.isPending ? 'در حال ساخت...' : <><Plus size={17} /> ساخت اتاق</>}</button>
          </div>
        </div>
      )}
      {feedback && <Feedback {...feedback} onClose={() => setFeedback(undefined)} />}
    </Shell>
  );
}

function LocaleToggle() {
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
          {code === 'fa' ? 'فارسی' : 'English'}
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
    <section data-testid="section-privacy" className="reveal mb-7 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5">
      <div className="mb-1 flex items-center gap-2.5 text-sm font-extrabold"><ShieldAlert size={17} className="text-[hsl(var(--accent))]" /><span>{t('privacy.title')}</span></div>
      <p className="mb-4 text-[11px] leading-6 text-[hsl(var(--muted-foreground))]">{t('privacy.hint')}</p>
      <div className="flex flex-wrap items-center gap-2.5">
        <button data-testid="button-export-data" disabled={exporting} onClick={doExport} className="inline-flex items-center gap-1.5 rounded-xl border border-[hsl(var(--border))] px-3 py-2 text-[11px] font-extrabold disabled:cursor-not-allowed disabled:opacity-45"><Download size={14} />{exporting ? t('privacy.exporting') : t('privacy.export')}</button>
        {confirming ? (
          <>
            <button data-testid="button-delete-account" onClick={doDelete} disabled={deleteAccount.isPending} className="inline-flex items-center gap-1.5 rounded-xl bg-destructive px-3 py-2 text-[11px] font-extrabold text-white disabled:opacity-45"><Trash2 size={14} />{deleteAccount.isPending ? t('privacy.deleting') : t('privacy.delete_confirm')}</button>
            <button data-testid="button-delete-cancel" onClick={() => setConfirming(false)} className="rounded-xl border border-[hsl(var(--border))] px-3 py-2 text-[11px] font-bold">{t('privacy.cancel')}</button>
          </>
        ) : (
          <button data-testid="button-delete-start" onClick={() => setConfirming(true)} className="text-[11px] font-bold text-destructive underline decoration-dotted underline-offset-4">{t('privacy.delete')}</button>
        )}
      </div>
    </section>
  );
}

function Profile() {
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

  return <Shell onFeedback={(kind, message) => setFeedback({ kind, message })}>{profile?.equippedBanner && <div data-testid="profile-banner" data-banner={profile.equippedBanner} className={`reveal mb-2 h-3 rounded-full bg-gradient-to-r ${profile.equippedBanner === 'banner-naqsh' ? 'from-sky-300 via-indigo-400 to-sky-300' : 'from-amber-200 via-orange-400 to-amber-200'}`} title={t('shop.banner_title')} />}<div className="reveal mb-7 flex flex-col gap-5 rounded-[26px] bg-[hsl(var(--sidebar))] p-6 text-[hsl(var(--sidebar-foreground))] sm:flex-row sm:items-center sm:p-8"><Avatar name={profile?.displayName ?? 'بازیکن میدان'} size="lg" online /><div className="flex-1"><div className="mb-1 text-[10px] font-bold tracking-[.2em] text-[hsl(var(--primary))]">پروفایل بازیکن</div><h1 data-testid="text-profile-name" className="font-display text-3xl">{profile?.displayName ?? 'بازیکن میدان'}</h1><div className="mt-1 text-xs text-[hsl(var(--sidebar-foreground)/.6)]">{profile?.handle ?? '@arena_player'} · {profile?.levelTitle ?? 'تازه‌وارد میدان'}</div>{profile && <div data-testid="achievements-collection" className="mt-1 text-xs text-[hsl(var(--sidebar-foreground)/.6)]">دستاوردها: {formatNumber(profile.achievementsUnlocked ?? 0)} از {formatNumber(profile.achievementsTotal ?? 0)} ({formatNumber(profile.achievementsPercent ?? 0)}٪)</div>}<div className="mt-5 max-w-md"><div className="mb-1.5 flex justify-between text-[10px] text-[hsl(var(--sidebar-foreground)/.6)]"><span>سطح {formatNumber(profile?.level)}</span><span>{formatNumber(profile?.xp)} / {formatNumber((profile?.xp ?? 0) + (profile?.xpToNext ?? 0))} تجربه</span></div><div className="h-2 overflow-hidden rounded-full bg-[hsl(var(--sidebar-foreground)/.14)]"><div className="h-full rounded-full bg-[hsl(var(--primary))] transition-all" style={{ width: `${progress}%` }} /></div></div></div><div className="flex gap-2"><div className="rounded-2xl border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--sidebar-accent)/.8)] px-4 py-3 text-center"><Coins size={17} className="mx-auto mb-1 text-[hsl(var(--primary))]" /><div className="text-sm font-extrabold">{formatNumber(profile?.coins)}</div><div className="text-[9px] text-[hsl(var(--sidebar-foreground)/.55)]">سکه</div></div><div className="rounded-2xl border border-[hsl(var(--sidebar-border))] bg-[hsl(var(--sidebar-accent)/.8)] px-4 py-3 text-center"><Gem size={17} className="mx-auto mb-1 text-[hsl(var(--accent))]" /><div className="text-sm font-extrabold">{formatNumber(profile?.gems)}</div><div className="text-[9px] text-[hsl(var(--sidebar-foreground)/.55)]">الماس</div></div></div></div>
      <section data-testid="section-settings" className="reveal mb-7 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5"><div className="flex items-center gap-2.5 text-sm font-extrabold"><Settings size={17} className="text-[hsl(var(--accent))]" /><span>{t('settings.language')}</span></div><LocaleToggle /></section>
      <section data-testid="section-accessibility" className="reveal mb-7 flex flex-col gap-4 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5">
        <div className="flex items-center gap-2.5 text-sm font-extrabold"><Accessibility size={17} className="text-[hsl(var(--accent))]" /><span>{t('settings.accessibility')}</span></div>
        <AccessibilityToggleRow setting="colorblind" testid="switch-colorblind" label={t('settings.colorblind')} hint={t('settings.colorblind_hint')} />
        <AccessibilityToggleRow setting="leftHanded" testid="switch-left-handed" label={t('settings.left_handed')} hint={t('settings.left_handed_hint')} />
        <SoundToggleRow label={t('settings.sfx')} hint={t('settings.sfx_hint')} />
      </section>
      <PrivacyCard onFeedback={(kind, message) => setFeedback({ kind, message })} />
      <div className="mt-4">
        <h3 className="mb-2 font-display text-lg text-foreground">حساب و امنیت</h3>
        <AccountLinkPanel mode="settings" />
      </div>
<div className="mb-7 grid grid-cols-2 gap-3 sm:grid-cols-4">{[{ label: 'امتیاز', value: profile?.rating, icon: Trophy }, { label: 'بُردهای بازی', value: profile?.wins, icon: Swords }, { label: 'کوت', value: profile?.koots, icon: Target }, { label: 'زنجیره برد', value: profile?.streak, icon: Zap }].map(({ label, value, icon: Icon }) => <div key={label} className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-4"><Icon size={17} className="mb-4 text-[hsl(var(--accent))]" /><div data-testid={`profile-stat-${label}`} className="text-xl font-extrabold">{query.isLoading ? <Skeleton className="h-6 w-14" /> : formatNumber(value)}</div><div className="mt-1 text-[11px] text-[hsl(var(--muted-foreground))]">{label}</div></div>)}</div>
      <div className="grid gap-7 lg:grid-cols-[1fr_1.3fr]">
        <PartnerCard onFeedback={(kind, message) => setFeedback({ kind, message })} />
        <section>
          <SectionHeader eyebrow="پیشرفت" title="دستاوردها" />
          <div className="grid grid-cols-2 gap-3">
            {achievementsQuery.isLoading && [1, 2, 3, 4].map((n) => <Skeleton key={n} className="h-32" />)}
            {achievements.map((achievement) => (
              <div key={achievement.id} data-testid={`achievement-${achievement.id}`} className={`rounded-2xl border p-4 ${achievement.unlocked ? 'border-[hsl(var(--primary)/.4)] bg-[hsl(var(--primary)/.09)]' : 'border-[hsl(var(--border))] bg-[hsl(var(--card))] opacity-80'}`}>
                <div className="mb-3 flex items-center justify-between"><Medal size={20} className={achievement.unlocked ? 'text-[hsl(var(--primary))]' : 'text-[hsl(var(--muted-foreground))]'} />{achievement.unlocked && <span className="rounded-lg bg-[hsl(var(--primary))] px-2 py-0.5 text-[9px] font-extrabold text-[hsl(var(--primary-foreground))]">باز شد</span>}</div>
                <div className="text-xs font-extrabold">{achievement.title}</div>
                <div className="mt-1 text-[10px] leading-5 text-[hsl(var(--muted-foreground))]">{achievement.description}</div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[hsl(var(--muted))]"><div className="h-full rounded-full bg-[hsl(var(--primary))]" style={{ width: `${Math.min(100, (achievement.progress / Math.max(achievement.target, 1)) * 100)}%` }} /></div>
                <div className="mt-1.5 flex justify-between text-[9px] text-[hsl(var(--muted-foreground))]"><span>{formatNumber(achievement.progress)} از {formatNumber(achievement.target)}</span><span className="flex items-center gap-1"><Coins size={10} /> {formatNumber(achievement.rewardCoins)}</span></div>
              </div>
            ))}
          </div>
        </section>
        <section>
          <SectionHeader eyebrow={summary ? `${formatNumber(summary.wins)} برد · ${formatNumber(summary.losses)} باخت` : undefined} title="تاریخچه مسابقه" action={<Link href="/rooms" data-testid="link-profile-play" className="text-xs font-bold text-[hsl(var(--accent))]">بازی تازه</Link>} />
          <div className="space-y-2">
            {historyQuery.isLoading && [1, 2, 3].map((n) => <Skeleton key={n} className="h-16" />)}
            {!historyQuery.isLoading && history.length === 0 && <div className="rounded-2xl border border-dashed border-[hsl(var(--border))] p-6 text-center text-xs text-[hsl(var(--muted-foreground))]">هنوز بازی کاملی تمام نکرده‌ای. اولین قهرمانی‌ات را بساز!</div>}
            {history.map((match) => <MatchHistory key={match.id} matchId={match.id} result={match.won ? 'برد' : 'باخت'} room={match.roomName} score={`${match.handsBlue} — ${match.handsRed}`} time={new Date(match.playedAt).toLocaleDateString('fa-IR')} />)}
          </div>
        </section>
      </div>
      
      <section className="mt-7">
        <SectionHeader eyebrow="کیف پول" title="گردش اخیر" action={<span className="text-xs font-bold text-[hsl(var(--muted-foreground))]">آخرین {formatNumber(transactions.length)} تراکنش</span>} />
        <div className="overflow-hidden rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))]">
          {transactionsQuery.isLoading && <div className="p-4"><Skeleton className="h-12" /></div>}
          {!transactionsQuery.isLoading && transactions.length === 0 && <div className="p-6 text-center text-xs text-[hsl(var(--muted-foreground))]">هنوز تراکنشی ثبت نشده؛ با اولین پاداش، گردش کیف‌ات اینجا می‌آید.</div>}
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

function MatchHistory({ result, room, score, time, matchId }: { result: string; room: string; score: string; time: string; matchId?: string }) {
  return <div data-testid={`match-history-${room}`} className="flex items-center gap-3 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3.5"><div className={`flex h-9 w-9 items-center justify-center rounded-xl ${result === 'برد' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>{result === 'برد' ? <ArrowUpLeft size={16} /> : <ArrowLeft size={16} />}</div><div className="min-w-0 flex-1"><div className="truncate text-xs font-bold">{room}</div><div className="mt-1 text-[10px] text-[hsl(var(--muted-foreground))]">{time}</div></div><div className="text-left"><div className={`text-xs font-extrabold ${result === 'برد' ? 'text-emerald-700' : 'text-red-700'}`}>{result}</div><div className="mt-1 text-[10px] font-bold text-[hsl(var(--muted-foreground))]">{score}</div></div>{matchId && <Link href={`/replay/${matchId}`} data-testid={`button-replay-${room}`} className="flex items-center gap-1 rounded-lg border border-[hsl(var(--border))] px-2 py-1.5 text-[9px] font-bold text-[hsl(var(--accent))]"><Play size={11} /> تماشا</Link>}</div>;
}

// ===== Ladder (2026-09-21) — real period boards, real trend chips ============

const LADDER_PERIODS = [
  { key: 'all', label: 'همه‌ی زمان‌ها' },
  { key: 'daily', label: 'روزانه' },
  { key: 'weekly', label: 'هفتگی' },
  { key: 'monthly', label: 'ماهانه' },
] as const;
type LadderPeriodKey = (typeof LADDER_PERIODS)[number]['key'];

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

const EQUIPPABLE_CATEGORIES = ['پشت کارت', 'میز', 'قاب آواتار', 'حباب گفتگو', 'جشن کوت', 'لوازم میز', 'بسته‌ی جمله‌ها', 'بنر پروفایل'];
const EQUIP_SLOT_BY_CATEGORY: Record<string, 'cardBack' | 'table' | 'frame' | 'chatBubble' | 'kootEffect' | 'tableProp' | 'phrasePack' | 'banner'> = {
  'پشت کارت': 'cardBack',
  'میز': 'table',
  'قاب آواتار': 'frame',
  'حباب گفتگو': 'chatBubble',
  'جشن کوت': 'kootEffect',
  // Phase 26 slots
  'لوازم میز': 'tableProp',
  'بسته‌ی جمله‌ها': 'phrasePack',
  'بنر پروفایل': 'banner',
};
/** Phase 26: display names for the table-prop chips (server ids -> label). */
const TABLE_PROP_NAMES: Record<string, string> = {
  'prop-samovar': 'سماور و قوری',
  'prop-tea-glass': 'استکان چای',
};

// ===== Store expansion (2026-09-21) — sections, artwork, payment sheet ======

const SHOP_SECTION_TABS = [
  { key: 'all', label: 'همه' },
  { key: 'tables', label: 'میزها' },
  { key: 'card_models', label: 'مدل کارت' },
  { key: 'currency', label: 'سکه و الماس' },
  { key: 'bundles', label: 'بسته‌های ویژه' },
  { key: 'more', label: 'آرایش بازیکن' },
] as const;

const REQUEST_STATE_LABELS: Record<string, { label: string; cls: string }> = {
  pending: { label: 'در انتظار بررسی', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' },
  contacted: { label: 'در گفت‌وگو با مدیریت', cls: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300' },
  approved: { label: 'تأیید شد — در انتظار پرداخت', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-400' },
  completed: { label: 'تحویل شد', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-400' },
  rejected: { label: 'رد شد', cls: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-400' },
  cancelled: { label: 'لغو شد', cls: 'bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]' },
};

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

type SeatView = {

  id: string;
  name: string;
  team: 'blue' | 'red';
  connected: boolean;
  isHakem: boolean;
  cardCount: number;
  position: 'bottom' | 'right' | 'top' | 'left';
  isMe: boolean;
  equippedCardBack: string | null;
  isBot: boolean;
  disconnectedAt: string | null;
};

/** Phase 21: shape + pattern suit badge, rendered in colorblind-safe mode. */
function SuitBadge({ suit, className = '' }: { suit: string; className?: string }) {
  return <span className={`cb-suit-badge ${className}`} data-cb-suit={suit}>{SUIT_SYMBOLS[suit] ?? suit}</span>;
}

/** Phase 21: one accessibility toggle row (persisted to localStorage). */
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

function Table() {
  const t = useT();
  const access = useAccessibilitySettings();
  const params = useParams<{ id: string }>();
  const id = params.id ?? '';
  const { player } = useAuth();
  const queryClient = useQueryClient();
  const tableQuery = useGetTableState(id);
  const festivalQuery = useGetWeeklyTournament({ query: { queryKey: getGetWeeklyTournamentQueryKey(), refetchInterval: 60000 } });
  const festivalTheme = festivalQuery.data?.joinedByMe && festivalQuery.data?.calendar?.active ? festivalQuery.data.theme : undefined;
  // Cosmetics are fetched once per session and cached for its lifetime.
  const inventoryQuery = useGetMyInventory({ query: { queryKey: getGetMyInventoryQueryKey(), refetchOnMount: 'always', refetchOnWindowFocus: 'always', refetchInterval: 5000 } as any });
  const equipped = inventoryQuery.data?.equipped;
  const playCard = usePlayCard();
  const chooseTrump = useChooseTrump();
  const placeBid = usePlaceBid();
  const rematchMutation = useRematchTable();
  const sendChat = useSendTableChat();
  const [selected, setSelected] = useState<string | null>(null);
  // Phase 15 motion state: flying played card, trick sweep, koot celebration.
  const prefersReducedMotion = useReducedMotion();
  const [flyingCard, setFlyingCard] = useState<any>(null);
  const [sweep, setSweep] = useState<{ cards: any[]; team: 'blue' | 'red' } | null>(null);
  const trickWatch = useRef<{ trick: number; blue: number; red: number; cards: any[] } | null>(null);
  const [message, setMessage] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string }>();
  const table = tableQuery.data;
  // Phase 29: short deal SFX whenever a new hand is dealt.
  useEffect(() => { if (table?.handNumber) sfx.play('deal'); }, [table?.handNumber]);
  const myId = table?.you || player?.id || '';
  const isSpectator = !!table?.isSpectator;
  const chat = table?.chatMessages ?? [];
  // Phase 26: viewer's own table prop + equipped quick-phrase pack.
  const mySeatRow = (table?.players ?? []).find((item: any) => item.playerId === myId);
  const myTableProp = mySeatRow?.equippedTableProp ?? null;
  const myPhrasePack = mySeatRow?.equippedPhrasePack ?? null;
  const quickPhrases = (table?.quickPhrases ?? []) as string[];

  useEffect(() => {
    if (!myId) return;
    const token = readStoredToken();
    const query = token ? `?access_token=${encodeURIComponent(token)}` : '';
    const source = new EventSource(`${apiBaseUrl}/api/tables/${id}/events${query}`);
    source.addEventListener('table-state', (event) => {
      const nextState = JSON.parse((event as MessageEvent).data);
      queryClient.setQueryData(getGetTableStateQueryKey(id), nextState);
    });
    return () => source.close();
  }, [id, myId, queryClient]);

  const seats: SeatView[] = (() => {
    const players = table?.players ?? [];
    const mySeat = players.find((item) => item.playerId === myId)?.seat ?? 0;
    const positions: SeatView['position'][] = ['bottom', 'right', 'top', 'left'];
    return [...players]
      .sort((a, b) => ((a.seat - mySeat + 4) % 4) - ((b.seat - mySeat + 4) % 4))
      .map((playerSeat: any, index: number) => ({
        id: playerSeat.playerId,
        name: playerSeat.playerId === myId ? t('common.you') : playerSeat.name,
        team: playerSeat.team,
        connected: playerSeat.connected,
        isHakem: playerSeat.playerId === table?.hakemId,
        cardCount: playerSeat.cardCount ?? 0,
        position: positions[index] ?? 'top',
        isMe: playerSeat.playerId === myId,
        equippedCardBack: playerSeat.equippedCardBack ?? null,
        isBot: playerSeat.isBot === true,
        disconnectedAt: playerSeat.disconnectedAt ?? null,
      }));
  })();

  const [clockNow, setClockNow] = useState(Date.now());
  useEffect(() => {
    if (!table?.turnStartedAt) return;
    const tick = setInterval(() => setClockNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [table?.turnStartedAt]);
  const turnSecondsLeft = table?.turnStartedAt
    ? Math.max(0, 30 - Math.floor((clockNow - new Date(table.turnStartedAt).getTime()) / 1000))
    : null;
  // Start the hint clock when THIS client first receives the five cards,
  // not at server deal time. No network mutation or auto-trump is scheduled.
  const [fiveCardReceipt, setFiveCardReceipt] = useState<{ handKey: string; at: number } | null>(null);
  const fiveCardHandKey = `${table?.id}:${table?.handNumber}:${table?.turnStartedAt}`;
  const eligibleForBotPrompt = table?.awaitingTrump && !table?.bidding
    && table?.hakemId === myId && (table?.hand?.length ?? 0) === 5
    && table?.players?.some((seat: any) => seat.isBot);
  useEffect(() => {
    setFiveCardReceipt(eligibleForBotPrompt ? { handKey: fiveCardHandKey, at: Date.now() } : null);
  }, [eligibleForBotPrompt, fiveCardHandKey]);
  const showBotTrumpPrompt = !!eligibleForBotPrompt
    && fiveCardReceipt?.handKey === fiveCardHandKey
    && clockNow - fiveCardReceipt.at >= 5000;
  // Detect a completed trick (counter advanced with a full 4-card trick on
  // screen) and sweep the played cards toward the team that took it.
  useEffect(() => {
    if (!table) {
      trickWatch.current = null;
      return;
    }
    const prev = trickWatch.current;
    const current = {
      trick: table.trick ?? 0,
      blue: table.teamScores?.blue ?? 0,
      red: table.teamScores?.red ?? 0,
      cards: [...(table.currentTrick ?? [])],
    };
    if (prev && current.trick > prev.trick && prev.cards.length >= 4 && !prefersReducedMotion) {
      const team: 'blue' | 'red' = current.blue > prev.blue ? 'blue' : 'red';
      setSweep({ cards: prev.cards, team }); sfx.play('collect');;
    }
    trickWatch.current = current;
  }, [table, prefersReducedMotion]);
  // A koot is a match that ended 7 hands to 0 (client-side, from state).
  const kootTeam = table?.matchWinner
    ? ((table.matchWinner === 'blue' ? (table.handsWon?.red ?? 0) : (table.handsWon?.blue ?? 0)) === 0 ? table.matchWinner : null)
    : null;
  const hand = table?.hand ?? [];
  const isMyTurn = !!table && table.currentTurn === myId && table.status === 'در جریان';
  const matchOver = table?.status === 'پایان بازی';
  const finished = table?.status === 'پایان دست' || matchOver;
  const hakemSeat = seats.find((seat) => seat.isHakem);
  const currentPlayerName = seats.find((seat) => seat.id === table?.currentTurn)?.name;

  const play = () => {
    if (selected === null) {
      setFeedback({ kind: 'error', message: t('table.select_first') });
      return;
    }
    const card = hand.find((item) => item.id === selected);
    if (!card) return;
    // Lift-and-fly overlay only; the real state transition is untouched.
    if (!prefersReducedMotion) setFlyingCard(card);
    playCard.mutate(
      { tableId: id, data: { cardId: card.id } },
      {
        onSuccess: (updated) => {
          queryClient.setQueryData(getGetTableStateQueryKey(id), updated);
          setFeedback({ kind: 'success', message: t('table.card_played', { rank: card.rank }) });
          setSelected(null);
        },
        onError: (error) => setFeedback({ kind: 'error', message: errorText(error) }),
      },
    );
  };

  const submitBid = (body: { amount?: number; pass?: boolean }) => {
    placeBid.mutate(
      { tableId: id, data: body },
      {
        onSuccess: (updated) => {
          queryClient.setQueryData(getGetTableStateQueryKey(id), updated);
          setFeedback({ kind: 'success', message: body.pass ? t('shelem.pass') : t('shelem.highest_bid', { n: body.amount ?? 0 }) });
        },
        onError: (error) => setFeedback({ kind: 'error', message: errorText(error) }),
      },
    );
  };

  const declareTrump = (suit: string) => {
    chooseTrump.mutate(
      { tableId: id, data: { suit } },
      {
        onSuccess: (updated) => {
          queryClient.setQueryData(getGetTableStateQueryKey(id), updated);
          setFeedback({ kind: 'success', message: t('table.trump_chosen', { suit: t('suit.' + suit) }) });
        },
        onError: (error) => setFeedback({ kind: 'error', message: errorText(error) }),
      },
    );
  };

  const sendQuickPhrase = (index: number) => {
    if (!myPhrasePack) return;
    sendChat.mutate(
      { tableId: id, data: { phraseId: `${myPhrasePack}:${index}` } },
      {
        onSuccess: (updated) => {
          queryClient.setQueryData(getGetTableStateQueryKey(id), updated);
        },
        onError: (error) => setFeedback({ kind: 'error', message: errorText(error) }),
      },
    );
  };

  const send = () => {
    if (!message.trim()) return;
    sendChat.mutate(
      { tableId: id, data: { text: message.trim() } },
      {
        onSuccess: (updated) => {
          queryClient.setQueryData(getGetTableStateQueryKey(id), updated);
          setMessage('');
        },
        onError: (error) => setFeedback({ kind: 'error', message: errorText(error) }),
      },
    );
  };

  const startRematch = () => {
    rematchMutation.mutate(
      { tableId: id },
      {
        onSuccess: (updated) => {
          queryClient.setQueryData(getGetTableStateQueryKey(id), updated);
          setSelected(null);
          setFeedback({ kind: 'success', message: t('table.new_hand') });
        },
        onError: (error) => setFeedback({ kind: 'error', message: errorText(error) }),
      },
    );
  };

  if (tableQuery.isLoading) {
    return <Shell><div className="flex min-h-[50vh] items-center justify-center"><Skeleton className="h-96 w-full max-w-4xl" /></div></Shell>;
  }

  if (!table) {
    return (
      <Shell onFeedback={(kind, text) => setFeedback({ kind, message: text })}>
        <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-center">
          <div className="text-sm font-bold">{t('table.not_found')}</div>
          <Link href="/rooms" data-testid="link-back-rooms-empty" className="text-xs font-bold text-[hsl(var(--accent))]">{t('table.back_rooms')}</Link>
        </div>
      </Shell>
    );
  }

  const seatNode = (seat: SeatView | undefined) => {
    if (!seat) return null;
    const chip = (text: string) => <span className={`rounded-lg px-2 py-0.5 text-[9px] font-extrabold ${seat.team === 'blue' ? 'bg-[hsl(var(--primary)/.25)] text-[hsl(var(--primary))]' : 'bg-[hsl(var(--accent)/.22)] text-[hsl(var(--accent))]'}`}>{text}</span>;
    return (
      <div className={`flex flex-col items-center gap-1.5 ${seat.position === 'right' ? 'absolute right-0 top-1/2 -translate-y-1/2' : seat.position === 'left' ? 'absolute left-0 top-1/2 -translate-y-1/2' : ''}`}>
        <span className={table?.currentTurn === seat.id && !finished ? 'turn-pulse block p-0.5' : 'block p-0.5'}><Avatar name={seat.name} size="sm" online={seat.connected} /></span>
        <div className="whitespace-nowrap rounded-xl bg-[hsl(var(--sidebar)/.65)] px-2.5 py-1 text-[10px] font-bold">
          {seat.name} {seat.isHakem && <span className="hakem-badge" title={t('table.hakem')}><Crown size={11} /></span>} {chip(seat.team === 'blue' ? t('common.blue') : t('common.red'))} {seat.isBot && <span data-testid={`badge-bot-${seat.id}`} className="rounded-lg bg-[hsl(var(--sidebar-foreground)/.15)] px-2 py-0.5 text-[9px] font-extrabold text-[hsl(var(--sidebar-foreground)/.8)]">{t('room.bot')}</span>} {!seat.isBot && seat.disconnectedAt && <span data-testid={`badge-waiting-${seat.id}`} title={t('status.grace')} className="rounded-lg bg-amber-400/25 px-2 py-0.5 text-[9px] font-extrabold text-amber-200">{t('status.waiting_return')}</span>}
        </div>
        {seat.cardCount > 0 && <div data-card-back={seat.equippedCardBack ?? undefined} data-testid={`seat-cards-${seat.id}`} className="flex h-5 items-center">{Array.from({ length: Math.min(seat.cardCount, 13) }).map((_, cardIndex) => <span key={cardIndex} className="mini-card-back h-5 w-3 rounded-[3px] border border-[hsl(var(--sidebar-foreground)/.3)]" />)}</div>}
        <div className="text-[9px] text-[hsl(var(--sidebar-foreground)/.6)]">{formatNumber(seat.cardCount)} {t('common.cards')} </div>
        {table?.currentTurn === seat.id && !finished && <span className="pulse-dot h-2 w-2 rounded-full bg-emerald-400" />}
      </div>
    );
  };

  const trickCards = table?.currentTrick?.length
    ? <div className="absolute bottom-20 left-1/2 flex -translate-x-1/2 items-end gap-1.5">
        {table.currentTrick.map((played: any) => {
          const seat = table.players.find((item: any) => item.playerId === played.playerId);
          const rel = seats.findIndex((item) => item.id === played.playerId);
          const offsets: Record<number, string> = { 0: 'translate-y-16', 1: '-translate-x-20', 2: '-translate-y-14', 3: 'translate-x-20' };
          return (
            <div key={`${played.playerId}-${played.card.id}`} className={`flex flex-col items-center gap-1 ${offsets[rel < 0 ? 2 : rel] ?? ''}`}>
              <div className={`trick-card-pop flex h-14 w-10 items-center justify-center rounded-lg border bg-[#fbf7ed] text-[10px] font-extrabold shadow-lg ${played.card.color === 'red' ? 'text-[hsl(var(--suit-red))]' : 'text-[hsl(var(--suit-black))]'}`}>
                {played.card.rank}<span className="mx-0.5 inline-flex items-center text-[9px]">{access.colorblind && <SuitBadge suit={played.card.suit} className="mr-0.5 scale-[.7]" />}{played.card.suit}</span>
              </div>
              <span className="max-w-12 truncate text-[8px] text-[hsl(var(--sidebar-foreground)/.6)]">{seat?.playerId === myId ? t('common.you') : played.playerName}</span>
            </div>
          );
        })}
      </div>
    : <div className="absolute bottom-20 left-1/2 -translate-x-1/2 whitespace-nowrap text-[9px] text-[hsl(var(--sidebar-foreground)/.45)]">{finished ? t('table.hand_over') : t('table.hand_started_by') + (seats.find((seat) => seat.id === table?.leaderId)?.name ?? t('table.hakem'))}</div>;

  const bidding = table?.bidding;
  const currentBidderSeat = seats.find((seat) => seat.id === bidding?.currentBidderId);
  const isMyBid = !!bidding && bidding.status === 'open' && bidding.currentBidderId === myId && !isSpectator;
  const biddingPanel = !bidding ? null : bidding.status === 'open' ? (
    <div data-testid="panel-shelem-bid" className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-extrabold"><Sparkles size={16} className="text-[hsl(var(--primary))]" />{t('shelem.auction_title')}</div>
        <span className="rounded-lg bg-[hsl(var(--muted))] px-2 py-1 text-[10px] font-bold">{bidding.highestBid != null ? t('shelem.highest_bid', { n: formatNumber(bidding.highestBid) }) : t('shelem.no_bid_yet')}</span>
      </div>
      {isMyBid ? (
        <>
          <div className="mb-2 text-xs font-bold">{t('shelem.your_call')}</div>
          <div className="grid grid-cols-4 gap-2" data-testid="shelem-bid-buttons">
            {[7, 8, 9, 10, 11, 12, 13].map((n) => (
              <button key={n} data-testid={`button-bid-${n}`} disabled={placeBid.isPending || (bidding.highestBid != null && n <= (bidding.highestBid ?? 0))} onClick={() => submitBid({ amount: n })} className="rounded-xl bg-[hsl(var(--primary))] px-2 py-2 text-xs font-extrabold text-[hsl(var(--primary-foreground))] disabled:opacity-35">{formatNumber(n)}</button>
            ))}
            <button data-testid="button-bid-pass" disabled={placeBid.isPending} onClick={() => submitBid({ pass: true })} className="rounded-xl border border-[hsl(var(--border))] px-3 py-2 text-xs font-bold text-[hsl(var(--muted-foreground))] disabled:opacity-50">{t('shelem.pass')}</button>
          </div>
        </>
      ) : (
        <div className="rounded-xl bg-[hsl(var(--muted))] p-3 text-xs">{t('shelem.waiting_bid', { name: currentBidderSeat?.name ?? '—' })}</div>
      )}
    </div>
  ) : (
    <div data-testid="panel-shelem-contract" className="flex items-center gap-2 rounded-2xl border border-[hsl(var(--primary)/.4)] bg-[hsl(var(--primary)/.08)] px-4 py-2.5 text-[11px] font-extrabold text-[hsl(var(--primary))]"><Sparkles size={14} />{t('shelem.contract_line', { n: formatNumber(bidding.target ?? 0), team: t(bidding.contractTeam === 'blue' ? 'common.blue' : 'common.red') })}</div>
  );

  const trumpPanel = (
    <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-4">
      <div className="mb-4 flex items-center justify-between"><div className="flex items-center gap-2 text-sm font-extrabold"><Sparkles size={16} className="text-[hsl(var(--primary))]" />{t('table.trump_header')}</div><span data-testid="text-trick-counter" className="rounded-lg bg-[hsl(var(--muted))] px-2 py-1 text-[10px] font-bold">{formatNumber(table?.trick ?? 0)} / {formatNumber(table?.totalTricks ?? 13)}</span></div>
      {table?.awaitingTrump ? (
        <div className="space-y-2">
          {myId === table.hakemId ? (
            <>
              <div className="text-xs font-bold">{t('table.you_are_hakem')}</div>
              {showBotTrumpPrompt && <div data-testid="bot-trump-prompt" role="status" className="rounded-xl bg-[hsl(var(--muted))] p-2.5 text-xs">{t('table.bot_trump_prompt')}</div>}
              <div className="grid grid-cols-2 gap-2" data-testid="trump-choices">
                {['دل', 'خشت', 'پیک', 'گشنیز'].map((suit) => (
                  <button key={suit} data-testid={`button-trump-${suit}`} disabled={chooseTrump.isPending} onClick={() => declareTrump(suit)} className="rounded-xl bg-[hsl(var(--primary))] px-3 py-2.5 text-xs font-extrabold text-[hsl(var(--primary-foreground))] disabled:opacity-50">{t('suit.' + suit)}</button>
                ))}
              </div>
            </>
          ) : (
            <div className="rounded-xl bg-[hsl(var(--muted))] p-3 text-xs">{t('table.waiting_trump', { hakem: hakemSeat?.name ?? t('table.hakem') })}</div>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-3 rounded-xl bg-[hsl(var(--sidebar))] p-3 text-[hsl(var(--sidebar-foreground))]"><div className="flex h-11 w-11 items-center justify-center gap-1 rounded-xl border border-[hsl(var(--accent)/.45)] bg-[hsl(var(--accent)/.15)] text-lg font-bold text-[hsl(var(--accent))]">{access.colorblind && table?.trumpSuit ? <SuitBadge suit={table.trumpSuit} /> : null}{table?.trumpSuit ? t('suit.' + table.trumpSuit) : '—'}</div><div><div className="text-sm font-bold">{t('table.trump_word')} {table?.trumpSuit ? t('suit.' + table.trumpSuit) : '—'}</div><div className="mt-1 text-[10px] text-[hsl(var(--sidebar-foreground)/.55)]">{t('table.hakem_colon')} {hakemSeat?.name ?? '—'}</div></div></div>
      )}
    </div>
  );

  return (
    <Shell onFeedback={(kind, text) => setFeedback({ kind, message: text })}>
      <div className="reveal mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/rooms" data-testid="link-back-rooms" className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-2"><ChevronRight size={18} /></Link>
          <div><div className="text-[10px] font-extrabold tracking-[.2em] text-[hsl(var(--accent))]">{t('table.eyebrow')}</div><h1 data-testid="text-table-name" className="font-display text-2xl">{table?.roomName ?? t('table.default_name')}</h1></div>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-3 py-2 text-xs font-bold">
          <span className={`pulse-dot h-2 w-2 rounded-full ${finished ? 'bg-amber-500' : 'bg-emerald-500'}`} /> {t('table.hand_of_match', { n: formatNumber(table?.handNumber ?? 1), blue: formatNumber(table?.handsWon?.blue ?? 0), red: formatNumber(table?.handsWon?.red ?? 0) })} <span className="text-[hsl(var(--muted-foreground))]">·</span> {t('table.room_code', { code: table?.code ?? '—' })}
        </div>
        {isSpectator && <div data-testid="badge-spectator" className="flex items-center gap-1.5 rounded-xl border border-[hsl(var(--accent)/.4)] bg-[hsl(var(--card))] px-3 py-2 text-xs font-extrabold text-[hsl(var(--accent))]"><Eye size={14} />{t('table.spectator_badge')}</div>}
        {table?.ranked === 1 && <div data-testid="badge-ranked" className="flex items-center gap-1.5 rounded-xl border border-[hsl(var(--primary)/.5)] bg-[hsl(var(--primary)/.1)] px-3 py-2 text-xs font-extrabold text-[hsl(var(--primary))]"><Swords size={14} />{t('qm.ranked')}</div>}
        {(table?.stake ?? 0) > 0 && <div data-testid="badge-stake" className="flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-50 px-3 py-2 text-xs font-extrabold text-amber-700 dark:bg-amber-950 dark:text-amber-300"><Coins size={14} /> {t('table.stake_badge', { coins: formatNumber(table?.stake ?? 0) })}</div>}
      </div>
      {matchOver && (
        <div data-testid="banner-match-result" className="reveal mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[hsl(var(--primary)/.5)] bg-[hsl(var(--primary)/.08)] p-5">
          <div className="flex items-center gap-3">
            <Crown size={26} className="text-[hsl(var(--primary))]" />
            <div>
              <div className="text-base font-extrabold">{t('table.match_champion', { team: table?.matchWinner === 'blue' ? t('common.blue') : t('common.red') })}</div>
              <div className="mt-0.5 text-[11px] text-[hsl(var(--muted-foreground))]">{t('table.hands_score', { blue: formatNumber(table?.handsWon?.blue ?? 0), red: formatNumber(table?.handsWon?.red ?? 0) })} · {t('table.rewards_paid')}</div>
            </div>
          </div>
          {!isSpectator && <button data-testid="button-rematch-table" disabled={rematchMutation.isPending} onClick={startRematch} className="flex items-center gap-2 rounded-xl bg-[hsl(var(--primary))] px-4 py-2.5 text-xs font-extrabold text-[hsl(var(--primary-foreground))] disabled:opacity-50"><RefreshCw size={15} /> {rematchMutation.isPending ? t('common.preparing') : t('table.rematch')}</button>}
        </div>
      )}
      {matchOver && (
        <div data-testid="celebration-overlay" className="celebrate-overlay pointer-events-none" aria-hidden="true">
          {kootTeam ? (
            <div className="absolute inset-0 flex items-center justify-center">
              {equipped?.kootEffect === 'effect-simorgh' && !prefersReducedMotion && Array.from({ length: 18 }, (_, i) => {
                const angle = (i / 18) * Math.PI * 2;
                return <motion.span key={i} className="koot-feather" style={{ left: '50%', top: '44%' }} initial={{ opacity: 0, scale: 0.2, x: 0, y: 0 }} animate={{ opacity: [0, 1, 0], scale: [0.3, 1.2, 0.85], x: Math.cos(angle) * 260, y: Math.sin(angle) * 190, rotate: (i / 18) * 360 }} transition={{ duration: 1.7, ease: 'easeOut', delay: i * 0.015 }} />;
              })}
              <motion.div data-testid="koot-banner" className="koot-banner" initial={prefersReducedMotion ? false : { scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 15 }}>
                <span className="font-display text-4xl">{t('table.koot')}</span>
                <span className="text-xs font-extrabold">{t('table.koot_score')} {equipped?.kootEffect === 'effect-simorgh' ? t('table.koot_simorgh') : ''}</span>
              </motion.div>
            </div>
          ) : Array.from({ length: 18 }, (_, i) => <span key={i} className="celebrate-piece" style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 6) * 0.18}s` }} />)}
        </div>
      )}
      {finished && !matchOver && (
        <div data-testid="banner-hand-result" className="reveal mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[hsl(var(--accent)/.4)] bg-[hsl(var(--card))] p-4">
          <div className="flex items-center gap-3">
            <Trophy size={20} className="text-[hsl(var(--accent))]" />
            <div>
              <div className="text-sm font-extrabold">{t('table.hand_won', { n: formatNumber(table?.handNumber ?? 1), team: table?.winners === 'blue' ? t('common.blue') : t('common.red') })}</div>
              <div className="mt-0.5 text-[10px] text-[hsl(var(--muted-foreground))]">{t('table.hands_line', { blue: formatNumber(table?.handsWon?.blue ?? 0), red: formatNumber(table?.handsWon?.red ?? 0) })} · {t('table.first_to_seven')}</div>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs font-bold text-[hsl(var(--muted-foreground))]"><RefreshCw size={14} className="animate-spin" />{t('table.next_hand_auto')}</div>
        </div>
      )}
      {!finished && turnSecondsLeft !== null && (
        <div data-testid="text-turn-countdown" className="mb-4 flex items-center gap-2 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-3 py-2 text-xs font-bold">
          <Clock3 size={15} className="text-[hsl(var(--primary))]" />
          <span>{t('table.turn_countdown', { name: currentPlayerName ?? '—', n: formatNumber(turnSecondsLeft) })}</span>
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[hsl(var(--muted))]"><span className="block h-full rounded-full bg-[hsl(var(--primary))] transition-all" style={{ width: `${(turnSecondsLeft / 30) * 100}%` }} /></span>
        </div>
      )}
      <div className="grid gap-4 xl:grid-cols-[1fr_290px]">
        <section data-table-skin={equipped?.table ?? undefined} className="table-felt relative min-h-[650px] overflow-hidden rounded-[30px] border-8 border-[hsl(var(--primary)/.17)] p-4 text-[hsl(var(--sidebar-foreground))] sm:p-7">
          <div className="pointer-events-none absolute inset-0 z-0"><div className="absolute left-1/2 top-1/2 h-[88%] w-[86%] -translate-x-1/2 -translate-y-1/2 rounded-[40%] border border-[hsl(var(--primary)/.2)]" /><div className="felt-landing pointer-events-none absolute bottom-12 left-1/2 z-0 h-[112px] w-[250px] -translate-x-1/2 rounded-[50%]" /></div>
          {festivalTheme && <div data-testid="festival-table-decoration" data-festival={festivalTheme} className="festival-table-decoration pointer-events-none absolute inset-0 z-[1]"><div className="absolute bottom-8 left-5 w-20 opacity-30"><FestivalArtwork theme={festivalTheme}/></div><span className="absolute bottom-4 right-5 rounded-full bg-[hsl(350_44%_10%/.85)] px-3 py-1 text-[9px] text-[hsl(42_45%_93%)]">{festivalQuery.data?.calendar?.active?.name} · جام جشن</span></div>}
          <div className="felt-vignette pointer-events-none absolute inset-0 z-[1]" />
          {myTableProp && (
            <div data-testid="table-prop" data-prop={myTableProp} className="absolute left-4 top-4 z-10 flex items-center gap-1.5 rounded-xl border border-[hsl(var(--primary)/.3)] bg-[hsl(var(--sidebar)/.72)] px-2.5 py-1.5 text-[10px] font-bold">
              {myTableProp === 'prop-samovar' ? <Flame size={13} className="text-[hsl(var(--accent))]" /> : <Coffee size={13} className="text-[hsl(var(--primary))]" />}
              {TABLE_PROP_NAMES[myTableProp] ?? myTableProp}
            </div>
          )}
          <AnimatePresence>
            {flyingCard && !prefersReducedMotion && (
              <motion.div key={`fly-${flyingCard.id}`} className="pointer-events-none absolute bottom-28 left-1/2 z-20" initial={{ x: '-50%', y: 0, scale: 1, opacity: 1 }} animate={{ x: '-50%', y: -190, scale: 0.72, opacity: 0.85 }} exit={{ opacity: 0 }} transition={{ duration: 0.4, ease: 'easeOut' }} onAnimationComplete={() => setFlyingCard(null)}>
                <div className={`flex h-[116px] w-[48px] flex-col items-center justify-between rounded-xl border-2 border-[hsl(var(--sidebar)/.18)] bg-[#fbf7ed] p-1.5 text-[hsl(var(--suit-black))] shadow-2xl ${flyingCard.color === 'red' ? 'text-[hsl(var(--suit-red))]' : ''}`}><span className="self-start text-[10px] font-extrabold">{flyingCard.rank}</span><span className="flex flex-col items-center gap-0.5">{access.colorblind && <SuitBadge suit={flyingCard.suit} />}<span className="font-display text-base">{flyingCard.suit}</span></span><span className="self-end rotate-180 text-[9px] font-extrabold">{flyingCard.rank}</span></div>
              </motion.div>
            )}
          </AnimatePresence>
          {sweep && (
            <div className="pointer-events-none absolute bottom-20 left-1/2 z-20 -translate-x-1/2">
              {sweep.cards.map((sweepCard, sweepIndex) => (
                <motion.span key={sweepCard.id} className="absolute flex h-14 w-10 items-center justify-center rounded-lg border bg-[#fbf7ed] text-[10px] font-extrabold text-[hsl(var(--suit-black))] shadow-lg" style={{ right: `${sweepIndex * 14}px` }} initial={{ x: 0, y: 0, opacity: 0.95, rotate: 0 }} animate={{ x: sweep.team === 'blue' ? -300 : 300, y: -70, opacity: 0, rotate: sweep.team === 'blue' ? -35 : 35 }} transition={{ duration: 0.6, ease: [0.4, 0, 1, 1], delay: sweepIndex * 0.02 }} onAnimationComplete={sweepIndex === sweep.cards.length - 1 ? () => setSweep(null) : undefined}>{sweepCard.rank}</motion.span>
              ))}
            </div>
          )}
          <div className="relative flex h-full min-h-[590px] flex-col items-center justify-between">
            {seatNode(seats.find((seat) => seat.position === 'top'))}
            {seatNode(seats.find((seat) => seat.position === 'right'))}
            {seatNode(seats.find((seat) => seat.position === 'left'))}
            <div className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-5">
              {trickCards}
              <div className="text-center"><div className="mb-2 text-[9px] font-bold text-[hsl(var(--sidebar-foreground)/.55)]">{t('table.team_blue')}</div><div data-testid="score-blue-team" className="t-num font-display text-4xl text-[hsl(var(--primary))]"><AnimatedNumber value={table?.teamScores?.blue ?? 0} /></div><Pips n={table?.handsWon?.blue ?? 0} tone="primary" /></div>
              <div className="h-12 w-px bg-[hsl(var(--sidebar-foreground)/.2)]" />
              <div className="text-center"><div className="mb-2 text-[9px] font-bold text-[hsl(var(--sidebar-foreground)/.55)]">{t('table.team_red')}</div><div data-testid="score-red-team" className="t-num font-display text-4xl text-[hsl(var(--accent))]"><AnimatedNumber value={table?.teamScores?.red ?? 0} /></div><Pips n={table?.handsWon?.red ?? 0} tone="accent" /></div>
            </div>
            {!isSpectator && <div className="relative z-10 mt-auto w-full max-w-[570px]">
              <div className={`mb-3 flex items-center justify-between ${access.leftHanded ? 'flex-row-reverse' : ''}`}>
                <div data-frame-skin={equipped?.frame ?? undefined} className="flex items-center gap-2 text-xs font-bold"><Avatar name={player?.displayName ?? t('common.you')} size="sm" online /><span>{t('table.your_hand')} · {t('table.team_side', { team: seats.find((seat) => seat.isMe)?.team === 'blue' ? t('common.blue') : t('common.red') })}</span>{seats.find((seat) => seat.isMe)?.isHakem && <span className="hakem-badge" title={t('table.hakem')}><Crown size={12} /> {t('table.hakem')}</span>}</div>
                <div className={`rounded-lg px-2.5 py-1 text-[10px] font-extrabold ${isMyTurn ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]' : 'bg-[hsl(var(--sidebar-foreground)/.15)] text-[hsl(var(--sidebar-foreground)/.6)]'}`} data-testid="text-turn-indicator">{finished ? t('table.hand_over') : isMyTurn ? t('table.your_turn') : t('table.turn_of', { name: currentPlayerName ?? '…' })}</div>
              </div>
              <div data-testid="hand-fan" data-left-handed={access.leftHanded ? 'true' : undefined} className={`scrollbar-thin flex max-w-full justify-start gap-1 overflow-x-auto px-1 pb-2 sm:gap-2 ${access.leftHanded ? 'flex-row-reverse' : ''}`}>
                {hand.map((card, index) => {
                  const mid = (hand.length - 1) / 2;
                  const hasLed = !!table?.ledSuit && hand.some((candidate: any) => candidate.suit === table?.ledSuit);
                  const legal = !table?.ledSuit || !hasLed || card.suit === table?.ledSuit;
                  const myMove = isMyTurn && !finished && !table?.awaitingTrump;
                  const arcY = -Math.abs(index - mid) * 2.5 + (myMove ? (legal ? -10 : 6) : 0);
                  const arcRot = (index - mid) * 2.4;
                  return (
                  <button key={card.id} data-testid={`button-card-${index}`} disabled={finished || !isMyTurn || playCard.isPending || !!table?.awaitingTrump} onClick={() => { sfx.play('card'); setSelected(card.id); }} style={{ animationDelay: `${index * 45}ms`, '--arc-y': `${arcY}px`, '--arc-r': `${arcRot}deg`, marginInlineStart: index === 0 ? undefined : '-10px' } as any} className={`card-deal playing-card flex h-[116px] min-w-[48px] w-[48px] flex-col items-center justify-between rounded-xl border-2 border-[hsl(var(--sidebar)/.18)] bg-[#fbf7ed] p-1.5 text-[hsl(var(--suit-black))] sm:h-[142px] sm:min-w-[68px] sm:w-[68px] sm:p-2 ${card.color === 'red' ? 'text-[hsl(var(--suit-red))]' : ''} ${selected === card.id ? 'selected' : ''} ${myMove && !legal ? 'opacity-60 grayscale-[.3]' : ''} disabled:cursor-not-allowed disabled:opacity-55`}>
                    <span className="self-start text-[10px] font-extrabold sm:text-sm">{card.rank}</span><span className="flex flex-col items-center gap-0.5">{access.colorblind && <SuitBadge suit={card.suit} />}<span className="font-display text-base sm:text-xl">{card.suit}</span></span><span className="self-end rotate-180 text-[9px] font-extrabold">{card.rank}</span>
                  </button>
                  );
                })}
                {hand.length === 0 && <div className="p-3 text-[10px] text-[hsl(var(--sidebar-foreground)/.55)]">{t('table.no_cards')}</div>}
              </div>
              <button data-testid="button-play-card" disabled={playCard.isPending || finished || !isMyTurn} onClick={play} className="mx-auto mt-4 flex items-center gap-2 rounded-xl bg-[hsl(var(--primary))] px-5 py-2.5 text-xs font-extrabold text-[hsl(var(--primary-foreground))] shadow-lg disabled:cursor-not-allowed disabled:opacity-50">{playCard.isPending ? t('home.reward_claiming') : t('common.play')} {access.leftHanded ? <ArrowRight size={14} /> : <ArrowLeft size={14} />}</button>
            </div>}
            {isSpectator && <div className="relative z-10 mt-auto w-full max-w-[570px] rounded-2xl border border-[hsl(var(--sidebar-foreground)/.15)] bg-[hsl(var(--sidebar-foreground)/.08)] p-4 text-center text-xs font-bold text-[hsl(var(--sidebar-foreground)/.7)]">{t('table.spectator_note')}</div>}
          </div>
        </section>
        <aside className="space-y-4">
          {biddingPanel}
          {trumpPanel}
          <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-4">
            <div className="mb-3 flex items-center justify-between"><div className="flex items-center gap-2 text-sm font-extrabold"><MessageCircle size={16} className="text-[hsl(var(--accent))]" />{t('table.chat_title')}</div><span className="text-[10px] text-[hsl(var(--muted-foreground))]">{t('table.live_badge')}</span></div>
            <div className="scrollbar-thin mb-3 max-h-48 space-y-2 overflow-y-auto">{chat.length === 0 && <div className="px-1 py-2 text-[10px] text-[hsl(var(--muted-foreground))]">{t('table.chat_empty')}</div>}{chat.map((item: any, index) => <div key={`${item.playerId}-${item.at}`} data-testid={`chat-message-${index}`} data-bubble-skin={item.playerId === myId ? equipped?.chatBubble : undefined} className="rounded-xl bg-[hsl(var(--muted))] px-3 py-2 text-xs"><span className="font-bold">{item.playerName}: </span>{item.text}</div>)}</div>
            {quickPhrases.length > 0 && !isSpectator && (
              <div data-testid="quick-phrases" className="mb-2 flex flex-wrap gap-1.5">
                {quickPhrases.map((phrase: string, index: number) => (
                  <button key={index} data-testid={`button-phrase-${index}`} disabled={sendChat.isPending} onClick={() => sendQuickPhrase(index)} className="rounded-lg border border-[hsl(var(--accent)/.4)] bg-[hsl(var(--accent)/.1)] px-2 py-1 text-[10px] font-bold text-[hsl(var(--accent))] disabled:opacity-50">{phrase}</button>
                ))}
              </div>
            )}
            {!isSpectator && <div className="flex gap-2"><input data-testid="input-chat-message" value={message} onChange={(event) => setMessage(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && send()} placeholder={t('table.chat_placeholder')} className="min-w-0 flex-1 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-3 py-2 text-xs outline-none" /><button data-testid="button-send-chat" onClick={send} disabled={sendChat.isPending} className="rounded-xl bg-[hsl(var(--secondary))] px-3 text-[hsl(var(--secondary-foreground))] disabled:opacity-50"><ArrowLeft size={15} /></button></div>}
          </div>
          <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-extrabold"><Users size={16} className="text-[hsl(var(--primary))]" />{t('table.presence')}</div>
            <div className="space-y-2">
              {seats.map((seat) => (
                <div key={seat.id} className="flex items-center gap-2 text-xs">
                  <span className={`h-2 w-2 rounded-full ${seat.connected ? 'bg-emerald-500' : 'bg-[hsl(var(--muted-foreground)/.4)]'}`} />
                  <span className="font-bold">{seat.name}</span>
                  <span className="text-[hsl(var(--muted-foreground))]">{seat.connected ? t('common.online') : t('common.offline')}</span>
                  <span className="mr-auto text-[hsl(var(--muted-foreground))]">{formatNumber(seat.cardCount)} {t('common.cards')} </span>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
      {feedback && <Feedback {...feedback} onClose={() => setFeedback(undefined)} />}
    </Shell>
  );
}

function Replay() {
  const params = useParams<{ id: string }>();
  const id = params.id ?? '';
  const replayQuery = useGetMatchReplay(id);
  const replay = replayQuery.data;
  const plays = replay?.plays ?? [];
  const [cursor, setCursor] = useState(0);
  const current = plays.slice(0, cursor);
  const trickCount = plays.length;
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing || cursor >= trickCount) return;
    const timer = setTimeout(() => setCursor((value) => value + 1), 260);
    return () => clearTimeout(timer);
  }, [playing, cursor, trickCount]);

  return (
    <Shell>
      <div className="reveal mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-2 flex items-center gap-2 text-[10px] font-extrabold tracking-[.2em] text-[hsl(var(--accent))]"><Play size={13} /> بازپخش مسابقه</div>
          <h1 className="font-display text-4xl">{replay?.code ? `میز ${replay.code}` : 'بازی تمام‌شده'}</h1>
          {replay && <p className="mt-2 text-sm text-[hsl(var(--muted-foreground))]">نتیجه: تیم {replay.matchWinner === 'blue' ? 'آبی' : 'قرمز'} برنده — {formatNumber(replay.handsBlue)} به {formatNumber(replay.handsRed)} دست</p>}
        </div>
        <div className="flex items-center gap-2">
          <button data-testid="button-replay-step" onClick={() => { setPlaying(false); setCursor((value) => Math.min(trickCount, value + 1)); }} className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-3 py-2 text-xs font-bold" disabled={cursor >= trickCount}>یک برگ</button>
          <button data-testid="button-replay-play" onClick={() => setPlaying((value) => !value)} className="flex items-center gap-2 rounded-xl bg-[hsl(var(--primary))] px-4 py-2 text-xs font-extrabold text-[hsl(var(--primary-foreground))]"><Play size={13} /> {playing ? 'توقف' : 'پخش خودکار'}</button>
        </div>
      </div>
      {replayQuery.isLoading && <Skeleton className="h-24" />}
      {!replayQuery.isLoading && !replay && <div className="rounded-2xl border border-dashed border-[hsl(var(--border))] p-8 text-center text-xs text-[hsl(var(--muted-foreground))]">این بازی پیدا نشد.</div>}
      {replay && (
        <>
          <div className="mb-5 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-4">
            <div className="mb-2 flex items-center justify-between text-[10px] font-bold text-[hsl(var(--muted-foreground))]"><span>برگ {formatNumber(cursor)} از {formatNumber(trickCount)}</span><span>{current.length > 0 ? `دست ${formatNumber(current[current.length - 1].handNumber)} · خیمان ${formatNumber(current[current.length - 1].trickNumber)}` : 'آماده'}</span></div>
            <div className="h-2 overflow-hidden rounded-full bg-[hsl(var(--muted))]"><div className="h-full rounded-full bg-[hsl(var(--primary))] transition-all" style={{ width: `${trickCount ? (cursor / trickCount) * 100 : 0}%` }} /></div>
          </div>
          <div className="max-h-96 space-y-1.5 overflow-y-auto rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3" dir="rtl">
            {current.slice(-13).map((play, index) => (
              <div key={`${cursor}-${index}`} className="flex items-center justify-between rounded-xl bg-[hsl(var(--muted))] px-3 py-2 text-[11px] font-bold">
                <span>{play.playerName}</span>
                <span className="flex items-center gap-2"><span className="replay-card">{play.suit} {play.rank}</span><span className="text-[hsl(var(--muted-foreground))]">دست {formatNumber(play.handNumber)}</span></span>
              </div>
            ))}
            {current.length === 0 && <div className="p-4 text-center text-[11px] text-[hsl(var(--muted-foreground))]">پخش خودکار را بزن تا برگه‌ها یکی‌یکی روی میز بیایند.</div>}
          </div>
        </>
      )}
      <div className="mt-5"><Link href="/profile" className="inline-flex items-center gap-1 text-xs font-bold text-[hsl(var(--accent))]">بازگشت به پروفایل <ArrowLeft size={14} /></Link></div>
    </Shell>
  );
}

// ---- Phase 11: permanent five-tab bottom navigation ----
const TABS = [
  { href: '/', label: 'nav.tab_home', icon: 'home' },
  { href: '/social', label: 'nav.tab_social', icon: 'social' },
  { href: '/play', label: 'nav.tab_play', icon: 'play' },
  { href: '/pass', label: 'nav.tab_rewards', icon: 'rewards' },
  { href: '/rankings', label: 'nav.tab_ranking', icon: 'ranking' },
  { href: '/profile', label: 'nav.tab_profile', icon: 'profile' },
];

function BottomNav() {
  const t = useT();
  const [location] = useLocation();
  return (
    <nav dir="rtl" data-testid="bottom-nav" className="fixed inset-x-0 bottom-0 z-40 border-t border-[hsl(var(--border))] bg-[hsl(var(--card)/.92)] backdrop-blur-md" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <div className="mx-auto flex max-w-xl items-end justify-between px-3 pt-1.5">
        {TABS.map((tab, index) => {
          const active = location === tab.href || (tab.href === '/' && (location.startsWith('/table') || location.startsWith('/replay')));
          const center = index === 2;
          const icon = tab.icon === 'home' ? <HomeIcon size={21} /> : tab.icon === 'social' ? <Users size={21} /> : tab.icon === 'play' ? <Swords size={25} /> : tab.icon === 'rewards' ? <Gift size={21} /> : tab.icon === 'ranking' ? <Trophy size={21} /> : <Medal size={21} />;
          if (center) {
            return (
              <Link key={tab.href} href={tab.href} data-testid="tab-play" className={`-mt-6 flex flex-col items-center gap-1 ${active ? '' : 'opacity-90'}`} aria-label={t(tab.label)}>
                <span className={`orb-halo flex h-16 w-16 items-center justify-center rounded-full border-2 border-[hsl(var(--card))] bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] text-[hsl(350_55%_12%)] shadow-[0_14px_34px_-8px_hsl(42_80%_50%/.75),inset_0_1px_0_hsl(45_90%_75%/.8)] transition-transform active:scale-95 ${active ? 'ring-4 ring-[hsl(42_82%_58%/.25)]' : ''}`}>{icon}</span>
                <span className="text-[9px] font-extrabold text-[hsl(var(--primary))]">{t(tab.label)}</span>
              </Link>
            );
          }
          return (
            <Link key={tab.href} href={tab.href} data-testid={`tab-${tab.href.slice(1) || 'home'}`} className="flex flex-1 flex-col items-center gap-1 py-1.5 transition-transform active:scale-95" aria-label={t(tab.label)}>
              <span className={active ? 'text-[hsl(var(--primary))] drop-shadow-[0_0_9px_hsl(42_82%_58%/.6)]' : 'text-[hsl(var(--muted-foreground))]'}>{icon}</span>
              <span className={`text-[9px] font-bold ${active ? 'text-[hsl(var(--primary))]' : 'text-[hsl(var(--muted-foreground)/.8)]'}`}>{t(tab.label)}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

// ---- Phase 11: PLAY — the center tab, three game modes (spec 11.5-11.18) ----
const HERO_MOTES = [
  { l: '12%', w: 5, o: 0.7, d: 9 }, { l: '30%', w: 3, o: 0.5, d: 12 }, { l: '52%', w: 6, o: 0.8, d: 10 },
  { l: '68%', w: 3, o: 0.55, d: 13 }, { l: '82%', w: 5, o: 0.7, d: 11 }, { l: '45%', w: 2.5, o: 0.45, d: 14 },
];

// ---- Phase 11: PLAY — the center tab, three game modes (spec 11.5-11.18) ----
// Rebuilt welcome-grade (2026-09-19): full-bleed carpet hero, token-free dark cards.
function PlayPage() {
  const t = useT();
  const [mode, setMode] = useState<'idle' | 'quick' | 'ranked' | 'friends'>('idle');
  const roomsQuery = useListRooms();
  const rooms = roomsQuery.data ?? [];
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | undefined>(undefined);
  const cardBase = 'mode-card group relative flex w-full flex-col items-center gap-1 overflow-hidden rounded-3xl border p-6 pt-7 text-center shadow-lg active:scale-[.98]';
  const titleCls = 'mt-2 font-display text-[26px] leading-tight text-[hsl(42_45%_93%)]';
  const descCls = 'mt-2 text-[11px] leading-6 text-[hsl(42_45%_93%/.62)]';
  return (
    <Shell onFeedback={(kind, message) => setFeedback({ kind, message })}>
      {/* Full-bleed carpet hero (margins exactly cancel the Shell's px-5 py-7 / sm:px-8 / lg:px-10) */}
      <div className="reveal carpet-night carpet-vignette relative -mx-5 -mt-7 mb-8 overflow-hidden px-6 pb-16 pt-12 text-center sm:-mx-8 lg:-mx-10">
        <div className="play-aura absolute inset-0" />
        <div className="medallion absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" />
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {HERO_MOTES.map((m, i) => (
            <span key={i} className="carpet-mote" style={{ left: m.l, width: m.w, height: m.w, opacity: m.o, animationDuration: `${m.d}s`, animationDelay: `${-i * 1.7}s` }} />
          ))}
        </div>
        <div className="relative">
          <div className="eyebrow mb-2 text-[10px] font-bold tracking-[.3em] text-[hsl(42_82%_58%)]">{t('play.kicker')}</div>
          <h1 className="foil-text font-display text-5xl drop-shadow-[0_6px_24px_hsl(351_60%_4%/.9)]">{t('play.title')}</h1>
          <div className="title-rule mx-auto mt-4 h-px w-40" />
          <p className="mx-auto mt-4 max-w-sm text-xs leading-6 text-[hsl(42_45%_93%/.7)]">{t('play.subtitle')}</p>
        </div>
        <div className="carpet-border absolute inset-x-5 bottom-4 flex h-10 items-center justify-center sm:inset-x-8 lg:inset-x-10">
          <span className="text-[10px] font-bold tracking-[.22em] text-[hsl(42_70%_70%/.75)]">میدان همیشه باز است</span>
        </div>
      </div>
      {mode === 'idle' ? (
        <div className="grid gap-4">
          <button data-testid="mode-quick-match" onClick={() => setMode('quick')} className={'reveal ' + cardBase + ' mode-bg-quick border-[hsl(151_45%_40%/.45)] shadow-[0_24px_50px_-20px_hsl(151_45%_35%/.55)]'}>
            <span className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.06]" />
            <Zap size={96} className="pointer-events-none absolute -left-4 -top-5 rotate-12 text-emerald-300/10" strokeWidth={1.4} />
            <span className="mode-badge float-soft"><Zap size={27} className="mode-icon text-emerald-300" /></span>
            <div className={titleCls}>{t('play.quick_title')}</div>
            <div className="text-[11px] font-bold text-emerald-300/90">{t('play.quick_tag')}</div>
            <p className={descCls}>{t('play.quick_desc')}</p>
          </button>
          <button data-testid="mode-ranked" onClick={() => setMode('ranked')} className={'reveal-2 ' + cardBase + ' mode-bg-ranked border-[hsl(42_80%_55%/.4)] shadow-[0_24px_50px_-20px_hsl(42_88%_45%/.6)]'}>
            <span className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.06]" />
            <Crown size={96} className="pointer-events-none absolute -right-4 -top-5 -rotate-12 text-[hsl(44_90%_60%/.12)]" strokeWidth={1.4} />
            <span className="mode-badge float-soft"><Trophy size={27} className="mode-icon text-[hsl(42_88%_62%)]" /></span>
            <div className={titleCls}>{t('play.ranked_title')}</div>
            <div className="text-[11px] font-bold text-[hsl(42_88%_62%)]">{t('play.ranked_tag')}</div>
            <p className={descCls}>{t('play.ranked_desc')}</p>
          </button>
          <button data-testid="mode-friends" onClick={() => setMode('friends')} className={'reveal-3 ' + cardBase + ' mode-bg-friends border-[hsl(352_60%_50%/.4)] shadow-[0_24px_50px_-20px_hsl(351_60%_38%/.6)]'}>
            <span className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.06]" />
            <Users size={96} className="pointer-events-none absolute -left-4 -top-5 rotate-12 text-[hsl(352_70%_62%/.11)]" strokeWidth={1.4} />
            <span className="mode-badge float-soft"><Users size={27} className="mode-icon text-[hsl(352_70%_68%)]" /></span>
            <div className={titleCls}>{t('play.friends_title')}</div>
            <div className="text-[11px] font-bold text-[hsl(352_70%_68%)]">{t('play.friends_tag')}</div>
            <p className={descCls}>{t('play.friends_desc')}</p>
          </button>
        </div>
      ) : (
        <GameSetup
          initialMode={mode === 'friends' ? 'friends' : mode}
          onBack={() => setMode('idle')}
          onFeedback={(kind, message) => setFeedback({ kind, message })}
        />
      )}
      {mode === 'idle' && (
      <div className="reveal-3 mt-10">
        <div className="mb-4 flex items-end justify-between">
          <div>
            <div className="mb-1 text-[10px] font-extrabold tracking-[.2em] text-[hsl(var(--accent))]">{t('play.open_tables_kicker')}</div>
            <h2 className="font-display text-3xl">{t('play.open_tables')}</h2>
          </div>
          <Link href="/rooms" className="rounded-xl border border-[hsl(var(--border))] px-3 py-2 text-xs font-bold text-[hsl(var(--muted-foreground))]">{t('play.all_rooms')}</Link>
        </div>
        {roomsQuery.isLoading ? <Skeleton className="h-24" /> : rooms.length === 0 ? <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-6 text-center text-sm text-[hsl(var(--muted-foreground))]">{t('play.no_rooms')}</div> : <div className="grid gap-3">{rooms.slice(0, 5).map((room: any) => <RoomRow key={room.id} room={room} onFeedback={(kind, message) => setFeedback({ kind, message })} />)}</div>}
      </div>
      )}
      {feedback && <Feedback {...feedback} onClose={() => setFeedback(undefined)} />}
    </Shell>
  );
}

// ---- Phase 12: unified match setup (spec §12) ----
type SetupMode = 'quick' | 'ranked' | 'friends';

const SETUP_MODES: { id: SetupMode; label: string; Icon: typeof Zap }[] = [
  { id: 'quick', label: 'play.quick_title', Icon: Zap },
  { id: 'ranked', label: 'play.ranked_title', Icon: Trophy },
  { id: 'friends', label: 'play.friends_title', Icon: Users },
];

function GameModeSelector({ mode, onChange }: { mode: SetupMode; onChange: (mode: SetupMode) => void }) {
  const t = useT();
  return (
    <div data-testid="setup-mode-selector" className="grid grid-cols-3 gap-2 rounded-3xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-2.5 shadow-lg">
      {SETUP_MODES.map(({ id, label, Icon }) => {
        const active = mode === id;
        return (
          <button
            key={id}
            data-testid={`setup-mode-${id}`}
            onClick={() => onChange(id)}
            className={
              'group relative flex flex-col items-center gap-1.5 rounded-2xl px-2 py-3.5 transition-all duration-300 active:scale-95 ' +
              (active
                ? 'scale-[1.04] bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] text-[hsl(350_55%_12%)] shadow-[0_12px_28px_-10px_hsl(42_80%_50%/.75),inset_0_1px_0_hsl(45_90%_75%/.85)]'
                : 'text-[hsl(var(--muted-foreground))] opacity-55 hover:bg-[hsl(var(--muted)/.5)] hover:opacity-90')
            }
          >
            <Icon size={20} className={active ? 'drop-shadow-[0_2px_8px_hsl(350_55%_12%/.45)]' : ''} />
            <span className="text-[10px] font-extrabold">{t(label)}</span>
            <span className={'h-1.5 w-1.5 rounded-full transition-all duration-300 ' + (active ? 'bg-[hsl(350_55%_12%)] shadow-[0_0_6px_hsl(350_55%_12%/.6)]' : 'bg-[hsl(var(--border))]')} />
          </button>
        );
      })}
    </div>
  );
}

function MatchSummary({ mode }: { mode: SetupMode }) {
  const t = useT();
  const rows: { label: string; value: string }[] =
    mode === 'quick'
      ? [
          { label: t('setup.row_entry'), value: t('setup.v_free') },
          { label: t('setup.row_coins'), value: t('setup.v_none') },
          { label: t('setup.row_xp'), value: t('setup.v_none') },
          { label: t('setup.row_rank'), value: t('setup.v_no_impact') },
        ]
      : mode === 'ranked'
        ? [
            { label: t('setup.row_entry'), value: t('setup.v_free_queue') },
            { label: t('setup.row_rewards'), value: t('setup.v_rating_xp') },
            { label: t('setup.row_rank'), value: t('setup.v_real_impact') },
          ]
        : [
            { label: t('setup.row_entry'), value: t('setup.v_free') },
            { label: t('setup.row_coins'), value: t('setup.v_zero') },
            { label: t('setup.row_xp'), value: t('setup.v_zero') },
            { label: t('setup.row_rank'), value: t('setup.v_no_impact') },
          ];
  return (
    <section data-testid="setup-summary" className="carpet-border bg-[hsl(var(--card))] p-4">
      <div className="mb-3 text-center text-[10px] font-extrabold tracking-[.22em] text-[hsl(var(--accent))]">{t('setup.summary_kicker')}</div>
      <div className="grid gap-2 sm:grid-cols-2">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-2 rounded-xl bg-[hsl(var(--muted)/.5)] px-3 py-2">
            <span className="text-[11px] font-bold text-[hsl(var(--muted-foreground))]">{row.label}</span>
            <span className="text-[11px] font-extrabold">{row.value}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function GameSetup({ initialMode, onBack, onFeedback }: { initialMode: SetupMode; onBack: () => void; onFeedback: (kind: 'success' | 'error', message: string) => void }) {
  const t = useT();
  const [, setLocation] = useLocation();
  const [mode, setMode] = useState<SetupMode>(initialMode);
  const [searching, setSearching] = useState(false);
  const [roomName, setRoomName] = useState('');
  const [format, setFormat] = useState<'classic' | 'shelem'>('classic');
  const [friendsVisibility, setFriendsVisibility] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  const [friendsDescription, setFriendsDescription] = useState('');
  const [friendsInvite, setFriendsInvite] = useState<{ id: string; name: string } | null>(null);
  const [friendSearch, setFriendSearch] = useState('');
  const [selectedFriendIds, setSelectedFriendIds] = useState<string[]>([]);
  const friendsQuery = useListMyFriends();
  const profileQuery = useGetMyProfile();
  const create = useCreateRoom();
  const profile = profileQuery.data;
  const friends = (friendsQuery.data ?? []).filter((friend: any) => !friendSearch.trim() || friend.displayName.includes(friendSearch.trim()));
  const toggleFriend = (id: string) =>
    setSelectedFriendIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const actionLabel = mode === 'quick' ? t('setup.action_find') : mode === 'ranked' ? t('setup.action_ranked') : t('setup.action_friends');
  const actionDisabled = (mode === 'friends' && (!roomName.trim() || selectedFriendIds.length === 0)) || create.isPending;
  const primaryAction = () => {
    if (mode === 'friends') {
      create.mutate({ data: { name: roomName.trim(), mode: format, stake: 0, visibility: friendsVisibility, ...(friendsDescription.trim() ? { description: friendsDescription.trim() } : {}) } }, {
        onSuccess: (created) => {
          if ((created as any).visibility === 'PRIVATE') {
            setFriendsInvite({ id: created.id, name: created.name });
            return;
          }
          onFeedback('success', t('setup.friends_created'));
          setLocation('/rooms');
        },
        onError: (error) => onFeedback('error', errorText(error)),
      });
    } else {
      setSearching(true);
    }
  };
  return (
    <div className="reveal-2">
      <div className="mb-5 flex items-center justify-between gap-3">
        <button data-testid="setup-back" onClick={onBack} className="flex items-center gap-1.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-3 py-2 text-xs font-bold text-[hsl(var(--muted-foreground))] transition-transform active:scale-95"><span className="rotate-180">→</span>{t('setup.back')}</button>
        <div className="text-left">
          <div className="text-[10px] font-extrabold tracking-[.18em] text-[hsl(var(--accent))]">{t('setup.kicker')}</div>
          <h2 className="font-display text-2xl leading-tight">{t('setup.title')}</h2>
        </div>
      </div>
      {!searching ? (
        <>
          <GameModeSelector mode={mode} onChange={setMode} />
          <div key={mode} className="reveal mt-4 space-y-4">
            {mode === 'quick' && (
              <section data-testid="setup-quick-info" className="rounded-3xl border border-[hsl(151_45%_40%/.4)] bg-gradient-to-b from-[hsl(var(--card))] to-[hsl(151_30%_16%)] p-5 text-center">
                <Zap size={26} className="mx-auto mode-icon text-emerald-300" />
                <div className="mt-2 font-display text-2xl">{t('setup.quick_head')}</div>
                <p className="mx-auto mt-2 max-w-sm text-[11px] leading-6 text-[hsl(var(--muted-foreground))]">{t('setup.quick_desc')}</p>
              </section>
            )}
            {mode === 'ranked' && (
              <section data-testid="setup-ranked-info" className="rounded-3xl border border-[hsl(var(--primary)/.45)] bg-gradient-to-b from-[hsl(var(--card))] to-[hsl(42_60%_20%)] p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="mb-1 text-[10px] font-bold tracking-[.18em] text-[hsl(var(--accent))]">{t('setup.ranked_current')}</div>
                    <div className="flex items-center gap-2"><Trophy size={18} className="text-[hsl(var(--primary))]" /><span className="font-display text-xl">{profile?.levelTitle ?? '—'}</span><span className="text-xs font-bold text-[hsl(var(--muted-foreground))]">· {formatNumber(profile?.rating ?? 0)}</span></div>
                  </div>
                  <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--muted)/.5)] px-4 py-2.5 text-center">
                    <Coins size={16} className="mx-auto mb-1 text-[hsl(var(--primary))]" />
                    <div className="text-sm font-extrabold">{formatNumber(profile?.coins ?? 0)}</div>
                    <div className="text-[9px] text-[hsl(var(--muted-foreground))]">{t('setup.ranked_balance')}</div>
                  </div>
                </div>
                <ul className="space-y-2 text-[11px] leading-6 text-[hsl(var(--muted-foreground))]">
                  <li className="flex gap-2"><Swords size={14} className="mt-1 shrink-0 text-[hsl(var(--primary))]" /><span>{t('setup.ranked_rules_1')}</span></li>
                  <li className="flex gap-2"><Coins size={14} className="mt-1 shrink-0 text-[hsl(var(--primary))]" /><span>{t('setup.ranked_stakes_note')}</span></li>
                </ul>
              </section>
            )}
            {mode === 'friends' && (
              <>
                <section data-testid="setup-friends-pick" className="rounded-3xl border border-[hsl(var(--accent)/.4)] bg-[hsl(var(--card))] p-5">
                  <div className="mb-1 text-[10px] font-bold tracking-[.18em] text-[hsl(var(--accent))]">{t('setup.friends_pick_kicker')}</div>
                  <div className="mb-3 font-display text-xl">{t('setup.friends_pick_title')}</div>
                  <div className="relative mb-3">
                    <Search size={15} className="absolute right-3 top-3 text-[hsl(var(--muted-foreground))]" />
                    <input data-testid="input-friend-search" value={friendSearch} onChange={(event) => setFriendSearch(event.target.value)} placeholder={t('setup.friends_search')} className="h-10 w-full rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] pr-9 pl-3 text-xs outline-none focus:ring-2 focus:ring-[hsl(var(--primary)/.5)]" />
                  </div>
                  {friendsQuery.isLoading ? <Skeleton className="h-20" /> : friends.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[hsl(var(--border))] p-4 text-center text-[11px] leading-6 text-[hsl(var(--muted-foreground))]">{t('setup.friends_empty')}</div>
                  ) : (
                    <div className="grid max-h-52 gap-2 overflow-y-auto scrollbar-thin pl-1">
                      {friends.map((friend: any) => {
                        const selected = selectedFriendIds.includes(friend.playerId);
                        return (
                          <button key={friend.playerId} data-testid={`setup-friend-${friend.playerId}`} onClick={() => toggleFriend(friend.playerId)} className={'flex items-center gap-3 rounded-2xl border p-2.5 text-right transition-all active:scale-[.98] ' + (selected ? 'border-[hsl(var(--primary)/.6)] bg-[hsl(var(--primary)/.1)] shadow-[0_6px_18px_-8px_hsl(42_80%_50%/.6)]' : 'border-[hsl(var(--border))] bg-[hsl(var(--background))]')}>
                            <Avatar name={friend.displayName} size="sm" online={friend.online} />
                            <span className="flex-1 text-xs font-extrabold">{friend.displayName}</span>
                            <span className={'h-4 w-4 rounded-full border-2 transition-all ' + (selected ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))]' : 'border-[hsl(var(--border))]')} />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
                <section data-testid="setup-friends-room" className="rounded-3xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5">
                  <div className="mb-3 text-[10px] font-bold tracking-[.18em] text-[hsl(var(--accent))]">{t('setup.friends_room_kicker')}</div>
                  <label className="mb-3 block text-xs font-bold">{t('setup.friends_room_name')}
                    <input data-testid="input-setup-room-name" value={roomName} onChange={(event) => setRoomName(event.target.value)} maxLength={40} placeholder={t('setup.friends_room_placeholder')} className="mt-1.5 h-11 w-full rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-3 text-sm font-normal outline-none focus:ring-2 focus:ring-[hsl(var(--primary))]" />
                  </label>
                  <div className="mb-2 text-xs font-bold">{t('setup.friends_format')}</div>
                  <div className="grid grid-cols-2 gap-2">
                    {(['classic', 'shelem'] as const).map((fmt) => (
                      <button key={fmt} data-testid={`setup-format-${fmt}`} onClick={() => setFormat(fmt)} className={'rounded-xl border px-3 py-2.5 text-xs font-extrabold transition-all active:scale-[.98] ' + (format === fmt ? 'border-[hsl(var(--primary)/.6)] bg-[hsl(var(--primary)/.12)] text-[hsl(var(--primary))]' : 'border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))]')}>{fmt === 'classic' ? t('setup.format_classic') : t('setup.format_shelem')}</button>
                    ))}
                  </div>
                  <div className="mb-2 mt-3 text-xs font-bold">{t('rooms.visibility')}</div>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" data-testid="setup-visibility-public" onClick={() => setFriendsVisibility('PUBLIC')} className={'flex items-start gap-2 rounded-xl border p-3 text-right transition-all active:scale-[.98] ' + (friendsVisibility === 'PUBLIC' ? 'border-[hsl(var(--primary)/.6)] bg-[hsl(var(--primary)/.12)]' : 'border-[hsl(var(--border))] bg-[hsl(var(--background))]')}>
                      <Globe size={15} className={friendsVisibility === 'PUBLIC' ? 'text-[hsl(var(--primary))]' : 'text-[hsl(var(--muted-foreground))]'} />
                      <span><span className="block text-xs font-extrabold">{t('rooms.vis_public_title')}</span><span className="mt-0.5 block text-[10px] text-[hsl(var(--muted-foreground))]">{t('rooms.vis_public_desc')}</span></span>
                    </button>
                    <button type="button" data-testid="setup-visibility-private" onClick={() => setFriendsVisibility('PRIVATE')} className={'flex items-start gap-2 rounded-xl border p-3 text-right transition-all active:scale-[.98] ' + (friendsVisibility === 'PRIVATE' ? 'border-[hsl(var(--primary)/.6)] bg-[hsl(var(--primary)/.12)]' : 'border-[hsl(var(--border))] bg-[hsl(var(--background))]')}>
                      <Lock size={15} className={friendsVisibility === 'PRIVATE' ? 'text-[hsl(var(--primary))]' : 'text-[hsl(var(--muted-foreground))]'} />
                      <span><span className="block text-xs font-extrabold">{t('rooms.vis_private_title')}</span><span className="mt-0.5 block text-[10px] text-[hsl(var(--muted-foreground))]">{t('rooms.vis_private_desc')}</span></span>
                    </button>
                  </div>
                  <label className="mt-3 block text-xs font-bold">{t('rooms.description_label')}<input data-testid="input-setup-room-description" value={friendsDescription} onChange={(event) => setFriendsDescription(event.target.value)} maxLength={120} placeholder={t('rooms.description_placeholder')} className="mt-1.5 h-11 w-full rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-3 text-sm font-normal outline-none focus:ring-2 focus:ring-[hsl(var(--primary))]" /></label>
                  <div className="mt-3 flex items-center gap-2 rounded-xl bg-[hsl(var(--muted)/.5)] px-3 py-2 text-[10px] font-bold text-[hsl(var(--muted-foreground))]"><Eye size={13} />{t('setup.friends_privacy')}</div>
                </section>
                {friendsInvite && <PrivateRoomInviteModal roomId={friendsInvite.id} roomName={friendsInvite.name} onClose={() => { setFriendsInvite(null); setLocation('/rooms'); }} onFeedback={onFeedback} />}
              </>
            )}
            <MatchSummary mode={mode} />
            <button
              data-testid="setup-primary-action"
              onClick={primaryAction}
              disabled={actionDisabled}
              className="btn-shine flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] px-5 py-3.5 text-sm font-extrabold text-[hsl(350_55%_12%)] shadow-[0_14px_36px_-10px_hsl(42_80%_50%/.65),inset_0_1px_0_hsl(45_90%_75%/.8)] transition-all active:scale-[.98] disabled:cursor-not-allowed disabled:from-[hsl(var(--muted))] disabled:to-[hsl(var(--muted))] disabled:text-[hsl(var(--muted-foreground))] disabled:shadow-none"
            >
              {mode === 'quick' ? <Zap size={17} /> : mode === 'ranked' ? <Trophy size={17} /> : <Users size={17} />}
              {actionLabel}
            </button>
            {mode === 'friends' && actionDisabled && <p className="text-center text-[10px] text-[hsl(var(--muted-foreground))]">{t('setup.disabled_hint')}</p>}
          </div>
        </>
      ) : (
        <div className="reveal">
          <div className="mb-4 flex items-center justify-center gap-2 rounded-2xl border border-[hsl(var(--primary)/.4)] bg-[hsl(var(--primary)/.08)] px-4 py-3 text-center text-xs font-extrabold text-[hsl(var(--primary))]">
            <span className="pulse-dot h-2 w-2 rounded-full bg-[hsl(var(--primary))]" />
            {mode === 'ranked' ? t('setup.searching_ranked') : t('setup.searching_quick')}
          </div>
          <QuickMatch onFeedback={onFeedback} variant={mode === 'ranked' ? 'ranked' : 'casual'} autoJoin />
          <button onClick={() => setSearching(false)} className="mx-auto mt-4 block rounded-xl border border-[hsl(var(--border))] px-4 py-2 text-xs font-bold text-[hsl(var(--muted-foreground))]">{t('setup.back_to_config')}</button>
        </div>
      )}
    </div>
  );
}

// ---- Phase 11: Social tab — consolidation of social features (spec 11.20) ----
// ---- Phase 11: Social tab — the rofagha hub (spec 11.20) ----
// ---- Phase 11: Social tab — the rofagha hub (spec 11.20) ----
function Social() {
  const t = useT();
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | undefined>(undefined);
  const [showMore, setShowMore] = useState(false);
  const friendsQuery = useListMyFriends();
  const friends = friendsQuery.data ?? [];
  const onlineCount = friends.filter((friend) => friend.online).length;
  const onFeedback = (kind: 'success' | 'error', message: string) => setFeedback({ kind, message });
  return (
    <Shell onFeedback={onFeedback}>
      <div data-testid="social-page" className="carpet-night carpet-vignette relative -mx-5 -mt-7 -mb-24 px-5 pb-24 pt-7 text-[hsl(42_45%_93%)] sm:-mx-8 lg:-mx-10 sm:px-8 lg:px-10">
        <section data-testid="social-hero" className="reveal relative mb-8 overflow-hidden rounded-2xl border border-[hsl(42_82%_58%/.3)] p-6">
          <div className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.07]" />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[hsl(42_88%_62%/.65)] to-transparent" />
          <div className="float-soft pointer-events-none absolute -left-8 -top-10 text-[hsl(42_82%_58%/.1)]"><Users size={150} strokeWidth={1} /></div>
          <div className="relative flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="mb-1.5 text-[10px] font-extrabold tracking-[.22em] text-[hsl(42_82%_58%)]">{t('social.kicker')}</div>
              <h1 className="font-display text-4xl text-[hsl(42_88%_62%)]">{t('social.title')}</h1>
              <p className="mt-2 max-w-md text-sm text-[hsl(42_45%_93%/.65)]">{t('social.subtitle')}</p>
            </div>
            <div className="flex gap-2.5">
              <div className="min-w-16 rounded-2xl border border-[hsl(42_45%_93%/.14)] bg-[hsl(42_45%_93%/.06)] px-4 py-2.5 text-center">
                <div className="text-lg font-extrabold text-[hsl(42_88%_62%)]">{friendsQuery.isLoading ? '…' : formatNumber(friends.length)}</div>
                <div className="text-[9px] font-bold text-[hsl(42_45%_93%/.55)]">دوست</div>
              </div>
              <div className="min-w-16 rounded-2xl border border-[hsl(150_60%_50%/.3)] bg-[hsl(150_60%_50%/.1)] px-4 py-2.5 text-center">
                <div className="text-lg font-extrabold text-[hsl(150_60%_65%)]">{friendsQuery.isLoading ? '…' : formatNumber(onlineCount)}</div>
                <div className="text-[9px] font-bold text-[hsl(150_60%_65%)]">آنلاین</div>
              </div>
            </div>
          </div>
        </section>
        <FriendsPanel onFeedback={onFeedback} />
        {feedback && <Feedback {...feedback} onClose={() => setFeedback(undefined)} />}
        <div className="reveal-2 mt-7">
          <PartnerCard onFeedback={onFeedback} />
        </div>
        {showMore && (
          <>
            <ReferralCard onFeedback={onFeedback} />
            <div className="reveal-3 mt-7 grid gap-3 sm:grid-cols-2">
              <Link href="/play" className="relative overflow-hidden rounded-2xl border border-[hsl(42_82%_58%/.3)] p-5 transition-transform hover:-translate-y-0.5">
                <div className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.07]" />
                <div className="relative"><Users size={20} className="mb-2 text-[hsl(42_88%_62%)]" />
                <div className="text-sm font-extrabold">{t('social.private_title')}</div>
                <p className="mt-1 text-[11px] leading-6 text-[hsl(42_45%_93%/.62)]">{t('social.private_desc')}</p></div>
              </Link>
              <Link href="/rankings" className="relative overflow-hidden rounded-2xl border border-[hsl(42_82%_58%/.3)] p-5 transition-transform hover:-translate-y-0.5">
                <div className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.07]" />
                <div className="relative"><Trophy size={20} className="mb-2 text-[hsl(42_88%_62%)]" />
                <div className="text-sm font-extrabold">{t('social.rankings_title')}</div>
                <p className="mt-1 text-[11px] leading-6 text-[hsl(42_45%_93%/.62)]">{t('social.rankings_desc')}</p></div>
              </Link>
            </div>
          </>
        )}
        <button data-testid="button-social-more" onClick={() => setShowMore(!showMore)} className="reveal-3 mx-auto mt-7 flex items-center gap-2 rounded-full bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] px-7 py-2.5 text-xs font-extrabold text-[hsl(350_55%_12%)] shadow-[0_10px_24px_-10px_hsl(42_80%_50%/.8)] transition-transform hover:-translate-y-0.5 active:scale-95">
          {showMore ? <ChevronUp size={14} /> : <ChevronDown size={14} />} {showMore ? t('social.less') : t('social.more')}
        </button>
      </div>
    </Shell>
  );
}

function Router() {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}><Switch><Route path="/" component={Home} /><Route path="/play" component={PlayPage} /><Route path="/social" component={Social} /><Route path="/rooms" component={Rooms} /><Route path="/shop" component={Shop} /><Route path="/pass" component={PassPage} /><Route path="/rankings" component={Rankings} /><Route path="/profile" component={Profile} /><Route path="/table/:id" component={Table} /><Route path="/replay/:id" component={Replay} /><Route component={NotFound} /></Switch></ErrorBoundary>;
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