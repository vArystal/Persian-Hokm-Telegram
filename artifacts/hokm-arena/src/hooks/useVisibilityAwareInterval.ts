import { useEffect, useRef } from 'react';

/**
 * UI-6 / UX-002: an interval that only runs while the tab is visible.
 *
 * Polling hooks (React Query `refetchInterval`) fire even when the tab is
 * backgrounded, burning battery and server budget for pixels nobody sees.
 * This helper runs `callback` every `ms` only while `document.hidden` is
 * false, starts/stops live on `visibilitychange`, and never fires a tick
 * that straddles a hide (the interval is cleared, not paused).
 *
 * Returns a stop() function (call sites normally let the unmount cleanup
 * handle it; it exists for imperative callers per the UI-6 spec).
 *
 * The callback is kept in a ref, so callers can pass inline closures
 * (e.g. `() => query.refetch()`) without re-arming the interval.
 */
export function useVisibilityAwareInterval(callback: () => void, ms: number): () => void {
  const savedCallback = useRef(callback);
  useEffect(() => {
    savedCallback.current = callback;
  });

  const stopRef = useRef<() => void>(() => {});
  useEffect(() => {
    let id: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      if (id === undefined) id = setInterval(() => savedCallback.current(), ms);
    };
    const stop = () => {
      if (id !== undefined) {
        clearInterval(id);
        id = undefined;
      }
    };
    const onVisibility = () => (document.hidden ? stop() : start());
    if (!document.hidden) start();
    document.addEventListener('visibilitychange', onVisibility);
    stopRef.current = stop;
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [ms]);

  return () => stopRef.current();
}
