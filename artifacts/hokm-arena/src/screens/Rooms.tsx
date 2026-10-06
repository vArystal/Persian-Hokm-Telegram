import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { Share2, Crown, Play, Plus, Search, Lock, Globe, KeyRound, UserMinus, Spade, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetRoomQueryKey,
  getListRoomsQueryKey,
  useCreateRoom,
  useJoinRoom,
  useListRooms,
  useLeaveRoom,
  useSetRoomReady,
  useStartRoom,
  useVoteRoomBotFill,
  useJoinRoomByCode,
  useJoinRoomByToken,
  useGetRoomInvite,
  useCloseRoom,
  useTransferRoomHost,
  useKickRoomMember,
} from '@workspace/api-client-react';
import { useAuth } from '@/auth';
import { useT } from '@/i18n';
import { errorText, formatNumber } from '../lib/format';
import { ErrorBanner } from '../components/ErrorBanner';
import { Skeleton } from '../components/Skeleton';
import { Feedback } from '../components/Feedback';
import { Shell } from '../components/Shell';
import { EmptyState } from '../components/EmptyState';
import { QuickMatch } from './Home';

export function RoomRow({ room, onFeedback, dark = false }: { room: any; onFeedback: (kind: 'success' | 'error', message: string) => void; dark?: boolean }) {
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

export function PrivateRoomInviteModal({ roomId, roomName, onClose, onFeedback }: { roomId: string; roomName: string; onClose: () => void; onFeedback: (kind: 'success' | 'error', message: string) => void }) {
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

export function DeepLinkHandler() {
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

export function Rooms() {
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
    if (!name.trim()) { setFeedback({ kind: 'error', message: t('rooms.name_required') }); return; }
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
            setFeedback({ kind: 'success', message: t('rooms.created', { name: room.name }) });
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
          <h1 className="font-display text-4xl">{t('rooms.title')}</h1>
          <p className="mt-2 text-sm text-[hsl(var(--muted-foreground))]">{t('rooms.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button data-testid="button-join-by-code-open" onClick={() => setJoinCodeOpen(true)} className="flex items-center justify-center gap-2 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-4 py-3 text-sm font-extrabold text-[hsl(var(--foreground))]"><KeyRound size={16} />{t('rooms.join_by_code')}</button>
          <button data-testid="button-open-create-room" onClick={() => setOpenCreate(true)} className="flex items-center justify-center gap-2 rounded-xl bg-[hsl(var(--primary))] px-4 py-3 text-sm font-extrabold text-[hsl(var(--primary-foreground))]"><Plus size={18} /> {t('rooms.create_new')}</button>
        </div>
      </div>
      <div className="mb-6"><QuickMatch onFeedback={(kind, message) => setFeedback({ kind, message })} /></div>
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 sm:max-w-xs">
          <Search size={16} className="absolute right-3 top-3 text-[hsl(var(--muted-foreground))]" />
          <input data-testid="input-search-rooms" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('rooms.search_placeholder')} className="h-11 w-full rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] pr-9 pl-3 text-sm outline-none ring-[hsl(var(--primary))] focus:ring-2" />
        </div>
        <button data-testid="button-filter-classic" onClick={() => setFilter(filter === 'classic' ? 'all' : 'classic')} className={'rounded-xl px-4 py-2.5 text-xs font-bold transition-colors ' + (filter === 'classic' ? 'border border-[hsl(var(--primary)/.45)] bg-[hsl(var(--primary)/.1)] text-[hsl(var(--primary))]' : 'border border-[hsl(var(--border))] bg-[hsl(var(--card))] text-[hsl(var(--muted-foreground))]')}>{t('room.mode_classic')}</button>
        <button data-testid="button-filter-all" onClick={() => setFilter('all')} className={'rounded-xl px-4 py-2.5 text-xs font-bold transition-colors ' + (filter === 'all' ? 'border border-[hsl(var(--primary)/.45)] bg-[hsl(var(--primary)/.1)] text-[hsl(var(--primary))]' : 'border border-[hsl(var(--border))] bg-[hsl(var(--card))] text-[hsl(var(--muted-foreground))]')}>{t('rooms.filter_all')}</button>
      </div>
      {roomsQuery.isError ? <ErrorBanner message={t('rooms.load_error')} onRetry={() => roomsQuery.refetch()} /> : <>
        {roomsQuery.isLoading ? <div className="grid gap-3 lg:grid-cols-2">{[1, 2, 3, 4].map((n) => <Skeleton key={n} className="h-[105px]" />)}</div> : <>
          {myRooms.length > 0 && roomSection(myRooms.filter((room: any) => !(room as any).closedAt), t('rooms.my_rooms'), 'section-my-rooms')}
          {roomSection(openRooms, t('rooms.open_rooms'), 'section-open-rooms')}
          {!roomsQuery.isLoading && allRooms.length === 0 && <div className="mt-3"><EmptyState icon={Spade} title={t('rooms.empty_title')} detail={t('rooms.empty_detail')} href="/rooms" action={t('rooms.create_room')} /></div>}
        </>}
      </>}
      {joinCodeOpen && <JoinByCodeModal onClose={() => setJoinCodeOpen(false)} onFeedback={(kind, message) => setFeedback({ kind, message })} />}
      {inviteRoom && <PrivateRoomInviteModal roomId={inviteRoom.id} roomName={inviteRoom.name} onClose={() => setInviteRoom(null)} onFeedback={(kind, message) => setFeedback({ kind, message })} />}
      {openCreate && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[hsl(var(--sidebar)/.55)] p-5 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-6 shadow-2xl">
            <div className="mb-6 flex items-start justify-between">
              <div>
                <div className="mb-1 text-[10px] font-bold tracking-[.18em] text-[hsl(var(--accent))]">{t('rooms.new_table_eyebrow')}</div>
                <h2 className="font-display text-2xl">{t('rooms.new_table_title')}</h2>
              </div>
              <button data-testid="button-close-create-room" onClick={() => setOpenCreate(false)}><X size={19} /></button>
            </div>
            <label className="mb-4 block text-xs font-bold">{t('rooms.name_label')}<input data-testid="input-room-name" value={name} onChange={(event) => setName(event.target.value)} placeholder={t('rooms.name_placeholder')} className="mt-2 h-11 w-full rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-3 text-sm outline-none focus:ring-2 focus:ring-[hsl(var(--primary))]" /></label>
            <div className="mb-4 grid grid-cols-2 gap-3">
              <label className="text-xs font-bold">{t('rooms.mode_label')}<select data-testid="select-room-mode" value={mode} onChange={(event) => setMode(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-3 text-sm"><option value="classic">{t('room.mode_classic')}</option><option value="quick">{t('rooms.mode_quick')}</option><option value="shelem">{t('room.mode_shelem')}</option></select></label>
              <label className="text-xs font-bold">{t('rooms.stake_label')}<select data-testid="select-room-stake" value={stake} onChange={(event) => setStake(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-3 text-sm"><option value="0">{t('rooms.stake_free')}</option><option value="50">{t('rooms.stake_50')}</option><option value="100">{t('rooms.stake_100')}</option></select></label>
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
            <button data-testid="button-submit-create-room" disabled={create.isPending} onClick={createRoom} className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[hsl(var(--primary))] text-sm font-extrabold text-[hsl(var(--primary-foreground))]">{create.isPending ? t('rooms.creating') : <><Plus size={17} /> {t('rooms.create_room')}</>}</button>
          </div>
        </div>
      )}
      {feedback && <Feedback {...feedback} onClose={() => setFeedback(undefined)} />}
    </Shell>
  );
}
