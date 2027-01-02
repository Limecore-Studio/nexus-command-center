import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { builtinModules } from 'node:module';

// NCC#596. The desktop package holds only the libraries electron/ loads itself:
// electron-updater and what it needs. Everything else is already bundled into
// dist/. The list is a pattern in package.json ("build.files"), so an update of
// electron-updater that brings a new dependency has to add it there. Without
// it the updater would fail to load, and only in the packaged app.

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const { build } = JSON.parse(read('package.json'));
const { packages } = JSON.parse(read('package-lock.json'));

/** Where `name` resolves from inside the package at `from`, as Node does it. */
function resolve(from, name) {
  for (let base = from; ; base = base.slice(0, Math.max(0, base.lastIndexOf('/node_modules/')))) {
    const path = `${base ? `${base}/` : ''}node_modules/${name}`;
    if (packages[path]) return path;
    if (!base) throw new Error(`${name}, needed by ${from}, is not in package-lock.json`);
  }
}

function neededBy(path, seen = new Set()) {
  if (seen.has(path)) return seen;
  seen.add(path);
  for (const name of Object.keys(packages[path].dependencies ?? {})) neededBy(resolve(path, name), seen);
  return seen;
}

describe('desktop package', () => {
  it('keeps exactly the libraries electron-updater needs', () => {
    const kept = build.files.map((f) => /^!\*\*\/node_modules\/!\(([^)]+)\)/.exec(f)?.[1]).find(Boolean)?.split('|');
    const needed = [...neededBy('node_modules/electron-updater')].map((p) => p.split('node_modules/').pop());
    expect(kept?.sort()).toEqual([...new Set(needed)].sort());
  });

  it('electron/ loads no other library', () => {
    const files = readdirSync(new URL('../electron/', import.meta.url)).filter((f) => f.endsWith('.cjs') && f !== 'build.cjs');
    const loaded = files.flatMap((f) => [...read(`electron/${f}`).matchAll(/require\('([^']+)'\)/g)].map((m) => m[1]));
    const libraries = loaded.filter((m) => !m.startsWith('.') && !m.startsWith('node:') && !builtinModules.includes(m));
    expect([...new Set(libraries)].sort()).toEqual(['electron', 'electron-updater']);
  });
});
