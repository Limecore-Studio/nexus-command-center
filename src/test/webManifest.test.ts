// NCC#588: without `display` and `start_url`, the web app added to an iPhone's
// home screen can open as a page in the browser.
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '../..');
const manifest = JSON.parse(readFileSync(join(root, 'public/manifest.webmanifest'), 'utf8'));

describe('web app manifest', () => {
  it('opens as an app at the start page', () => {
    expect(manifest).toMatchObject({ display: 'standalone', start_url: '/', scope: '/' });
    expect(readFileSync(join(root, 'index.html'), 'utf8')).toContain('rel="manifest" href="/manifest.webmanifest"');
  });

  it('names icons that exist', () => {
    expect(manifest.icons.length).toBeGreaterThan(0);
    for (const { src } of manifest.icons) expect(existsSync(join(root, 'public', src)), src).toBe(true);
  });
});
