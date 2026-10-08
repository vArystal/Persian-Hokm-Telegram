import { useEffect, useState } from 'react';
import { Link, useParams } from 'wouter';
import { ArrowLeft, Play } from 'lucide-react';
import { useGetMatchReplay } from '@workspace/api-client-react';
import { formatNumber } from '../lib/format';
import { useT } from '../i18n';
import { Skeleton } from '../components/Skeleton';
import { Shell } from '../components/Shell';
import { PageHeader, Panel, PrimaryButton, GhostButton, EmptyBlock } from '@/components/ui-system';
import { ErrorBanner } from '../components/ErrorBanner';

// UI-4 panel decision: Replay = surface variant. A replay is a read-only
// transcript; data-dense light surface panels match Shop/Rankings' choice
// for informational screens, and the page has no carpet hero to match.
export function Replay() {
  const t = useT();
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
      <PageHeader
        className="reveal mb-7 flex-col gap-4 sm:flex-row sm:items-end"
        eyebrow={<span className="flex items-center gap-2"><Play size={13} /> {t('replay.eyebrow')}</span>}
        title={replay?.code ? t('replay.table_code', { code: replay.code }) : t('replay.finished_title')}
        subtitle={replay ? t('replay.result_line', { team: t(replay.matchWinner === 'blue' ? 'common.blue' : 'common.red'), blue: formatNumber(replay.handsBlue), red: formatNumber(replay.handsRed) }) : undefined}
        action={
          <div className="flex items-center gap-2">
            <GhostButton testid="button-replay-step" onClick={() => { setPlaying(false); setCursor((value) => Math.min(trickCount, value + 1)); }} disabled={cursor >= trickCount} className="px-3 py-2 font-bold">{t('replay.step')}</GhostButton>
            <PrimaryButton testid="button-replay-play" onClick={() => setPlaying((value) => !value)}><Play size={13} /> {playing ? t('replay.stop') : t('replay.autoplay')}</PrimaryButton>
          </div>
        }
      />
      {/* CONS-008: skeleton mirrors the content shape — progress bar panel +
          log panel — not one floating block. */}
      {replayQuery.isLoading && (
        <>
          <Skeleton className="mb-5 h-20 rounded-2xl" />
          <Skeleton className="h-96 rounded-2xl" />
        </>
      )}
      {/* BUG-UI-006: a failed replay fetch used to dead-end as "not found".
          refetch() re-runs the query (React Query retries exhausted → manual
          retry is the only way forward). */}
      {replayQuery.isError && <ErrorBanner message={t('error.load')} onRetry={() => replayQuery.refetch()} />}
      {!replayQuery.isLoading && !replayQuery.isError && !replay && <EmptyBlock className="text-xs text-[hsl(var(--muted-foreground))]">{t('replay.not_found')}</EmptyBlock>}
      {replay && (
        <>
          <Panel variant="surface" padding="p-4" className="mb-5">
            <div className="mb-2 flex items-center justify-between text-[10px] font-bold text-[hsl(var(--muted-foreground))]"><span>{t('replay.card_of', { current: formatNumber(cursor), total: formatNumber(trickCount) })}</span><span>{current.length > 0 ? t('replay.trick_line', { hand: formatNumber(current[current.length - 1].handNumber), trick: formatNumber(current[current.length - 1].trickNumber) }) : t('replay.ready')}</span></div>
            <div className="h-2 overflow-hidden rounded-full bg-[hsl(var(--muted))]"><div className="h-full rounded-full bg-[hsl(var(--primary))] transition-all" style={{ width: `${trickCount ? (cursor / trickCount) * 100 : 0}%` }} /></div>
          </Panel>
          <Panel variant="surface" padding="p-3" className="max-h-96 space-y-1.5 overflow-y-auto" testid="panel-replay-log">
            <div dir="rtl">
              {current.slice(-13).map((play, index) => (
                <div key={`${cursor}-${index}`} className="flex items-center justify-between rounded-xl bg-[hsl(var(--muted))] px-3 py-2 text-[11px] font-bold">
                  <span>{play.playerName}</span>
                  <span className="flex items-center gap-2"><span className="replay-card">{t(`suit.${play.suit}`)} {play.rank}</span><span className="text-[hsl(var(--muted-foreground))]">{t('replay.hand_label', { hand: formatNumber(play.handNumber) })}</span></span>
                </div>
              ))}
              {current.length === 0 && <div className="p-4 text-center text-[11px] text-[hsl(var(--muted-foreground))]">{t('replay.autoplay_hint')}</div>}
            </div>
          </Panel>
        </>
      )}
      <div className="mt-5"><Link href="/profile" className="inline-flex items-center gap-1 text-xs font-bold text-[hsl(var(--accent))]">{t('replay.back_profile')} <ArrowLeft size={14} /></Link></div>
    </Shell>
  );
}

// ---- Phase 11: permanent five-tab bottom navigation ----
// ---- Phase 11: PLAY — the center tab, three game modes (spec 11.5-11.18) ----
// Rebuilt welcome-grade (2026-09-19): full-bleed carpet hero, token-free dark cards.
