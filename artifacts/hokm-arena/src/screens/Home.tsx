import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { ArrowLeft, CalendarDays, Gift, Crown, Eye, LayoutGrid, Play, Spade, Sparkles, Star, Swords, Trophy, Users, Zap } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useGetLobbySummary,
  useGetMyProfile,
  useListRankings,
  useListRooms,
  useGetQuickMatchStatus,
  useJoinQuickMatch,
  useLeaveQuickMatch,
  usePlayQuickMatchWithBots,
  useListLiveTables,
  getGetQuickMatchStatusQueryKey,
  useGetCurrentSeason,
} from '@workspace/api-client-react';
import { sseTicketUrl } from '@/auth';
import { EmptyBlock, PageEyebrow, PageHeader, Panel, PrimaryButton, TOKENS } from '@/components/ui-system';
import { useVisibilityAwareInterval } from '@/hooks/useVisibilityAwareInterval';
import { ErrorBanner } from '../components/ErrorBanner';
import { useT } from '@/i18n';
import { errorText, formatNumber } from '../lib/format';
import { HERO_MOTES } from '../constants';
import { Skeleton } from '../components/Skeleton';
import { Feedback } from '../components/Feedback';
import { Shell } from '../components/Shell';
import { SectionHeader } from '../components/SectionHeader';
import { EmptyState } from '../components/EmptyState';
import { RankingRow } from './Rankings';
import { RoomRow } from './Rooms';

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
  const season = seasonQuery.data;
  if (seasonQuery.isLoading || !season) return null;
  return (
    <Panel testid="panel-season" variant="dark" crest khatam padding="p-4" className="reveal mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
      <div className="float-soft pointer-events-none absolute -left-6 -top-6 text-[hsl(42_82%_58%/.1)]"><Trophy size={110} strokeWidth={1} /></div>
      <div className="relative flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[hsl(42_88%_62%/.12)] text-[hsl(42_88%_62%)]"><Trophy size={19} /></div>
        <div>
          <PageEyebrow dark>{t('season.eyebrow')}</PageEyebrow>
          <div className="text-sm font-extrabold">{season.title} {t('season.note')} </div>
        </div>
      </div>
      {season.eventTitle && (
        <div className="relative flex items-center gap-2 rounded-xl bg-[hsl(42_88%_62%/.12)] px-3 py-2 text-xs font-extrabold text-[hsl(42_88%_62%)]">
          <Star size={14} /> {season.eventTitle}
        </div>
      )}
    </Panel>
  );
}


// --- Phase 19: lucky wheel & referral ------------------------------------------------

export function Home() {
  const t = useT();
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string }>();
  const profileQuery = useGetMyProfile();
  const lobbyQuery = useGetLobbySummary();
  const roomsQuery = useListRooms();
  const rankingsQuery = useListRankings();
  const liveTablesQuery = useListLiveTables();
  // BUG-UI-003: lobby stats and the live-tables strip were fetched once and
  // never refreshed. Poll every 20s — but only while the tab is visible
  // (UX-002 pattern): background tabs see no traffic.
  useVisibilityAwareInterval(() => {
    lobbyQuery.refetch();
    liveTablesQuery.refetch();
  }, 20_000);
  const profile = profileQuery.data;
  const lobby = lobbyQuery.data;
  const rooms = roomsQuery.data ?? [];
  // OPT-3/API-001: /rankings now returns { board, me } — Home only shows the
  // clean top 4 of the board (my own row lives on the Rankings screen).
  const rankings = rankingsQuery.data?.board ?? [];
  const liveTables = liveTablesQuery.data ?? [];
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
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[hsl(42_82%_58%/.35)] bg-[hsl(351_60%_8%/.6)] px-3.5 py-1.5 text-[10px] font-extrabold tracking-[.2em] text-[hsl(42_88%_62%)]"><span className="pulse-dot h-2 w-2 rounded-full bg-[hsl(42_88%_62%)]" />{t('home.live_badge')}</div>
          <h1 data-testid="text-greeting" className="font-display text-4xl leading-[1.25] text-[hsl(42_45%_93%)] sm:text-5xl">{t('home.welcome_prefix')} {profile?.displayName?.split(' ')[0] ?? t('common.friend')}.</h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-7 text-[hsl(42_45%_93%/.62)]">{t('home.hero_sub')}</p>
          <PrimaryButton href="/rooms" testid="link-start-playing" className="mt-7 px-6 py-3 text-sm"><Zap size={17} />{t('home.start_playing')}<ArrowLeft size={16} /></PrimaryButton>
        </div>
      </div>
      <SeasonBanner />
      {(lobbyQuery.isError || liveTablesQuery.isError || roomsQuery.isError || rankingsQuery.isError) && (
        <ErrorBanner
          dark
          message={t('error.load')}
          onRetry={() => {
            if (lobbyQuery.isError) lobbyQuery.refetch();
            if (liveTablesQuery.isError) liveTablesQuery.refetch();
            if (roomsQuery.isError) roomsQuery.refetch();
            if (rankingsQuery.isError) rankingsQuery.refetch();
          }}
        />
      )}
      <div className="reveal-2 mb-7 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(({ label, value, suffix, icon: Icon }) => (
          <Panel key={label} variant="dark" crest khatam padding="p-4">
            <div className="relative mb-3 flex items-center justify-between"><span className="text-[11px] font-semibold text-[hsl(42_45%_93%/.6)]">{label}</span><Icon size={17} className="text-[hsl(42_88%_62%)]" /></div>
            <div data-testid={`stat-${label}`} className="relative text-2xl font-extrabold text-[hsl(42_45%_93%)]">{value === undefined ? <Skeleton className="h-7 w-16" /> : <span>{formatNumber(value)}{suffix ? ` ${suffix}` : ''}</span>}</div>
          </Panel>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-7 xl:grid-cols-[1.45fr_1fr]">
        <div className="space-y-7">
          <Panel variant="dark" crest khatam padding="p-6 sm:p-8" className="reveal-2">
            {watermark(Crown)}
            <div className="relative max-w-xl"><PageEyebrow dark className="mb-7 flex items-center gap-2"><Sparkles size={15} />{t('home.event_eyebrow')}</PageEyebrow><h2 data-testid="text-featured-event" className="foil-text font-display text-3xl leading-tight sm:text-4xl">{lobby?.featuredEvent?.title ?? t('festival.default_title')}</h2><p className="mt-3 max-w-md text-sm leading-7 text-[hsl(42_45%_93%/.65)]">{lobby?.featuredEvent?.subtitle ?? t('home.event_desc')}</p><div className="mt-7 flex flex-wrap items-center gap-3"><PrimaryButton href="/rankings#iran-tournaments" testid="button-join-event">{t('home.view_calendar')}</PrimaryButton><span className="flex items-center gap-1.5 text-xs text-[hsl(42_45%_93%/.6)]"><CalendarDays size={14} /> {formatNumber(lobby?.featuredEvent?.daysLeft)} {t('home.days_left')} </span></div></div>
          </Panel>
          <QuickMatch dark onFeedback={(kind, message) => setFeedback({ kind, message })} />
          <section className="reveal-3">
            <SectionHeader dark eyebrow={t('home.spectate_eyebrow')} title={t('home.live_title')} />
            {liveTables.length > 0 ? <div className="space-y-3">{liveTables.map((table) => (
              <Link key={table.id} href={`/table/${table.id}`} data-testid={`card-live-table-${table.id}`} className={`${TOKENS.panel.dark} flex items-center justify-between gap-3 p-3.5 transition-transform hover:-translate-y-0.5`}>
                <div className={TOKENS.crest} />
                <div className="relative flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[hsl(42_88%_62%/.12)] text-[hsl(42_88%_62%)]"><Eye size={17} /></div>
                  <div className="min-w-0"><div className="truncate text-sm font-bold">{table.roomName}</div><div className="mt-1 truncate text-[10px] text-[hsl(42_45%_93%/.6)]">{table.playerNames.join(' · ')} {t('common.hand_dot')} {formatNumber(table.trick ?? 0)}</div></div>
                </div>
                <div className="relative text-left"><div className="text-[10px] font-bold text-[hsl(42_88%_62%)]">{t('home.watch')}</div><div className="text-[10px] text-[hsl(42_45%_93%/.6)]">{t('common.blue')} {formatNumber(table.teamScores?.blue ?? 0)} — {t('common.red')} {formatNumber(table.teamScores?.red ?? 0)}</div></div>
              </Link>
            ))}</div> : <EmptyBlock dark className="text-xs">{t('home.live_empty')}</EmptyBlock>}
          </section>
          <section className="reveal-3">
            <SectionHeader dark eyebrow={t('home.rooms_eyebrow')} title={t('home.rooms_title')} action={<Link href="/rooms" data-testid="link-view-all-rooms" className="flex min-h-[24px] items-center gap-1 text-xs font-bold text-[hsl(42_88%_62%)]">{t('home.all_rooms')}<ArrowLeft size={14} /></Link>} />
            <div className="space-y-3">{rooms.slice(0, 3).map((room) => <RoomRow dark key={room.id} room={room} onFeedback={(kind, message) => setFeedback({ kind, message })} />)}{!roomsQuery.isLoading && rooms.length === 0 && <EmptyState dark icon={LayoutGrid} title={t('home.rooms_empty_title')} detail={t('home.rooms_empty_detail')} href="/rooms" action={t('home.create_room')} />}{roomsQuery.isLoading && [1, 2, 3].map((n) => <Skeleton key={n} className="h-[74px]" />)}</div>
          </section>
        </div>
        <div className="space-y-7">
          <Link href="/pass" data-testid="link-pass-home" className={`reveal-3 relative flex items-center justify-between gap-3 p-4 transition-transform hover:-translate-y-0.5 ${TOKENS.panel.dark}`}>
            <div className={TOKENS.crest} /><div className={TOKENS.khatam} />
            <div className="relative flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[hsl(42_88%_62%/.16)] text-[hsl(42_88%_62%)]"><Gift size={19} /></div><div><div className="text-xs font-extrabold">{t('rewards.teaser_title')}</div><div className="mt-0.5 text-[10px] text-[hsl(42_45%_93%/.6)]">{t('rewards.teaser_sub')}</div></div></div>
            <ArrowLeft size={16} className="relative text-[hsl(42_88%_62%)]" />
          </Link>
          <Panel variant="dark" crest khatam className="reveal-4">
            {watermark(Trophy)}
            <div className="relative"><SectionHeader dark eyebrow={t('common.this_week')} title={t('home.rank_title')} action={<Link href="/rankings" data-testid="link-view-rankings" className="inline-flex min-h-[24px] items-center text-xs font-bold text-[hsl(42_88%_62%)]">{t('home.view_all')}</Link>} /><div className="space-y-1">{rankings.slice(0, 4).map((entry, i) => <RankingRow dark key={`${entry.rank}-${entry.player}`} entry={entry} highlight={i === 0} />)}{rankingsQuery.isLoading && [1, 2, 3].map((n) => <Skeleton key={n} className="h-12" />)}</div></div>
          </Panel>
        </div>
      </div>
      {feedback && <Feedback {...feedback} onClose={() => setFeedback(undefined)} />}
    </Shell>
  );
}
