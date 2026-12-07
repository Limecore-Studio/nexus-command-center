#!/usr/bin/env node
// List user-visible English that is hardcoded in JSX instead of coming from
// i18n (NCC#373). Used by test/hardcodedText.test.mjs as a CI guard, and
// runnable by hand to see every hit:
//
//   node scripts/find-hardcoded-text.mjs [files...]
//
// What counts as a hit:
//   - JSX text with at least two letters in a row (`<p>Dividends</p>`)
//   - a string literal in a JSX attribute that people read or hear:
//     aria-label, title, placeholder, alt, label, aria-description
//   - a string literal or template with letters inside a JSX expression
//     container that is a child of an element (`<p>{'Dividends'}</p>`)
//
// Also, anywhere in src (NCC#378): locale-sensitive formatting without the app
// locale, which falls back to the device's and so shows AM/PM or English month
// names in a Finnish UI. That is `x.toLocaleString()` / `toLocaleDateString` /
// `toLocaleTimeString` and `Intl.DateTimeFormat`, `NumberFormat` and the other
// Intl formatters, called with no locale, `undefined` or `[]`. Pass
// `formatLocale()` (utils/formatters) instead. A fixed locale ('en-CA' for a
// date key) is deliberate and not flagged.
//
// Allowed: brand and product names, units and symbols, tickers and the like
// listed in ALLOW, and text inside a line marked `// i18n-ignore` (or the
// JSX comment `{/* i18n-ignore */}` on the line before).
import ts from 'typescript';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const SCAN_DIRS = ['src/screens', 'src/components', 'src/App.tsx'];
/** Where locale-less formatting is looked for (NCC#378): all app code. */
export const LOCALE_SCAN_DIRS = ['src'];
const TO_LOCALE = /^toLocale(Date|Time)?String$/;
const INTL_FORMATTERS = new Set([
  'DateTimeFormat', 'NumberFormat', 'RelativeTimeFormat', 'PluralRules',
  'ListFormat', 'DisplayNames', 'Collator', 'Segmenter', 'DurationFormat',
]);

// Text that is the same in every language. Match is on the trimmed text.
export const ALLOW = new Set([
  'NCC', 'Nexus', 'Nexus Command Center', 'Command Center', 'NEXUS HQ', 'LimeLog', 'StudyDesk', 'Limecore', 'Apex',
  'Supabase', 'Google', 'GitHub', 'CoinGecko', 'Yahoo Finance', 'F-Droid', 'Finnhub', 'Alpha Vantage', 'Health Connect',
  'EUR', 'USD', 'GBP', 'SEK', 'BTC', 'ETH', 'ISIN', 'ETF', 'P/E', 'EPS', 'API', 'PIN',
  'OK', 'CSV', 'JSON', 'PDF', 'URL', 'ID', 'Euribor', 'ECB', 'Fed', 'GDP', 'CPI', 'S&P 500',
  'Aa', 'kcal', 'kg', 'km', 'ms', 'px', '—', '–', '·', '…', '%', '€', '$',
]);

const ATTRS = new Set(['aria-label', 'title', 'placeholder', 'alt', 'label', 'aria-description', 'aria-valuetext']);
// Attributes whose values are never read by a person. Any other attribute
// with prose in it (a space between words) is treated as display text, so a
// component prop like `subtitle="Next payment"` is caught too.
const CODE_ATTRS = /^(className|class|style|key|id|type|name|to|href|src|rel|target|role|htmlFor|inputMode|autoComplete|pattern|d|points|viewBox|transform|fill|stroke|gradientTransform|preserveAspectRatio|fontFamily|data-[\w-]+|aria-(hidden|live|current|controls|labelledby|describedby|haspopup|expanded|pressed|selected|checked|modal|busy|orientation|invalid|disabled))$/;
const PROSE = /[A-Za-z]{2,}\s+[A-Za-z]{2,}/;
const WORDY = /[A-Za-z]{2,}/;

function files(entry, ext = /\.tsx$/, out = []) {
  const p = join(ROOT, entry);
  if (statSync(p).isDirectory()) {
    for (const n of readdirSync(p)) files(join(entry, n), ext, out);
  } else if (ext.test(entry) && !/\.test\.tsx?$|\.d\.ts$/.test(entry)) out.push(p);
  return out;
}

function allowed(text) {
  // HTML entities (`&times;`) are symbols, not words.
  const s = text.replace(/&[a-z]+;/g, '').replace(/\s+/g, ' ').trim();
  if (!WORDY.test(s)) return true;
  if (ALLOW.has(s)) return true;
  // CSS-ish or code-ish tokens that slip into JSX (rare): `px-2`, `w-full`.
  return false;
}

// A locale argument that is no locale: missing, `undefined`, or `[]`.
function noLocale(args) {
  const a = args?.[0];
  if (!a) return true;
  if (ts.isIdentifier(a) && a.text === 'undefined') return true;
  return ts.isArrayLiteralExpression(a) && a.elements.length === 0;
}

/** `checks.text`: hardcoded JSX text; `checks.locale`: locale-less formatting. */
export function scanFile(path, checks = { text: true, locale: true }) {
  const src = readFileSync(path, 'utf8');
  const lines = src.split('\n');
  const ignored = (pos) => {
    const { line } = sf.getLineAndCharacterOfPosition(pos);
    return /i18n-ignore/.test(lines[line] ?? '') || /i18n-ignore/.test(lines[line - 1] ?? '');
  };
  const sf = ts.createSourceFile(path, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const hits = [];
  const add = (node, text, kind) => {
    if ((kind !== 'locale' && allowed(text)) || ignored(node.getStart(sf))) return;
    const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
    hits.push({ file: relative(ROOT, path), line: line + 1, kind, text: text.replace(/\s+/g, ' ').trim() });
  };
  const literalText = (e) => {
    if (!e) return undefined;
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return e.text;
    if (ts.isTemplateExpression(e)) return [e.head.text, ...e.templateSpans.map((s) => s.literal.text)].join(' ');
    return undefined;
  };
  // The literal strings an expression can evaluate to: itself, or the
  // branches of `a ? 'x' : 'y'`, `a && 'x'`, `a ?? 'x'`, `'x' + y`.
  const literals = (e) => {
    if (!e) return [];
    const own = literalText(e);
    if (own !== undefined) return [own];
    if (ts.isParenthesizedExpression(e)) return literals(e.expression);
    if (ts.isConditionalExpression(e)) return [...literals(e.whenTrue), ...literals(e.whenFalse)];
    if (ts.isBinaryExpression(e)) {
      const op = e.operatorToken.kind;
      if (op === ts.SyntaxKind.AmpersandAmpersandToken) return literals(e.right);
      if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken || op === ts.SyntaxKind.PlusToken) {
        return [...literals(e.left), ...literals(e.right)];
      }
    }
    return [];
  };
  const visitLocale = (node) => {
    if (!ts.isCallExpression(node) && !ts.isNewExpression(node)) return;
    const callee = node.expression;
    if (!ts.isPropertyAccessExpression(callee) || !noLocale(node.arguments)) return;
    const name = callee.name.text;
    if (ts.isCallExpression(node) && TO_LOCALE.test(name)) {
      add(node, `${name}(${node.arguments[0]?.getText(sf) ?? ''})`, 'locale');
    } else if (ts.isIdentifier(callee.expression) && callee.expression.text === 'Intl' && INTL_FORMATTERS.has(name)) {
      // `Intl.DateTimeFormat().resolvedOptions().timeZone` reads the device
      // zone; it formats nothing.
      const p = node.parent;
      if (ts.isPropertyAccessExpression(p) && p.name.text === 'resolvedOptions') return;
      add(node, `Intl.${name}(${node.arguments?.[0]?.getText(sf) ?? ''})`, 'locale');
    }
  };
  const visit = (node) => {
    if (checks.locale) visitLocale(node);
    if (!checks.text) { ts.forEachChild(node, visit); return; }
    if (ts.isJsxText(node)) add(node, node.text, 'text');
    else if (ts.isJsxAttribute(node)) {
      const name = node.name.getText(sf);
      if (node.initializer && !CODE_ATTRS.test(name)) {
        const init = node.initializer;
        const texts = ts.isStringLiteral(init) ? [init.text] : ts.isJsxExpression(init) ? literals(init.expression) : [];
        for (const text of texts) if (ATTRS.has(name) || PROSE.test(text)) add(node, text, `@${name}`);
      }
    } else if (ts.isJsxExpression(node) && node.parent && (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))) {
      for (const text of literals(node.expression)) add(node, text, 'expr');
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return hits;
}

export function scanAll(entries = SCAN_DIRS, localeEntries = LOCALE_SCAN_DIRS) {
  const text = new Set(entries.flatMap((e) => files(e)));
  const all = new Set([...text, ...localeEntries.flatMap((e) => files(e, /\.tsx?$/))]);
  return [...all].flatMap((f) => scanFile(f, { text: text.has(f), locale: true }));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const hits = args.length ? args.flatMap((a) => scanFile(join(process.cwd(), a))) : scanAll();
  for (const h of hits) console.log(`${h.file}:${h.line}  ${h.kind}  ${h.text}`);
  console.error(`${hits.length} hits`);
}
