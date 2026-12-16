/**
 * Client-side mirror of the server's display-name filter
 * (artifacts/api-server/src/lib/moderation.ts). Kept in src/lib as DATA, not
 * UI copy, so the i18n guard never mistakes the banned vocabulary for
 * hardcoded Persian strings.
 *
 * The scan is bypass-resistant on purpose:
 *  1. fold Persian/Arabic variants and leetspeak,
 *  2. delete every non-letter (dots, spaces, dashes, digits, symbols, emoji),
 *  3. then match whole words (protects real names such as «کسری») plus any
 *     4+ letter term as a substring (catches glued evasions like «fuckyou»).
 */

export const BANNED_NAME_TERMS = [
  // Persian
  'کیر', 'کص', 'کس', 'کونی', 'کون', 'جنده', 'مادرجنده', 'قحبه', 'مادرقحبه',
  'حرومزاده', 'حرامزاده', 'عوضی', 'هرزه', 'پیس', 'ننه‌تو', 'ننت', 'دیوث',
  'گاییدن', 'گاییدم', 'گاییده', 'ساکزن', 'شهوت', 'لاشی', 'کثافت', 'پدرسگ',
  'کصکش', 'کیرکش', 'کونکش', 'کسکش', 'جندهزاده', 'خارکسه', 'مادرسگ',
  // English
  'fuck', 'fucking', 'fucker', 'motherfucker', 'shit', 'bullshit', 'bitch',
  'bastard', 'asshole', 'dick', 'pussy', 'cunt', 'whore', 'slut', 'retard',
  'nigger', 'nigga', 'faggot', 'rape', 'porn', 'nazi', 'hitler',
];

const LEET: Record<string, string> = {
  '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '9': 'g',
  '@': 'a', $: 's', '!': 'i', '|': 'i', '€': 'e', '¢': 'c', '©': 'c', '®': 'r',
  'ø': 'o', 'ł': 'l', 'ß': 'ss', 'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c',
};

export function normalizeNameText(text: string): string {
  return text
    .toLowerCase()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u200c\u200f\u200e]/g, '');
}

/** Bare-letters form used for the banned-term scan. */
export function canonicalizeName(text: string, foldLeet = true): string {
  let out = '';
  for (const rawChar of normalizeNameText(text)) {
    const char = foldLeet ? LEET[rawChar] ?? rawChar : rawChar;
    if (/\p{L}/u.test(char)) out += char;
  }
  return out;
}

function scanForms(text: string): string[] {
  return [...new Set([canonicalizeName(text, true), canonicalizeName(text, false)])].filter(Boolean);
}

const escapeRe = (term: string) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const PATTERNS = BANNED_NAME_TERMS.map((term) => {
  const folded = canonicalizeName(term);
  return { term: folded, whole: new RegExp(`(?<!\\p{L})${escapeRe(folded)}(?!\\p{L})`, 'u') };
});

export function isNameProfane(name: string): boolean {
  const forms = scanForms(name);
  if (forms.length === 0) return false;
  return forms.some((form) =>
    PATTERNS.some(({ term, whole }) => whole.test(form) || (term.length >= 4 && form.includes(term))),
  );
}
