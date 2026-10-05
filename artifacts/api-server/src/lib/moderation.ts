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
  | { ok: false; reason: "short" | "long" | "chars" | "profane"; message: string };

const NAME_MIN = 2;
const NAME_MAX = 24;
/**
 * Persian + English letters, Persian ZWNJ (نیم‌فاصله), single spaces, and
 * internal single hyphens/apostrophes (e.g. "م‌جد", "Ali-Reza"). No digits,
 * no symbols, no emoji.
 */
const NAME_RE = /^[\p{L}\p{M}\p{N}](?:[\p{L}\p{M}\p{N}\u200c '’\-]{0,22}[\p{L}\p{M}\p{N}])?$/u;

export function validateGameName(raw: string): NameValidation {
  const name = raw.trim().replace(/\s+/g, " ");
  if (name.length < NAME_MIN) return { ok: false, reason: "short", message: "نام باید دست‌کم ۲ حرف داشته باشد." };
  if (name.length > NAME_MAX) return { ok: false, reason: "long", message: "نام حداکثر می‌تواند ۲۴ حرف باشد." };
  if (!NAME_RE.test(name)) return { ok: false, reason: "chars", message: "نام فقط می‌تواند حروف فارسی یا انگلیسی، عدد، فاصله و نیم‌فاصله داشته باشد؛ نماد مجاز نیست." };
  const normalized = normalize(name);
  for (const word of SEVERE) {
    if (wholeWordRegex(word).test(normalized)) {
      return { ok: false, reason: "profane", message: "این نام مناسب بازی نیست؛ لطفاً نام دیگری انتخاب کن." };
    }
  }
  return { ok: true };
}

/** Error thrown by player-store name operations; routes translate it to a 400. */
export class InvalidNameError extends Error {
  constructor(public readonly validation: Extract<NameValidation, { ok: false }>) {
    super(validation.message);
  }
}
