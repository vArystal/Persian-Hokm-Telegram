import { useEffect, useState } from 'react';
import { apiBaseUrl } from '@/constants';
import { telegramSecurityHeaders } from '@/lib/security-headers';
import { useT } from '@/i18n';
import { TestLock } from './TestLock';
import { ROADMAP_ITEMS } from './roadmap-items';

const statusLabel: Record<string, string> = { '✅': 'roadmap.implemented', '🟡': 'roadmap.partial', '❌': 'roadmap.planned' };

export function RoadmapProgress() {
  const t = useT();
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    const token = localStorage.getItem('hokm_session_token');
    if (!token) return;
    fetch(`${apiBaseUrl}/api/roadmap/progress`, { headers: { authorization: `Bearer ${token}`, ...telegramSecurityHeaders() } })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => setCount(typeof data?.realPlayers === 'number' ? data.realPlayers : null))
      .catch(() => undefined);
  }, []);
  return <section data-testid="roadmap-section" className="mt-4 rounded-2xl border border-[hsl(42_82%_58%/.25)] bg-black/10 p-4">
    <div className="mb-2 flex items-center justify-between gap-3 text-xs font-bold"><h2>{t('roadmap.title')}</h2><span>{count === null ? '…' : `${count} / 10 ${t('roadmap.players')}`}</span></div>
    <div className="h-2 overflow-hidden rounded-full bg-black/20"><div className="h-full rounded-full bg-[hsl(42_88%_62%)] transition-all" style={{ width: `${Math.min(100, ((count ?? 0) / 10) * 100)}%` }} /></div>
    <details className="mt-4 rounded-xl border border-white/10 bg-black/10 p-3">
      <summary className="cursor-pointer list-none text-xs font-bold">{t('roadmap.title')} <span className="mr-2 text-[10px] opacity-60">200 features</span></summary>
      <div className="mt-3 max-h-[28rem] space-y-2 overflow-y-auto pr-1">
      {ROADMAP_ITEMS.map((item) => {
        const planned = item.status === '❌';
        const row = <div data-test={planned ? 'true' : undefined} className="rounded-xl border border-white/10 bg-black/10 p-3 text-xs"><div className="flex items-start gap-2"><span className="shrink-0 font-mono text-[hsl(42_88%_62%)]">{item.number}</span><span className="font-bold">{item.feature}</span><span className="mr-auto shrink-0" title={t(statusLabel[item.status] ?? 'roadmap.planned')}>{item.status}</span></div>{item.notes && <div className="mt-1 text-[10px] opacity-60">{item.notes}</div>}</div>;
        return planned ? <TestLock key={item.number} locked>{row}</TestLock> : <div key={item.number}>{row}</div>;
      })}
      </div>
    </details>
  </section>;
}
