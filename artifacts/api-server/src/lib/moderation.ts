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

export function moderateText(input: string): ModerationResult {
  const matched: string[] = [];
  let blocked = false;

  let text = input;
  const normalized = normalize(input);

  for (const word of SEVERE) {
    if (normalized.includes(normalize(word))) {
      blocked = true;
      matched.push(word);
    }
  }
  for (const word of MILD) {
    if (normalized.includes(normalize(word))) {
      if (!matched.includes(word)) matched.push(word);
      text = text.replace(new RegExp(word, "gi"), mask(word));
    }
  }

  return { blocked, text, matched };
}
