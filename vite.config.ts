import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

// LAN_DEV=1 binds the dev server to all interfaces so a phone on the same
// Wi-Fi can hit it (Capacitor live-reload). Default is localhost only — never
// expose the dev server on untrusted networks, since dev-time tools like
// Vite/esbuild have known cross-origin read vulnerabilities on the dev port.
const lanDev = process.env.LAN_DEV === '1';

// Startup size: supabase-js imports Storage (about 27 KB with its dependency)
// for `supabase.storage`, which only the data export needs. It gets a stub, and
// the export loads the real client itself (src/lib/dataRights.ts).
const storageOnDemand: Plugin = {
  name: 'storage-on-demand',
  enforce: 'pre',
  resolveId(source, importer) {
    if (source === '@supabase/storage-js' && importer?.includes('@supabase/supabase-js')) {
      return path.resolve(__dirname, './src/lib/noStorage.ts');
    }
  },
};

export default defineConfig({
  plugins: [react(), storageOnDemand],
  // See src/lib/webAnalytics.ts for why this is a build-time flag rather than
  // a runtime check. `VERCEL` is set by Vercel on every build it runs, and is
  // absent locally, in the Electron desktop build, and on F-Droid's builder —
  // so the analytics import is compiled out of all three.
  define: {
    'import.meta.env.VITE_WEB_ANALYTICS': JSON.stringify(process.env.VERCEL === '1'),
  },
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
  // v1.17 (limecore#12): console.log/info/debug land in Android logcat, which
  // other tools on the device can read, and some print counts of the user's
  // data. Production builds drop them; warn and error stay for diagnosis.
  esbuild: process.env.NODE_ENV === 'production'
    ? { pure: ['console.log', 'console.info', 'console.debug'], drop: ['debugger'] }
    : undefined,
  server: {
    host: lanDev ? true : 'localhost',
    port: 5173,
    // ─── Dev-only CORS proxies ────────────────────────────────────────
    //
    // On Android, network calls go through @capacitor/core's CapacitorHttp,
    // which bypasses the WebView's CORS check entirely. So the production
    // build doesn't need these — they're a dev-preview-only convenience so
    // localhost:5173 can actually fetch quotes/news/FX while iterating.
    //
    // Each proxy strips its prefix and forwards to the real upstream. The
    // API code (yahoo.ts, finnhub.ts, coingecko.ts, marketNews.ts,
    // fxRates.ts) detects Capacitor.isNativePlatform() and uses the direct
    // URLs in native builds; on web it uses the proxied paths below.
    proxy: {
      '/yfin': {
        target: 'https://query1.finance.yahoo.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/yfin/, ''),
      },
      '/yfin2': {
        target: 'https://query2.finance.yahoo.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/yfin2/, ''),
      },
      '/fh': {
        target: 'https://finnhub.io',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/fh/, ''),
      },
      '/cg': {
        target: 'https://api.coingecko.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/cg/, ''),
      },
      '/fx': {
        target: 'https://open.er-api.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/fx/, ''),
      },
      // v1.4 — ECB Data Portal (deposit facility rate + Bund yield) for the
      // Markets segment. Free, no auth. Native builds hit it directly via
      // CapacitorHttp; this proxy is the web-dev convenience path.
      '/ecb-api': {
        target: 'https://data-api.ecb.europa.eu',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/ecb-api/, ''),
      },
      // v1.23 (NCC#361) — New York Fed reference rates (fed funds). No auth.
      '/nyfed': {
        target: 'https://markets.newyorkfed.org',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/nyfed/, ''),
      },
    },
  },
  build: {
    outDir: 'dist',
    // Source maps leak full TS source + comments into the shipped APK. Off in
    // production; inline in dev so DevTools traces are still readable.
    sourcemap: process.env.NODE_ENV === 'production' ? false : 'inline',
  },
});
