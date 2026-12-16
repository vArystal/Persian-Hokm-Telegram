import { useState } from 'react';
import { useLocation } from 'wouter';
import { Coins, Crown, Eye, Search, Lock, Globe, Swords, Trophy, Users, Zap } from 'lucide-react';
import { useCreateRoom, useGetMyProfile, useListRooms, useListMyFriends } from '@workspace/api-client-react';
import { useT } from '@/i18n';
import { errorText, formatNumber } from '../lib/format';
import { HERO_MOTES, SETUP_MODES, SetupMode } from '../constants';
import { Skeleton } from '../components/Skeleton';
import { Feedback } from '../components/Feedback';
import { Avatar } from '../components/Avatar';
import { Shell } from '../components/Shell';
import { QuickMatch } from './Home';
import { RoomRow, PrivateRoomInviteModal } from './Rooms';
import { PageHeader, PrimaryButton, GhostButton, EmptyBlock } from '@/components/ui-system';
import { ErrorBanner } from '../components/ErrorBanner';

/*
 * UI-4 panel decision: PlayPage = dark, two-tier (documented).
 * Tier 1 (identity): the full-bleed carpet hero and the three mode cards are
 * the owner's welcome-grade surfaces (b8226c2, dc18a0c) — bespoke dark with
 * pinned colors per the welcome doctrine; Panel dark would erase the
 * per-mode gradient identities, so they stay bespoke.
 * Tier 2 (functional): GameSetup and the open-tables list are surface-token
 * panels — dark form inputs would break readability, mirroring the PassPage
 * dark-hero + surface-panels exception.
 */

export function PlayPage() {
  const t = useT();
  const [mode, setMode] = useState<'idle' | 'quick' | 'ranked' | 'friends'>('idle');
  const roomsQuery = useListRooms();
  const rooms = roomsQuery.data ?? [];
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | undefined>(undefined);
  // Compact mode rows (owner: "shorter hero + compact cards" so the Play screen
  // fits without scrolling). Same identity, less height: icon chip on the
  // start side, title + tag beside it, description only where there is room.
  const cardBase = 'mode-card group relative flex w-full items-center gap-3 overflow-hidden rounded-2xl border p-3 text-right shadow-lg active:scale-[.98]';
  const titleCls = 'font-display text-lg leading-tight text-[hsl(42_45%_93%)]';
  const descCls = 'mt-1 hidden text-[11px] leading-5 text-[hsl(42_45%_93%/.62)] sm:block';
  return (
    <Shell onFeedback={(kind, message) => setFeedback({ kind, message })}>
      {/* Full-bleed carpet hero (margins exactly cancel the Shell's px-5 py-7 / sm:px-8 / lg:px-10) */}
      <div className="reveal carpet-night carpet-vignette relative -mx-5 -mt-7 mb-5 overflow-hidden px-6 pb-8 pt-6 text-center sm:-mx-8 lg:-mx-10">
        <div className="play-aura absolute inset-0" />
        <div className="medallion absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" />
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {HERO_MOTES.map((m, i) => (
            <span key={i} className="carpet-mote" style={{ left: m.l, width: m.w, height: m.w, opacity: m.o, animationDuration: `${m.d}s`, animationDelay: `${-i * 1.7}s` }} />
          ))}
        </div>
        <div className="relative">
          <div className="eyebrow mb-2 text-[10px] font-bold tracking-[.3em] text-[hsl(42_82%_58%)]">{t('play.kicker')}</div>
          <h1 className="foil-text font-display text-3xl drop-shadow-[0_6px_24px_hsl(351_60%_4%/.9)] sm:text-4xl">{t('play.title')}</h1>
          <div className="title-rule mx-auto mt-2 h-px w-32" />
          <p className="mx-auto mt-2 max-w-sm text-[11px] leading-5 text-[hsl(42_45%_93%/.7)]">{t('play.subtitle')}</p>
        </div>
        <div className="carpet-border absolute inset-x-5 bottom-1.5 flex h-6 items-center justify-center sm:inset-x-8 lg:inset-x-10">
          <span className="text-[9px] font-bold tracking-[.22em] text-[hsl(42_70%_70%/.75)]">{t('play.carpet_caption')}</span>
        </div>
      </div>
      {mode === 'idle' ? (
        <div className="grid gap-2.5">
          <button data-testid="mode-quick-match" onClick={() => setMode('quick')} className={'reveal ' + cardBase + ' mode-bg-quick border-[hsl(151_45%_40%/.45)] shadow-[0_24px_50px_-20px_hsl(151_45%_35%/.55)]'}>
            <span className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.06]" />
            <Zap size={70} className="pointer-events-none absolute -left-3 -top-4 rotate-12 text-emerald-300/10" strokeWidth={1.4} />
            <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-black/25"><Zap size={20} className="text-emerald-300" /></span>
            <div className="relative flex-1 text-right">
              <div className={titleCls}>{t('play.quick_title')}</div>
              <div className="text-[11px] font-bold text-emerald-300/90">{t('play.quick_tag')}</div>
              <p className={descCls}>{t('play.quick_desc')}</p>
            </div>
          </button>
          <button data-testid="mode-ranked" onClick={() => setMode('ranked')} className={'reveal-2 ' + cardBase + ' mode-bg-ranked border-[hsl(42_80%_55%/.4)] shadow-[0_24px_50px_-20px_hsl(42_88%_45%/.6)]'}>
            <span className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.06]" />
            <Crown size={70} className="pointer-events-none absolute -right-3 -top-4 -rotate-12 text-[hsl(44_90%_60%/.12)]" strokeWidth={1.4} />
            <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-black/25"><Trophy size={20} className="text-[hsl(42_88%_62%)]" /></span>
            <div className="relative flex-1 text-right">
              <div className={titleCls}>{t('play.ranked_title')}</div>
              <div className="text-[11px] font-bold text-[hsl(42_88%_62%)]">{t('play.ranked_tag')}</div>
              <p className={descCls}>{t('play.ranked_desc')}</p>
            </div>
          </button>
          <button data-testid="mode-friends" onClick={() => setMode('friends')} className={'reveal-3 ' + cardBase + ' mode-bg-friends border-[hsl(352_60%_50%/.4)] shadow-[0_24px_50px_-20px_hsl(351_60%_38%/.6)]'}>
            <span className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.06]" />
            <Users size={70} className="pointer-events-none absolute -left-3 -top-4 rotate-12 text-[hsl(352_70%_62%/.11)]" strokeWidth={1.4} />
            <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-black/25"><Users size={20} className="text-[hsl(352_70%_68%)]" /></span>
            <div className="relative flex-1 text-right">
              <div className={titleCls}>{t('play.friends_title')}</div>
              <div className="text-[11px] font-bold text-[hsl(352_70%_68%)]">{t('play.friends_tag')}</div>
              <p className={descCls}>{t('play.friends_desc')}</p>
            </div>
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
      <div className="reveal-3 mt-5">
        <PageHeader
          size="section"
          className="mb-4"
          eyebrow={t('play.open_tables_kicker')}
          title={t('play.open_tables')}
          action={<GhostButton href="/rooms" testid="link-play-all-rooms">{t('play.all_rooms')}</GhostButton>}
        />
        {roomsQuery.isError && <ErrorBanner message={t('error.load')} onRetry={() => roomsQuery.refetch()} />}
        {roomsQuery.isLoading ? [1, 2, 3].map((n) => <Skeleton key={n} className="h-[74px] rounded-2xl" />) : rooms.length === 0 ? <EmptyBlock className="p-6 text-sm text-[hsl(var(--muted-foreground))]">{t('play.no_rooms')}</EmptyBlock> : <div className="grid gap-3">{rooms.slice(0, 5).map((room: any) => <RoomRow key={room.id} room={room} onFeedback={(kind, message) => setFeedback({ kind, message })} />)}</div>}
      </div>
      )}
      {feedback && <Feedback {...feedback} onClose={() => setFeedback(undefined)} />}
    </Shell>
  );
}

// ---- Phase 12: unified match setup (spec §12) ----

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
                  {friendsQuery.isError && <ErrorBanner message={t('error.load')} onRetry={() => friendsQuery.refetch()} />}
                  {friendsQuery.isLoading ? [1, 2].map((n) => <Skeleton key={n} className="h-9 rounded-xl" />) : friends.length === 0 ? (
                    <EmptyBlock className="p-4 text-[11px] leading-6 text-[hsl(var(--muted-foreground))]">{t('setup.friends_empty')}</EmptyBlock>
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
            <PrimaryButton testid="setup-primary-action" onClick={primaryAction} disabled={actionDisabled} className="w-full px-5 py-3.5 text-sm">
              {mode === 'quick' ? <Zap size={17} /> : mode === 'ranked' ? <Trophy size={17} /> : <Users size={17} />}
              {actionLabel}
            </PrimaryButton>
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
