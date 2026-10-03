import { useEffect, useState } from 'react';
import { Link, useParams } from 'wouter';
import { ArrowLeft, Play } from 'lucide-react';
import { useGetMatchReplay } from '@workspace/api-client-react';
import { formatNumber } from '../lib/format';
import { Skeleton } from '../components/Skeleton';
import { Shell } from '../components/Shell';

export function Replay() {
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
// ---- Phase 11: PLAY — the center tab, three game modes (spec 11.5-11.18) ----
// Rebuilt welcome-grade (2026-09-19): full-bleed carpet hero, token-free dark cards.
