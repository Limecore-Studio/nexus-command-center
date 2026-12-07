import { describe, it, expect } from 'vitest';
import { buildPrompt, languageName } from './aiNarrative';

// NCC#378: the narrative is written in the app language, not always English.
const input = { lifeScore: 60, workouts: 80, study: 40, habits: 55, budget: 20, insightHeadlines: [] };

describe('life narrative prompt', () => {
  it('names the app language in English', () => {
    expect(languageName('fi')).toBe('Finnish');
    expect(languageName('ar')).toBe('Arabic');
    expect(languageName('en')).toBe('English');
  });

  it('tells the model to write in it', () => {
    expect(buildPrompt(input, 'fi')).toContain('Write the summary in Finnish');
    expect(buildPrompt(input)).toContain('Write the summary in English');
  });
});
