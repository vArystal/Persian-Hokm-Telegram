import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { ArrowLeft, CalendarDays, LayoutGrid, Spade, Sparkles, Star, Swords, Trophy, Users, Zap } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useGetLobbySummary,
  useGetMyProfile,
  useGetQuickMatchStatus,
  useJoinQuickMatch,
  useLeaveQuickMatch,
  usePlayQuickMatchWithBots,
  getGetQuickMatchStatusQueryKey,
  useGetCurrentSeason,
} from '@workspace/api-client-react';
import { sseTicketUrl } from '@/auth';
import { PageEyebrow, PageHeader, Panel, PrimaryButton, TOKENS } from '@/components/ui-system';
import { useVisibilityAwareInterval } from '@/hooks/useVisibilityAwareInterval';
import { ErrorBanner } from '../components/ErrorBanner';
import { useT } from '@/i18n';
import { errorText, formatNumber } from '../lib/format';
import { Skeleton } from '../components/Skeleton';
import { Feedback } from '../components/Feedback';
import { Shell } from '../components/Shell';

type QuickMatchShape = {
  ranked: boolean;
  inQueue: boolean;
  playersInQueue: number;
  playersNeeded: number;
  position: number | null;
  roomId: string | null;
  joinedAt: string | null;
};

export function QuickMatch({ onFeedback, variant = 'full', autoJoin = false, dark = false }: { onFeedback: (kind: 'success' | 'error', message: string) => void; variant?: 'full' | 'casual' | 'ranked'; autoJoin?: boolean; dark?: boolean }) {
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
    // #7: SSE uses a short-lived single-use ticket instead of the session
    // token in the URL. EventSource cannot re-mint by itself, so a disconnect
    // closes the stream and we mint a fresh ticket on the next tick.
    let cancelled = false;
    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    const connect = async () => {
      const url = await sseTicketUrl('/quick-match/events');
      if (cancelled) return;
      if (!url) { retry = setTimeout(connect, 5000); return; }
      source = new EventSource(url);
      source.addEventListener('quick-match', (event) => {
        const next = JSON.parse((event as MessageEvent).data) as QuickMatchShape;
        applyStatus(next);
        if (!next.inQueue && next.roomId) {
          source?.close();
          enterMatch(next);
        }
      });
      source.onerror = () => {
        source?.close();
        source = null;
        if (!cancelled) retry = setTimeout(connect, 5000);
      };
    };
    connect();
    return () => { cancelled = true; source?.close(); if (retry) clearTimeout(retry); };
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
    <section data-testid="panel-quick-match" className={`reveal-2 ${dark ? `${TOKENS.panel.dark} p-5` : 'rounded-2xl border border-[hsl(var(--primary)/.4)] bg-[hsl(var(--card))] p-5 shadow-lg shadow-[hsl(var(--primary)/.08)]'}`}>
      {/* UI-3: dark (Home) variant renders through the ui-system tokens; the light
          variant stays untouched until PlayPage migrates in UI-4. */}
      {dark && <><div className={TOKENS.crest} /><div className={TOKENS.khatam} /><div className="float-soft pointer-events-none absolute -left-6 -top-6 text-[hsl(42_82%_58%/.1)]"><Zap size={110} strokeWidth={1} /></div></>}
      <PageHeader size="section" dark={dark} eyebrow={t('qm.quick_entry')} title={t('qm.title')} action={<div className={`flex h-10 w-10 items-center justify-center rounded-xl ${goldTile}`}><Zap size={20} /></div>} className="relative mb-4" />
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
            {dark
              ? <PrimaryButton testid="button-quick-match-play-bots" onClick={doPlayWithBots} disabled={playWithBots.isPending} className="w-full">{t('qm.bot_start')}</PrimaryButton>
              : <button data-testid="button-quick-match-play-bots" onClick={doPlayWithBots} disabled={playWithBots.isPending} className="w-full rounded-xl bg-[hsl(var(--primary))] px-4 py-2.5 text-xs font-extrabold text-[hsl(var(--primary-foreground))] disabled:opacity-50">{t('qm.bot_start')}</button>}
          </div>}
          <button data-testid="button-quick-match-leave" onClick={doLeave} disabled={leave.isPending} className={`w-full rounded-xl ${ghostBtn} px-4 py-2.5 text-xs font-bold ${mutedText} disabled:opacity-50`}>{t('qm.leave')}</button>
        </div>
      ) : matched ? (
        <div className="space-y-3">
          <div className="rounded-xl bg-[hsl(var(--primary)/.12)] px-3 py-2.5 text-xs font-bold text-[hsl(var(--primary))]">{t('qm.found')}</div>
          {dark
            ? <PrimaryButton href={`/table/${status?.roomId}`} testid="link-quick-match-table" className="w-full">{t('qm.enter_table')}</PrimaryButton>
            : <Link href={`/table/${status?.roomId}`} data-testid="link-quick-match-table" className="block rounded-xl bg-[hsl(var(--primary))] px-4 py-2.5 text-center text-xs font-extrabold text-[hsl(var(--primary-foreground))]">{t('qm.enter_table')}</Link>}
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
          {dark
            ? <PrimaryButton testid="button-quick-match-join" onClick={doJoin} disabled={join.isPending} className="w-full"><Zap size={14} /> {join.isPending ? t('common.connecting') : t('qm.join_label')}</PrimaryButton>
            : <button data-testid="button-quick-match-join" onClick={doJoin} disabled={join.isPending} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[hsl(var(--primary))] px-4 py-2.5 text-xs font-extrabold text-[hsl(var(--primary-foreground))] disabled:opacity-50"><Zap size={14} /> {join.isPending ? t('common.connecting') : t('qm.join_label')}</button>}
        </div>
      )}
    </section>
  );
}

function SeasonBanner() {
  const t = useT();
  const seasonQuery = useGetCurrentSeason();
  const lobbyQuery = useGetLobbySummary();
  const season = seasonQuery.data;
  const featured = lobbyQuery.data?.featuredEvent;
  if (seasonQuery.isLoading || !season) return null;
  return (
    <Panel testid="panel-season" variant="dark" crest khatam padding="p-5" className="event-royal reveal relative mb-7 sm:p-6">
      <div className="float-soft pointer-events-none absolute -left-8 -top-8 text-[hsl(42_82%_58%/.1)]"><Sparkles size={120} strokeWidth={1} /></div>
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[hsl(42_88%_62%/.65)] to-transparent" />
      {/* Owner (2026-10-17): the Current Event (season) card and the This
          Week's Special Event card are ONE combined panel — season block on
          the right, featured event on the left, gold hairline between them.
          Both testids (panel-season / text-featured-event / button-join-event)
          and every data point (season title, weekend chip, season note,
          featured title, subtitle, days left, calendar CTA) are preserved. */}
      <div className="relative grid gap-4 sm:grid-cols-[auto_1px_1fr] sm:items-center sm:gap-6">
        {/* — Current season / weekend event — */}
        <div>
          <PageEyebrow dark className="flex items-center gap-2"><Trophy size={14} /> {t('season.eyebrow')}</PageEyebrow>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-extrabold">
            <span>{season.title}</span>
            {season.eventTitle && (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-[hsl(42_88%_62%/.14)] px-2.5 py-1 text-xs font-extrabold text-[hsl(42_88%_62%)]">
                <Star size={13} /> {season.eventTitle}
              </span>
            )}
          </div>
          <div className="mt-1 text-[11px] font-bold text-[hsl(42_45%_93%/.55)]">{t('season.note')}</div>
        </div>
        {/* gold hairline divider (mobile: horizontal rule) */}
        <div className="hidden bg-gradient-to-b from-transparent via-[hsl(42_88%_62%/.35)] to-transparent sm:block sm:h-full sm:w-px" />
        <div className="h-px bg-gradient-to-r from-transparent via-[hsl(42_88%_62%/.35)] to-transparent sm:hidden" />
        {/* — This week's special event — */}
        <div>
          <PageEyebrow dark className="flex items-center gap-2"><Sparkles size={13} /> {t('home.event_eyebrow')}</PageEyebrow>
          <h2 data-testid="text-featured-event" className="foil-text mt-1.5 font-display text-2xl leading-tight">{featured?.title ?? t('festival.default_title')}</h2>
          <p className="mt-1.5 text-xs leading-6 text-[hsl(42_45%_93%/.6)]">{featured?.subtitle ?? t('home.event_desc')}</p>
          <div className="mt-3.5 flex flex-wrap items-center gap-3">
            <PrimaryButton href="/rankings#iran-tournaments" testid="button-join-event" className="px-4 py-2 text-xs">{t('home.view_calendar')}</PrimaryButton>
            <span className="flex items-center gap-1.5 text-xs text-[hsl(42_45%_93%/.6)]"><CalendarDays size={13} /> {formatNumber(featured?.daysLeft)} {t('home.days_left')}</span>
          </div>
        </div>
      </div>
    </Panel>
  );
}


// --- Phase 19: lucky wheel & referral ------------------------------------------------

export function Home() {
  const t = useT();
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string }>();
  const profileQuery = useGetMyProfile();
  const lobbyQuery = useGetLobbySummary();
  // BUG-UI-003: lobby stats were fetched once and never refreshed. Poll every
  // 20s — but only while the tab is visible (UX-002 pattern): background tabs
  // see no traffic.
  useVisibilityAwareInterval(() => {
    lobbyQuery.refetch();
  }, 20_000);
  const profile = profileQuery.data;
  const lobby = lobbyQuery.data;
  // UI-3: Home keeps its dark carpet identity — every grouped block renders
  // through the ui-system Panel (variant="dark") / TOKENS.panel.dark so panel
  // classes have one source of truth (CONS-002: dark chosen for Home because
  // the full-bleed carpet hero pins cream/gold text that theme tokens can't serve).
  const watermark = (Icon: any) => <div className="float-soft pointer-events-none absolute -left-6 -top-6 text-[hsl(42_82%_58%/.1)]"><Icon size={110} strokeWidth={1} /></div>;
  const stats: { label: string; value: number | undefined; suffix?: string; icon: typeof Users }[] = [
    { label: t('home.stat_online'), value: lobby?.onlinePlayers, icon: Users },
    { label: t('home.stat_live'), value: lobby?.liveTables, icon: Spade },
    { label: t('home.stat_open_rooms'), value: lobby?.openRooms, icon: LayoutGrid },
    { label: t('qm.quick_entry'), value: lobby?.quickMatchSeconds, suffix: t('common.seconds'), icon: Zap },
  ];
  return (
    <Shell onFeedback={(kind, message) => setFeedback({ kind, message })}>
      {/* Hub identity: Home mirrors the rofagha hub (social-page pattern) —
          full-bleed carpet-night wrapper, panel hero with live stat chips,
          gold greeting, every block a carpet-dark Panel with crest + khatam. */}
      <div data-testid="home-page" className="carpet-night home-ground carpet-vignette relative -mx-5 -mt-7 -mb-24 px-5 pb-24 pt-7 text-[hsl(42_45%93%)] sm:-mx-8 lg:-mx-10 sm:px-8 lg:px-10">
        <Panel testid="home-hero" variant="dark" crest khatam padding="p-6" className="reveal relative mb-8">
          <div className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.07]" />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[hsl(42_88%_62%/.65)] to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 -top-20 h-40 bg-[radial-gradient(50%_100%_at_50%_100%,hsl(42_88%_62%/.16),transparent_70%)]" />
          <div className="float-soft pointer-events-none absolute -left-8 -top-10 text-[hsl(42_82%_58%/.1)]"><Spade size={150} strokeWidth={1} /></div>
          <div className="relative">
            <PageHeader
              dark
              className="flex-wrap"
              eyebrow={t('home.live_badge')}
              title={<span data-testid="text-greeting">{t('home.welcome_prefix')} {profile?.displayName?.split(' ')[0] ?? t('common.friend')}</span>}
              titleClassName="text-[hsl(42_88%_62%)]"
              subtitle={t('home.hero_sub')}
              action={<div className="flex gap-2.5">
                <div className="min-w-16 rounded-2xl border border-[hsl(150_60%_50%/.3)] bg-[hsl(150_60%_50%/.1)] px-4 py-2.5 text-center">
                  <div className="text-lg font-extrabold text-[hsl(150_60%_65%)]">{lobbyQuery.isLoading ? '…' : formatNumber(lobby?.onlinePlayers)}</div>
                  <div className="text-[9px] font-bold text-[hsl(150_60%_65%)]">{t('home.stat_online')}</div>
                </div>
                <div className="min-w-16 rounded-2xl border border-[hsl(42_45%_93%/.14)] bg-[hsl(42_45%_93%/.06)] px-4 py-2.5 text-center">
                  <div className="text-lg font-extrabold text-[hsl(42_88%_62%)]">{lobbyQuery.isLoading ? '…' : formatNumber(lobby?.openRooms)}</div>
                  <div className="text-[9px] font-bold text-[hsl(42_45%_93%/.55)]">{t('home.stat_open_rooms')}</div>
                </div>
              </div>}
            />
            <div className="-mb-1 flex flex-wrap items-center gap-3">
              <PrimaryButton href="/rooms" testid="link-start-playing" className="px-6 py-3 text-sm"><Zap size={16} /> {t('home.start_playing')} <ArrowLeft size={15} /></PrimaryButton>
              <span className="flex items-center gap-1.5 text-xs text-[hsl(42_45%_93%/.55)]"><span className="pulse-dot h-2 w-2 rounded-full bg-[hsl(42_88%_62%)]" />{lobbyQuery.isLoading ? '' : `${formatNumber(lobby?.liveTables)} ${t('home.stat_live')}`}</span>
            </div>
          </div>
        </Panel>
        {lobbyQuery.isError && <ErrorBanner dark message={t('error.load')} onRetry={() => lobbyQuery.refetch()} />}
        <SeasonBanner />
                <div className="reveal-2 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map(({ label, value, suffix, icon: Icon }) => (
          <Panel key={label} variant="dark" padding="p-4" className="home-tile">
            <div className="mb-3 flex items-center justify-between"><span className="text-[11px] font-semibold text-[hsl(42_45%_93%/.6)]">{label}</span><Icon size={17} className="text-[hsl(42_88%_62%)]" /></div>
            <div data-testid={`stat-${label}`} className="text-2xl font-extrabold text-[hsl(42_45%_93%)]">{value === undefined ? <Skeleton className="h-7 w-16" /> : <span>{formatNumber(value)}{suffix ? ` ${suffix}` : ''}</span>}</div>
          </Panel>
        ))}
      </div>
{feedback && <Feedback {...feedback} onClose={() => setFeedback(undefined)} />}
      </div>
    </Shell>
  );
}
