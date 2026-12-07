// NCC#382 — `.safe-top` / `.safe-bottom` (src/index.css, base layer) set
// padding-top / padding-bottom. A Tailwind padding utility on the same element
// sets the same property from a later layer and wins, so the safe-area inset
// is silently dropped (the SideNav wordmark under the status bar, the phone
// tab bar over the gesture bar). Use `pt-safe-N` / `pb-safe-N` instead, which
// add the inset to the padding in one property (tailwind.config.js).
//
// A static scan of every class list in src: no line may put `safe-top` next to
// p-/py-/pt-, or `safe-bottom` next to p-/py-/pb-, at any breakpoint.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const SRC = join(__dirname, '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sourceFiles(p);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
  });
}

/** A padding utility on `side`, with any variant prefix (`desktop:tall:p-10`). */
const padding = (props: string) =>
  new RegExp(`(?:^|[\\s"'\`{])(?:[\\w-]+:)*-?(?:${props})-(?!safe-)[\\w.[\\]/-]+`);
const CLASHES: [marker: RegExp, utility: RegExp][] = [
  [/(?:^|[\s"'`])safe-top(?=[\s"'`]|$)/, padding('p|py|pt')],
  [/(?:^|[\s"'`])safe-bottom(?=[\s"'`]|$)/, padding('p|py|pb')],
];

function clashes(line: string): boolean {
  return CLASHES.some(([marker, utility]) => marker.test(line) && utility.test(line));
}

describe('safe-area padding (NCC#382)', () => {
  it('the scan catches the old patterns and passes the fixed ones', () => {
    expect(clashes('className={`safe-top flex items-center pb-4 pt-5 ${')).toBe(true);
    expect(clashes('className="fixed bottom-0 safe-bottom z-30 px-3 pb-2 pt-2"')).toBe(true);
    expect(clashes('className="justify-center p-4 safe-bottom"')).toBe(true);
    expect(clashes('className="bg-bg desktop:tall:p-10 safe-top"')).toBe(true);
    expect(clashes('className="fixed bottom-0 z-30 px-3 pb-safe-2 pt-2"')).toBe(false);
    expect(clashes('className="flex-1 overflow-y-auto safe-top pb-44"')).toBe(false);
    expect(clashes('className="fixed inset-x-3 bottom-28 safe-bottom"')).toBe(false);
  });

  it('no element in src mixes safe-top / safe-bottom with a padding utility on the same side', () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(SRC)) {
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (clashes(line)) offenders.push(`${relative(SRC, file)}:${i + 1}`);
        });
    }
    expect(offenders).toEqual([]);
  });
});
