import { useEffect, useRef, useState } from 'react';
import { Medal } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { getListMyAchievementsQueryOptions } from '@workspace/api-client-react';
import type { NotificationEntry } from '@workspace/api-client-react';
import { Panel } from './ui-system';
import { sfx } from '../sfx';
import { formatNumber } from '../lib/format';
import { useT } from '../i18n';

/**
 * OPT-7 (UX-004) — achievement-unlock moment.
 *
 * Watches the EXISTING notifications query (no new endpoint, no extra
 * polling: the host is a pure consumer of the same query Shell already
 * mounts). When a type='achievement' notification that has not been
 * shown yet appears, it queues a gold medal toast with a synthesized cue,
 * auto-dismissed after 4s or on tap.
 *
 * Once-per-achievement tracking (localStorage 'hokm.ach.seen'): the
 * notification payload itself does NOT carry the achievement id
 * (NotificationSnapshot = id/playerId/type/title/body/createdAt/readAt —
 * adding a field would change the notification API, which OPT-7 forbids).
 * The id is instead recovered from the existing achievements catalog: the
 * server writes the notification title as `دستاورد باز شد: ${def.title}`
 * (progression.ts notify call) and the catalog carries title→id. The
 * catalog is fetched on demand through the SAME react-query key Profile
 * uses, so a warm cache costs zero extra requests. If the catalog fetch
 * fails or the title does not resolve, the toast falls back to tracking
 * the NOTIFICATION id (still refresh-safe; the only theoretical gap is a
 * duplicate toast if the same achievement were ever re-notified, which
 * the server's unlock guard prevents anyway).
 *
 * The cue is played once per toast, gated by the SFX mute preference
 * (sfx.play) and by prefers-reduced-motion (no cue under reduced motion;
 * the entrance animation is killed by the global reduced-motion rule).
 */

const SEEN_KEY = 'hokm.ach.seen';
const SEEN_CAP = 400;
const PREFIX = 'دستاورد باز شد:';
const AUTO_DISMISS_MS = 4000;

type QueuedToast = { key: string; title: string; rewardCoins: number | null };

function loadSeen(): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as unknown;
    return new Set(Array.isArray(raw) ? raw.filter((v) => typeof v === 'string') : []);
  } catch {
    return new Set();
  }
}

function saveSeen(seen: Set<string>) {
  try {
    // Cap so the key cannot grow unboundedly across years of play.
    const list = [...seen].slice(-SEEN_CAP);
    localStorage.setItem(SEEN_KEY, JSON.stringify(list));
  } catch { /* storage unavailable — session-only tracking */ }
}

function reducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function AchievementToastHost({ notifications }: { notifications: NotificationEntry[] }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [queue, setQueue] = useState<QueuedToast[]>([]);
  const processing = useRef(false);

  // Process every notifications-query update: resolve achievement ids and
  // enqueue toasts for achievements that have never been shown before.
  useEffect(() => {
    if (processing.current) return;
    processing.current = true;
    (async () => {
      const seen = loadSeen();
      const candidates = (notifications ?? []).filter((n) => n.type === 'achievement');
      const fresh = candidates.filter((n) => !seen.has(`notif:${n.id}`));
      if (fresh.length === 0) return;

      let byTitle: Map<string, string> | null = null;
      try {
        const catalog = await queryClient.fetchQuery(getListMyAchievementsQueryOptions());
        byTitle = new Map(catalog.map((a) => [a.title, a.id]));
      } catch {
        byTitle = null; // catalog unavailable — notif-id fallback below
      }

      const toasts: QueuedToast[] = [];
      for (const n of fresh) {
        const defTitle = n.title.startsWith(PREFIX) ? n.title.slice(PREFIX.length).trim() : n.title;
        const achId = byTitle?.get(defTitle);
        const key = achId ?? `notif:${n.id}`;
        // Mark seen BEFORE enqueueing so a refresh (or a crash mid-toast)
        // can never re-fire the same achievement.
        seen.add(key);
        seen.add(`notif:${n.id}`);
        if (toasts.some((toast) => toast.key === key)) continue;
        // Server body format: `${description} · +${rewardCoins} سکه` — the
        // reward is the +N in the last '·'-separated segment.
        const rewardMatch = n.body.split('·').pop()?.match(/\+(\d+)/);
        toasts.push({ key, title: defTitle, rewardCoins: rewardMatch ? Number(rewardMatch[1]) : null });
      }
      saveSeen(seen);
      if (toasts.length > 0) setQueue((q) => [...q, ...toasts]);
    })().catch(() => { /* never break the shell */ }).finally(() => {
      processing.current = false;
    });
  }, [notifications, queryClient]);

  const current = queue[0] ?? null;

  // Cue: once per toast appearance, never under reduced motion. sfx.play
  // itself honors the stored mute preference.
  useEffect(() => {
    if (current && !reducedMotion()) sfx.play('achievement');
  }, [current?.key]);

  // Auto-dismiss after 4s.
  useEffect(() => {
    if (!current) return;
    const timer = setTimeout(() => setQueue((q) => q.slice(1)), AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [current?.key]);

  if (!current) return null;
  return (
    <div className="fixed inset-x-0 top-24 z-40 flex justify-center px-4">
      <Panel
        variant="dark"
        className="toast-drop pointer-events-auto flex w-full max-w-sm items-center gap-3.5 border border-[hsl(var(--primary)/.5)] bg-gradient-to-l from-[hsl(var(--primary)/.22)] via-[hsl(var(--card))] to-[hsl(var(--primary)/.22)] shadow-2xl"
        padding="p-0"
        testid="achievement-toast"
      >
        <button
          type="button"
          data-testid="button-achievement-toast"
          onClick={() => setQueue((q) => q.slice(1))}
          className="flex w-full items-center gap-3.5 p-4 text-right"
          aria-label={t('toast.achievement_eyebrow')}
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-200 via-yellow-400 to-amber-600 text-amber-900 shadow-[0_0_18px_hsl(var(--primary)/.45)]">
            <Medal size={22} />
          </span>
          <span className="flex-1">
            <span className="block text-[10px] font-extrabold tracking-[.15em] text-[hsl(var(--primary))]">{t('toast.achievement_eyebrow')}</span>
            <span className="mt-0.5 block text-sm font-extrabold text-[hsl(var(--card-foreground))]">{current.title}</span>
            {current.rewardCoins !== null && (
              <span className="mt-0.5 block text-[11px] font-bold text-[hsl(var(--primary))]">
                {t('toast.achievement_reward', { n: formatNumber(current.rewardCoins) })}
              </span>
            )}
          </span>
        </button>
      </Panel>
    </div>
  );
}
