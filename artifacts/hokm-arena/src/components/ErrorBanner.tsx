// Phase 29: calm, actionable network error state — not a raw error dump.
// UI-1: built on the ui-system ErrorBlock primitive (markup unchanged).
// UI-6: optional `dark` passthrough for carpet-dark screens.
import { ErrorBlock } from './ui-system';
import { useT } from '../i18n';

export function ErrorBanner({ onRetry, message, dark = false }: { onRetry: () => void; message: string; dark?: boolean }) {
  const t = useT();
  return (
    <ErrorBlock dark={dark}>
      <span className={dark ? 'text-[hsl(42_45%_93%/.75)]' : 'text-[hsl(var(--muted-foreground))]'}>{message}</span>
      <button onClick={onRetry} className={dark ? 'rounded-xl bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] px-4 py-2 text-xs font-extrabold text-[hsl(350_55%_12%)]' : 'rounded-xl bg-[hsl(var(--primary))] px-4 py-2 text-xs font-extrabold text-[hsl(var(--primary-foreground))]'}>{t('error.retry')}</button>
    </ErrorBlock>
  );
}
