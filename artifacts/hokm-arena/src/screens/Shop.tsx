import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Coins, Gem, MessageCircle, ShieldCheck, Sparkles, Star } from 'lucide-react';
import { getGetMyProfileQueryKey, getGetShopCatalogQueryKey, useGetMyProfile, useGetShopCatalog, useGetMyInventory, useEquipItem, getGetMyInventoryQueryKey, usePurchaseShopItem, usePurchaseWithStars, useCreatePurchaseRequest, useListMyPurchaseRequests, useCancelMyPurchaseRequest, useListAllPurchaseRequests, useTransitionPurchaseRequest, getListMyPurchaseRequestsQueryKey, getListAllPurchaseRequestsQueryKey } from '@workspace/api-client-react';
import { useT } from '@/i18n';
import { ErrorBanner } from '../components/ErrorBanner';
import { Skeleton } from '../components/Skeleton';
import { Feedback } from '../components/Feedback';
import { Shell } from '../components/Shell';
import { errorText, formatNumber } from '../lib/format';
import { EQUIP_SLOT_BY_CATEGORY, EQUIPPABLE_CATEGORIES, SHOP_SECTION_TABS, REQUEST_STATE_LABELS } from '../constants';


function RequestStateChip({ status }: { status: string }) {
  const state = REQUEST_STATE_LABELS[status] ?? { label: status, cls: 'bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]' };
  return <span className={`rounded-lg px-2 py-0.5 text-[9px] font-extrabold ${state.cls}`}>{state.label}</span>;
}

/** Payment sheet (spec §5-§12): Stars direct, TON, or contact-admin. */
function PaymentSheet({ item, onClose, onStars, onRequest, pending }: { item: any; onClose: () => void; onStars: () => void; onRequest: (currency: 'TON' | 'MANUAL') => void; pending: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[hsl(var(--sidebar)/.55)] p-5 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-sm rounded-3xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-6 shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <div className="mb-1 text-[10px] font-bold tracking-[.18em] text-[hsl(var(--accent))]">پرداخت</div>
        <h2 className="font-display text-2xl">{item.name}</h2>
        {item.image && <img src={item.image} alt={item.name} className="mt-3 h-52 w-full rounded-xl object-contain" />}
        <p className="mt-2 text-xs leading-6 text-[hsl(var(--muted-foreground))]">{item.description}</p>
        {item.starsPrice ? (
          <button data-testid={`sheet-stars-${item.id}`} disabled={pending} onClick={onStars} className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 px-4 py-3 text-sm font-extrabold text-amber-950 disabled:opacity-50"><Star size={16} className="fill-amber-900" /> پرداخت با ستاره تلگرام · {formatNumber(item.starsPrice)} ستاره</button>
        ) : null}
        <button data-testid={`sheet-ton-${item.id}`} disabled={pending} onClick={() => onRequest('TON')} className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-2xl border border-[hsl(var(--border))] px-4 py-3 text-sm font-bold disabled:opacity-50"><Gem size={15} className="text-[hsl(var(--accent))]" /> پرداخت با TON (توکن تلگرام)</button>
        <button data-testid={`sheet-manual-${item.id}`} disabled={pending} onClick={() => onRequest('MANUAL')} className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-2xl border border-[hsl(var(--border))] px-4 py-3 text-sm font-bold disabled:opacity-50"><MessageCircle size={15} className="text-[hsl(var(--accent))]" /> تماس با مدیریت برای پرداخت</button>
        <p className="mt-4 text-[10px] leading-5 text-[hsl(var(--muted-foreground))]">با انتخاب TON یا تماس با مدیریت، یک درخواست رسمی با کد پیگیری ساخته می‌شود و مدیریت در تلگرام پیگیری می‌کند. کالید فقط بعد از تأیید پرداخت تحویل داده می‌شود.</p>
        <button onClick={onClose} className="mt-4 w-full rounded-xl border border-[hsl(var(--border))] px-4 py-2.5 text-xs font-bold text-[hsl(var(--muted-foreground))]">بستن</button>
      </div>
    </div>
  );
}

export function Shop() {
  const t = useT();
  const catalogQuery = useGetShopCatalog();
  const profileQuery = useGetMyProfile();
  // Non-admins must never hit the admin purchase-request endpoint (403 noise in console).
  const isAdmin = !!(profileQuery.data as any)?.isAdmin;
  const purchase = usePurchaseShopItem();
  const starsPurchase = usePurchaseWithStars();
  const createRequest = useCreatePurchaseRequest();
  const myRequestsQuery = useListMyPurchaseRequests();
  const cancelRequest = useCancelMyPurchaseRequest();
  const allRequestsQuery = useListAllPurchaseRequests({ query: { queryKey: getListAllPurchaseRequestsQueryKey(), enabled: isAdmin } });
  const transitionRequest = useTransitionPurchaseRequest();
  // Manual grants can complete while the shop is already open. Refresh the
  // same inventory the equip endpoint checks, rather than trusting cached catalog flags.
  const inventoryQuery = useGetMyInventory({ query: { queryKey: getGetMyInventoryQueryKey(), refetchOnMount: 'always', refetchOnWindowFocus: 'always', refetchInterval: 5000 } as any });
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
          setFeedback({ kind: 'success', message: `درخواست #${request.requestCode} ساخته شد. مدیریت در تلگرام پیگیری می‌کند و وضعیت را همین‌جا می‌بینی.` });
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
    <Shell>
      <div className="reveal mb-8 flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
        <div><div className="mb-2 text-[10px] font-extrabold tracking-[.2em] text-[hsl(var(--accent))]">{t('shop.eyebrow')}</div><h1 className="font-display text-4xl">{t('shop.hero_title')}</h1><p className="mt-2 max-w-xl text-sm leading-7 text-[hsl(var(--muted-foreground))]">{t('shop.hero_desc')}</p></div>
        <div className="flex items-center gap-2 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-4 py-3 text-xs font-bold"><Coins size={16} className="text-[hsl(var(--primary))]" /> {formatNumber(profileQuery.data?.coins)} <span className="mx-1 text-[hsl(var(--border))]">·</span><Gem size={16} className="text-[hsl(var(--accent))]" /> {formatNumber(profileQuery.data?.gems)}</div>
      </div>
      <section className="reveal-2 mb-7 rounded-[26px] bg-[hsl(var(--sidebar))] p-6 text-[hsl(var(--sidebar-foreground))] sm:p-8"><div className="pattern-girih absolute opacity-10" /><div className="relative flex flex-col justify-between gap-5 sm:flex-row sm:items-end"><div><div className="mb-2 flex items-center gap-2 text-xs font-bold text-[hsl(var(--primary))]"><Sparkles size={15} />{t('home.today_picks')}</div><h2 className="font-display text-3xl">{featured.length > 0 ? featured[0].name : t('home.hero_headline')}</h2><p className="mt-2 max-w-md text-sm leading-7 text-[hsl(var(--sidebar-foreground)/.6)]">{featured.length > 0 ? featured[0].description : t('shop.limited_desc')}</p></div><div className="flex items-center gap-2 text-xs text-[hsl(var(--sidebar-foreground)/.55)]"><CalendarDays size={15} />{t('home.event_refresh')}</div></div></section>
      <div className="mb-6 flex flex-wrap gap-1.5 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-1.5">{SHOP_SECTION_TABS.map((tab) => <button key={tab.key} data-testid={`tab-shop-${tab.key}`} onClick={() => setSection(tab.key)} className={`rounded-xl px-3.5 py-2 text-xs font-extrabold transition-colors ${section === tab.key ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]' : 'text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))]'}`}>{tab.label}</button>)}</div>
      {catalogQuery.isError ? <ErrorBanner message="اتصال برقرار نشد؛ فروشگاه را دوباره بخوان." onRetry={() => catalogQuery.refetch()} /> : catalogQuery.isLoading ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[1, 2, 3, 4, 5, 6].map((n) => <Skeleton key={n} className="h-64" />)}</div> : (
        <>
          {section === 'all' && visibleCatalog.some((item: any) => item.kind && item.kind !== 'cosmetic') && <div className="mb-6"><div className="mb-2 text-[10px] font-extrabold tracking-[.18em] text-[hsl(var(--accent))]">بسته‌های ویژه و ارز میدان</div><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{visibleCatalog.filter((item: any) => item.kind && item.kind !== 'cosmetic').map((item: any) => <ProductCard key={item.id} item={item} onOpenSheet={() => setSheet(item)} />)}</div></div>}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{visibleCatalog.filter((item: any) => !(section === 'all' && item.kind && item.kind !== 'cosmetic')).map((item: any) => <ProductCard key={item.id} item={item} isEquipped={isEquipped(item)} onEquip={() => equipItem(item)} onBuy={() => buy(item)} onBuyStars={() => buyWithStars(item)} onOpenSheet={() => setSheet(item)} purchasePending={purchase.isPending} starsPending={starsPurchase.isPending} />)}</div>
        </>
      )}
      <section className="reveal-2 mt-9 rounded-3xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5 sm:p-7">
        <div className="mb-4"><div className="mb-1 flex items-center gap-2 text-[10px] font-bold tracking-[.18em] text-[hsl(var(--accent))]"><MessageCircle size={13} /> درخواست‌های خرید من</div><h2 className="font-display text-2xl">پیگیری خریدها</h2><p className="mt-2 text-xs text-[hsl(var(--muted-foreground))]">پرداخت‌های TON و مدیریت-محور این‌جا دنبال می‌شوند؛ وضعیت هر درخواست واقعی است.</p></div>
        {myRequestsQuery.isLoading && <Skeleton className="h-16" />}
        {myRequests.length === 0 && !myRequestsQuery.isLoading && <div className="rounded-xl border border-dashed border-[hsl(var(--border))] p-5 text-center text-xs text-[hsl(var(--muted-foreground))]">هنوز درخواست خریدی نداری. برای پرداخت با TON یا کمک مدیریت، از دکمه‌ی «گزینه‌های پرداخت» روی هر محصول شروع کن.</div>}
        <div className="space-y-2">{myRequests.map((request: any) => <div key={request.id} data-testid={`request-${request.requestCode}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-3.5"><div className="min-w-0"><div className="flex items-center gap-2"><span className="rounded-lg bg-[hsl(var(--muted))] px-2 py-0.5 text-[10px] font-black">#{request.requestCode}</span><RequestStateChip status={request.status} /></div><div className="mt-1.5 truncate text-xs font-bold">{request.productName}</div><div className="mt-0.5 text-[10px] text-[hsl(var(--muted-foreground))]">{request.currency} · {formatNumber(request.price)} · {new Date(request.createdAt).toLocaleDateString('fa-IR')}</div></div>{['pending', 'contacted'].includes(request.status) && <button data-testid={`button-cancel-request-${request.requestCode}`} disabled={cancelRequest.isPending} onClick={() => cancelMyRequest(request.requestCode)} className="rounded-xl border border-[hsl(var(--border))] px-3 py-2 text-[10px] font-bold text-[hsl(var(--muted-foreground))] disabled:opacity-50">لغو</button>}</div>)}</div>
      </section>
      {isAdmin && <section className="reveal-2 mt-7 rounded-3xl border border-[hsl(var(--accent)/.4)] bg-[hsl(var(--card))] p-5 sm:p-7">
        <div className="mb-4"><div className="mb-1 flex items-center gap-2 text-[10px] font-bold tracking-[.18em] text-[hsl(var(--accent))]"><ShieldCheck size={13} /> پنل مدیریت خریدها</div><h2 className="font-display text-2xl">درخواست‌های همه‌ی بازیکنان</h2><p className="mt-2 text-xs text-[hsl(var(--muted-foreground))]">وضعیت‌ها همان ماشین حالت تلگرام‌بات هستند؛ «تحویل شد» کالا را به بازیکن می‌دهد.</p></div>
        <div className="space-y-2">{adminRequests.length === 0 && <div className="rounded-xl border border-dashed border-[hsl(var(--border))] p-5 text-center text-xs text-[hsl(var(--muted-foreground))]">درخواستی نیست.</div>}{adminRequests.map((request: any) => <div key={request.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[hsl(var(--border))] p-3.5"><div className="min-w-0"><div className="flex items-center gap-2"><span className="rounded-lg bg-[hsl(var(--muted))] px-2 py-0.5 text-[10px] font-black">#{request.requestCode}</span><RequestStateChip status={request.status} /></div><div className="mt-1.5 truncate text-xs font-bold">{request.productName} · {request.displayName}</div><div className="mt-0.5 text-[10px] text-[hsl(var(--muted-foreground))]">{request.currency} · {formatNumber(request.price)} · {request.username ? `@${request.username}` : '—'}</div></div>{['pending', 'contacted', 'approved'].includes(request.status) && <div className="flex flex-wrap gap-1.5">{[['contacted', 'پیگیری'], ['approved', 'تأیید'], ['completed', 'تحویل'], ['rejected', 'رد'], ['cancelled', 'لغو']] .filter(([next]) => next !== request.status).map(([next, label]) => <button key={next} data-testid={`button-admin-${next}-${request.requestCode}`} disabled={transitionRequest.isPending} onClick={() => transition(request.requestCode, next)} className={`rounded-lg px-2.5 py-1.5 text-[10px] font-extrabold ${next === 'completed' ? 'bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]' : 'border border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))]'} disabled:opacity-50`}>{label}</button>)}</div>}</div>)}</div>
      </section>}
      {sheet && <PaymentSheet item={sheet} pending={createRequest.isPending || starsPurchase.isPending} onClose={() => setSheet(null)} onStars={() => { buyWithStars(sheet); setSheet(null); }} onRequest={(currency) => requestPurchase(sheet, currency)} />}
      {feedback && <Feedback {...feedback} onClose={() => setFeedback(undefined)} />}
    </Shell>
  );
}

function ProductCard({ item, isEquipped, onEquip, onBuy, onBuyStars, onOpenSheet, purchasePending, starsPending }: { item: any; isEquipped?: boolean; onEquip?: () => void; onBuy?: () => void; onBuyStars?: () => void; onOpenSheet: () => void; purchasePending?: boolean; starsPending?: boolean }) {
  const t = useT();
  const isCosmetic = !item.kind || item.kind === 'cosmetic';
  return <article data-item-id={item.id} className="group overflow-hidden rounded-3xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] shadow-sm transition-transform hover:-translate-y-1">
    <div className={`relative flex h-36 items-center justify-center ${item.category === 'میز' ? 'table-felt' : 'shop-art-stage'}`}>
      {item.image ? <img src={item.image} alt={item.name} className="h-full w-full object-contain" loading="lazy" /> : <span className="px-4 text-center text-xs text-[hsl(var(--muted-foreground))]">{t('shop.asset_unavailable')}</span>}
      <div className="absolute right-3 top-3 rounded-lg bg-[hsl(var(--card)/.88)] px-2 py-1 text-[9px] font-bold text-[hsl(var(--accent))]">{item.rarity}</div>
      {item.featured && <div className="absolute left-3 top-3 rounded-lg bg-[hsl(var(--primary))] px-2 py-1 text-[9px] font-extrabold text-[hsl(var(--primary-foreground))]">{t('home.today_picks')}</div>}
      {item.kind === 'bundle' && item.originalStarsPrice ? <div className="absolute bottom-3 left-3 rounded-lg bg-emerald-600 px-2 py-1 text-[9px] font-extrabold text-white">٪{formatNumber(Math.round((1 - item.starsPrice / item.originalStarsPrice) * 100))} تخفیف</div> : null}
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
          {isCosmetic && item.currency !== 'xtr' && <button data-testid={`button-buy-${item.id}`} disabled={purchasePending || item.owned} onClick={onBuy} className="rounded-xl bg-[hsl(var(--primary))] px-3 py-2 text-xs font-extrabold text-[hsl(var(--primary-foreground))] disabled:cursor-not-allowed disabled:opacity-45">{item.owned ? t('shop.owned') : purchasePending ? t('home.reward_claiming') : t('room.add')}</button>}
          {isCosmetic && item.owned && EQUIPPABLE_CATEGORIES.includes(item.category) && <button data-testid={`button-equip-${item.id}`} disabled={isEquipped} onClick={onEquip} className="rounded-xl border border-[hsl(var(--accent)/.5)] bg-[hsl(var(--accent)/.12)] px-3 py-2 text-xs font-extrabold text-[hsl(var(--accent))] disabled:cursor-not-allowed disabled:opacity-60">{isEquipped ? t('shop.worn') : t('shop.wear')}</button>}
          {(item.starsPrice || item.kind !== undefined) && !item.owned && <button data-testid={`button-buy-stars-${item.id}`} disabled={starsPending} onClick={item.starsPrice ? onBuyStars : undefined} className="rounded-xl border border-amber-400/60 bg-amber-50 px-2.5 py-2 text-[10px] font-extrabold text-amber-700 disabled:opacity-50 dark:bg-amber-950 dark:text-amber-300"><Star size={12} className="inline fill-amber-400 text-amber-500" /> {t('common.star')}</button>}
          {!item.owned && <button data-testid={`button-pay-options-${item.id}`} onClick={onOpenSheet} className="rounded-xl border border-[hsl(var(--border))] px-2.5 py-2 text-[10px] font-bold text-[hsl(var(--muted-foreground))]">گزینه‌های پرداخت</button>}
        </div>
      </div>
    </div>
  </article>;
}
