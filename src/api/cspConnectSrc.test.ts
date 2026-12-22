// v1.23 (NCC#361) — every host the Android app reaches from the WebView must be
// in index.html's CSP `connect-src`, or the request is refused on the device
// (desktop and web use same-origin proxies, so only native shows it).
//
// Requests made with `CapacitorHttp.request()` run on Android's own HTTP stack
// through the plugin bridge, so the page's CSP never sees them; requests made
// with fetch()/XHR (CapacitorHttp's global patch is OFF in capacitor.config)
// do. A static scan can't follow every helper, so the rule is conservative:
//
//   1. A host named in a file under src/api or src/store that never calls
//      `CapacitorHttp.request` must be in connect-src.
//   2. Hosts named only in plugin-routed files must be in PLUGIN_ROUTED below,
//      so a new one is a reviewed decision, not a silent gap.
//   3. rates.ts is pinned at runtime: on native it calls CapacitorHttp.request
//      and never fetch().
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(__dirname, '..');
const ROOT = join(SRC, '..');

/** Hosts reached only through CapacitorHttp.request on native, with where. */
const PLUGIN_ROUTED: Record<string, string> = {
  'data-api.ecb.europa.eu': 'api/rates.ts',
  'markets.newyorkfed.org': 'api/rates.ts',
  'fc.yahoo.com': 'api/yahooFundamentals.ts (consent cookie)',
  'production.dataviz.cnn.io': 'store/useMarketsStore.ts (Fear & Greed)',
};

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files(p, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\./.test(name)) out.push(p);
  }
  return out;
}

// Source without comments, so a URL in a comment doesn't count. String-aware:
// an Accept header of star-slash-star, or a 'https://' URL in quotes, must not
// read as the start of a comment (a regex-based stripper ate real code there).
function code(text: string): string {
  let out = '';
  let quote: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      out += c;
      if (c === '\\') out += text[++i] ?? '';
      else if (c === quote) quote = null;
    } else if (c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
    } else if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 1;
    } else {
      if (c === "'" || c === '"' || c === '`') quote = c;
      out += c;
    }
  }
  return out;
}

function connectSrc(): Set<string> {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  // The policy in the <meta> tag, not the explanatory HTML comment above it.
  const policy = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]*)"/)?.[1];
  const m = policy?.match(/connect-src([^;]*);/);
  if (!m) throw new Error('index.html has no connect-src');
  return new Set(
    m[1]
      .trim()
      .split(/\s+/)
      .filter((s) => /^(https|wss):\/\//.test(s))
      .map((s) => s.replace(/^(https|wss):\/\//, '')),
  );
}

function allowed(host: string, csp: Set<string>): boolean {
  if (csp.has(host)) return true;
  return [...csp].some((h) => h.startsWith('*.') && host.endsWith(h.slice(1)));
}

const scanned = [...files(join(SRC, 'api')), ...files(join(SRC, 'store'))].map((path) => {
  const text = code(readFileSync(path, 'utf8'));
  const hosts = new Set([...text.matchAll(/['"`]https:\/\/([a-zA-Z0-9.-]+)/g)].map((m) => m[1]));
  return { path: path.slice(SRC.length + 1), hosts, plugin: text.includes('CapacitorHttp.request') };
});

describe('CSP connect-src covers every host the WebView reaches', () => {
  const csp = connectSrc();

  it('hosts in files without CapacitorHttp.request are in connect-src', () => {
    const missing = scanned.flatMap((f) =>
      f.plugin ? [] : [...f.hosts].filter((h) => !allowed(h, csp)).map((h) => `${h} (${f.path})`),
    );
    expect(missing).toEqual([]);
  });

  it('hosts outside connect-src are exactly the reviewed plugin-routed ones', () => {
    const outside = new Set(
      scanned.flatMap((f) => (f.plugin ? [...f.hosts].filter((h) => !allowed(h, csp)) : [])),
    );
    expect([...outside].sort()).toEqual(Object.keys(PLUGIN_ROUTED).sort());
  });

  // lib/captcha.ts loads a script when the server asks for a captcha.
  it('lets the hCaptcha script and frame load', () => {
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    expect(html).toMatch(/\n\s*script-src [^;]*https:\/\/js\.hcaptcha\.com/);
    expect(html).toMatch(/\n\s*frame-src [^;]*https:\/\/\*\.hcaptcha\.com/);
    expect(allowed('hcaptcha.com', csp)).toBe(true);
  });

  it('the scan finds the known sources (guards against a broken regex)', () => {
    const all = new Set(scanned.flatMap((f) => [...f.hosts]));
    for (const h of ['api.coingecko.com', 'open.er-api.com', 'finnhub.io', 'data-api.ecb.europa.eu']) {
      expect(all.has(h), h).toBe(true);
    }
  });
});

// ── rates.ts on native: plugin only, never fetch ───────────────────────────
const cap = vi.hoisted(() => ({ urls: [] as string[] }));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true },
  CapacitorHttp: {
    request: async ({ url }: { url: string }) => {
      cap.urls.push(url);
      return { status: 200, data: {} };
    },
  },
}));

describe('rates.ts on native (NCC#361)', () => {
  beforeEach(() => {
    cap.urls = [];
  });

  it('reaches ECB and the NY Fed through CapacitorHttp.request, not fetch', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const { fetchEcbRate, fetchFedFunds } = await import('./rates');
    await fetchEcbRate('euribor12m');
    await fetchEcbRate('ecbDeposit');
    await fetchFedFunds();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(cap.urls.map((u) => new URL(u).host)).toEqual([
      'data-api.ecb.europa.eu',
      'data-api.ecb.europa.eu',
      'markets.newyorkfed.org',
    ]);
    vi.unstubAllGlobals();
  });
});
