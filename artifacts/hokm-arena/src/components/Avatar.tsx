import { initials } from '../lib/format';

export function Avatar({ name, size = 'md', online = false }: { name?: string; size?: 'sm' | 'md' | 'lg'; online?: boolean }) {
  const sizes = { sm: 'h-8 w-8 text-[10px]', md: 'h-10 w-10 text-xs', lg: 'h-16 w-16 text-lg' };
  return (
    <div className="relative shrink-0">
      <div data-testid={`img-avatar-${name ?? 'player'}`} className={`flex items-center justify-center rounded-full bg-[hsl(var(--primary))] font-extrabold text-[hsl(var(--primary-foreground))] ${sizes[size]}`}>{initials(name)}</div>
      {online && <span className="pulse-dot absolute bottom-0 left-0 h-2.5 w-2.5 rounded-full border-2 border-[hsl(var(--card))] bg-emerald-500" />}
    </div>
  );
}
