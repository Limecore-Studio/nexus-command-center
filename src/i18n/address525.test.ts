// NCC#525 — one form of address per language: French "vous", Brazilian
// Portuguese, Indonesian "kamu".
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

const DIR = __dirname;

/** Every string of one language: the locale file and each on-demand file. */
function strings(lang: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  const walk = (node: unknown, key: string) => {
    if (typeof node === 'string') out.push([key, node]);
    else for (const [k, v] of Object.entries(node as object)) walk(v, `${key}.${k}`);
  };
  const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
  walk(read(join(DIR, 'locales', `${lang}.json`)), 'locale');
  for (const f of readdirSync(join(DIR, 'lazy')).filter((f) => f.endsWith('.json'))) {
    walk(read(join(DIR, 'lazy', f))[lang] ?? {}, f);
  }
  walk(read(join(DIR, 'passwordStrings.json'))[lang] ?? {}, 'password');
  return out;
}

const word = (list: string) => new RegExp(`(?<![\\p{L}-])(${list})(?![\\p{L}-])`, 'iu');

describe('form of address', () => {
  it.each([
    ['fr', word('tu|toi|ton|ta|tes|choisis|réessaie|ouvre Nexus|touche pour|écris une')],
    ['pt', word('ficheiros?|ecrã|telemóvel|utilizador|definições|guardar|eliminar|registad[oa]s?|partilh\\p{L}+|sessão iniciada|a app|da app|estás|a tua|toca para')],
    ['id', word('anda')],
  ])('%s keeps to one', (lang, other) => {
    expect(strings(lang).filter(([, v]) => other.test(v))).toEqual([]);
  });
});
