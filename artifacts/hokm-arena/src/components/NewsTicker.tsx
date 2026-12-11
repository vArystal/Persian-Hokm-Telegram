import { useEffect, useState } from 'react';
import { apiBaseUrl } from '@/constants';
import { telegramSecurityHeaders } from '@/lib/security-headers';

export function NewsTicker() {
  const [items, setItems] = useState<string[]>([]);
  useEffect(() => { const token = localStorage.getItem('hokm_session_token'); if (!token) return; fetch(`${apiBaseUrl}/api/news`, { headers: { authorization: `Bearer ${token}`, ...telegramSecurityHeaders() } }).then(r => r.ok ? r.json() : null).then(d => setItems((d?.items ?? []).map((x: { text: string }) => x.text))).catch(() => undefined); }, []);
  if (!items.length) return null;
  const content = items.join('  ✦  ');
  return <div data-testid="news-ticker" className="overflow-hidden rounded-xl border border-[hsl(42_82%_58%/.25)] bg-black/15 py-2 text-xs text-[hsl(42_88%_70%)]"><div className="news-ticker-track whitespace-nowrap">{content}  ✦  {content}</div></div>;
}
