import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  useAuthenticateGuest,
  useAuthenticateTelegram,
  useGetMySession,
  useSendHeartbeat,
} from '@workspace/api-client-react';

export type SessionPlayer = {
  id: string;
  displayName: string;
  handle: string;
  level: number;
  levelTitle: string;
  xp: number;
  xpToNext: number;
  coins: number;
  gems: number;
  rating: number;
  wins: number;
  koots: number;
  streak: number;
  equippedCardBack?: string | null;
  equippedTable?: string | null;
  equippedFrame?: string | null;
  equippedChatBubble?: string | null;
  equippedKootEffect?: string | null;
};

type AuthContextValue = {
  player: SessionPlayer | null;
  status: 'connecting' | 'anonymous' | 'authenticated';
  loginGuest: (displayName: string) => void;
  guestPending: boolean;
  telegramFailed: boolean;
};

const AuthContext = createContext<AuthContextValue>({
  player: null,
  status: 'connecting',
  loginGuest: () => undefined,
  guestPending: false,
  telegramFailed: false,
});

const TOKEN_KEY = 'hokm_session_token';
const GUEST_NAME_KEY = 'hokm_guest_name';

export function readStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

/** Telegram WebApp bridge (loaded by Telegram clients automatically). */
type TelegramWebApp = {
  initData?: string;
  ready?: () => void;
  expand?: () => void;
};

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [player, setPlayer] = useState<SessionPlayer | null>(null);
  const [status, setStatus] = useState<'connecting' | 'anonymous' | 'authenticated'>('connecting');
  const [telegramFailed, setTelegramFailed] = useState(false);

  const telegramAuth = useAuthenticateTelegram();
  const guestAuth = useAuthenticateGuest();
  const session = useGetMySession();

  const adoptSession = useCallback((token: string, next: SessionPlayer) => {
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch {
      // private browsing; token lives only in memory
    }
    setPlayer(next);
    setStatus('authenticated');
  }, []);

  // Boot: Telegram initData → stored token → anonymous.
  useEffect(() => {
    let cancelled = false;
    const boot = async () => {
      const webApp = window.Telegram?.WebApp;
      webApp?.ready?.();
      webApp?.expand?.();

      if (webApp?.initData) {
        try {
          const result = await telegramAuth.mutateAsync({ data: { initData: webApp.initData } });
          if (!cancelled) adoptSession(result.token, result.player as SessionPlayer);
          return;
        } catch {
          if (!cancelled) setTelegramFailed(true);
          // fall through to stored-token / guest flow
        }
      }

      const stored = readStoredToken();
      if (!stored) {
        if (!cancelled) setStatus('anonymous');
        return;
      }
      try {
        const me = await session.refetch();
        if (!cancelled) {
          if (me.data) setPlayer(me.data as SessionPlayer);
          setStatus(me.data ? 'authenticated' : 'anonymous');
        }
      } catch {
        if (!cancelled) setStatus('anonymous');
      }
    };
    void boot();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loginGuest = useCallback(
    (displayName: string) => {
      guestAuth.mutate(
        { data: { displayName: displayName.trim() } },
        {
          onSuccess: (result) => {
            try {
              localStorage.setItem(GUEST_NAME_KEY, displayName.trim());
            } catch {
              // ignore
            }
            adoptSession(result.token, result.player as SessionPlayer);
          },
        },
      );
    },
    [adoptSession, guestAuth],
  );

  // Keep presence alive for the whole session.
  const heartbeat = useSendHeartbeat();
  useEffect(() => {
    if (status !== 'authenticated') return;
    void heartbeat.mutateAsync(undefined).catch(() => undefined);
    const timer = setInterval(() => {
      void heartbeat.mutateAsync(undefined).catch(() => undefined);
    }, 15_000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  const value = useMemo<AuthContextValue>(
    () => ({
      player,
      status,
      loginGuest,
      guestPending: guestAuth.isPending,
      telegramFailed,
    }),
    [player, status, loginGuest, guestAuth.isPending, telegramFailed],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}

/** Full-screen Persian login gate shown until a session exists. */
export function LoginGate() {
  const { loginGuest, guestPending, telegramFailed } = useAuth();
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem(GUEST_NAME_KEY) ?? '';
    } catch {
      return '';
    }
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    loginGuest(name.trim());
  };

  return (
    <div dir="rtl" className="arena-shell grain flex min-h-[100dvh] items-center justify-center px-6 text-[hsl(var(--foreground))]">
      <div className="w-full max-w-md rounded-[28px] border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-8 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[hsl(var(--primary)/.35)] bg-[hsl(var(--primary)/.16)] text-[hsl(var(--primary))]">
            <span className="font-display text-2xl">ح</span>
          </div>
          <div>
            <div className="font-display text-3xl tracking-tight">حُکم</div>
            <div className="text-[10px] font-bold tracking-[.3em] text-[hsl(var(--accent))]">ARENA</div>
          </div>
        </div>
        <h1 className="mb-2 text-xl font-extrabold">به میدان خوش آمدی</h1>
        <p className="mb-6 text-sm leading-7 text-[hsl(var(--muted-foreground))]">
          داخل تلگرام به‌طور خودکار وارد می‌شوی. بیرون از تلگرام، با یک نام مهمان بازی کن.
          {telegramFailed && <span className="mt-2 block text-xs text-amber-600">ورود تلگرام ممکن نشد؛ با نام مهمان ادامه بده.</span>}
        </p>
        <form onSubmit={submit} className="space-y-3">
          <input
            data-testid="input-guest-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="نام نمایشی تو"
            maxLength={32}
            className="w-full rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[hsl(var(--primary)/.5)]"
          />
          <button
            data-testid="button-guest-login"
            type="submit"
            disabled={guestPending || !name.trim()}
            className="w-full rounded-xl bg-[hsl(var(--primary))] px-4 py-3 text-sm font-extrabold text-[hsl(var(--primary-foreground))] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {guestPending ? 'در حال ورود...' : 'ورود به میدان'}
          </button>
        </form>
      </div>
    </div>
  );
}
