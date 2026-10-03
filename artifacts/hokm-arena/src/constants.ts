import { Home as HomeIcon, LayoutGrid, Medal, ShoppingBag, Trophy, Users, Zap } from 'lucide-react';

// Top-level constants shared across screens. Extracted from App.tsx (wave 1).

export const navItems = [
  { href: '/', label: 'میدان اصلی', icon: HomeIcon },
  { href: '/rooms', label: 'اتاق‌ها', icon: LayoutGrid },
  { href: '/shop', label: 'بازارچه', icon: ShoppingBag },
  { href: '/rankings', label: 'نردبان', icon: Trophy },
  { href: '/profile', label: 'پروفایل من', icon: Medal },
];

export const HERO_MOTES = [
  { l: '12%', w: 5, o: 0.7, d: 9 }, { l: '30%', w: 3, o: 0.5, d: 12 }, { l: '52%', w: 6, o: 0.8, d: 10 },
  { l: '68%', w: 3, o: 0.55, d: 13 }, { l: '82%', w: 5, o: 0.7, d: 11 }, { l: '45%', w: 2.5, o: 0.45, d: 14 },
];

export const LADDER_PERIODS = [
  { key: 'all', label: 'همه‌ی زمان‌ها' },
  { key: 'daily', label: 'روزانه' },
  { key: 'weekly', label: 'هفتگی' },
  { key: 'monthly', label: 'ماهانه' },
] as const;
export type LadderPeriodKey = (typeof LADDER_PERIODS)[number]['key'];

export const EQUIPPABLE_CATEGORIES = ['پشت کارت', 'میز', 'قاب آواتار', 'حباب گفتگو', 'جشن کوت', 'لوازم میز', 'بسته‌ی جمله‌ها', 'بنر پروفایل'];
export const EQUIP_SLOT_BY_CATEGORY: Record<string, 'cardBack' | 'table' | 'frame' | 'chatBubble' | 'kootEffect' | 'tableProp' | 'phrasePack' | 'banner'> = {
  'پشت کارت': 'cardBack',
  'میز': 'table',
  'قاب آواتار': 'frame',
  'حباب گفتگو': 'chatBubble',
  'جشن کوت': 'kootEffect',
  // Phase 26 slots
  'لوازم میز': 'tableProp',
  'بسته‌ی جمله‌ها': 'phrasePack',
  'بنر پروفایل': 'banner',
};
/** Phase 26: display names for the table-prop chips (server ids -> label). */
export const TABLE_PROP_NAMES: Record<string, string> = {
  'prop-samovar': 'سماور و قوری',
  'prop-tea-glass': 'استکان چای',
};

export const SHOP_SECTION_TABS = [
  { key: 'all', label: 'همه' },
  { key: 'tables', label: 'میزها' },
  { key: 'card_models', label: 'مدل کارت' },
  { key: 'currency', label: 'سکه و الماس' },
  { key: 'bundles', label: 'بسته‌های ویژه' },
  { key: 'more', label: 'آرایش بازیکن' },
] as const;

export const REQUEST_STATE_LABELS: Record<string, { label: string; cls: string }> = {
  pending: { label: 'در انتظار بررسی', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' },
  contacted: { label: 'در گفت‌وگو با مدیریت', cls: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300' },
  approved: { label: 'تأیید شد — در انتظار پرداخت', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-400' },
  completed: { label: 'تحویل شد', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-400' },
  rejected: { label: 'رد شد', cls: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-400' },
  cancelled: { label: 'لغو شد', cls: 'bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]' },
};

export type SetupMode = 'quick' | 'ranked' | 'friends';

export const SETUP_MODES: { id: SetupMode; label: string; Icon: typeof Zap }[] = [
  { id: 'quick', label: 'play.quick_title', Icon: Zap },
  { id: 'ranked', label: 'play.ranked_title', Icon: Trophy },
  { id: 'friends', label: 'play.friends_title', Icon: Users },
];
