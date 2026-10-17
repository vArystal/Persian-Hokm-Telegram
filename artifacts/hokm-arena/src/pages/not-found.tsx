import { Compass } from 'lucide-react';
import { Link } from 'wouter';
import { PageEyebrow, Panel, PrimaryButton } from '@/components/ui-system';
import { Shell } from '@/components/Shell';
import { useT } from '@/i18n';

/**
 * 404 dead-end, in the unified carpet design system (2026-10-17 unification
 * pass). Previously this was the untouched shadcn scaffold: a light gray-50
 * page with English dev text — the one surface that did not belong to the
 * game at all. Now it renders through Shell (topbar + bottom nav, so it is
 * no longer a dead end) on the same dark carpet ground as every other page.
 */
export default function NotFound() {
  const t = useT();
  return (
    <Shell>
      <div data-testid="page-not-found" className="mx-auto max-w-md pt-10">
        <Panel variant="dark" crest khatam padding="p-8" className="reveal text-center">
          <div className="pointer-events-none absolute inset-x-0 -top-20 h-40 bg-[radial-gradient(50%_100%_at_50%_100%,hsl(42_88%_62%/.16),transparent_70%)]" />
          <div className="relative flex flex-col items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[hsl(42_88%_62%/.12)] text-[hsl(42_88%_62%)]"><Compass size={26} strokeWidth={1.6} /></div>
            <div>
              <PageEyebrow dark className="justify-center">404</PageEyebrow>
              <h2 className="foil-text mt-1.5 font-display text-3xl leading-tight">{t('common.not_found')}</h2>
              <p className="mt-2 text-sm leading-7 text-[hsl(42_45%_93%/.65)]">{t('common.not_found_sub')}</p>
            </div>
            <PrimaryButton href="/" className="px-6 py-2.5 text-sm">{t('common.back_home')}</PrimaryButton>
          </div>
        </Panel>
        <Link href="/" className="sr-only">{t('common.back_home')}</Link>
      </div>
    </Shell>
  );
}
