#!/usr/bin/env node
/**
 * i18n regression guard — two checks:
 *
 * A) every literal t('key') / t("key") used by the client must exist in BOTH
 *    the fa catalog (FA_STRINGS + FA_EXTRA) and the EN map.
 *
 * B) no hardcoded Persian/Arabic letters in UI files outside t() calls —
 *    every user-visible string must be a translation key lookup (UI-2 /
 *    BUG-UI-007). Scans src/screens/, src/components/ (excluding components/ui/)
 *    and the root UI files. Comments, t('...') arguments, and an explicit
 *    allowlist of WIRE-FORMAT values are ignored.
 *
 * Sources of truth:
 *   - src/i18n.fa.generated.ts  → FA_STRINGS (generated, do not edit)
 *   - src/i18n.tsx              → FA_EXTRA (hand-written fa additions) + EN map
 *
 * Dynamic keys (t('suit.' + x), t('status.' + x), ...) cannot be checked
 * statically; they are collected and printed as a manual-coverage warning.
 *
 * Exit codes: 0 = clean (or only dynamic warnings), 1 = missing keys or
 * hardcoded Persian found.
 */
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'src');

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(tsx?|ts)$/.test(entry) && !entry.endsWith('.d.ts')) out.push(full);
  }
  return out;
}

// ---------------------------------------------------------------- extract keys
const files = walk(SRC).filter((f) => !f.includes('i18n.fa.generated') && !f.endsWith(join('src', 'i18n.tsx')));

const usedKeys = new Map(); // key -> [file:line, ...]
const dynamicCalls = new Map(); // expression -> [file:line, ...]

// Literal call: t('key') or t("key") — key chars: letters, digits, _, .
// Dynamic call: t('prefix.' + x) — argument expression contains ' + '.
const CALL_RE = /\bt\(\s*(?:'([^']*)'|"([^"]*)")\s*(\+[^,)]+)?\s*[,)]/g;

for (const file of files) {
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, i) => {
    let m;
    CALL_RE.lastIndex = 0;
    while ((m = CALL_RE.exec(line)) !== null) {
      const key = m[1] ?? m[2];
      const where = `${file.replace(ROOT + '/', '')}:${i + 1}`;
      if (m[3] !== undefined) {
        const expr = `${key}... + ${m[3].trim().slice(1).trim()}`;
        if (!dynamicCalls.has(expr)) dynamicCalls.set(expr, []);
        dynamicCalls.get(expr).push(where);
      } else {
        if (!usedKeys.has(key)) usedKeys.set(key, []);
        usedKeys.get(key).push(where);
      }
    }
  });
}

// ------------------------------------------------------------ extract catalogs
function extractObjectKeys(source, anchor) {
  const anchorIdx = source.indexOf(anchor);
  if (anchorIdx === -1) throw new Error(`anchor not found: ${anchor}`);
  const start = source.indexOf('{', anchorIdx);
  // Walk the object literal, capturing top-level string keys until the
  // matching close brace (tracks depth; strings are single-key-per-line here,
  // but this stays robust to nesting).
  const keys = new Set();
  let depth = 0;
  let i = start;
  while (i < source.length) {
    const ch = source[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) break;
    } else if (ch === "'" || ch === '"') {
      // parse a full string literal
      let j = i + 1;
      while (j < source.length && source[j] !== ch) {
        if (source[j] === '\\') j++;
        j++;
      }
      const str = source.slice(i + 1, j);
      // a string is a KEY only when directly followed by ':' at this depth
      let k = j + 1;
      while (k < source.length && /\s/.test(source[k])) k++;
      if (source[k] === ':' && depth === 1) keys.add(str);
      i = j;
    }
    i++;
  }
  return keys;
}

const faGenerated = readFileSync(join(SRC, 'i18n.fa.generated.ts'), 'utf8');
const i18nTsx = readFileSync(join(SRC, 'i18n.tsx'), 'utf8');

const faKeys = extractObjectKeys(faGenerated, 'export const FA_STRINGS');
for (const k of extractObjectKeys(i18nTsx, 'const FA_EXTRA')) faKeys.add(k);
const enKeys = extractObjectKeys(i18nTsx, 'const EN: Record<string, string> = {');



// ------------------------------------------------- B) hardcoded Persian scan
// Wire-format values that legitimately appear as quoted literals in UI code.
// These are DATA exchanged with the API (never UI text) or algorithm inputs:
//  - Persian suit keys ('دل'/'خشت'/'پیک'/'گشنیز') — card-suit wire format
//  - Persian room/table status strings — server state machine wire format
//  - Shop/table equipment categories — catalog wire format from the API
//  - welcome.tsx profanity mirror + ي/ك normalization chars — moderation data
const WIRE_ALLOWLIST = new Set([
  'دل', 'خشت', 'پیک', 'گشنیز',
  // Card art mapping: the server's Persian rank words (matches.ts RANKS) are
  // wire data used to pick an image file, never rendered as UI copy.
  'سرباز', 'بی‌بی', 'شاه', 'آس',
  'در انتظار', 'در حال بازی', 'در جریان', 'پایان بازی', 'پایان دست', 'آماده\u200cی شروع', 'در مزایده', 'بسته',
  'پشت کارت', 'دستهٔ ورق', 'میز', 'قاب آواتار', 'حباب گفتگو', 'جشن کوت', 'لوازم میز', 'بسته\u200cی جمله\u200cها', 'بنر پروفایل',
  'کیر', 'کص', 'کس', 'جنده', 'حرومزاده', 'عوضی', 'هرزه', 'پیس', 'ننه\u200cتو',
  'ي', 'ك',
  // OPT-7 (UX-004): wire-format parsing of server achievement
  // notifications (progression.ts notify): title prefix «دستاورد باز شد:»
  // — data, not UI copy. (The reward is parsed from the «·» separator,
  // which needs no Persian literal.)
  'دستاورد باز شد:',
]);

const UI_SCAN_FILES = [
  ...walk(SRC).filter((f) => {
    const rel = f.slice(SRC.length + 1);
    return (rel.startsWith('screens/') || rel.startsWith('components/')) && !rel.startsWith('components/ui/');
  }),
  ...['App.tsx', 'auth.tsx', 'welcome.tsx', 'settings.tsx', 'festival-tournament.tsx', 'account-security.tsx', 'main.tsx', 'constants.ts', 'pages/not-found.tsx']
    .map((f) => join(SRC, f))
    .filter((f) => existsSync(f)),
];

const PERSIAN_RE = /[\u0600-\u06FF]{3,}/g;           // 3+ Arabic-script letters
const TCALL_RE = /\bt\(\s*(?:'[^']*'|"[^"]*"|`[^`]*`)/g; // mask t('key') args (incl. fa status keys)
const BLOCK_COMMENT_RE = /\/\*[\s\S]*?\*\//g;
const LINE_COMMENT_RE = /\/\/.*$/gm;

const hardcodedPersian = [];
for (const file of UI_SCAN_FILES) {
  const rel = file.slice(ROOT.length + 1);
  let code = readFileSync(file, 'utf8');
  code = code.replace(BLOCK_COMMENT_RE, (m) => '\n'.repeat(m.split('\n').length - 1));
  code = code.replace(LINE_COMMENT_RE, '');
  code = code.split('\n').map((line) => {
    let out = line.replace(TCALL_RE, 't()');
    // Remove allowlisted wire literals wherever they appear as exact quoted values.
    for (const wire of WIRE_ALLOWLIST) {
      for (const q of ["'", '"', '`']) {
        out = out.split(q + wire + q).join(q + q);
      }
    }
    return out;
  }).join('\n');
  code.split('\n').forEach((line, i) => {
    let m;
    PERSIAN_RE.lastIndex = 0;
    while ((m = PERSIAN_RE.exec(line)) !== null) {
      hardcodedPersian.push(`${rel}:${i + 1}: «${m[0]}» … ${line.trim().slice(0, 120)}`);
    }
  });
}

// ------------------------------------------------------------------- compare
const missingFa = [];
const missingEn = [];
for (const key of [...usedKeys.keys()].sort()) {
  if (!faKeys.has(key)) missingFa.push([key, usedKeys.get(key)[0]]);
  if (!enKeys.has(key)) missingEn.push([key, usedKeys.get(key)[0]]);
}

// -------------------------------------------------------------------- report
const usedCount = usedKeys.size;
const faCount = faKeys.size;
const enCount = enKeys.size;

if (dynamicCalls.size > 0) {
  console.log('Dynamic key families (manual coverage required):');
  for (const [expr, where] of [...dynamicCalls.entries()].sort()) {
    console.log(`  ! t('${expr}  first seen ${where[0]}`);
  }
  console.log('');
}

console.log(`i18n key check — literal keys used: ${usedCount}`);
console.log(`hardcoded Persian scan — files scanned: ${UI_SCAN_FILES.length}, findings: ${hardcodedPersian.length}`);
console.log(`  fa catalog (FA_STRINGS ${faCount - extractObjectKeys(i18nTsx, 'const FA_EXTRA').size} + FA_EXTRA ${extractObjectKeys(i18nTsx, 'const FA_EXTRA').size}): ${faCount} keys`);
console.log(`  en catalog (EN map): ${enCount} keys`);

if (missingFa.length === 0 && missingEn.length === 0 && hardcodedPersian.length === 0) {
  console.log('RESULT: PASS — every literal t() key exists in both fa and en catalogs; no hardcoded Persian in UI files.');
  process.exit(0);
}

if (hardcodedPersian.length > 0) {
  console.log('RESULT: FAIL — hardcoded Persian outside t() (extract to an i18n key, or add the literal to WIRE_ALLOWLIST with a comment if it is wire-format data):');
  for (const finding of hardcodedPersian) console.log(`    - ${finding}`);
  console.log('');
}

console.log('RESULT: FAIL — missing keys:');
if (missingFa.length > 0) {
  console.log('  missing from FA:');
  for (const [key, where] of missingFa) console.log(`    - ${key}  (first used ${where})`);
}
if (missingEn.length > 0) {
  console.log('  missing from EN:');
  for (const [key, where] of missingEn) console.log(`    - ${key}  (first used ${where})`);
}
process.exit(1);
