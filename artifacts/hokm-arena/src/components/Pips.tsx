// Phase 29: 7-slot tile tally for hands won — a real visual score, not just digits.
export function Pips({ n, tone }: { n: number; tone: 'primary' | 'accent' }) {
  return (
    <div className="mt-1.5 flex justify-center gap-1" data-testid={`pips-${tone}`} aria-label={`${n}/7`}>
      {Array.from({ length: 7 }, (_, i) => (
        <span key={i} className={`pip ${i < n ? `pip-on${tone === 'accent' ? '-accent' : ''}` : ''}`} />
      ))}
    </div>
  );
}
