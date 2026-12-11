import type { QuoteResult } from '../api/finnhub';
import { normalizeCurrency } from '../api/fxRates';
import { formatCurrency } from '../utils/formatters';

/** A quote's last price in the currency it trades in (NCC#428). Home used to
 *  format every quote as USD, so a Stockholm listing showed "$341.40".
 *  Minor units (GBp, ZAc, ILA) become their major currency, as in Portfolio. */
export function formatQuotePrice(q: Pick<QuoteResult, 'quote' | 'currency'>): string {
  const { amount, currency } = normalizeCurrency(q.quote.c, q.currency);
  return formatCurrency(amount, currency);
}
