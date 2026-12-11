import { useContext, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { Bell, CircleHelp, ShoppingBag } from 'lucide-react';
import { useGetMyProfile, useListMyNotifications, useMarkAllNotificationsRead } from '@workspace/api-client-react';
import { formatNumber } from '../lib/format';
import { Avatar } from './Avatar';
import { BottomNav } from './BottomNav';
import { TestLock } from './TestLock';
import { Feedback } from './Feedback';
import { AchievementToastHost } from './AchievementToast';
import { LocaleContext, useT } from '../i18n';

export function Shell({ children, onFeedback, contentLock = false }: { children: React.ReactNode; onFeedback?: (kind: 'success' | 'error', message: string) => void; contentLock?: boolean }) {
  const [location] = useLocation();
  const [notifOpen, setNotifOpen] = useState(false);
  const t = useT();
  const locale = useContext(LocaleContext);
  // UI-1 (BUG-UI-001): the weekday was hardcoded («چهارشنبه») and was wrong
  // six days out of seven. Rendered live from the Tehran calendar in fa-IR.
  const weekday = new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'fa-IR', { timeZone: 'Asia/Tehran', weekday: 'long' }).format(new Date());
  // UI-1 (BUG-UI-002): screens that omit onFeedback (Rankings/Replay) get a
  // built-in default toast, so the help button works on every screen without
  // any call-site change.
  const [localFeedback, setLocalFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const feedback = onFeedback ?? ((kind: 'success' | 'error', message: string) => setLocalFeedback({ kind, message }));
  const profileQuery = useGetMyProfile();
  const profile = profileQuery.data;
  const notifQuery = useListMyNotifications();
  const markRead = useMarkAllNotificationsRead();
  const notifications = notifQuery.data ?? [];
  const unread = notifications.filter((entry) => !entry.read).length;
  const toggleNotifications = () => {
    if (!notifOpen && unread > 0) markRead.mutate(undefined, { onSuccess: () => notifQuery.refetch() });
    setNotifOpen(!notifOpen);
  };
  return (
    <div dir="rtl" className="arena-shell grain text-[hsl(var(--foreground))]">
      <main className={`min-h-[100dvh] ${contentLock ? "overflow-hidden" : ""}`}>
        <header className="sticky top-0 z-10 flex h-[74px] items-center justify-between border-b border-[hsl(var(--border)/.65)] bg-[hsl(var(--background)/.88)] px-5 backdrop-blur-xl sm:px-8">
          <div data-testid="shell-weekday" className="hidden text-sm font-semibold text-[hsl(var(--muted-foreground))] sm:block">{t('shell.weekday', { weekday })}</div>
          <div className="mr-auto flex items-center gap-2 sm:mr-0"><Link href="/shop" data-testid="link-shop-top" className="flex items-center gap-1.5 rounded-xl border border-[hsl(var(--primary)/.35)] bg-[hsl(var(--primary)/.1)] px-3 py-1.5 text-xs font-extrabold text-[hsl(var(--primary))]"><ShoppingBag size={14} /><span className="hidden sm:inline">{t('shell.shop')}</span></Link><button data-testid="button-help" onClick={() => feedback('success', t('shell.help_toast'))} className="rounded-xl border border-[hsl(var(--border))] p-2 text-[hsl(var(--muted-foreground))]" aria-label={t('shell.help_aria')}><CircleHelp size={15} /></button>
            <div className="relative">
            <button data-testid="button-notifications" onClick={toggleNotifications} className="relative rounded-xl p-2.5 text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))]"><Bell size={19} />{unread > 0 && <span data-testid="badge-notification-count" className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[hsl(var(--primary))] px-1 text-[9px] font-extrabold text-[hsl(var(--primary-foreground))]">{formatNumber(unread)}</span>}</button>
            {notifOpen && <div data-testid="panel-notifications" className="absolute left-0 top-12 z-30 w-80 max-h-96 overflow-y-auto rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3 shadow-2xl">
              <div className="mb-2 flex items-center justify-between px-1 text-[10px] font-extrabold tracking-[.15em] text-[hsl(var(--muted-foreground))]"><span>{t('shell.notifications')}</span><span>{formatNumber(notifications.length)}</span></div>
              {notifications.length === 0 && <div className="px-1 py-6 text-center text-xs text-[hsl(var(--muted-foreground))]">{t('shell.notifications_empty')}</div>}
              <div className="space-y-1.5">{notifications.slice(0, 12).map((entry) => <div key={entry.id} className={`rounded-xl border p-2.5 ${entry.type === 'achievement' ? 'border-[hsl(var(--primary)/.35)] bg-[hsl(var(--primary)/.07)]' : entry.type === 'mission' ? 'border-[hsl(150_60%_50%/.3)] bg-[hsl(150_60%_50%/.1)]' : 'border-[hsl(var(--border))] bg-[hsl(var(--muted)/.4)]'}`}><div className="text-[11px] font-extrabold">{entry.title}</div>{entry.body && <div className="mt-0.5 text-[10px] text-[hsl(var(--muted-foreground))]">{entry.body}</div>}<div className="mt-1 text-[9px] text-[hsl(var(--muted-foreground)/.7)]">{new Date(entry.createdAt).toLocaleString('fa-IR')}</div></div>)}</div>
            </div>}
          </div>
            <div className="mx-1 hidden h-7 w-px bg-[hsl(var(--border))] sm:block" />
            <Link href="/profile" data-testid="link-header-profile" className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 hover:bg-[hsl(var(--muted))]"><div className="hidden text-left sm:block"><div className="text-xs font-bold">{profile?.displayName ?? t('shell.guest_name')}</div><div className="text-[10px] text-[hsl(var(--muted-foreground))]">{profile?.handle ?? '@arena_player'}</div></div><Avatar name={profile?.displayName ?? t('shell.guest_name')} size="sm" online /></Link>
          </div>
        </header>
        <div className="mx-auto max-w-[1420px] px-5 py-7 sm:px-8 lg:px-10"><div className="pb-24">{contentLock ? <TestLock className="h-[calc(100dvh-180px)] max-h-[calc(100dvh-180px)] overflow-hidden">{children}</TestLock> : children}</div><BottomNav /></div>
      </main>
      {localFeedback && <Feedback kind={localFeedback.kind} message={localFeedback.message} onClose={() => setLocalFeedback(null)} />}
      <AchievementToastHost notifications={notifications} />
    </div>
  );
}
