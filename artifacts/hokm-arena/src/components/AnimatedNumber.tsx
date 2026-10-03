import { useEffect, useState } from 'react';
import { animate } from 'framer-motion';
import { formatNumber } from '../lib/format';

// Phase 29: numbers that count up/down instead of jumping (snaps instantly
// when prefers-reduced-motion is set). Persian digits via formatNumber.
export function AnimatedNumber({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const [reduced] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (reduced || shown === value) { setShown(value); return; }
    const controls = animate(shown, value, { duration: 0.5, ease: 'easeOut', onUpdate: (v) => setShown(Math.round(v)) });
    return () => controls.stop();
  }, [value, reduced, shown]);
  return <>{formatNumber(shown)}</>;
}
