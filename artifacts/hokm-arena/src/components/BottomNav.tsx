import { Link, useLocation } from 'wouter';
import { Gift, Home as HomeIcon, Medal, Swords, Trophy, Users } from 'lucide-react';
import { useT } from '@/i18n';

export const TABS = [
  { href: '/', label: 'nav.tab_home', icon: 'home' },
  { href: '/social', label: 'nav.tab_social', icon: 'social' },
  { href: '/play', label: 'nav.tab_play', icon: 'play' },
  { href: '/pass', label: 'nav.tab_rewards', icon: 'rewards' },
  { href: '/rankings', label: 'nav.tab_ranking', icon: 'ranking' },
  { href: '/profile', label: 'nav.tab_profile', icon: 'profile' },
];

export function BottomNav() {
  const t = useT();
  const [location] = useLocation();
  return (
    <nav dir="rtl" data-testid="bottom-nav" className="fixed inset-x-0 bottom-0 z-40 border-t border-[hsl(var(--border))] bg-[hsl(var(--card)/.92)] backdrop-blur-md" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <div className="mx-auto flex max-w-xl items-end justify-between px-3 pt-1.5">
        {TABS.map((tab, index) => {
          const active = location === tab.href || (tab.href === '/' && (location.startsWith('/table') || location.startsWith('/replay')));
          const center = index === 2;
          const icon = tab.icon === 'home' ? <HomeIcon size={21} /> : tab.icon === 'social' ? <Users size={21} /> : tab.icon === 'play' ? <Swords size={25} /> : tab.icon === 'rewards' ? <Gift size={21} /> : tab.icon === 'ranking' ? <Trophy size={21} /> : <Medal size={21} />;
          if (center) {
            return (
              <Link key={tab.href} href={tab.href} data-testid="tab-play" className={`-mt-6 flex flex-col items-center gap-1 ${active ? '' : 'opacity-90'}`} aria-label={t(tab.label)}>
                <span className={`orb-halo flex h-16 w-16 items-center justify-center rounded-full border-2 border-[hsl(var(--card))] bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] text-[hsl(350_55%_12%)] shadow-[0_14px_34px_-8px_hsl(42_80%_50%/.75),inset_0_1px_0_hsl(45_90%_75%/.8)] transition-transform active:scale-95 ${active ? 'ring-4 ring-[hsl(42_82%_58%/.25)]' : ''}`}>{icon}</span>
                <span className="text-[9px] font-extrabold text-[hsl(var(--primary))]">{t(tab.label)}</span>
              </Link>
            );
          }
          return (
            <Link key={tab.href} href={tab.href} data-testid={`tab-${tab.href.slice(1) || 'home'}`} className="flex flex-1 flex-col items-center gap-1 py-1.5 transition-transform active:scale-95" aria-label={t(tab.label)}>
              <span className={active ? 'text-[hsl(var(--primary))] drop-shadow-[0_0_9px_hsl(42_82%_58%/.6)]' : 'text-[hsl(var(--muted-foreground))]'}>{icon}</span>
              <span className={`text-[9px] font-bold ${active ? 'text-[hsl(var(--primary))]' : 'text-[hsl(var(--muted-foreground)/.8)]'}`}>{t(tab.label)}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
