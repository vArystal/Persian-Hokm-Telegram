// Phase 29: calm, actionable network error state — not a raw error dump.
// UI-1: built on the ui-system ErrorBlock primitive (markup unchanged).
import { ErrorBlock } from './ui-system';
import { useT } from '../i18n';

export function ErrorBanner({ onRetry, message }: { onRetry: () => void; message: string }) {
  const t = useT();
  return (
    <ErrorBlock>
      <span className="text-[hsl(var(--muted-foreground))]">{message}</span>
      <button onClick={onRetry} className="rounded-xl bg-[hsl(var(--primary))] px-4 py-2 text-xs font-extrabold text-[hsl(var(--primary-foreground))]">{t('error.retry')}</button>
    </ErrorBlock>
  );
}
