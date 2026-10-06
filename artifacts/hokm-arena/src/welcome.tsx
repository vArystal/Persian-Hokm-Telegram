/**
 * Hokm Arena — entry experience (welcome carpet, Telegram/browser identity,
 * in-game name choice, onboarding walkthrough).
 *
 * Flow (Phase "Second Life" redesign, 2026-09-17):
 *   intro (typing welcome + Enter Game)
 *     → telegram-name   — Telegram auto-auth already happened silently; the
 *                         account carries a generated HokmTestXXXXX identifier
 *                         and we ask: use your Telegram name, or pick another?
 *     → guest-name      — outside Telegram: the user types their name (nothing
 *                         is ever auto-assigned).
 *     → onboarding      — short walkthrough of the major game areas.
 *     → done            — hand over to the main application.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion, type Variants } from 'framer-motion';
import {
  BadgeCheck,
  ChevronLeft,
  Crown,
  Gamepad2,
  Loader2,
  MessagesSquare,
  Pencil,
  Play,
  Sparkles,
  Swords,
  Trophy,
} from 'lucide-react';
import { useAuth, type NameOutcome } from '@/auth';
import { AccountLinkPanel, AccountRecoveryInline } from '@/account-security';
import { useT } from '@/i18n';

// ---------------------------------------------------------------------------
// Client-side name validation — mirrors the server rules exactly
// (lib/moderation.ts): 2–24 chars, Persian/English letters + ZWNJ/space,
// digits allowed (e.g. t54); symbols rejected; profanity rejected. Server remains the authority.
// ---------------------------------------------------------------------------

const NAME_RE = /^[\p{L}\p{M}\p{N}](?:[\p{L}\p{M}\p{N}\u200c '’\-]{0,22}[\p{L}\p{M}\p{N}])?$/u;

// Mirror of the server SEVERE list (lib/moderation.ts). Keep in sync —
// including the REM-009 word-boundary semantics below: a term matches only
// as a whole word (bounded by whitespace, punctuation, or string edges), so
// a banned substring inside a longer legitimate word (e.g. "کس" in "شکست")
// is NOT rejected, while standalone/punctuation-bounded/variant spellings are.
const SEVERE_CLIENT = [
  'کیر',
  'کص',
  'کس',
  'جنده',
  'حرومزاده',
  'عوضی',
  'هرزه',
  'پیس',
  'ننه‌تو',
  'fuck',
  'shit',
  'cunt',
  'bitch',
  'asshole',
  'retard',
];

const normalizeClient = (text: string) =>
  text
    .toLowerCase()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u200c\u200f\u200e]/g, '');

// REM-009 mirror of the server's whole-word matcher (see lib/moderation.ts):
// a preceding/following letter, mark, digit, or ZWNJ blocks the match.
const WORD_CHARS = '\\p{L}\\p{M}\\p{N}\\u200c';
const escapeRe = (term: string) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const CLIENT_SEVERE_REGEXES = SEVERE_CLIENT.map((word) => {
  const normalized = normalizeClient(word);
  return new RegExp(`(?<![${WORD_CHARS}])${escapeRe(normalized)}(?![${WORD_CHARS}])`, 'u');
});

export function validateNameClient(raw: string, t: (key: string) => string): { ok: true } | { ok: false; error: string } {
  const name = raw.trim().replace(/\s+/g, ' ');
  if (name.length < 2) return { ok: false, error: t('name.client_short') };
  if (name.length > 24) return { ok: false, error: t('name.client_long') };
  if (!NAME_RE.test(name)) return { ok: false, error: t('name.client_chars') };
  const normalized = normalizeClient(name);
  for (const severeRegex of CLIENT_SEVERE_REGEXES) {
    if (severeRegex.test(normalized)) {
      return { ok: false, error: t('name.client_profane') };
    }
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Typing animation
// ---------------------------------------------------------------------------

function useTypewriter(text: string, enabled: boolean) {
  const [shown, setShown] = useState(() => (enabled ? '' : text));
  const [done, setDone] = useState(() => !enabled);
  useEffect(() => {
    if (!enabled) return;
    setShown('');
    setDone(false);
    let index = 0;
    const timer = setInterval(() => {
      index += 1;
      setShown(text.slice(0, index));
      if (index >= text.length) {
        clearInterval(timer);
        setDone(true);
      }
    }, 42);
    return () => clearInterval(timer);
  }, [text, enabled]);
  return { shown, done };
}

// ---------------------------------------------------------------------------
// Onboarding steps
// ---------------------------------------------------------------------------

type Step = { icon: typeof Swords; titleKey: string; bodyKey: string };

/* Deterministic motes so the weave always looks composed, never random noise. */
const MOTES = [
  { l: '6%', d: 15, w: 3, o: .7 }, { l: '14%', d: 11, w: 2, o: .5 }, { l: '22%', d: 17, w: 3, o: .65 },
  { l: '33%', d: 12, w: 2, o: .5 }, { l: '41%', d: 19, w: 3, o: .7 }, { l: '52%', d: 13, w: 2, o: .45 },
  { l: '61%', d: 16, w: 3, o: .6 }, { l: '70%', d: 12, w: 2, o: .5 }, { l: '79%', d: 18, w: 3, o: .7 },
  { l: '88%', d: 14, w: 2, o: .55 }, { l: '95%', d: 20, w: 3, o: .65 }, { l: '47%', d: 21, w: 2, o: .45 },
];

const STEPS: Step[] = [
  { icon: Swords, titleKey: 'onboarding.s1_title', bodyKey: 'onboarding.s1_body' },
  { icon: Gamepad2, titleKey: 'onboarding.s2_title', bodyKey: 'onboarding.s2_body' },
  { icon: Trophy, titleKey: 'onboarding.s3_title', bodyKey: 'onboarding.s3_body' },
  { icon: MessagesSquare, titleKey: 'onboarding.s4_title', bodyKey: 'onboarding.s4_body' },
  { icon: Sparkles, titleKey: 'onboarding.s5_title', bodyKey: 'onboarding.s5_body' },
];

function Onboarding({ onFinish, onSkip }: { onFinish: () => void; onSkip: () => void }) {
  const t = useT();
  const [index, setIndex] = useState(0);
  const step = STEPS[index];
  const last = index === STEPS.length - 1;
  const Icon = step.icon;
  return (
    <motion.div
      key={`step-${index}`}
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28 }}
      className="flex w-full max-w-md flex-col items-center text-center"
    >
      <div data-testid="onboarding-step" className="mb-8 flex gap-1.5">
        {STEPS.map((_, i) => (
          <span
            key={i}
            className={`h-1.5 rounded-full transition-all ${i === index ? 'w-6 bg-[hsl(42_82%_58%)]' : i < index ? 'w-1.5 bg-[hsl(42_82%_58%/.5)]' : 'w-1.5 bg-[hsl(349_28%_26%)]'}`}
          />
        ))}
      </div>
      <div className="mb-6 flex h-20 w-20 items-center justify-center rounded-[26px] border border-[hsl(42_82%_58%/.3)] bg-[hsl(42_82%_58%/.12)] text-[hsl(42_82%_58%)] carpet-frame-icon">
        <Icon size={38} strokeWidth={1.6} />
      </div>
      <h2 className="font-display text-3xl text-[hsl(42_45%_93%)]">{t(step.titleKey)}</h2>
      <p className="mt-3 text-sm leading-8 text-[hsl(40_18%_70%)]">{t(step.bodyKey)}</p>
      <div className="mt-10 flex w-full items-center justify-between gap-3">
        <button
          onClick={onSkip}
          className="rounded-xl px-4 py-3 text-xs font-bold text-[hsl(40_18%_70%)] transition-colors hover:text-[hsl(42_45%_93%)]"
        >
          {t('onboarding.skip')}
        </button>
        <button
          data-testid="button-onboarding-next"
          onClick={() => (last ? onFinish() : setIndex(index + 1))}
          className="flex items-center gap-2 rounded-xl bg-[hsl(42_82%_58%)] px-6 py-3 text-sm font-extrabold text-[hsl(350_55%_12%)] shadow-[0_10px_30px_-8px_hsl(42_82%_58%/.55)] active:scale-[.97]"
        >
          {last ? t('onboarding.start') : t('onboarding.next')}
          <ChevronLeft size={17} />
        </button>
      </div>
    </motion.div>
  );
}

// ---------------------------------------------------------------------------
// Name step (shared shell for Telegram-confirm and browser-input variants)
// ---------------------------------------------------------------------------

function NameField({
  initial = '',
  submitLabel,
  onSubmit,
  pending,
  autoFocus = true,
}: {
  initial?: string;
  submitLabel: string;
  onSubmit: (name: string) => Promise<NameOutcome>;
  pending: boolean;
  autoFocus?: boolean;
}) {
  const t = useT();
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  const submit = async (event?: React.FormEvent) => {
    event?.preventDefault();
    const client = validateNameClient(name, t);
    if (!client.ok) {
      setError(client.error);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await onSubmit(name);
    setBusy(false);
    if (!result.ok) setError(result.error);
  };

  return (
    <form onSubmit={submit} className="w-full max-w-md space-y-4 text-center">
      <input
        ref={inputRef}
        data-testid="input-game-name"
        dir="auto"
        value={name}
        onChange={(event) => {
          setName(event.target.value);
          setError(null);
        }}
        maxLength={24}
        placeholder={t('welcome.name_placeholder')}
        className={`w-full rounded-2xl border bg-[hsl(350_40%_14%/.7)] px-5 py-4 text-center text-lg font-bold text-[hsl(42_45%_93%)] outline-none backdrop-blur transition-colors focus:border-[hsl(42_82%_58%/.6)] ${error ? 'border-[hsl(353_75%_66%/.6)]' : 'border-[hsl(349_28%_26%)]'}`}
      />
      {error && (
        <p data-testid="text-name-error" className="text-xs font-bold leading-6 text-[hsl(353_75%_66%)]">
          {t(error)}
        </p>
      )}
      <button
        data-testid="button-submit-name"
        type="submit"
        disabled={busy || pending || name.trim().length < 2}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[hsl(42_82%_58%)] px-6 py-4 text-sm font-extrabold text-[hsl(350_55%_12%)] shadow-[0_14px_40px_-10px_hsl(42_82%_58%/.6)] active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-45"
      >
        {busy || pending ? <Loader2 size={16} className="animate-spin" /> : null}
        {submitLabel}
      </button>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Welcome flow root
// ---------------------------------------------------------------------------

type Phase = 'intro' | 'telegram-name' | 'guest-name' | 'link-account' | 'onboarding';

export function WelcomeFlow({
  startAt,
  onFlowStart,
  onFlowDone,
}: {
  startAt: 'intro' | 'onboarding';
  onFlowStart?: () => void;
  onFlowDone?: () => void;
}) {
  const t = useT();
  const reduced = useReducedMotion();
  const { status, needsNameChoice, suggestedName, telegramFailed, loginGuest, chooseName, markOnboarded, guestPending } = useAuth();
  const [phase, setPhase] = useState<Phase>(startAt === 'onboarding' ? 'onboarding' : 'intro');
  const [customMode, setCustomMode] = useState(false);
  const [nameActionError, setNameActionError] = useState<string | null>(null);

  // Tell the Gate we are mid-flow the moment we mount, so it does not unmount
  // us when auth flags flip during the sequence (e.g. onboarding would
  // otherwise be skipped on a device whose walkthrough flag was already set).
  useEffect(() => {
    onFlowStart?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const typed = useTypewriter(t('welcome.typed'), !reduced);

  // Cinematic staggered entrance; collapses to instant fade under reduced motion.
  const riseStagger: Variants = reduced
    ? { hidden: {}, show: { transition: { staggerChildren: 0 } } }
    : { hidden: {}, show: { transition: { staggerChildren: 0.13, delayChildren: 0.15 } } };
  const rise: Variants = reduced
    ? { hidden: { opacity: 0 }, show: { opacity: 1, transition: { duration: 0 } } }
    : { hidden: { opacity: 0, y: 16 }, show: { opacity: 1, y: 0, transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] } } };

  // Where "Enter Game" routes: Telegram accounts are already authenticated
  // silently; the choice is only about WHICH name step to show.
  const enter = () => {
    if (status === 'authenticated' && needsNameChoice) setPhase('telegram-name');
    else setPhase('guest-name');
  };

  const finishOnboarding = () => {
    markOnboarded();
    onFlowDone?.();
  };

  // Decorative carpet layer — FIXED, so it never participates in layout.
  // (An in-flow min-h-[100dvh] decorative sibling pushed the real content
  //  below the fold — the scroll-to-see-content bug.)
  const shell = useMemo(
    () => (
      <div aria-hidden className="carpet-night grain pointer-events-none fixed inset-0 z-0">
        {/* edge shadows + ornamental carpet border */}
        <div className="absolute inset-0 carpet-vignette" />
        <div className="absolute inset-3 carpet-border" />
        <div className="medallion absolute left-1/2 top-[30%] -translate-x-1/2" />
        {/* gold motes drifting up through the weave */}
        <div className="absolute inset-0 overflow-hidden">
          {MOTES.map((m, i) => (
            <span
              key={i}
              className="carpet-mote"
              style={{ left: m.l, width: m.w, height: m.w, opacity: m.o, animationDuration: `${m.d}s`, animationDelay: `${-i * 1.7}s` }}
            />
          ))}
        </div>
      </div>
    ),
    [],
  );

  return (
    <div dir="rtl" className="relative flex min-h-[100dvh] flex-col items-center justify-center overflow-x-hidden px-6 py-12 text-[hsl(42_45%_93%)]">
      {shell}

      <AnimatePresence mode="wait">
        {phase === 'intro' && (
          <motion.div
            key="intro"
            initial="hidden"
            animate="show"
            exit={{ opacity: 0, y: -14 }}
            variants={riseStagger}
            className="relative z-10 flex w-full max-w-md flex-col items-center text-center"
          >
            <motion.div variants={rise} className="eyebrow mb-3 text-[10px] font-bold tracking-[.4em] text-[hsl(42_82%_58%)]">
              {t('welcome.kicker')}
            </motion.div>
            <motion.h1 variants={rise} className="font-display text-[64px] leading-none drop-shadow-[0_6px_30px_hsl(351_60%_4%/.9)]">
              {t('app.brand_arena')}
            </motion.h1>
            <motion.div variants={rise} className="title-rule mt-4 mb-7 h-px w-40" />
            <motion.p variants={rise} className={`min-h-[56px] text-[15px] leading-8 text-[hsl(42_45%_93%/.85)] ${typed.done ? '' : 'type-caret'}`}>
              {typed.shown}
            </motion.p>
            <motion.div variants={rise} className="mt-9 flex w-full flex-col items-center gap-3">
            <motion.div
              initial={false}
              animate={{ opacity: typed.done ? 1 : 0, y: typed.done ? 0 : 10 }}
              transition={{ duration: 0.35 }}
            >
              <button
                data-testid="button-enter-game"
                onClick={enter}
                className="btn-shine group flex items-center gap-3 rounded-2xl bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] px-10 py-4 text-base font-extrabold text-[hsl(350_55%_12%)] shadow-[0_18px_50px_-12px_hsl(42_80%_50%/.55),inset_0_1px_0_hsl(45_90%_75%/.8)] transition-transform active:scale-[.97]"
              >
                <Play size={19} className="transition-transform group-hover:-translate-x-0.5" fill="currentColor" />
                {t('welcome.enter')}
              </button>
              <div className="text-[11px] text-[hsl(42_45%_93%/.55)]">
                {status === 'authenticated' ? t('welcome.hint') : t('welcome.hint_guest')}
              </div>
            </motion.div>
            </motion.div>
          </motion.div>
        )}

        {phase === 'telegram-name' && (
          <motion.div
            key="telegram-name"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -14 }}
            transition={{ duration: 0.3 }}
            className="relative z-10 flex w-full max-w-md flex-col items-center text-center"
          >
            {!customMode ? (
              <>
                <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-full border border-[hsl(42_82%_58%/.35)] bg-[hsl(42_82%_58%/.12)] text-[hsl(42_82%_58%)]">
                  <BadgeCheck size={30} strokeWidth={1.7} />
                </div>
                <h2 className="font-display text-3xl">{t('name.telegram_question')}</h2>
                <div className="mt-5 w-full rounded-2xl border border-[hsl(349_28%_26%)] bg-[hsl(350_40%_14%/.7)] px-5 py-4 backdrop-blur">
                  <div className="text-[10px] font-bold tracking-[.25em] text-[hsl(40_18%_70%)]">{t('name.telegram_found')}</div>
                  <div data-testid="text-suggested-name" className="mt-1 text-xl font-extrabold text-[hsl(42_82%_58%)]">
                    {suggestedName ?? t('name.no_telegram_name')}
                  </div>
                </div>
                <div className="mt-6 w-full space-y-3">
                  <button
                    data-testid="button-use-telegram-name"
                    disabled={guestPending}
                    onClick={async () => {
                      setNameActionError(null);
                      if (suggestedName) {
                        const result = await chooseName(suggestedName);
                        if (result.ok) setPhase('link-account');
                        else setNameActionError(result.error ?? t('name.client_fallback_error'));
                      } else {
                        setCustomMode(true);
                      }
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[hsl(42_82%_58%)] px-6 py-4 text-sm font-extrabold text-[hsl(350_55%_12%)] shadow-[0_14px_40px_-10px_hsl(42_82%_58%/.6)] active:scale-[.98] disabled:opacity-45"
                  >
                    <Crown size={17} />
                    {t('name.use_this')}
                  </button>
                  <button
                    onClick={() => setCustomMode(true)}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[hsl(349_28%_26%)] px-6 py-4 text-sm font-bold text-[hsl(42_45%_93%)] active:scale-[.98]"
                  >
                    <Pencil size={15} />
                    {t('name.choose_other')}
                  </button>
                  {nameActionError && (
                    <p data-testid="text-name-action-error" className="text-xs font-bold leading-6 text-[hsl(353_75%_66%)]">
                      {nameActionError}
                    </p>
                  )}
                </div>
              </>
            ) : (
              <>
                <h2 className="mb-6 font-display text-3xl">{t('name.browser_question')}</h2>
                <NameField
                  submitLabel={t('name.continue')}
                  pending={false}
                  onSubmit={async (name) => {
                    const result = await chooseName(name);
                    if (result.ok) setPhase('link-account');
                    return result;
                  }}
                />
              </>
            )}
          </motion.div>
        )}

        {phase === 'guest-name' && (
          <motion.div
            key="guest-name"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -14 }}
            transition={{ duration: 0.3 }}
            className="relative z-10 flex w-full max-w-md flex-col items-center text-center"
          >
            <h2 className="mb-6 font-display text-3xl">{t('name.browser_question')}</h2>
            {telegramFailed && (
              <p className="mb-4 w-full rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-[11px] leading-6 text-amber-300">
                {t('name.telegram_failed')}
              </p>
            )}
            <NameField
              submitLabel={t('welcome.enter')}
              pending={guestPending}
              onSubmit={async (name) => {
                const result = await loginGuest(name);
                if (result.ok) setPhase('link-account');
                return result;
              }}
            />
            <p className="mt-5 max-w-xs text-[11px] leading-6 text-[hsl(42_45%_93%/.5)]">{t('name.privacy_note')}</p>
            <AccountRecoveryInline />
          </motion.div>
        )}

        {phase === 'link-account' && (
          <motion.div
            key="link-account"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -14 }}
            transition={{ duration: 0.3 }}
            className="relative z-10 flex w-full max-w-md flex-col items-center text-center"
          >
            <h2 className="font-display text-3xl text-[hsl(42_45%_93%)]">{t('account.link_title')}</h2>
            <p className="mb-6 mt-2 max-w-xs text-sm leading-7 text-[hsl(42_45%_93%/.7)]">{t('account.link_desc')}</p>
            <AccountLinkPanel mode="entry" />
            <button
              onClick={() => setPhase('onboarding')}
              className="mt-6 rounded-xl px-8 py-3 text-sm font-extrabold text-[hsl(42_45%_93%)] ring-1 ring-[hsl(42_70%_55%/.35)] transition-transform active:scale-[.97]"
            >
              {t('account.continue')}
            </button>
          </motion.div>
        )}

        {phase === 'onboarding' && (
          <motion.div
            key="onboarding"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="relative z-10 flex w-full justify-center"
          >
            <Onboarding
              onFinish={finishOnboarding}
              onSkip={finishOnboarding}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
