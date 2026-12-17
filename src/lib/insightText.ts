import type { TFunction } from 'i18next';
import type { InsightCopy } from './crossDomainSignals';
import { formatMinutes, formatNumber, formatPercent } from '../utils/formatters';
import '../i18n/lazy/lifePatterns'; // life.pat.*

/** v1.24 (NCC#427) — an insight's headline and detail in the app's language,
 *  with locale numbers (#375) and plural forms. They were English template
 *  strings in every language. Built at render time, so a language switch
 *  updates a card that is already on screen. */
export function insightText(t: TFunction, c: InsightCopy): { headline: string; detail: string } {
  const pct = formatPercent(c.pct, 0);
  // `count` picks the plural form; `n` is the number as the locale writes it.
  const weeks = (key: string, count: number) => t(key, { count, n: formatNumber(count, 0) });
  switch (c.kind) {
    case 'study-on-workout-days':
      return {
        headline: t(c.dir === 'more' ? 'life.pat.studyMore' : 'life.pat.studyLess', { pct }),
        detail: t('life.pat.studyDetail', {
          count: c.weeks, n: formatNumber(c.weeks, 0),
          workout: formatMinutes(c.workoutMin), rest: formatMinutes(c.restMin),
        }),
      };
    case 'spend-in-training-weeks':
      return {
        headline: t(c.dir === 'more' ? 'life.pat.spendMore' : 'life.pat.spendLess', { pct }),
        detail: t('life.pat.versus', {
          a: weeks('life.pat.highWeeks', c.highWeeks),
          b: weeks('life.pat.lowWeeks', c.lowWeeks),
        }),
      };
    case 'habits-output': {
      const study = c.what === 'study';
      return {
        headline: t(study ? 'life.pat.habitsStudy' : 'life.pat.habitsTrain'),
        detail: t(
          study
            ? (c.dir === 'more' ? 'life.pat.studyTimeMore' : 'life.pat.studyTimeLess')
            : (c.dir === 'more' ? 'life.pat.sessionsMore' : 'life.pat.sessionsLess'),
          { pct },
        ),
      };
    }
  }
}
