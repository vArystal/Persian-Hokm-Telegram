import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiBaseUrl } from './constants';
import {
  useAuthenticateGuest,
  useAuthenticateTelegram,
  useGetMySession,
  useSendHeartbeat,
  useUpdateMyProfile,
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
  equippedCardDeck?: string | null;
  equippedTable?: string | null;
  equippedFrame?: string | null;
  equippedChatBubble?: string | null;
  equippedKootEffect?: string | null;
};

export type NameOutcome = { ok: true } | { ok: false; error: string; errorEn?: string };

type AuthContextValue = {
  player: SessionPlayer | null;
  status: 'connecting' | 'anonymous' | 'authenticated';
  /**
   * True right after a brand-new Telegram account is created with its
   * generated HokmTestXXXXX identifier — the UI walks the user through
   * choosing their real in-game name before entering the app.
   */
  needsNameChoice: boolean;
  /** The Telegram display name, offered as a suggestion (never auto-applied). */
  suggestedName: string | null;
  /** True while the onboarding walkthrough has never been completed on this device. */
  needsOnboarding: boolean;
  loginGuest: (displayName: string) => Promise<NameOutcome>;
  chooseName: (name: string) => Promise<NameOutcome>;
  markOnboarded: () => void;
  guestPending: boolean;
  telegramFailed: boolean;
};

const AuthContext = createContext<AuthContextValue>({
  player: null,
  status: 'connecting',
  needsNameChoice: false,
  suggestedName: null,
  needsOnboarding: false,
  loginGuest: async () => ({ ok: true }),
  chooseName: async () => ({ ok: true }),
  markOnboarded: () => undefined,
  guestPending: false,
  telegramFailed: false,
});

const TOKEN_KEY = 'hokm_session_token';
const GUEST_NAME_KEY = 'hokm_guest_name';
// v2 (2026-09-17): v1 was set on devices that clicked through the onboarding
// while its text was still invisible (the dropped-Tailwind-class build) — the
// bump re-shows the walkthrough once, with visible text.
const ONBOARDED_KEY = 'hokm_onboarded_v2';

/**
 * Finding #7: build an SSE URL with a short-lived single-use ticket.
 * POST /sse/ticket with the Bearer token first — the 30-day session token
 * no longer appears in EventSource URLs. Resolves to null when a ticket
 * cannot be minted (invalid session, rate limit).
 */
export async function sseTicketUrl(path: string): Promise<string | null> {
  const token = readStoredToken();
  if (!token) return null;
  try {
    const res = await fetch(`${apiBaseUrl}/api/sse/ticket`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { ticket?: string };
    return data.ticket ? `${apiBaseUrl}/api${path}?ticket=${encodeURIComponent(data.ticket)}` : null;
  } catch {
    return null;
  }
}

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
/**
 * Auth must never hold the app at the boot fan forever. A hung request (Render cold start, a dropped mobile
 * connection) used to leave `status` at 'connecting' indefinitely, which is the endless spinner players saw after
 * "Connection lost". Every bootstrap request now has a deadline and falls back to the next path.
 */
const AUTH_DEADLINE_MS = 9000;
function withDeadline<T>(promise: Promise<T>, ms = AUTH_DEADLINE_MS): Promise<T | null> {
  return Promise.race([
    promise.catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

  const [status, setStatus] = useState<'connecting' | 'anonymous' | 'authenticated'>('connecting');
  const [telegramFailed, setTelegramFailed] = useState(false);
  const [needsNameChoice, setNeedsNameChoice] = useState(false);
  const [suggestedName, setSuggestedName] = useState<string | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(() => {
    try {
      return localStorage.getItem(ONBOARDED_KEY) !== '1';
    } catch {
      return true;
    }
  });

  const telegramAuth = useAuthenticateTelegram();
  const guestAuth = useAuthenticateGuest();
  const session = useGetMySession();
  const updateProfile = useUpdateMyProfile();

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
          const result = await withDeadline(telegramAuth.mutateAsync({ data: { initData: webApp.initData } }));
          if (!result) throw new Error('telegram auth timed out');
          if (!cancelled) {
            adoptSession(result.token, result.player as SessionPlayer);
            // New Telegram account: name was generated (HokmTestXXXXX) —
            // walk the user through choosing their in-game name.
            if (result.nameGenerated) {
              setSuggestedName(result.suggestedName ?? null);
              setNeedsNameChoice(true);
            } else {
              setNeedsNameChoice(false);
            }
          }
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
        const me = await withDeadline(session.refetch());
        if (!cancelled) {
          if (me?.data) setPlayer(me.data as SessionPlayer);
          setStatus(me?.data ? 'authenticated' : 'anonymous');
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
    async (displayName: string): Promise<NameOutcome> => {
      try {
        const result = await guestAuth.mutateAsync({ data: { displayName: displayName.trim() } });
        try {
          localStorage.setItem(GUEST_NAME_KEY, displayName.trim());
        } catch {
          // ignore
        }
        adoptSession(result.token, result.player as SessionPlayer);
        return { ok: true };
      } catch (error: unknown) {
        const payload = (error as { response?: { data?: { error?: string; errorEn?: string } } })?.response?.data;
        return { ok: false, error: payload?.error ?? 'auth.login_failed', errorEn: payload?.errorEn };
      }
    },
    [adoptSession, guestAuth],
  );

  /** Confirm the in-game name (Telegram flow) or set the chosen one. */
  const chooseName = useCallback(
    async (name: string): Promise<NameOutcome> => {
      try {
        const result = await updateProfile.mutateAsync({ data: { name: name.trim() } });
        setPlayer(result as SessionPlayer);
        setNeedsNameChoice(false);
        return { ok: true };
      } catch (error: unknown) {
        const payload = (error as { response?: { data?: { error?: string; errorEn?: string } } })?.response?.data;
        return { ok: false, error: payload?.error ?? 'auth.register_failed', errorEn: payload?.errorEn };
      }
    },
    [updateProfile],
  );

  const markOnboarded = useCallback(() => {
    try {
      localStorage.setItem(ONBOARDED_KEY, '1');
    } catch {
      // ignore
    }
    setNeedsOnboarding(false);
  }, []);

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
      needsNameChoice,
      suggestedName,
      needsOnboarding,
      loginGuest,
      chooseName,
      markOnboarded,
      guestPending: guestAuth.isPending,
      telegramFailed,
    }),
    [player, status, needsNameChoice, suggestedName, needsOnboarding, loginGuest, chooseName, markOnboarded, guestAuth.isPending, telegramFailed],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
