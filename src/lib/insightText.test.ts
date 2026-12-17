import { afterEach, describe, expect, it } from 'vitest';
import i18n from '../i18n';
import { insightText } from './insightText';
import type { InsightCopy } from './crossDomainSignals';

// NCC#427: Life-pattern headlines were English template strings in every
// language, with "27%" written the English way.
const NS = () => (i18n.options.defaultNS as string) ?? 'translation';
async function use(lang: 'fi' | 'ar' | 'fr') {
  const bundle = (await import(`../i18n/locales/${lang}.json`)).default;
  i18n.addResourceBundle(lang, NS(), bundle, true, true);
  await i18n.changeLanguage(lang);
}
afterEach(async () => { await i18n.changeLanguage('en'); });

const spend: InsightCopy = { kind: 'spend-in-training-weeks', dir: 'more', pct: 27, highWeeks: 2, lowWeeks: 5 };
const study: InsightCopy = { kind: 'study-on-workout-days', dir: 'less', pct: 18, weeks: 4, workoutMin: 125, restMin: 80 };
const habits: InsightCopy = { kind: 'habits-output', what: 'train', dir: 'less', pct: 20 };

describe('insightText', () => {
  it('reads as before in English', () => {
    expect(insightText(i18n.t, spend)).toEqual({
      headline: 'You spend 27% more in high-training weeks',
      detail: '2 high-training weeks vs 5 low-training weeks',
    });
    expect(insightText(i18n.t, study).headline).toBe('You study 18% less on workout days');
    expect(insightText(i18n.t, study).detail).toBe('Over the last 4 weeks · 2h 5m vs 1h 20m');
    expect(insightText(i18n.t, habits)).toEqual({
      headline: 'Hit your habits, train more often',
      detail: '20% fewer sessions in your best habit weeks',
    });
  });

  it('uses singular forms for one week', () => {
    expect(insightText(i18n.t, { ...spend, highWeeks: 1, lowWeeks: 1 }).detail)
      .toBe('1 high-training week vs 1 low-training week');
  });

  it('follows the language, with locale percentages (fi)', async () => {
    await use('fi');
    const r = insightText(i18n.t, spend);
    expect(r.headline).toBe('Kulutat kovan treenin viikkoina 27 % enemmän');
    expect(r.detail).toBe('2 kovan treenin viikkoa vs. 5 kevyen treenin viikkoa');
  });

  it('picks Arabic dual and few forms', async () => {
    await use('ar');
    const r = insightText(i18n.t, spend);
    expect(r.detail).toContain('أسبوعان'); // two → the dual
    expect(r.detail).toContain('أسابيع'); // 5 → few
    expect(r.headline).not.toMatch(/You spend/);
  });

  it('has no English left in any copy kind (fr)', async () => {
    await use('fr');
    for (const c of [spend, study, habits]) {
      const r = insightText(i18n.t, c);
      expect(`${r.headline} ${r.detail}`).not.toMatch(/\b(You|weeks|habit|sessions)\b/);
      expect(r.headline).not.toContain('life.pat.');
    }
  });
});
