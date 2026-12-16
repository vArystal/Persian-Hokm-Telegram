export const apiBaseUrl = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '') ?? '';

import { Trophy, Users, Zap } from 'lucide-react';

// Top-level constants shared across screens. Extracted from App.tsx (wave 1).

export const HERO_MOTES = [
  { l: '12%', w: 5, o: 0.7, d: 9 }, { l: '30%', w: 3, o: 0.5, d: 12 }, { l: '52%', w: 6, o: 0.8, d: 10 },
  { l: '68%', w: 3, o: 0.55, d: 13 }, { l: '82%', w: 5, o: 0.7, d: 11 }, { l: '45%', w: 2.5, o: 0.45, d: 14 },
];

export const LADDER_PERIODS = [
  { key: 'all', label: 'rankings.period_all' },
  { key: 'daily', label: 'rankings.period_daily' },
  { key: 'weekly', label: 'rankings.period_weekly' },
  { key: 'monthly', label: 'rankings.period_monthly' },
] as const;
export type LadderPeriodKey = (typeof LADDER_PERIODS)[number]['key'];

export const EQUIPPABLE_CATEGORIES = ['پشت کارت', 'دستهٔ ورق', 'میز', 'قاب آواتار', 'حباب گفتگو', 'جشن کوت', 'لوازم میز', 'بسته‌ی جمله‌ها', 'بنر پروفایل'];
export const EQUIP_SLOT_BY_CATEGORY: Record<string, 'cardBack' | 'cardDeck' | 'table' | 'frame' | 'chatBubble' | 'kootEffect' | 'tableProp' | 'phrasePack' | 'banner'> = {
  'پشت کارت': 'cardBack',
  'دستهٔ ورق': 'cardDeck',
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
  'prop-samovar': 'table_prop.samovar',
  'prop-tea-glass': 'table_prop.tea_glass',
};

export const SHOP_SECTION_TABS = [
  { key: 'all', label: 'shop.tab_all' },
  { key: 'tables', label: 'shop.tab_tables' },
  { key: 'card_models', label: 'shop.tab_card_models' },
  { key: 'currency', label: 'shop.tab_currency' },
  { key: 'bundles', label: 'shop.tab_bundles' },
  { key: 'more', label: 'shop.tab_more' },
] as const;

export const REQUEST_STATE_LABELS: Record<string, { label: string; cls: string }> = {
  pending: { label: 'shop.state_pending', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' },
  contacted: { label: 'shop.state_contacted', cls: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300' },
  approved: { label: 'shop.state_approved', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-400' },
  completed: { label: 'shop.state_completed', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-400' },
  rejected: { label: 'shop.state_rejected', cls: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-400' },
  cancelled: { label: 'shop.state_cancelled', cls: 'bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]' },
};

export type SetupMode = 'quick' | 'ranked' | 'friends';

export const SETUP_MODES: { id: SetupMode; label: string; Icon: typeof Zap }[] = [
  { id: 'quick', label: 'play.quick_title', Icon: Zap },
  { id: 'ranked', label: 'play.ranked_title', Icon: Trophy },
  { id: 'friends', label: 'play.friends_title', Icon: Users },
];
