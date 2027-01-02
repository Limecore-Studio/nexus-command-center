#!/usr/bin/env node
// Fail the build when the JavaScript a cold start has to load grows past its
// budget.
//
// Run manually:  npm run build && npm run check:bundle-size
// Run in CI:     after the build gate.
//
// Why this exists. Every launch downloads, parses and runs the startup chunks
// before the first screen can render, and on a low-end Android WebView that is
// most of the cold start. v1.17 (limecore#13, #18) cut them by moving the
// languages and every screen a launch does not open on into their own chunks.
// Nothing stops a later change from undoing that with one static import of a
// lazy screen or a heavy library, and the build gives no sign when it happens.
//
// What is measured. The scripts `dist/index.html` loads before anything else:
// its module entry and the chunks Vite modulepreloads for it, as on-disk bytes
// (the limecore#13 method, so the numbers match the release notes). Lazy
// chunks are not counted; they load when used.
//
// The budget only goes down. When a change shrinks startup, lower it in the
// same PR. Raising it is a decision to make on purpose, in a PR that says why.
import { readFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Raised once, on purpose (owner decision 2026-10-08, limecore#21): React 19's
// client renderer is 78.3 KiB larger than 18's, and no app change avoids it.
// Measured one package at a time on the same commit: react-router 7 +17.3,
// React 19 +78.3, zustand 5 -3.0 KiB. 915 -> 985 covers that and nothing else;
// from here the budget only goes down again.
// v1.21 (NCC#245): Login, the once-only prompts and notes, and the finance
// alert ticks moved out of the startup chunk, 983.1 -> 959.7 KiB. The budget
// is set at the measured size so that headroom is not spent by default.
// v1.21 (NCC#248): the account-currency check added 0.7 KiB to startup, paid for
// by loading a reader (removed in 2.0.0) on first use (-2.5 KiB).
// v1.21 (NCC#266): the conversion rollback added 0.5 KiB, paid for by loading
// the crash screen's data export on demand (-1.9 KiB).
// v1.22 (limecore#126): the sync engine (cloudSync with its push handlers and
// hydrators) runs only after the first frame, so it loads on first use,
// 956.4 -> 922.0 KiB. On the owner's decision (2026-11-19), 20 KiB of that is
// kept as headroom for the v1.22 fixes; the v1.22 release PR sets the budget
// back to the measured size. This still lowers it (957 -> 942).
// v1.22.0 release: the v1.22 fixes used 15.8 KiB of that headroom (922.0 ->
// 937.8 KiB), and the budget returns to the measured size.
// v1.23: on the owner's decision (2026-12-04, "Approve 945 KiB"), 7 KiB of
// headroom over the v1.22.0 measurement for the v1.23 work, as limecore#126
// did for v1.22. The v1.23 release PR sets it back to the measured size.
// v1.23.0 release: the v1.23 work used 1.0 KiB of that headroom (937.8 ->
// 938.8 KiB, 961311 B), and the budget returns to the measured size, rounded
// up to the next 0.1 KiB.
// v2 (NCC#462): the Rack theme's meters load only when that theme is active
// (-4.7 KiB). The home widgets' sizes used 0.8 KiB of it, and the budget goes
// back down to the measured size, rounded up to the next 0.1 KiB.
// v2.2 (NCC#601): the sharing code is gone (-0.8 KiB) and develop had already
// shrunk to 906.7 KiB, so the budget follows, rounded up to the next 0.1 KiB.
const BUDGET_KIB = 906.0; // measured 927636 B on feature/remove-sharing (2027-01-02)

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');

let html;
try {
  html = readFileSync(join(DIST, 'index.html'), 'utf8');
} catch {
  console.error('check:bundle-size: dist/index.html not found. Run `npm run build` first.');
  process.exit(1);
}

const tags = html.match(/<(script|link)\b[^>]*>/g) ?? [];
const files = [];
for (const tag of tags) {
  const isEntry = /^<script\b/.test(tag) && /type="module"/.test(tag);
  const isPreload = /^<link\b/.test(tag) && /rel="modulepreload"/.test(tag);
  if (!isEntry && !isPreload) continue;
  const ref = (tag.match(/\b(?:src|href)="([^"]+)"/) ?? [])[1];
  if (!ref || /^[a-z]+:/i.test(ref)) continue;
  files.push(ref.replace(/^\.?\//, ''));
}

if (files.length === 0) {
  console.error('check:bundle-size: no module scripts found in dist/index.html.');
  process.exit(1);
}

let total = 0;
for (const f of files) {
  const bytes = statSync(join(DIST, f)).size;
  total += bytes;
  console.log(`  ${f}  ${bytes} B`);
}
const kib = total / 1024;
const line = `startup JS ${total} B = ${kib.toFixed(1)} KiB, budget ${BUDGET_KIB} KiB`;
if (kib > BUDGET_KIB) {
  console.error(`check:bundle-size FAILED: ${line}.`);
  console.error('Something that used to load on demand is now in a startup chunk. Look for a new');
  console.error('static import of a lazy screen, view or language, or a heavy library imported');
  console.error('from code that runs at startup.');
  process.exit(1);
}
console.log(`check:bundle-size passed: ${line}.`);
