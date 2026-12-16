import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'wouter';
import { Copy, Gift, UserPlus, Trophy, Users, X } from 'lucide-react';
import { useListMyFriends, useAddFriend, useRemoveFriend, useGetMyProfile, getListMyNotificationsQueryKey } from '@workspace/api-client-react';
import { useT } from '@/i18n';
import { Skeleton } from '../components/Skeleton';
import { Feedback } from '../components/Feedback';
import { Avatar } from '../components/Avatar';
import { Shell } from '../components/Shell';
import { errorText, formatNumber } from '../lib/format';
import { PartnerCard } from '../components/PartnerCard';
import { PageHeader, Panel, PrimaryButton, EmptyBlock } from '@/components/ui-system';
import { ErrorBanner } from '../components/ErrorBanner';

/*
 * UI-4 panel decision: Social = dark variant. The tab is a full-bleed
 * carpet-night hub (the carpet-vignette wrapper is the page identity, kept
 * bespoke like Home's hero); every panel inside is carpet dark.
 */


/** Friends list + add/remove — moved from Profile into the rofagha hub. */
function FriendsPanel({ onFeedback }: { onFeedback: (kind: 'success' | 'error', message: string) => void }) {
  const t = useT();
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
          onFeedback('success', t('social.friend_added', { name: friend.displayName }));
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
    <Panel testid="panel-friends" variant="dark" crest khatam className="reveal">
      <div className="float-soft pointer-events-none absolute -left-6 -top-6 text-[hsl(42_82%_58%/.1)]"><Users size={110} strokeWidth={1} /></div>
      <div className="relative">
        <PageHeader
          size="section"
          dark
          className="mb-4"
          eyebrow={t('social.friends_eyebrow')}
          title={t('social.friends_title')}
          action={<div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[hsl(42_82%_58%/.15)] text-[hsl(42_88%_62%)]"><UserPlus size={21} /></div>}
        />
        <div className="mb-3 flex gap-2">
          <input data-testid="input-add-friend" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && doAddFriend()} placeholder={t('social.add_placeholder')} className="h-11 flex-1 rounded-xl border border-[hsl(42_45%_93%/.15)] bg-[hsl(351_60%_8%/.6)] px-3 text-sm text-[hsl(42_45%_93%)] outline-none focus:ring-2 focus:ring-[hsl(42_88%_62%)]" />
          <PrimaryButton testid="button-add-friend" onClick={doAddFriend} disabled={addFriend.isPending || !query.trim()} className="flex-none"><UserPlus size={15} /> {t('social.add_button')}</PrimaryButton>
        </div>
        <div className="space-y-2">
          {friendsQuery.isLoading && [1, 2, 3].map((n) => <Skeleton key={n} className="h-14 rounded-2xl" />)}
          {friendsQuery.isError && <ErrorBanner dark message={t('error.load')} onRetry={() => friendsQuery.refetch()} />}
          {!friendsQuery.isLoading && !friendsQuery.isError && friends.length === 0 && <EmptyBlock dark className="p-6 text-xs text-[hsl(42_45%_93%/.55)]">{t('social.friends_empty')}</EmptyBlock>}
          {friends.map((friend) => (
            <div key={friend.playerId} data-testid={`friend-${friend.playerId}`} className="flex items-center gap-3 rounded-2xl border border-[hsl(42_45%_93%/.12)] bg-[hsl(351_60%_8%/.55)] p-3.5">
              <Avatar name={friend.displayName} size="sm" online={friend.online} />
              <div className="flex-1"><div className="text-xs font-extrabold">{friend.displayName}</div><div className="mt-0.5 text-[10px] text-[hsl(42_45%_93%/.55)]">{t('social.friend_line', { level: friend.levelTitle, rating: formatNumber(friend.rating), wins: formatNumber(friend.wins) })}</div></div>
              <span className={`text-[9px] font-extrabold ${friend.online ? 'text-emerald-300' : 'text-[hsl(42_45%_93%/.45)]'}`}>{friend.online ? t('common.online') : t('social.offline')}</span>
              <button onClick={() => doRemoveFriend(friend.playerId)} aria-label={t('social.remove_aria', { name: friend.displayName })} className="rounded-lg p-1.5 text-[hsl(42_45%_93%/.5)] hover:bg-[hsl(42_45%_93%/.08)]"><X size={13} /></button>
            </div>
          ))}
        </div>
      </div>
    </Panel>
  );
}

export function Social() {
  const t = useT();
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | undefined>(undefined);
  const friendsQuery = useListMyFriends();
  const profileQuery = useGetMyProfile();
  const publicId = profileQuery.data?.publicId;
  const friends = friendsQuery.data ?? [];
  const onlineCount = friends.filter((friend) => friend.online).length;
  const onFeedback = (kind: 'success' | 'error', message: string) => setFeedback({ kind, message });
  // Owner request 2026-12-16: the numeric player id belongs on the friends hub
  // too, so a player can hand it to someone without leaving the tab.
  const copyPublicId = async () => {
    if (!publicId) return;
    try { await navigator.clipboard.writeText(publicId); onFeedback('success', t('player.id_copied')); }
    catch { onFeedback('error', t('player.id_copy_failed')); }
  };
  return (
    <Shell onFeedback={onFeedback}>
      <div data-testid="social-page" className="carpet-night carpet-vignette relative -mx-5 -mt-7 -mb-24 px-5 pb-24 pt-7 text-[hsl(42_45%_93%)] sm:-mx-8 lg:-mx-10 sm:px-8 lg:px-10">
        <Panel testid="social-hero" variant="dark" crest khatam padding="p-4" className="reveal relative mb-4">
          <div className="float-soft pointer-events-none absolute -left-6 -top-8 text-[hsl(42_82%_58%/.1)]"><Users size={110} strokeWidth={1} /></div>
          <PageHeader
            dark
            className="flex-wrap"
            eyebrow={t('social.kicker')}
            title={t('social.title')}
            titleClassName="text-[hsl(42_88%_62%)]"
            subtitle={t('social.subtitle')}
            action={<div className="flex gap-2.5">
              <div className="min-w-16 rounded-2xl border border-[hsl(42_45%_93%/.14)] bg-[hsl(42_45%_93%/.06)] px-4 py-2.5 text-center">
                <div className="text-lg font-extrabold text-[hsl(42_88%_62%)]">{friendsQuery.isLoading ? '…' : formatNumber(friends.length)}</div>
                <div className="text-[9px] font-bold text-[hsl(42_45%_93%/.55)]">{t('social.stat_friends')}</div>
              </div>
              <div className="min-w-16 rounded-2xl border border-[hsl(150_60%_50%/.3)] bg-[hsl(150_60%_50%/.1)] px-4 py-2.5 text-center">
                <div className="text-lg font-extrabold text-[hsl(150_60%_65%)]">{friendsQuery.isLoading ? '…' : formatNumber(onlineCount)}</div>
                <div className="text-[9px] font-bold text-[hsl(150_60%_65%)]">{t('social.stat_online')}</div>
              </div>
            </div>}
          />
          <div data-testid="row-social-player-id" className="relative mt-3 flex flex-wrap items-center gap-2 border-t border-[hsl(42_45%_93%/.12)] pt-3">
            <span className="text-[10px] font-extrabold tracking-[.12em] text-[hsl(42_88%_62%)]">{t('player.id_label')}</span>
            <span data-testid="text-social-player-id" dir="ltr" className="font-mono text-sm font-extrabold tracking-[.18em] text-[hsl(42_45%_93%)]">{profileQuery.isLoading ? '…' : (publicId ?? '—')}</span>
            <button data-testid="button-copy-social-id" onClick={copyPublicId} disabled={!publicId} className="inline-flex items-center gap-1 rounded-lg border border-[hsl(42_45%_93%/.2)] px-2 py-1 text-[10px] font-extrabold text-[hsl(42_45%_93%/.85)] hover:bg-[hsl(42_45%_93%/.08)] disabled:opacity-40"><Copy size={11} /> {t('player.id_copy')}</button>
            <span className="w-full text-[9px] leading-4 text-[hsl(42_45%_93%/.45)]">{t('social.id_hint')}</span>
          </div>
        </Panel>
        <FriendsPanel onFeedback={onFeedback} />
        {feedback && <Feedback {...feedback} onClose={() => setFeedback(undefined)} />}
        {/* Owner decision (2026-12-16): every invitation detail moved to the
            Rewards page, so Friends carries ONE button into that section. The
            "more" fold is gone with it — everything left here is compact. */}
        <Link href="/pass#invitations" data-testid="button-social-invitations" className="reveal-2 mt-4 flex items-center justify-center gap-2 rounded-full bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] px-6 py-3 text-xs font-extrabold text-[hsl(350_55%_12%)] shadow-[0_10px_24px_-10px_hsl(42_80%_50%/.8)] transition-transform hover:-translate-y-0.5 active:scale-95">
          <Gift size={15} /> {t('social.invitations_cta')}
        </Link>
        <div className="reveal-2 mt-4">
          <PartnerCard onFeedback={onFeedback} />
        </div>
        {/* Two sections, one horizontal row, compact (owner request). */}
        <div className="reveal-3 mt-4 grid grid-cols-2 gap-2.5">
          <Link href="/play" data-testid="link-social-private" className="panel-surface relative overflow-hidden rounded-2xl border border-[hsl(42_82%_58%/.3)] p-3 transition-transform hover:-translate-y-0.5">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-transparent via-[hsl(42_88%_62%/.65)] to-transparent" />
            <div className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.07]" />
            <div className="relative flex items-center gap-2">
              <Users size={16} className="shrink-0 text-[hsl(42_88%_62%)]" />
              <div className="text-[11px] font-extrabold leading-5">{t('social.private_title')}</div>
            </div>
            <p className="relative mt-0.5 hidden text-[10px] leading-4 text-[hsl(42_45%_93%/.62)] sm:block">{t('social.private_desc')}</p>
          </Link>
          <Link href="/rankings" data-testid="link-social-ladder" className="panel-surface relative overflow-hidden rounded-2xl border border-[hsl(42_82%_58%/.3)] p-3 transition-transform hover:-translate-y-0.5">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-transparent via-[hsl(42_88%_62%/.65)] to-transparent" />
            <div className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.07]" />
            <div className="relative flex items-center gap-2">
              <Trophy size={16} className="shrink-0 text-[hsl(42_88%_62%)]" />
              <div className="text-[11px] font-extrabold leading-5">{t('social.rankings_title')}</div>
            </div>
            <p className="relative mt-0.5 hidden text-[10px] leading-4 text-[hsl(42_45%_93%/.62)] sm:block">{t('social.rankings_desc')}</p>
          </Link>
        </div>
      </div>
    </Shell>
  );
}
