#!/usr/bin/env node
/**
 * i18n regression guard — every literal t('key') / t("key") used by the client
 * must exist in BOTH the fa catalog (FA_STRINGS + FA_EXTRA) and the EN map.
 *
 * Sources of truth:
 *   - src/i18n.fa.generated.ts  → FA_STRINGS (generated, do not edit)
 *   - src/i18n.tsx              → FA_EXTRA (hand-written fa additions) + EN map
 *
 * Dynamic keys (t('suit.' + x), t('status.' + x), ...) cannot be checked
 * statically; they are collected and printed as a manual-coverage warning.
 *
 * Exit codes: 0 = clean (or only dynamic warnings), 1 = missing keys.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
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
console.log(`  fa catalog (FA_STRINGS ${faCount - extractObjectKeys(i18nTsx, 'const FA_EXTRA').size} + FA_EXTRA ${extractObjectKeys(i18nTsx, 'const FA_EXTRA').size}): ${faCount} keys`);
console.log(`  en catalog (EN map): ${enCount} keys`);

if (missingFa.length === 0 && missingEn.length === 0) {
  console.log('RESULT: PASS — every literal t() key exists in both fa and en catalogs.');
  process.exit(0);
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
