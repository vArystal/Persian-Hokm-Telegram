// UI-1: SectionHeader is now a thin wrapper over the ui-system PageHeader
// (section size). Public props and rendered markup are unchanged.
import { PageHeader } from './ui-system';

export function SectionHeader({ eyebrow, title, action, dark = false }: { eyebrow?: string; title: string; action?: React.ReactNode; dark?: boolean }) {
  return <PageHeader size="section" eyebrow={eyebrow || undefined} title={title} action={action} dark={dark} />;
}
