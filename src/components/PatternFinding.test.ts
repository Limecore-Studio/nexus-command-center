import { describe, expect, it, vi } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Insight } from '../lib/crossDomainSignals';

// Keys stand in for words: this checks the rule, not the translations.
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('../lib/insightText', () => ({ insightText: () => ({ headline: 'HEADLINE', detail: 'DETAIL' }) }));

const { PatternFinding, ToneMark } = await import('./PatternFinding');

const insight = (tone: Insight['tone'], dir: 'more' | 'less'): Insight => ({
  id: 'x',
  domain: 'fitness-finance',
  tone,
  copy: { kind: 'spend-in-training-weeks', dir, pct: 255, highWeeks: 4, lowWeeks: 3 },
});

describe('Life pattern rule (v1.24 E7/E8)', () => {
  it('states the finding in ink, never a tone colour, with the caveat', () => {
    const html = renderToStaticMarkup(h(PatternFinding, { insight: insight('negative', 'more') }));
    expect(html).toContain('text-text');
    expect(html).not.toMatch(/text-(warning|danger|success|primary)/);
    expect(html).toContain('HEADLINE');
    expect(html).toContain('life.pat.notCause');
  });

  it('points the arrow with the direction of the change', () => {
    expect(renderToStaticMarkup(h(PatternFinding, { insight: insight('positive', 'more') }))).toContain('↑');
    expect(renderToStaticMarkup(h(PatternFinding, { insight: insight('positive', 'less') }))).toContain('↓');
  });

  it('marks the tone with a word and a shape', () => {
    expect(renderToStaticMarkup(h(ToneMark, { tone: 'negative' }))).toMatch(/◆[\s\S]*life\.pat\.toneWatch/);
    expect(renderToStaticMarkup(h(ToneMark, { tone: 'positive' }))).toMatch(/●[\s\S]*life\.pat\.toneGood/);
    expect(renderToStaticMarkup(h(ToneMark, { tone: 'neutral' }))).toMatch(/○[\s\S]*life\.pat\.toneNeutral/);
  });
});
