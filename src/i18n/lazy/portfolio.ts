// v1.23 (NCC#355) — Portfolio value chart, Insights card and Portfolio cash
// copy, loaded with those components (i18n/lazyStrings.ts).
import { registerLazyStrings } from '../lazyStrings';
import STRINGS from './portfolio.json';
import type { InsightTier } from '../../lib/insightTiers';

registerLazyStrings(STRINGS);

// NCC#373 — i18n keys for the Insights tiers. TIER_LABEL (lib/insightTiers)
// stays English for notifications built outside React; on screen, use these.
// Here rather than in insightTiers, which the startup chunk imports.
export const TIER_KEY: Record<InsightTier, string> = {
  strong_buy: 'fin.ins.tierStrongBuy',
  buy: 'fin.ins.tierBuy',
  hold: 'fin.ins.tierHold',
  sell: 'fin.ins.tierSell',
  strong_sell: 'fin.ins.tierStrongSell',
};
