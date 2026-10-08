import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'wouter';
import { ChevronDown, ChevronUp, UserPlus, Trophy, Users, X } from 'lucide-react';
import { useListMyFriends, useAddFriend, useRemoveFriend, getListMyNotificationsQueryKey } from '@workspace/api-client-react';
import { useT } from '@/i18n';
import { Skeleton } from '../components/Skeleton';
import { Feedback } from '../components/Feedback';
import { Avatar } from '../components/Avatar';
import { Shell } from '../components/Shell';
import { errorText, formatNumber } from '../lib/format';
import { PartnerCard } from '../components/PartnerCard';
import { ReferralCard } from '../components/ReferralCard';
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
      <div className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.07]" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[hsl(42_88%_62%/.65)] to-transparent" />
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
  const [showMore, setShowMore] = useState(false);
  const friendsQuery = useListMyFriends();
  const friends = friendsQuery.data ?? [];
  const onlineCount = friends.filter((friend) => friend.online).length;
  const onFeedback = (kind: 'success' | 'error', message: string) => setFeedback({ kind, message });
  return (
    <Shell onFeedback={onFeedback}>
      <div data-testid="social-page" className="carpet-night carpet-vignette relative -mx-5 -mt-7 -mb-24 px-5 pb-24 pt-7 text-[hsl(42_45%_93%)] sm:-mx-8 lg:-mx-10 sm:px-8 lg:px-10">
        <Panel testid="social-hero" variant="dark" crest khatam padding="p-6" className="reveal relative mb-8">
          <div className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.07]" />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[hsl(42_88%_62%/.65)] to-transparent" />
          <div className="float-soft pointer-events-none absolute -left-8 -top-10 text-[hsl(42_82%_58%/.1)]"><Users size={150} strokeWidth={1} /></div>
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
        </Panel>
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
        {/* UI-4: kept bespoke — the rounded-full gold fold toggle is the owner-approved
            identity pattern (74579a3); PrimaryButton is rounded-xl and reserved for primary CTAs. */}
        <button data-testid="button-social-more" onClick={() => setShowMore(!showMore)} className="reveal-3 mx-auto mt-7 flex items-center gap-2 rounded-full bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] px-7 py-2.5 text-xs font-extrabold text-[hsl(350_55%_12%)] shadow-[0_10px_24px_-10px_hsl(42_80%_50%/.8)] transition-transform hover:-translate-y-0.5 active:scale-95">
          {showMore ? <ChevronUp size={14} /> : <ChevronDown size={14} />} {showMore ? t('social.less') : t('social.more')}
        </button>
      </div>
    </Shell>
  );
}
