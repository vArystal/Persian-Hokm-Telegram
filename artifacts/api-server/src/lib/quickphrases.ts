/**
 * Phase 26: quick-phrase chat packs.
 *
 * Players can equip one phrase pack (a shop cosmetic). While seated at a table,
 * the pack's pre-approved short phrases show up as a one-tap picker — canned
 * text that never passes through the profanity filter (it is authored here,
 * server-side), which sidesteps needing a bigger moderation surface for chat.
 *
 * The pack ids must match the shop item ids in routes/hokm.ts
 * (category "بسته‌ی جمله‌ها").
 */

/** Pack id -> pre-approved phrases, in picker order. */
export const PHRASE_PACKS: Record<string, string[]> = {
  "phrases-friendly": [
    "سلام به همه!",
    "بازی خوبی داشته باشیم",
    "آفرین، چه دستی!",
    "ممنون یار گرامی",
    "موفق باشی",
    "به سلامت!",
  ],
  "phrases-competitive": [
    "حکم رو با دقت ببین",
    "حواست جمع باشه، نوبت منه",
    "این دست مال ماست",
    "کوت شد، ببخشید!",
    "فشار بیاد!",
    "دست رو ببُر، تمامش کن",
  ],
};

/**
 * Wire format for a quick phrase: `<packId>:<index>` (e.g. "phrases-friendly:0").
 * Only the pack the viewer actually has equipped is accepted, so a player
 * can never inject arbitrary text through the phrase channel.
 */
export function resolveQuickPhrase(
  phraseId: string,
  equippedPackId: string | null | undefined,
): string | null {
  if (!equippedPackId) return null;
  const separator = phraseId.indexOf(":");
  if (separator <= 0) return null;
  const packId = phraseId.slice(0, separator);
  if (packId !== equippedPackId) return null;
  const index = Number(phraseId.slice(separator + 1));
  const phrases = PHRASE_PACKS[equippedPackId];
  if (!phrases || !Number.isInteger(index) || index < 0 || index >= phrases.length) return null;
  return phrases[index];
}

/** Phrases the viewer's equipped pack offers (empty = no pack equipped). */
export function quickPhrasesFor(
  equippedPackId: string | null | undefined,
): string[] {
  if (!equippedPackId) return [];
  return PHRASE_PACKS[equippedPackId] ?? [];
}
