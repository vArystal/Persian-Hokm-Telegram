import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Link, useLocation, useParams } from 'wouter';
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Clock3,
  Coins,
  Crown,
  Eye,
  Coffee,
  Flame,
  LogOut,
  MessageCircle,
  RefreshCw,
  Sparkles,
  Swords,
  Trophy,
  Maximize2,
  Minimize2,
  Users,
  X,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetTableStateQueryKey,
  useGetTableState,
  useGetMyInventory,
  getGetMyInventoryQueryKey,
  usePlayCard,
  useRematchTable,
  useChooseTrump,
  usePlaceBid,
  useSendTableChat,
  useGetWeeklyTournament,
  getGetWeeklyTournamentQueryKey,
} from '@workspace/api-client-react';
import { readStoredToken, useAuth, sseTicketUrl } from '@/auth';
import { useT } from '@/i18n';
import { SUIT_SYMBOLS, useAccessibilitySettings } from '@/settings';
import { CardFace, deckFaceSrc } from '@/components/CardFace';
import { errorText, formatNumber } from '../lib/format';
import { sortHand } from '../lib/handOrder';
import { apiBaseUrl, TABLE_PROP_NAMES } from '../constants';
import { AnimatedNumber } from '../components/AnimatedNumber';
import { Pips } from '../components/Pips';
import { GameLoadingScreen } from '../components/GameLoading';
import { Feedback } from '../components/Feedback';
import { Avatar } from '../components/Avatar';
import { Shell } from '../components/Shell';
import { sfx } from '../sfx';
import { FestivalArtwork } from '../festival-tournament';
import { PageHeader, Panel } from '@/components/ui-system';
import { useVisibilityAwareInterval } from '@/hooks/useVisibilityAwareInterval';

/*
 * UI-5: structural wrappers use ui-system primitives (PageHeader for the
 * top bar, Panel surface for the side rail). The felt, fan arc
 * (--arc-y/--arc-r), pips, hakem badge, turn pulse, trick zone, quick
 * phrases and turn countdown keep their bespoke classes untouched.
 * Gameplay buttons (play/trump/bid/chat-send) stay compact bespoke
 * controls — they sit on/next to the felt, not in panels.
 */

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
  equippedCardDeck: string | null;
  isBot: boolean;
  disconnectedAt: string | null;
};

/** Phase 21: shape + pattern suit badge, rendered in colorblind-safe mode. */

export function SuitBadge({ suit, className = '' }: { suit: string; className?: string }) {
  return <span className={`cb-suit-badge ${className}`} data-cb-suit={suit}>{SUIT_SYMBOLS[suit] ?? suit}</span>;
}

/** Phase 21: one accessibility toggle row (persisted to localStorage). */

export function Table() {
  const t = useT();
  const access = useAccessibilitySettings();
  const params = useParams<{ id: string }>()
  const [, navigate] = useLocation();;
  const id = params.id ?? '';
  const { player } = useAuth();
  const queryClient = useQueryClient();
  // UI-5: SSE overwrites this cache with fresh snapshots, so a focus
  // refetch can only race the stream (stale flash mid-hand). Deliberate.
  const tableQuery = useGetTableState(id, { query: { refetchOnWindowFocus: false } as any });
  const festivalQuery = useGetWeeklyTournament({ query: { queryKey: getGetWeeklyTournamentQueryKey(), refetchInterval: 60000 } });
  const festivalTheme = festivalQuery.data?.joinedByMe && festivalQuery.data?.calendar?.active ? festivalQuery.data.theme : undefined;
  // Cosmetics are fetched once per session and cached for its lifetime.
  const inventoryQuery = useGetMyInventory({ query: { queryKey: getGetMyInventoryQueryKey(), refetchOnMount: 'always', refetchOnWindowFocus: 'always' } as any });
  // UX-002: cosmetics ownership used a blanket 5s refetchInterval that also
  // polled in background tabs. Same query, same key — driven by the
  // visibility-aware interval instead.
  useVisibilityAwareInterval(() => inventoryQuery.refetch(), 5_000);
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
  // UX-005: true while the table EventSource is in error/reconnecting.
  // Cleared by the first successful message (or a fresh open) —
  // EventSource auto-reconnects, so no manual retry is needed here.
  const [sseClosed, setSseClosed] = useState(false);
  // CP51: a dropped stream used to retry a dead ticket every 5s forever while the banner spun. Attempts now back off,
  // a polling fallback keeps the table fresh after the third failure, and the player can force a reconnect.
  const [reconnectNonce, setReconnectNonce] = useState(0);
  const [chatOpen, setChatOpen] = useState(false);
  // CP54: gameplay is the product, so a phone player can take the whole screen. The felt keeps its own scroll and the
  // chrome disappears; leaving fullscreen restores the shell. The button is the same 44px target as every other control.
  const [immersive, setImmersive] = useState(false);
  const toggleImmersive = async () => {
    const next = !immersive;
    setImmersive(next);
    try {
      if (next && !document.fullscreenElement) await document.documentElement.requestFullscreen?.();
      if (!next && document.fullscreenElement) await document.exitFullscreen?.();
    } catch {
      // Fullscreen can be refused (iOS Safari, iframe without allowfullscreen); the immersive layout still applies.
    }
  };
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string }>();
  const [leaving, setLeaving] = useState(false);
  const table = tableQuery.data;
  // BUG-UI-004 fix: play the deal SFX only when handNumber transitions
  // N -> N+1. On mount (and remount) the ref is null, so nothing fires
  // until the next real hand is dealt. Reduced-motion is a *visual* rule
  // and does not apply; audio has its own sfx.enabled() mute switch.
  const previousHandNumber = useRef<number | null>(null);
  useEffect(() => {
    const handNumber = table?.handNumber ?? null;
    if (handNumber !== null && previousHandNumber.current !== null && handNumber !== previousHandNumber.current) {
      sfx.play('deal');
    }
    previousHandNumber.current = handNumber;
  }, [table?.handNumber]);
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
    // #7: the table stream connects with a short-lived single-use ticket; the
    // session token no longer rides in the URL. On disconnect we re-mint
    // (EventSource would retry the same dead ticket forever) and clear the
    // disconnected banner only once a live stream delivers state again.
    let cancelled = false;
    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let attempts = 0;
    const stopPolling = () => { if (poll) { clearInterval(poll); poll = null; } };
    const startPolling = () => {
      if (poll || cancelled) return;
      // After three failed streams the table still has to stay playable: poll the same state the stream would push.
      poll = setInterval(() => { void queryClient.invalidateQueries({ queryKey: getGetTableStateQueryKey(id) }); }, 6000);
    };
    const scheduleRetry = () => {
      if (attempts >= 3) startPolling();
      const delay = Math.min(15000, 2000 * 2 ** Math.min(attempts - 1, 3));
      retry = setTimeout(connect, delay);
    };
    const connect = async () => {
      const url = await sseTicketUrl(`/tables/${id}/events`);
      if (cancelled) return;
      if (!url) { attempts += 1; if (attempts >= 2) setSseClosed(true); scheduleRetry(); return; }
      source = new EventSource(url);
      source.onopen = () => setSseClosed(false);
      source.onerror = () => {
        source?.close();
        source = null;
        attempts += 1;
        // One blip is not "connection lost": only a repeated failure earns the banner.
        if (attempts >= 2) setSseClosed(true);
        if (!cancelled) scheduleRetry();
      };
      source.addEventListener('table-state', (event) => {
        const nextState = JSON.parse((event as MessageEvent).data);
        queryClient.setQueryData(getGetTableStateQueryKey(id), nextState);
        attempts = 0;
        stopPolling();
        setSseClosed(false);
      });
    };
    connect();
    return () => { cancelled = true; source?.close(); if (retry) clearTimeout(retry); stopPolling(); setSseClosed(false); };
  }, [id, myId, queryClient, reconnectNonce]);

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
        equippedCardDeck: playerSeat.equippedCardDeck ?? null,
        isBot: playerSeat.isBot === true,
        disconnectedAt: playerSeat.disconnectedAt ?? null,
      }));
  })();

  // Card-deck cosmetic: every face on this screen is drawn with the deck its
  // owner equipped, so your own hand and the cards you play use your skin.
  const deckOf = (playerId: string | undefined | null) => (playerId ? seats.find((seat) => seat.id === playerId)?.equippedCardDeck ?? null : null);
  // Fall back to the equipped slot from the inventory when the seat payload is
  // older than the player's profile (a match created before an equip, or a
  // state snapshot cached before the field existed). Without this the hand
  // silently renders the default white faces.
  const myDeck = deckOf(myId) ?? equipped?.cardDeck ?? null;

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
  // CP50: high-to-low inside alternating red/black suits, so the fan reads like a real hand.
  const hand = useMemo(() => sortHand(table?.hand ?? []), [table?.hand]);
  // Fast exit: instantly hand the seat to a bot instead of waiting for the
  // reconnect-grace sweep. Server-side it reuses the same swap machinery.
  const leaveTable = async () => {
    if (leaving) return;
    setLeaving(true);
    try {
      const token = readStoredToken();
      const res = await fetch(`${apiBaseUrl}/api/tables/${id}/leave`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      });
      if (!res.ok) throw new Error(`leave failed: ${res.status}`);
      navigate('/rooms');
    } catch {
      setLeaving(false);
      setFeedback({ kind: 'error', message: t('table.leave_failed') });
    }
  };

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
    // Game-enter moment: the "میدان حکم" animated card fan while the table
    // state is fetched. role=status announces t('app.entering') once.
    return (
      <Shell>
        <GameLoadingScreen />
      </Shell>
    );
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
    ? <div className="absolute bottom-20 left-1/2 flex max-w-[min(92vw,420px)] -translate-x-1/2 flex-wrap items-end justify-center gap-1.5">
        {table.currentTrick.map((played: any) => {
          const seat = table.players.find((item: any) => item.playerId === played.playerId);
          const rel = seats.findIndex((item) => item.id === played.playerId);
          const offsets: Record<number, string> = { 0: 'translate-y-16', 1: '-translate-x-20', 2: '-translate-y-14', 3: 'translate-x-20' };
          return (
            <div key={`${played.playerId}-${played.card.id}`} className={`flex flex-col items-center gap-1 ${offsets[rel < 0 ? 2 : rel] ?? ''}`}>
              <div className={`trick-card-pop relative flex h-[68px] w-[48px] items-center justify-center rounded-lg border bg-[#fbf7ed] text-[10px] font-extrabold shadow-lg ${played.card.color === 'red' ? 'text-[hsl(var(--suit-red))]' : 'text-[hsl(var(--suit-black))]'}`}>
                <CardFace rank={played.card.rank} suit={played.card.suit} color={played.card.color} deck={deckOf(played.playerId)} testid={`trick-card-face-${played.card.id}`} indexClassName="text-[9px]" colorblindBadge={access.colorblind ? <SuitBadge suit={played.card.suit} className="mr-0.5 scale-[.7]" /> : null} />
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
    <Panel testid="panel-shelem-bid" variant="surface" padding="p-4">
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
    </Panel>
  ) : (
    <div data-testid="panel-shelem-contract" className="flex items-center gap-2 rounded-2xl border border-[hsl(var(--primary)/.4)] bg-[hsl(var(--primary)/.08)] px-4 py-2.5 text-[11px] font-extrabold text-[hsl(var(--primary))]"><Sparkles size={14} />{t('shelem.contract_line', { n: formatNumber(bidding.target ?? 0), team: t(bidding.contractTeam === 'blue' ? 'common.blue' : 'common.red') })}</div>
  );

  const trumpPanel = (
    <Panel variant="surface" padding="p-4">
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
    </Panel>
  );

  // CP52: the chat is reachable from a floating button on every screen size, sliding up over the table instead of
  // living only at the bottom of the rail where a phone player never scrolls.
  const chatBody = (
    <>
      <div data-testid="chat-log" className="scrollbar-thin mb-3 max-h-56 space-y-2 overflow-y-auto">{chat.length === 0 && <div className="px-1 py-2 text-[10px] text-[hsl(var(--muted-foreground))]">{t('table.chat_empty')}</div>}{chat.map((item: any, index) => <div key={`${item.playerId}-${item.at}`} data-testid={`chat-message-${index}`} data-bubble-skin={item.playerId === myId ? equipped?.chatBubble : undefined} className="rounded-xl bg-[hsl(var(--muted))] px-3 py-2 text-xs"><span className="font-bold">{item.playerName}: </span>{item.text}</div>)}</div>
      {quickPhrases.length > 0 && !isSpectator && (
        <div data-testid="quick-phrases" className="mb-2 flex flex-wrap gap-1.5">
          {quickPhrases.map((phrase: string, index: number) => (
            <button key={index} data-testid={`button-phrase-${index}`} disabled={sendChat.isPending} onClick={() => sendQuickPhrase(index)} className="min-h-[36px] rounded-lg border border-[hsl(var(--accent)/.4)] bg-[hsl(var(--accent)/.1)] px-2 py-1 text-[10px] font-bold text-[hsl(var(--accent))] disabled:opacity-50">{phrase}</button>
          ))}
        </div>
      )}
      {!isSpectator && <div className="flex gap-2"><input data-testid="input-chat-message" value={message} onChange={(event) => setMessage(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && send()} placeholder={t('table.chat_placeholder')} className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-3 text-xs outline-none" /><button data-testid="button-send-chat" onClick={send} disabled={sendChat.isPending} aria-label={t('table.chat_send')} className="min-h-[44px] min-w-[44px] rounded-xl bg-[hsl(var(--secondary))] text-[hsl(var(--secondary-foreground))] disabled:opacity-50"><ArrowLeft size={15} /></button></div>}
    </>
  );

  return (
    <Shell onFeedback={(kind, text) => setFeedback({ kind, message: text })}>
      {immersive && (
        <button
          type="button"
          data-testid="button-exit-fullscreen"
          aria-label={t('table.exit_fullscreen')}
          onClick={() => void toggleImmersive()}
          className="fixed left-3 top-3 z-[70] flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card)/.95)] px-3 text-[11px] font-extrabold shadow-lg backdrop-blur"
        >
          <Minimize2 size={15} /> {t('table.exit_fullscreen')}
        </button>
      )}
      {!chatOpen && (
        <button
          type="button"
          data-testid="button-chat-open"
          aria-label={t('table.chat_open')}
          onClick={() => setChatOpen(true)}
          className="fixed bottom-24 left-4 z-40 flex h-[52px] w-[52px] items-center justify-center rounded-full bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] shadow-xl xl:bottom-6"
        >
          <MessageCircle size={22} />
          {chat.length > 0 && <span className="absolute -right-1 -top-1 min-w-[20px] rounded-full bg-[hsl(var(--accent))] px-1 text-[10px] font-extrabold text-[hsl(var(--accent-foreground))]">{formatNumber(chat.length)}</span>}
        </button>
      )}
      {chatOpen && (
        <>
          {/* Tapping anywhere outside closes the sheet; the explicit close button stays for one-handed use. */}
          <button type="button" aria-label={t('table.chat_close')} data-testid="chat-scrim" onClick={() => setChatOpen(false)} className="fixed inset-0 z-40 bg-black/45" />
          <section
            role="dialog"
            aria-modal="true"
            aria-label={t('table.chat_title')}
            data-testid="sheet-chat"
            className="fixed inset-x-0 bottom-0 z-50 max-h-[72vh] overflow-y-auto rounded-t-3xl border-t border-[hsl(var(--border))] bg-[hsl(var(--card))] p-4 pb-6 shadow-2xl"
          >
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-extrabold"><MessageCircle size={16} className="text-[hsl(var(--accent))]" />{t('table.chat_title')}</div>
              <button type="button" data-testid="button-chat-close" aria-label={t('table.chat_close')} onClick={() => setChatOpen(false)} className="flex h-[44px] w-[44px] items-center justify-center rounded-xl border border-[hsl(var(--border))] text-[hsl(var(--foreground))]"><X size={18} /></button>
            </div>
            {chatBody}
          </section>
        </>
      )}
      {sseClosed && (
        <div data-testid="banner-sse-lost" role="status" className="fixed inset-x-0 top-0 z-40 flex flex-wrap items-center justify-center gap-2 bg-amber-500/95 px-4 py-1.5 text-[11px] font-extrabold text-amber-950 shadow-lg">
          <RefreshCw size={13} className="animate-spin" /> {t('table.sse_reconnecting')}
          <button type="button" data-testid="button-sse-retry" onClick={() => { setSseClosed(false); setReconnectNonce((value) => value + 1); }} className="min-h-[44px] rounded-lg bg-amber-950/90 px-3 text-[11px] font-extrabold text-amber-50">{t('table.sse_retry')}</button>
        </div>
      )}
      <PageHeader
        className="reveal mb-4 flex-wrap items-center"
        eyebrow={t('table.eyebrow')}
        title={<span data-testid="text-table-name">{table?.roomName ?? t('table.default_name')}</span>}
        subtitle={<div className="inline-flex items-center gap-2 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-3 py-2 text-xs font-bold text-[hsl(var(--foreground))]">
          <span className={`pulse-dot h-2 w-2 rounded-full ${finished ? 'bg-amber-500' : 'bg-emerald-500'}`} /> {t('table.hand_of_match', { n: formatNumber(table?.handNumber ?? 1), blue: formatNumber(table?.handsWon?.blue ?? 0), red: formatNumber(table?.handsWon?.red ?? 0) })} <span className="text-[hsl(var(--muted-foreground))]">·</span> {t('table.room_code', { code: table?.code ?? '—' })}
        </div>}
        action={<div className="flex flex-wrap items-center gap-2">
          <Link href="/rooms" data-testid="link-back-rooms" className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-2"><ChevronRight size={18} /></Link>
          {!finished && !isSpectator && mySeatRow ? <button data-testid="button-leave-table" onClick={leaveTable} disabled={leaving} title={t('table.leave')} className="rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-2 disabled:opacity-50" aria-label={t('table.leave')}><LogOut size={18} /></button> : null}
          {isSpectator && <div data-testid="badge-spectator" className="flex items-center gap-1.5 rounded-xl border border-[hsl(var(--accent)/.4)] bg-[hsl(var(--card))] px-3 py-2 text-xs font-extrabold text-[hsl(var(--accent))]"><Eye size={14} />{t('table.spectator_badge')}</div>}
          {table?.ranked === 1 && <div data-testid="badge-ranked" className="flex items-center gap-1.5 rounded-xl border border-[hsl(var(--primary)/.5)] bg-[hsl(var(--primary)/.1)] px-3 py-2 text-xs font-extrabold text-[hsl(var(--primary))]"><Swords size={14} />{t('qm.ranked')}</div>}
          {(table?.stake ?? 0) > 0 && <div data-testid="badge-stake" className="flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-50 px-3 py-2 text-xs font-extrabold text-amber-700 dark:bg-amber-950 dark:text-amber-300"><Coins size={14} /> {t('table.stake_badge', { coins: formatNumber(table?.stake ?? 0) })}</div>}
        </div>}
      />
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
      <div data-testid="table-immersive-toggle" className="mb-2 flex items-center justify-end gap-2">
        <button type="button" data-testid="button-immersive" aria-pressed={immersive} onClick={() => void toggleImmersive()} className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-3 text-[11px] font-extrabold">
          <Maximize2 size={14} /> {immersive ? t('table.exit_fullscreen') : t('table.fullscreen')}
        </button>
      </div>
      <div data-immersive={immersive ? 'true' : undefined} className={`grid gap-4 xl:grid-cols-[1fr_290px] ${immersive ? 'table-immersive' : ''}`}>
        <section data-table-skin={equipped?.table ?? undefined} className="table-felt table-portrait relative min-h-[650px] overflow-hidden rounded-[30px] border-8 border-[hsl(var(--primary)/.17)] p-4 text-[hsl(var(--sidebar-foreground))] sm:p-7">
          <div className="pointer-events-none absolute inset-0 z-0"><div className="absolute left-1/2 top-1/2 h-[88%] w-[86%] -translate-x-1/2 -translate-y-1/2 rounded-[40%] border border-[hsl(var(--primary)/.2)]" /><div className="felt-landing pointer-events-none absolute bottom-12 left-1/2 z-0 h-[112px] w-[250px] -translate-x-1/2 rounded-[50%]" /></div>
          {festivalTheme && <div data-testid="festival-table-decoration" data-festival={festivalTheme} className="festival-table-decoration pointer-events-none absolute inset-0 z-[1]"><div className="absolute bottom-8 left-5 w-20 opacity-30"><FestivalArtwork theme={festivalTheme}/></div><span className="absolute bottom-4 right-5 rounded-full bg-[hsl(350_44%_10%/.85)] px-3 py-1 text-[9px] text-[hsl(42_45%_93%)]">{festivalQuery.data?.calendar?.active?.name} · {t('festival.table_badge')}</span></div>}
          <div className="felt-vignette pointer-events-none absolute inset-0 z-[1]" />
          {myTableProp && (
            <div data-testid="table-prop" data-prop={myTableProp} className="absolute left-4 top-4 z-10 flex items-center gap-1.5 rounded-xl border border-[hsl(var(--primary)/.3)] bg-[hsl(var(--sidebar)/.72)] px-2.5 py-1.5 text-[10px] font-bold">
              {myTableProp === 'prop-samovar' ? <Flame size={13} className="text-[hsl(var(--accent))]" /> : <Coffee size={13} className="text-[hsl(var(--primary))]" />}
              {t(TABLE_PROP_NAMES[myTableProp] ?? myTableProp)}
            </div>
          )}
          <AnimatePresence>
            {flyingCard && !prefersReducedMotion && (
              <motion.div key={`fly-${flyingCard.id}`} className="pointer-events-none absolute bottom-28 left-1/2 z-20" initial={{ x: '-50%', y: 0, scale: 1, opacity: 1 }} animate={{ x: '-50%', y: -190, scale: 0.72, opacity: 0.85 }} exit={{ opacity: 0 }} transition={{ duration: 0.4, ease: 'easeOut' }} onAnimationComplete={() => setFlyingCard(null)}>
                <div className={`relative flex h-[67px] w-[48px] flex-col items-center justify-between rounded-xl border-2 border-[hsl(var(--sidebar)/.18)] bg-[#fbf7ed] p-1.5 text-[hsl(var(--suit-black))] shadow-2xl ${flyingCard.color === 'red' ? 'text-[hsl(var(--suit-red))]' : ''}`}><CardFace rank={flyingCard.rank} suit={flyingCard.suit} color={flyingCard.color} deck={myDeck} indexClassName="text-[10px]" colorblindBadge={access.colorblind ? <SuitBadge suit={flyingCard.suit} /> : null} /></div>
              </motion.div>
            )}
          </AnimatePresence>
          {sweep && (
            <div className="pointer-events-none absolute bottom-20 left-1/2 z-20 -translate-x-1/2">
              {sweep.cards.map((sweepCard, sweepIndex) => (
                <motion.span key={sweepCard.id} className="absolute flex h-14 w-10 items-center justify-center rounded-lg border bg-[#fbf7ed] text-[10px] font-extrabold text-[hsl(var(--suit-black))] shadow-lg" style={{ right: `${sweepIndex * 14}px` }} initial={{ x: 0, y: 0, opacity: 0.95, rotate: 0 }} animate={{ x: sweep.team === 'blue' ? -300 : 300, y: -70, opacity: 0, rotate: sweep.team === 'blue' ? -35 : 35 }} transition={{ duration: 0.6, ease: [0.4, 0, 1, 1], delay: sweepIndex * 0.02 }} onAnimationComplete={sweepIndex === sweep.cards.length - 1 ? () => setSweep(null) : undefined}>{deckFaceSrc(myDeck, sweepCard.suit, sweepCard.rank) ? <img src={deckFaceSrc(myDeck, sweepCard.suit, sweepCard.rank)!} alt="" className="h-full w-full object-contain" /> : sweepCard.rank}</motion.span>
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
              <div data-testid="hand-fan" data-left-handed={access.leftHanded ? 'true' : undefined} className={`hand-fan ${access.leftHanded ? 'flex-row-reverse' : ''}`}>
                {hand.map((card, index) => {
                  const hasLed = !!table?.ledSuit && hand.some((candidate: any) => candidate.suit === table?.ledSuit);
                  const legal = !table?.ledSuit || !hasLed || card.suit === table?.ledSuit;
                  const myMove = isMyTurn && !finished && !table?.awaitingTrump;
                  const lift = 0;
                  return (
                  <button key={card.id} data-testid={`button-card-${index}`} disabled={finished || !isMyTurn || playCard.isPending || !!table?.awaitingTrump} onClick={() => { sfx.play('card'); setSelected(card.id); }} style={{ animationDelay: `${index * 45}ms`, '--arc-y': `${lift}px`, '--arc-r': '0deg', zIndex: selected === card.id ? 90 : 40 - index } as any} className={`card-deal playing-card hand-card relative flex h-[120px] w-[56px] shrink-0 flex-col items-center justify-between rounded-xl border-2 border-[hsl(var(--sidebar)/.18)] bg-[#fbf7ed] p-1.5 text-[hsl(var(--suit-black))] sm:h-[142px] sm:w-[68px] sm:p-2 ${card.color === 'red' ? 'text-[hsl(var(--suit-red))]' : ''} ${selected === card.id ? 'selected' : ''} ${myMove && !legal ? 'opacity-60 grayscale-[.3]' : ''} disabled:cursor-not-allowed disabled:opacity-55`}>
                    <CardFace rank={card.rank} suit={card.suit} color={card.color} deck={myDeck} testid={`card-face-${index}`} colorblindBadge={access.colorblind ? <SuitBadge suit={card.suit} /> : null} />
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
          <Panel variant="surface" padding="p-4">
            <div className="mb-3 flex items-center justify-between"><div className="flex items-center gap-2 text-sm font-extrabold"><MessageCircle size={16} className="text-[hsl(var(--accent))]" />{t('table.chat_title')}</div><span className="text-[10px] text-[hsl(var(--muted-foreground))]">{t('table.live_badge')}</span></div>
            {chatBody}
          </Panel>
          <Panel variant="surface" padding="p-4">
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
          </Panel>
        </aside>
      </div>
      {feedback && <Feedback {...feedback} onClose={() => setFeedback(undefined)} />}
    </Shell>
  );
}
