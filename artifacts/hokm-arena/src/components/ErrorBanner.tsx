// Phase 29: calm, actionable network error state — not a raw error dump.
export function ErrorBanner({ onRetry, message }: { onRetry: () => void; message: string }) {
  return (
    <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-4 text-sm">
      <span className="text-[hsl(var(--muted-foreground))]">{message}</span>
      <button onClick={onRetry} className="rounded-xl bg-[hsl(var(--primary))] px-4 py-2 text-xs font-extrabold text-[hsl(var(--primary-foreground))]">تلاش دوباره</button>
    </div>
  );
}
