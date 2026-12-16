import { useEffect, useState } from 'react';
import { apiBaseUrl } from '@/constants';
import { telegramSecurityHeaders } from '@/lib/security-headers';
import { useT } from '@/i18n';
import { TestLock } from './TestLock';
import { ROADMAP_ITEMS } from './roadmap-items';

const statusLabel: Record<string, string> = { '✅': 'roadmap.implemented', '🟡': 'roadmap.partial', '❌': 'roadmap.planned' };

type Progress = { realPlayers: number; target: number; gamesPlayed: number; gamesTarget: number };

function Bar({ label, value, target, testid }: { label: string; value: number; target: number; testid: string }) {
  const pct = Math.min(100, (value / Math.max(target, 1)) * 100);
  return (
    <div className="mt-3" data-testid={testid} data-value={value} data-target={target}>
      <div className="mb-1 flex items-center justify-between gap-3 text-[11px] font-bold">
        <span className="opacity-70">{label}</span>
        <span>{value} / {target}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-black/20">
        <div className="h-full rounded-full bg-[hsl(42_88%_62%)] transition-all" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function RoadmapProgress() {
  const t = useT();
  const [progress, setProgress] = useState<Progress | null>(null);
  // Controlled disclosure: the previous <details> element could be opened but
  // not closed again (owner report 2026-12-16), so the panel is now driven by
  // explicit state and the list is unmounted while closed.
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const token = localStorage.getItem('hokm_session_token');
    if (!token) return;
    fetch(`${apiBaseUrl}/api/roadmap/progress`, { headers: { authorization: `Bearer ${token}`, ...telegramSecurityHeaders() } })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!data) return;
        setProgress({
          realPlayers: Number(data.realPlayers ?? 0),
          target: Number(data.target ?? 10),
          gamesPlayed: Number(data.gamesPlayed ?? 0),
          gamesTarget: Number(data.gamesTarget ?? 5),
        });
      })
      .catch(() => undefined);
  }, []);
  return (
    <section data-testid="roadmap-section" className="mt-4 rounded-2xl border border-[hsl(42_82%_58%/.25)] bg-black/10 p-4">
      <div className="flex items-center justify-between gap-3 text-xs font-bold">
        <h2>{t('roadmap.title')}</h2>
        <span>{progress === null ? '…' : t('roadmap.progress')}</span>
      </div>
      <Bar testid="roadmap-real-players" label={t('roadmap.players')} value={progress?.realPlayers ?? 0} target={progress?.target ?? 10} />
      <Bar testid="roadmap-games-played" label={t('roadmap.games')} value={progress?.gamesPlayed ?? 0} target={progress?.gamesTarget ?? 5} />
      <button
        type="button"
        data-testid="button-roadmap-toggle"
        aria-expanded={open}
        aria-controls="roadmap-feature-list"
        onClick={() => setOpen((current) => !current)}
        className="mt-4 w-full rounded-xl border border-[hsl(42_82%_58%/.35)] bg-black/20 px-3 py-2 text-xs font-bold transition-colors hover:bg-black/30"
      >
        {open ? t('roadmap.hide') : t('roadmap.show')} <span className="text-[10px] opacity-60">200 features</span>
      </button>
      {open && (
        <div id="roadmap-feature-list" className="mt-3 max-h-[28rem] space-y-2 overflow-y-auto pr-1">
          {ROADMAP_ITEMS.map((item) => {
            const planned = item.status === '❌';
            const row = (
              <div data-test={planned ? 'true' : undefined} className="rounded-xl border border-white/10 bg-black/10 p-3 text-xs">
                <div className="flex items-start gap-2">
                  <span className="shrink-0 font-mono text-[hsl(42_88%_62%)]">{item.number}</span>
                  <span className="font-bold">{item.feature}</span>
                  <span className="mr-auto shrink-0" title={t(statusLabel[item.status] ?? 'roadmap.planned')}>{item.status}</span>
                </div>
                {item.notes && <div className="mt-1 text-[10px] opacity-60">{item.notes}</div>}
              </div>
            );
            return planned ? <TestLock key={item.number} locked>{row}</TestLock> : <div key={item.number}>{row}</div>;
          })}
        </div>
      )}
    </section>
  );
}
