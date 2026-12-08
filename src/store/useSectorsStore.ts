// v1.24 (NCC#362) — the Markets "Sectors" card's state. In memory, like the
// rest of Markets; the 6 h series cache lives in Dexie (api/sectors.ts). The
// region choice is remembered on this device.
import { create } from 'zustand';
import { loadSectors } from '../api/sectors';
import type { SectorPeriod, SectorRegion, SectorRow } from '../lib/sectorPerf';

const REGION_KEY = 'markets.sectorRegion';

/** Base currencies of European users: they mostly hold European markets, so
 *  the card opens on Europe for them and on the US for everyone else. */
const EUROPEAN = new Set(['EUR', 'SEK', 'NOK', 'DKK', 'GBP', 'CHF', 'PLN', 'CZK', 'HUF', 'ISK', 'RON', 'BGN']);

export function defaultSectorRegion(baseCurrency: string): SectorRegion {
  try {
    const saved = localStorage.getItem(REGION_KEY);
    if (saved === 'us' || saved === 'eu') return saved;
  } catch {
    /* no storage: fall through to the currency default */
  }
  return EUROPEAN.has(baseCurrency) ? 'eu' : 'us';
}

interface SectorsState {
  rows: Partial<Record<SectorRegion, SectorRow[]>>;
  loading: Partial<Record<SectorRegion, boolean>>;
  period: SectorPeriod;
  setPeriod: (p: SectorPeriod) => void;
  rememberRegion: (r: SectorRegion) => void;
  load: (region: SectorRegion, opts?: { force?: boolean }) => Promise<void>;
}

export const useSectorsStore = create<SectorsState>((set, get) => ({
  rows: {},
  loading: {},
  period: 'd1',
  setPeriod: (period) => set({ period }),
  rememberRegion: (r) => {
    try {
      localStorage.setItem(REGION_KEY, r);
    } catch {
      /* the choice just isn't remembered */
    }
  },
  async load(region, opts = {}) {
    if (get().loading[region]) return;
    set((s) => ({ loading: { ...s.loading, [region]: true } }));
    try {
      const rows = await loadSectors(region, opts);
      // A refresh that got nothing keeps what was on screen.
      set((s) => ({ rows: rows.length > 0 || !s.rows[region] ? { ...s.rows, [region]: rows } : s.rows }));
    } finally {
      set((s) => ({ loading: { ...s.loading, [region]: false } }));
    }
  },
}));
