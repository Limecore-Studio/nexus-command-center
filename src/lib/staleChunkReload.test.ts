// NCC#510 — a retry of a failed Home part must never reload the page: offline,
// that would replace the app with the browser's error page.
import { describe, it, expect, vi } from 'vitest';

const handlers: ((e: { preventDefault: () => void }) => void)[] = [];
const reload = vi.fn();
vi.stubGlobal('window', {
  addEventListener: (_: string, fn: (typeof handlers)[number]) => handlers.push(fn),
  location: { reload },
});
const { installStaleChunkReload, quietly } = await import('./staleChunkReload');
installStaleChunkReload();

/** What Vite does when a chunk fails: an event, then the import rejects. */
const failingLoad = async () => {
  handlers.forEach((h) => h({ preventDefault() {} }));
  throw new TypeError('Failed to fetch dynamically imported module');
};

describe('the stale chunk reload', () => {
  it('stays out of a quiet load, and only of that', async () => {
    await expect(quietly(failingLoad)).rejects.toThrow('Failed to fetch');
    expect(reload).not.toHaveBeenCalled();
    await expect(failingLoad()).rejects.toThrow();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
