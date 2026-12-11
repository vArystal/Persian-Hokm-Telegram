import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Coins, Gem, MessageCircle, ShieldCheck, Sparkles, Star } from 'lucide-react';
import { getGetMyProfileQueryKey, getGetShopCatalogQueryKey, useGetMyProfile, useGetShopCatalog, useGetMyInventory, useEquipItem, getGetMyInventoryQueryKey, usePurchaseShopItem, usePurchaseWithStars, useCreatePurchaseRequest, useListMyPurchaseRequests, useCancelMyPurchaseRequest, useListAllPurchaseRequests, useTransitionPurchaseRequest, getListMyPurchaseRequestsQueryKey, getListAllPurchaseRequestsQueryKey } from '@workspace/api-client-react';
import { useT } from '@/i18n';
import { ErrorBanner } from '../components/ErrorBanner';
import { Skeleton } from '../components/Skeleton';
import { Feedback } from '../components/Feedback';
import { Shell } from '../components/Shell';
import { PageEyebrow, PageHeader, Panel, PrimaryButton, EmptyBlock } from '@/components/ui-system';
import { useVisibilityAwareInterval } from '@/hooks/useVisibilityAwareInterval';
import { errorText, formatNumber } from '../lib/format';
import { EQUIP_SLOT_BY_CATEGORY, EQUIPPABLE_CATEGORIES, SHOP_SECTION_TABS, REQUEST_STATE_LABELS } from '../constants';


function RequestStateChip({ status }: { status: string }) {
  const t = useT();
  const state = REQUEST_STATE_LABELS[status] ?? { label: status, cls: 'bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]' };
  return <span className={`rounded-lg px-2 py-0.5 text-[9px] font-extrabold ${state.cls}`}>{t(state.label)}</span>;
}

/** Payment sheet (spec §5-§12): Stars direct, TON, or contact-admin. */
function PaymentSheet({ item, onClose, onStars, onRequest, pending }: { item: any; onClose: () => void; onStars: () => void; onRequest: (currency: 'TON' | 'MANUAL') => void; pending: boolean }) {
  const t = useT();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[hsl(var(--sidebar)/.55)] p-5 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-sm rounded-3xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-6 shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <div className="mb-1 text-[10px] font-bold tracking-[.18em] text-[hsl(var(--accent))]">{t('shop.pay_eyebrow')}</div>
        <h2 className="font-display text-2xl">{item.name}</h2>
        {item.image && <img src={item.image} alt={item.name} className="mt-3 h-52 w-full rounded-xl object-contain" />}
        <p className="mt-2 text-xs leading-6 text-[hsl(var(--muted-foreground))]">{item.description}</p>
        {item.starsPrice ? (
          <button data-testid={`sheet-stars-${item.id}`} disabled={pending} onClick={onStars} className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 px-4 py-3 text-sm font-extrabold text-amber-950 disabled:opacity-50"><Star size={16} className="fill-amber-900" /> {t('shop.pay_stars', { n: formatNumber(item.starsPrice) })}</button>
        ) : null}
        <button data-testid={`sheet-ton-${item.id}`} disabled={pending} onClick={() => onRequest('TON')} className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-2xl border border-[hsl(var(--border))] px-4 py-3 text-sm font-bold disabled:opacity-50"><Gem size={15} className="text-[hsl(var(--accent))]" /> {t('shop.pay_ton')}</button>
        <button data-testid={`sheet-manual-${item.id}`} disabled={pending} onClick={() => onRequest('MANUAL')} className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-2xl border border-[hsl(var(--border))] px-4 py-3 text-sm font-bold disabled:opacity-50"><MessageCircle size={15} className="text-[hsl(var(--accent))]" /> {t('shop.pay_manual')}</button>
        <p className="mt-4 text-[10px] leading-5 text-[hsl(var(--muted-foreground))]">{t('shop.pay_note')}</p>
        <button onClick={onClose} className="mt-4 w-full rounded-xl border border-[hsl(var(--border))] px-4 py-2.5 text-xs font-bold text-[hsl(var(--muted-foreground))]">{t('common.close')}</button>
      </div>
    </div>
  );
}

export function Shop() {
  const t = useT();
  const catalogQuery = useGetShopCatalog();
  const profileQuery = useGetMyProfile();
  // Non-admins must never hit the admin purchase-request endpoint (403 noise in console).
  // BUG-UI-005: gate on isSuccess too — `data?.isAdmin` alone is undefined
  // while the profile is in flight, which made the admin panel mount/unmount
  // (flicker) and the all-requests query flap enabled/disabled.
  const isAdmin = profileQuery.isSuccess && !!(profileQuery.data as any)?.isAdmin;
  const purchase = usePurchaseShopItem();
  const starsPurchase = usePurchaseWithStars();
  const createRequest = useCreatePurchaseRequest();
  const myRequestsQuery = useListMyPurchaseRequests();
  const cancelRequest = useCancelMyPurchaseRequest();
  const allRequestsQuery = useListAllPurchaseRequests({ query: { queryKey: getListAllPurchaseRequestsQueryKey(), enabled: isAdmin } });
  const transitionRequest = useTransitionPurchaseRequest();
  // Manual grants can complete while the shop is already open. Refresh the
  // same inventory the equip endpoint checks, rather than trusting cached catalog flags.
  const inventoryQuery = useGetMyInventory({ query: { queryKey: getGetMyInventoryQueryKey(), refetchOnMount: 'always', refetchOnWindowFocus: 'always' } as any });
  // UX-002: manual grants can complete while the shop is open, but a 5s
  // unconditional refetchInterval also polled in background tabs. Poll the
  // same query via the visibility-aware interval instead (query key unchanged).
  useVisibilityAwareInterval(() => inventoryQuery.refetch(), 5_000);
  const equip = useEquipItem();
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string }>();
  const [section, setSection] = useState<string>('all');
  const [sheet, setSheet] = useState<any | null>(null);
  const catalog = (catalogQuery.data ?? []).map((item: any) => ({
    ...item,
    owned: (!item.kind || item.kind === 'cosmetic')
      ? inventoryQuery.data?.items?.find((ownedItem: any) => ownedItem.id === item.id)?.owned ?? item.owned
      : item.owned,
  }));
  const myRequests = myRequestsQuery.data ?? [];
  const adminRequests = allRequestsQuery.data ?? [];
  const visibleCatalog = section === 'all' ? catalog : catalog.filter((item: any) => item.section === section);
  const featured = catalog.filter((item: any) => item.featured);
  const buyWithStars = (item: any) => starsPurchase.mutate(
    { data: { itemId: item.id } },
    {
      onSuccess: (result) => {
        if (result.invoiceLink) window.open(result.invoiceLink, '_blank');
        setFeedback({ kind: 'success', message: t('shop.star_invoice') });
      },
      onError: (error) => setFeedback({ kind: 'error', message: errorText(error) }),
    },
  );
  const isEquipped = (item: any) => {
    const slot = EQUIP_SLOT_BY_CATEGORY[item.category];
    return !!slot && (inventoryQuery.data?.equipped as any)?.[slot] === item.id;
  };
  const equipItem = (item: any) => {
    equip.mutate(
      { data: { itemId: item.id } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getGetMyInventoryQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetMyProfileQueryKey() });
          setFeedback({ kind: 'success', message: t('shop.equipped', { item: item.name }) });
        },
        onError: (error) => setFeedback({ kind: 'error', message: errorText(error) }),
      },
    );
  };
  const buy = (item: any) => {
    if (item.owned) {
      setFeedback({ kind: 'success', message: t('shop.owned_msg') });
      return;
    }
    purchase.mutate(
      { itemId: item.id, data: { currency: item.currency as 'coins' | 'gems' } },
      {
        onSuccess: (result) => {
          queryClient.invalidateQueries({ queryKey: getGetShopCatalogQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetMyInventoryQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetMyProfileQueryKey() });
          setFeedback({ kind: 'success', message: result.message });
        },
        onError: (error) => setFeedback({ kind: 'error', message: errorText(error) }),
      },
    );
  };
  const requestPurchase = (item: any, currency: 'TON' | 'MANUAL') => {
    createRequest.mutate(
      { data: { productKey: item.id, currency } },
      {
        onSuccess: (request) => {
          setSheet(null);
          queryClient.invalidateQueries({ queryKey: getListMyPurchaseRequestsQueryKey() });
          setFeedback({ kind: 'success', message: t('shop.request_created', { code: request.requestCode }) });
        },
        onError: (error) => setFeedback({ kind: 'error', message: errorText(error) }),
      },
    );
  };
  const cancelMyRequest = (requestCode: string) => {
    cancelRequest.mutate(
      { requestCode },
      {
        onSuccess: (result) => {
          queryClient.invalidateQueries({ queryKey: getListMyPurchaseRequestsQueryKey() });
          setFeedback({ kind: 'success', message: result.message });
        },
        onError: (error) => setFeedback({ kind: 'error', message: errorText(error) }),
      },
    );
  };
  const transition = (requestCode: string, status: string) => {
    transitionRequest.mutate(
      { requestCode, data: { status } },
      {
        onSuccess: (result) => {
          queryClient.invalidateQueries({ queryKey: getListAllPurchaseRequestsQueryKey() });
          queryClient.invalidateQueries({ queryKey: getListMyPurchaseRequestsQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetShopCatalogQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetMyInventoryQueryKey() });
          setFeedback({ kind: 'success', message: result.message });
        },
        onError: (error) => setFeedback({ kind: 'error', message: errorText(error) }),
      },
    );
  };
  return (
    <Shell contentLock>
      <PageHeader className="reveal mb-8 flex-col gap-5 lg:flex-row lg:items-end" eyebrow={t('shop.eyebrow')} title={t('shop.hero_title')} subtitle={t('shop.hero_desc')} action={<div className="flex items-center gap-2 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-4 py-3 text-xs font-bold"><Coins size={16} className="text-[hsl(var(--primary))]" /> {formatNumber(profileQuery.data?.coins)} <span className="mx-1 text-[hsl(var(--border))]">·</span><Gem size={16} className="text-[hsl(var(--accent))]" /> {formatNumber(profileQuery.data?.gems)}</div>} />
      {/* UI-3/CONS-002: Shop featured banner uses the shared dark panel (crest + khatam)
          to match Home's featured-event identity; product grids and request tables stay
          on light surface panels below. */}
      <Panel variant="dark" crest khatam padding="p-6 sm:p-8" className="reveal-2 mb-7 text-[hsl(var(--sidebar-foreground))]"><div className="relative flex flex-col justify-between gap-5 sm:flex-row sm:items-end"><div><div className="mb-2 flex items-center gap-2 text-xs font-bold text-[hsl(var(--primary))]"><Sparkles size={15} />{t('home.today_picks')}</div><h2 className="font-display text-3xl">{featured.length > 0 ? featured[0].name : t('home.hero_headline')}</h2><p className="mt-2 max-w-md text-sm leading-7 text-[hsl(var(--sidebar-foreground)/.6)]">{featured.length > 0 ? featured[0].description : t('shop.limited_desc')}</p></div><div className="flex items-center gap-2 text-xs text-[hsl(var(--sidebar-foreground)/.55)]"><CalendarDays size={15} />{t('home.event_refresh')}</div></div></Panel>
      <div className="mb-6 flex flex-wrap gap-1.5 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-1.5">{SHOP_SECTION_TABS.map((tab) => <button key={tab.key} data-testid={`tab-shop-${tab.key}`} onClick={() => setSection(tab.key)} className={`rounded-xl px-3.5 py-2 text-xs font-extrabold transition-colors ${section === tab.key ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]' : 'text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))]'}`}>{t(tab.label)}</button>)}</div>
      {catalogQuery.isError ? <ErrorBanner message={t('shop.load_error')} onRetry={() => catalogQuery.refetch()} /> : catalogQuery.isLoading ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[1, 2, 3, 4, 5, 6].map((n) => <Skeleton key={n} className="h-64" />)}</div> : (
        <>
          {section === 'all' && visibleCatalog.some((item: any) => item.kind && item.kind !== 'cosmetic') && <div className="mb-6"><PageEyebrow className="mb-2">{t('shop.packs_eyebrow')}</PageEyebrow><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{visibleCatalog.filter((item: any) => item.kind && item.kind !== 'cosmetic').map((item: any) => <ProductCard key={item.id} item={item} onOpenSheet={() => setSheet(item)} />)}</div></div>}
          {visibleCatalog.filter((item: any) => !(section === 'all' && item.kind && item.kind !== 'cosmetic')).length === 0
            ? <EmptyBlock className="p-6 text-xs text-[hsl(var(--muted-foreground))]">{t('shop.catalog_empty')}</EmptyBlock>
            : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{visibleCatalog.filter((item: any) => !(section === 'all' && item.kind && item.kind !== 'cosmetic')).map((item: any) => <ProductCard key={item.id} item={item} isEquipped={isEquipped(item)} onEquip={() => equipItem(item)} onBuy={() => buy(item)} onBuyStars={() => buyWithStars(item)} onOpenSheet={() => setSheet(item)} purchasePending={purchase.isPending} starsPending={starsPurchase.isPending} />)}</div>}
        </>
      )}
      <Panel variant="surface" padding="p-5 sm:p-7" className="reveal-2 mt-9">
        <PageHeader size="section" eyebrow={<span className="flex items-center gap-2"><MessageCircle size={13} /> {t('shop.my_requests_eyebrow')}</span>} title={t('shop.my_requests_title')} subtitle={t('shop.my_requests_desc')} />
        {myRequestsQuery.isError && <ErrorBanner message={t('error.load')} onRetry={() => myRequestsQuery.refetch()} />}
        {myRequestsQuery.isLoading && [1, 2].map((n) => <Skeleton key={n} className="h-16" />)}
        {myRequests.length === 0 && !myRequestsQuery.isLoading && !myRequestsQuery.isError && <EmptyBlock className="p-5 text-xs text-[hsl(var(--muted-foreground))]">{t('shop.requests_empty')}</EmptyBlock>}
        <div className="space-y-2">{myRequests.map((request: any) => <div key={request.id} data-testid={`request-${request.requestCode}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3.5"><div className="min-w-0"><div className="flex items-center gap-2"><span className="rounded-lg bg-[hsl(var(--muted))] px-2 py-0.5 text-[10px] font-black">#{request.requestCode}</span><RequestStateChip status={request.status} /></div><div className="mt-1.5 truncate text-xs font-bold">{request.productName}</div><div className="mt-0.5 text-[10px] text-[hsl(var(--muted-foreground))]">{request.currency} · {formatNumber(request.price)} · {new Date(request.createdAt).toLocaleDateString('fa-IR')}</div></div>{['pending', 'contacted'].includes(request.status) && <button data-testid={`button-cancel-request-${request.requestCode}`} disabled={cancelRequest.isPending} onClick={() => cancelMyRequest(request.requestCode)} className="rounded-xl border border-[hsl(var(--border))] px-3 py-2 text-[10px] font-bold text-[hsl(var(--muted-foreground))] disabled:opacity-50">{t('shop.cancel')}</button>}</div>)}</div>
      </Panel>
      {profileQuery.isSuccess && isAdmin && <Panel variant="surface" padding="p-5 sm:p-7" className="reveal-2 mt-7 border-[hsl(var(--accent)/.4)]">
        <PageHeader size="section" eyebrow={<span className="flex items-center gap-2"><ShieldCheck size={13} /> {t('shop.requests_admin_eyebrow')}</span>} title={t('shop.requests_admin_title')} subtitle={t('shop.requests_admin_desc')} />
        <div className="space-y-2">
          {allRequestsQuery.isLoading && [1, 2].map((n) => <Skeleton key={n} className="h-16" />)}
          {adminRequests.length === 0 && !allRequestsQuery.isLoading && !allRequestsQuery.isError && <EmptyBlock className="p-5 text-xs text-[hsl(var(--muted-foreground))]">{t('shop.requests_admin_empty')}</EmptyBlock>}
          {allRequestsQuery.isError && <ErrorBanner message={t('error.load')} onRetry={() => allRequestsQuery.refetch()} />}{adminRequests.map((request: any) => <div key={request.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[hsl(var(--border))] p-3.5"><div className="min-w-0"><div className="flex items-center gap-2"><span className="rounded-lg bg-[hsl(var(--muted))] px-2 py-0.5 text-[10px] font-black">#{request.requestCode}</span><RequestStateChip status={request.status} /></div><div className="mt-1.5 truncate text-xs font-bold">{request.productName} · {request.displayName}</div><div className="mt-0.5 text-[10px] text-[hsl(var(--muted-foreground))]">{request.currency} · {formatNumber(request.price)} · {request.username ? `@${request.username}` : '—'}</div></div>{['pending', 'contacted', 'approved'].includes(request.status) && <div className="flex flex-wrap gap-1.5">{[['contacted', 'shop.transition_contacted'], ['approved', 'shop.transition_approved'], ['completed', 'shop.transition_completed'], ['rejected', 'shop.transition_rejected'], ['cancelled', 'shop.transition_cancelled']] .filter(([next]) => next !== request.status).map(([next, label]) => <button key={next} data-testid={`button-admin-${next}-${request.requestCode}`} disabled={transitionRequest.isPending} onClick={() => transition(request.requestCode, next)} className={`rounded-lg px-2.5 py-1.5 text-[10px] font-extrabold ${next === 'completed' ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]' : 'border border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))]'} disabled:opacity-50`}>{t(label)}</button>)}</div>}</div>)}</div>
      </Panel>}
      {sheet && <PaymentSheet item={sheet} pending={createRequest.isPending || starsPurchase.isPending} onClose={() => setSheet(null)} onStars={() => { buyWithStars(sheet); setSheet(null); }} onRequest={(currency) => requestPurchase(sheet, currency)} />}
      {feedback && <Feedback {...feedback} onClose={() => setFeedback(undefined)} />}
    </Shell>
  );
}

function ProductCard({ item, isEquipped, onEquip, onBuy, onBuyStars, onOpenSheet, purchasePending, starsPending }: { item: any; isEquipped?: boolean; onEquip?: () => void; onBuy?: () => void; onBuyStars?: () => void; onOpenSheet: () => void; purchasePending?: boolean; starsPending?: boolean }) {
  const t = useT();
  const isCosmetic = !item.kind || item.kind === 'cosmetic';
  return <article data-item-id={item.id} className="panel-surface group relative overflow-hidden rounded-2xl border border-[hsl(42_82%_58%/.3)] transition-transform hover:-translate-y-1">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[hsl(42_88%_62%/.65)] to-transparent" />
      <div className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.07]" />
    <div className={`relative flex h-36 items-center justify-center ${item.category === 'میز' ? 'table-felt' : 'shop-art-stage'}`}>
      {item.image ? <img src={item.image} alt={item.name} className="h-full w-full object-contain" loading="lazy" /> : <span className="px-4 text-center text-xs text-[hsl(var(--muted-foreground))]">{t('shop.asset_unavailable')}</span>}
      <div className="absolute right-3 top-3 rounded-lg bg-[hsl(var(--card)/.88)] px-2 py-1 text-[9px] font-bold text-[hsl(var(--accent))]">{item.rarity}</div>
      {item.featured && <div className="absolute left-3 top-3 rounded-lg bg-[hsl(var(--primary))] px-2 py-1 text-[9px] font-extrabold text-[hsl(var(--primary-foreground))]">{t('home.today_picks')}</div>}
      {item.kind === 'bundle' && item.originalStarsPrice ? <div className="absolute bottom-3 left-3 rounded-lg bg-emerald-600 px-2 py-1 text-[9px] font-extrabold text-white">{t('shop.discount', { n: formatNumber(Math.round((1 - item.starsPrice / item.originalStarsPrice) * 100)) })}</div> : null}
    </div>
    <div className="p-4">
      <div className="text-[10px] font-bold text-[hsl(var(--muted-foreground))]">{item.category}</div>
      <h2 className="mt-1 text-sm font-extrabold">{item.name}</h2>
      <p className="mt-2 min-h-10 text-xs leading-5 text-[hsl(var(--muted-foreground))]">{item.description}</p>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[hsl(var(--border))] pt-3">
        <div className="flex flex-wrap items-center gap-1.5 text-sm font-extrabold">
          {item.currency === 'coins' && isCosmetic && <span className="flex items-center gap-1"><Coins size={15} className="text-[hsl(var(--primary))]" />{formatNumber(item.price)}</span>}
          {item.currency === 'gems' && isCosmetic && <span className="flex items-center gap-1"><Gem size={15} className="text-[hsl(var(--accent))]" />{formatNumber(item.price)}</span>}
          {item.coinsAmount ? <span className="flex items-center gap-1"><Coins size={15} className="text-[hsl(var(--primary))]" />{formatNumber(item.coinsAmount)}</span> : null}
          {item.gemsAmount ? <span className="flex items-center gap-1"><Gem size={15} className="text-[hsl(var(--accent))]" />{formatNumber(item.gemsAmount)}</span> : null}
          {item.starsPrice ? <span className={`flex items-center gap-1 text-[11px] font-extrabold ${item.kind === 'bundle' && item.originalStarsPrice ? '' : 'text-amber-600 dark:text-amber-400'}`}><Star size={12} className="fill-amber-400 text-amber-500" />{item.kind === 'bundle' && item.originalStarsPrice ? <span className="mr-1 text-[10px] font-bold text-[hsl(var(--muted-foreground))] line-through">{formatNumber(item.originalStarsPrice)}</span> : null}{formatNumber(item.starsPrice)}</span> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isCosmetic && item.currency !== 'xtr' && <PrimaryButton testid={`button-buy-${item.id}`} disabled={purchasePending || item.owned} onClick={onBuy} className="px-3 py-2 disabled:cursor-not-allowed">{item.owned ? t('shop.owned') : purchasePending ? t('home.reward_claiming') : t('room.add')}</PrimaryButton>}
          {isCosmetic && item.owned && EQUIPPABLE_CATEGORIES.includes(item.category) && <button data-testid={`button-equip-${item.id}`} disabled={isEquipped} onClick={onEquip} className="rounded-xl border border-[hsl(var(--accent)/.5)] bg-[hsl(var(--accent)/.12)] px-3 py-2 text-xs font-extrabold text-[hsl(var(--accent))] disabled:cursor-not-allowed disabled:opacity-60">{isEquipped ? t('shop.worn') : t('shop.wear')}</button>}
          {(item.starsPrice || item.kind !== undefined) && !item.owned && <button data-testid={`button-buy-stars-${item.id}`} disabled={starsPending} onClick={item.starsPrice ? onBuyStars : undefined} className="rounded-xl border border-amber-400/60 bg-amber-50 px-2.5 py-2 text-[10px] font-extrabold text-amber-700 disabled:opacity-50 dark:bg-amber-950 dark:text-amber-300"><Star size={12} className="inline fill-amber-400 text-amber-500" /> {t('common.star')}</button>}
          {!item.owned && <button data-testid={`button-pay-options-${item.id}`} onClick={onOpenSheet} className="rounded-xl border border-[hsl(var(--border))] px-2.5 py-2 text-[10px] font-bold text-[hsl(var(--muted-foreground))]">{t('shop.pay_options')}</button>}
        </div>
      </div>
    </div>
  </article>;
}
