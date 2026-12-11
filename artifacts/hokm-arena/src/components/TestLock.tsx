import type { ReactNode } from 'react';

export function TestLock({ children, locked = true, className = '' }: { children: ReactNode; locked?: boolean; className?: string }) {
  if (!locked) return <>{children}</>;
  return <div data-testid="test-lock" className={`relative overflow-hidden ${className}`} aria-label="Coming soon">
    <div className="pointer-events-none select-none blur-[6px]" aria-hidden="true">{children}</div>
    <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/10" title="Coming soon"><img src="/assets/lock-chain.svg" alt="" className="h-10 w-10 drop-shadow-lg" /></div>
  </div>;
}
