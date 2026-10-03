export function SectionHeader({ eyebrow, title, action, dark = false }: { eyebrow?: string; title: string; action?: React.ReactNode; dark?: boolean }) {
  return <div className="mb-5 flex items-end justify-between gap-4"><div>{eyebrow && <div className={`mb-1 text-[10px] font-extrabold tracking-[.2em] ${dark ? 'text-[hsl(42_88%_62%)]' : 'text-[hsl(var(--accent))]'}`}>{eyebrow}</div>}<h2 className={`font-display text-2xl font-normal ${dark ? 'text-[hsl(42_45%_93%)]' : 'text-[hsl(var(--foreground))]'}`}>{title}</h2></div>{action}</div>;
}
