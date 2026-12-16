/**
 * Minimal chat moderation: a Persian/English profanity wordlist with two
 * severities. Severe words reject the message entirely; mild ones are masked.
 * The list is deliberately small and extendable — it is a safety net for the
 * table chat, not a full NLP pipeline.
 */
const SEVERE = [
  "کیر",
  "کص",
  "کس",
  "جنده",
  "حرومزاده",
  "عوضی",
  "هرزه",
  "پیس",
  "ننه‌تو",
  "fuck",
  "shit",
  "cunt",
  "bitch",
  "asshole",
  "retard",
];

const MILD = ["احمق", "ابله", "خنگ", "گیج", "مفت‌خور", "چرت", "هراتی", "idiot", "stupid", "dumb", "noob"];

const mask = (word: string) => word[0] + "●".repeat(Math.max(word.length - 1, 1));

export type ModerationResult = {
  /** true when the message must be rejected outright */
  blocked: boolean;
  /** the (possibly masked) text to store */
  text: string;
  /** which severities matched */
  matched: string[];
};

/** Normalize Persian/Arabic variants so filters cannot be dodged by ی/ك swaps. */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[\u200c\u200f\u200e]/g, "");
}

// --- REM-009 (SEC-004 correctness): whole-word matching -----------------------
/**
 * A banned term counts ONLY as a whole word: a preceding or following
 * letter, combining mark, digit, or ZWNJ blocks the match; whitespace,
 * punctuation, and string start/end are the allowed boundaries. This stops
 * false positives on ordinary Persian — e.g. "کس" inside "شکست" (a common
 * legit word) no longer rejects the message or the name "مکس".
 *
 * Deliberate tradeoff: text glued WITHOUT any separator (e.g. "شکستکس" or
 * repeated "fuckfuck") is NOT caught — the filter now favors correctness
 * for legitimate content over exhaustive evasion-proofing, whereas the old
 * substring rule punished ordinary text far more often than evaders.
 */
const WORD_CHARS = "\\p{L}\\p{M}\\p{N}\\u200c";

const escapeRegExp = (term: string) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Compiled boundary regexes per normalized term (module-level cache). */
const termRegexCache = new Map<string, RegExp>();
function wholeWordRegex(term: string): RegExp {
  const normalizedTerm = normalize(term);
  let regex = termRegexCache.get(normalizedTerm);
  if (!regex) {
    regex = new RegExp(`(?<![${WORD_CHARS}])${escapeRegExp(normalizedTerm)}(?![${WORD_CHARS}])`, "u");
    termRegexCache.set(normalizedTerm, regex);
  }
  return regex;
}

/**
 * Masking runs on the ORIGINAL text (so stored messages keep their exact
 * spelling) but must still tolerate ی/ك variants and ZWNJ between letters
 * and mask only whole words. Each normalized term char becomes a variant
 * class with optional ZWNJ between characters.
 */
const maskRegexCache = new Map<string, RegExp>();
function maskRegexFor(term: string): RegExp {
  const normalizedTerm = normalize(term);
  let regex = maskRegexCache.get(normalizedTerm);
  if (!regex) {
    const variantClass = (ch: string) => (ch === "ی" ? "[یي]" : ch === "ک" ? "[کك]" : escapeRegExp(ch));
    const body = [...normalizedTerm].map(variantClass).join("\\u200c?");
    regex = new RegExp(`(?<![${WORD_CHARS}])${body}(?![${WORD_CHARS}])`, "giu");
    maskRegexCache.set(normalizedTerm, regex);
  }
  return regex;
}

export function moderateText(input: string): ModerationResult {
  const matched: string[] = [];
  let blocked = false;

  let text = input;
  const normalized = normalize(input);

  for (const word of SEVERE) {
    if (wholeWordRegex(word).test(normalized)) {
      blocked = true;
      matched.push(word);
    }
  }
  for (const word of MILD) {
    if (wholeWordRegex(word).test(normalized)) {
      if (!matched.includes(word)) matched.push(word);
      text = text.replace(maskRegexFor(word), mask(word));
    }
  }

  return { blocked, text, matched };
}

// ---------------------------------------------------------------------------
// In-game display-name validation (welcome/name-choose flow)
// ---------------------------------------------------------------------------

export type NameValidation =
  | { ok: true }
  | { ok: false; reason: "short" | "long" | "chars" | "profane"; message: string; messageEn: string };

const NAME_MIN = 4;
const NAME_MAX = 24;
/**
 * Permitted name characters: Persian + English letters, combining marks,
 * digits, ZWNJ (نیم‌فاصله), single spaces, and internal hyphens/apostrophes.
 * Everything else — dots, underscores, symbols, emoji — is rejected outright,
 * so a name cannot smuggle separators in the first place.
 */
const NAME_RE = /^[\p{L}\p{M}\p{N}](?:[\p{L}\p{M}\p{N}\u200c '’\-]{0,22}[\p{L}\p{M}\p{N}])?$/u;

/**
 * Name-only banned vocabulary. Deliberately broader than the chat SEVERE list
 * because a display name is public and permanent-ish, and because the name
 * scan below removes the separators that normally split a term in two.
 */
const NAME_BANNED = [
  // Persian
  "کیر", "کص", "کس", "کونی", "کون", "جنده", "مادرجنده", "قحبه", "مادرقحبه",
  "حرومزاده", "حرامزاده", "عوضی", "هرزه", "پیس", "ننه‌تو", "ننت", "دیوث",
  "گاییدن", "گاییدم", "گاییده", "ساکزن", "شهوت", "لاشی", "کثافت", "پدرسگ",
  "کصکش", "کیرکش", "کونکش", "کسکش", "جندهزاده", "خارکسه", "مادرسگ",
  // English
  "fuck", "fucking", "fucker", "motherfucker", "shit", "bullshit", "bitch",
  "bastard", "asshole", "dick", "pussy", "cunt", "whore", "slut", "retard",
  "nigger", "nigga", "faggot", "rape", "porn", "nazi", "hitler",
];

/** Leetspeak and homoglyph folding applied before the name scan. */
const LEET: Record<string, string> = {
  "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "9": "g",
  "@": "a", "$": "s", "!": "i", "|": "i", "€": "e", "¢": "c", "©": "c", "®": "r",
  "ø": "o", "ł": "l", "ß": "ss", "а": "a", "е": "e", "о": "o", "р": "p", "с": "c",
};

/**
 * Collapse a candidate name to bare letters: variant-fold, drop diacritics and
 * bidi marks, fold leetspeak, then delete every remaining non-letter (dots,
 * spaces, dashes, digits, symbols, emoji). "F.u.c.k-۱۲۳" and "f u c k" and
 * "fu©k" all reduce to the same scan string, so separators cannot hide a term.
 */
export function canonicalizeName(text: string, foldLeet = true): string {
  let out = "";
  for (const rawChar of normalize(text)) {
    const char = foldLeet ? LEET[rawChar] ?? rawChar : rawChar;
    if (/[\p{L}]/u.test(char)) out += char;
  }
  return out;
}

/** Every scan form a name is checked against (leet-folded and digits-deleted). */
function nameScanForms(text: string): string[] {
  const forms = [canonicalizeName(text, true), canonicalizeName(text, false)];
  return [...new Set(forms)].filter(Boolean);
}

const nameBannedCache = new Map<string, { whole: RegExp; term: string }>();
function nameBannedPatterns(): Array<{ whole: RegExp; term: string }> {
  if (nameBannedCache.size === 0) {
    for (const term of NAME_BANNED) {
      const folded = canonicalizeName(term);
      if (!folded) continue;
      nameBannedCache.set(folded, {
        term: folded,
        whole: new RegExp(`(?<![\\p{L}])${escapeRegExp(folded)}(?![\\p{L}])`, "u"),
      });
    }
  }
  return [...nameBannedCache.values()];
}

/**
 * Is this name acceptable? Two independent checks on the separator-free form:
 *  1. whole-word match — protects legitimate names that merely CONTAIN a short
 *     root (e.g. "کسری", "شکست"-style substrings stay legal);
 *  2. plain substring match for terms of 4+ letters, which are long enough
 *     that a coincidental hit inside a real name is implausible, and which
 *     catches glued evasions such as "fuckyou" or "کصکش".
 */
export function isNameProfane(name: string): boolean {
  const forms = nameScanForms(name);
  if (forms.length === 0) return false;
  for (const form of forms) {
    for (const { whole, term } of nameBannedPatterns()) {
      if (whole.test(form)) return true;
      if (term.length >= 4 && form.includes(term)) return true;
    }
  }
  return false;
}

const NAME_MESSAGES = {
  short: { fa: "نام باید دست‌کم ۴ حرف داشته باشد.", en: "The name needs at least 4 characters." },
  long: { fa: "نام حداکثر می‌تواند ۲۴ حرف باشد.", en: "The name can be at most 24 characters." },
  chars: {
    fa: "نام فقط می‌تواند حروف فارسی یا انگلیسی، عدد، فاصله، نیم‌فاصله و خط تیره داشته باشد؛ نقطه و نماد مجاز نیست.",
    en: "Only Persian or English letters, numbers, spaces, ZWNJ and hyphens are allowed — dots and symbols are not.",
  },
  profane: {
    fa: "این نام مناسب بازی نیست؛ لطفاً نام دیگری انتخاب کن.",
    en: "That name is not appropriate for the game; please choose another.",
  },
} as const;

export function validateGameName(raw: string): NameValidation {
  const name = raw.trim().replace(/\s+/g, " ");
  const fail = (reason: keyof typeof NAME_MESSAGES): NameValidation => ({
    ok: false,
    reason,
    message: NAME_MESSAGES[reason].fa,
    messageEn: NAME_MESSAGES[reason].en,
  });
  if (name.length < NAME_MIN) return fail("short");
  if (name.length > NAME_MAX) return fail("long");
  if (!NAME_RE.test(name)) return fail("chars");
  if (isNameProfane(name)) return fail("profane");
  return { ok: true };
}

/** Error thrown by player-store name operations; routes translate it to a 400. */
export class InvalidNameError extends Error {
  constructor(public readonly validation: Extract<NameValidation, { ok: false }>) {
    super(validation.message);
  }
}
