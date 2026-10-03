import { Link } from 'wouter';
import { LayoutGrid } from 'lucide-react';

export function EmptyState({ icon: Icon, title, detail, href, action, dark = false }: { icon: typeof LayoutGrid; title: string; detail: string; href: string; action: string; dark?: boolean }) {
  return <div className={`flex flex-col items-center rounded-2xl border border-dashed p-8 text-center ${dark ? 'border-[hsl(42_82%_58%/.35)] text-[hsl(42_45%_93%)]' : 'border-[hsl(var(--border))]'}`}><Icon size={24} className={`mb-3 ${dark ? 'text-[hsl(42_88%_62%)]' : 'text-[hsl(var(--muted-foreground))]'}`} /><div className="text-sm font-bold">{title}</div><div className={`mt-1 text-xs ${dark ? 'text-[hsl(42_45%_93%/.6)]' : 'text-[hsl(var(--muted-foreground))]'}`}>{detail}</div><Link href={href} data-testid={`link-empty-${action}`} className={`mt-4 text-xs font-bold ${dark ? 'text-[hsl(42_88%_62%)]' : 'text-[hsl(var(--accent))]'}`}>{action}</Link></div>;
}
