import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { act, createElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { installMiniDom, render, press, props, find, settle, El } from '../test/miniDom';

// NCC#590 — setup ends with one ready habit or one typed task, saved once.
vi.mock('../lib/supabase', () => ({ supabase: { auth: { getUser: async () => ({ data: { user: null } }) } } }));

// The picker measures the page to scroll to the current language.
vi.mock('../components/LanguageGrid', () => ({ default: () => null }));

installMiniDom();
// Switching language sets the page's direction.
Object.assign(document, { documentElement: new El('HTML', document) });
const { setLanguage } = await import('../i18n');
const { db } = await import('../db/database');
const { useLifeProfileStore } = await import('../store/useLifeProfileStore');
const { useHabitsStore } = await import('../store/useHabitsStore');
const { presetProfile, withDomainEnabled } = await import('../lib/lifeProfile');
const { isOnboarded } = await import('../lib/onboarding');
const { readyHabits } = await import('../lib/firstThing');
const { default: Onboarding } = await import('./Onboarding');

/** Longer than the last step's pause after a tap on Continue. */
const pause = () => act(() => new Promise<void>((r) => setTimeout(r, 450)));
const button = (box: El, label: string) => find(box, (e) => e.nodeName === 'BUTTON' && e.textContent === label);
const has = (box: El, label: string) => box.all().some((e) => e.nodeName === 'BUTTON' && e.textContent === label);
const click = (box: El, label: string) => press(button(box, label), 'onClick');

async function open() {
  const onDone = vi.fn();
  const { box } = await render(createElement(MemoryRouter, null, createElement(Onboarding, { onDone })));
  return { box, onDone };
}

/** To the last step, with the double-tap pause behind us. */
async function toLastStep(box: El) {
  await click(box, 'Get started');
  await click(box, 'Continue');
  await click(box, 'Continue');
  await pause();
}

const counts = async () => ({ habits: await db.habits.count(), tasks: await db.tasks.count() });

beforeAll(async () => {
  await setLanguage('en');
});

beforeEach(async () => {
  localStorage.clear();
  await db.habits.clear();
  await db.tasks.clear();
  await db.syncQueue.clear();
  useHabitsStore.setState({ habits: [] });
  useLifeProfileStore.setState({ profile: presetProfile('student') });
});

describe('the ready habits', () => {
  it('are four to six for each preset, and none when habits are off', () => {
    for (const preset of ['student', 'professional'] as const) {
      const keys = readyHabits(presetProfile(preset));
      expect(keys.length).toBeGreaterThanOrEqual(4);
      expect(keys.length).toBeLessThanOrEqual(6);
    }
    expect(readyHabits(presetProfile('student'))).toContain('study');
    expect(readyHabits(presetProfile('professional'))).toContain('mainTask');
    expect(readyHabits(presetProfile('professional'))).not.toContain('study');
    expect(readyHabits(withDomainEnabled(presetProfile('student'), 'habits', false))).toEqual([]);
  });
});

describe('setup', () => {
  it('saves a tapped habit once, through the store, then closes', async () => {
    const { box, onDone } = await open();
    await toLastStep(box);
    const read = button(box, 'Read for 10 minutes');
    // Both taps of a double tap, before anything re-renders.
    props(read).onClick();
    props(read).onClick();
    await settle();
    expect(await db.habits.toArray()).toMatchObject([
      { title: 'Read for 10 minutes', type: 'binary', frequencyKind: 'daily' },
    ]);
    expect((await db.syncQueue.toArray()).map((q) => [q.entityType, q.operation])).toEqual([['habit', 'insert']]);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(isOnboarded()).toBe(true);
  });

  it('saves the name in the language picked, and does not repeat a habit that exists', async () => {
    await setLanguage('fi');
    try {
      await useHabitsStore.getState().addHabit({ title: 'Lue 10 minuuttia', type: 'binary', frequencyKind: 'daily' });
      const { box } = await open();
      await click(box, 'Aloita');
      await click(box, 'Jatka');
      await click(box, 'Jatka');
      await pause();
      await click(box, 'Lue 10 minuuttia');
      expect((await counts()).habits).toBe(1);
    } finally {
      await setLanguage('en');
    }
  });

  it('saves a typed task, due today, and nothing for an empty line', async () => {
    const { box, onDone } = await open();
    await toLastStep(box);
    const input = () => find(box, (e) => e.nodeName === 'INPUT');
    await press(input(), 'onChange', '   ');
    await click(box, 'Add task');
    expect(onDone).not.toHaveBeenCalled();
    await press(input(), 'onChange', '  Call the dentist ');
    await click(box, 'Add task');
    const tasks = await db.tasks.toArray();
    expect(tasks).toMatchObject([{ title: 'Call the dentist', priority: 'medium', category: 'personal', completed: false }]);
    expect(tasks[0].dueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('adds nothing when skipped or left for later, and ignores a tap carried over from Continue', async () => {
    const skipped = await open();
    await click(skipped.box, 'Skip');
    expect(skipped.onDone).toHaveBeenCalledTimes(1);

    localStorage.clear();
    const { box, onDone } = await open();
    await click(box, 'Get started');
    await click(box, 'Continue');
    await click(box, 'Continue');
    await click(box, 'Read for 10 minutes');
    await click(box, 'Later');
    expect(onDone).not.toHaveBeenCalled();
    await pause();
    await click(box, 'Later');
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(await counts()).toEqual({ habits: 0, tasks: 0 });
  });

  it('offers only the task when habits are off', async () => {
    useLifeProfileStore.setState({ profile: withDomainEnabled(presetProfile('student'), 'habits', false) });
    const { box } = await open();
    await toLastStep(box);
    expect(has(box, 'Add task')).toBe(true);
    expect(has(box, 'Read for 10 minutes')).toBe(false);
  });

  it('keeps the picked preset through Back, and saves it only when setup closes', async () => {
    const { box } = await open();
    await click(box, 'Get started');
    await press(find(box, (e) => e.nodeName === 'BUTTON' && e.textContent.startsWith('Professional')), 'onClick');
    // A saved profile would count as "already set up" before the last step.
    expect(isOnboarded()).toBe(false);
    await click(box, 'Continue');
    await click(box, 'Continue');
    await click(box, 'Back');
    await click(box, 'Continue');
    await pause();
    await click(box, "Pick the day's main task");
    expect(useLifeProfileStore.getState().profile.preset).toBe('professional');
    expect(await counts()).toEqual({ habits: 1, tasks: 0 });
  });
});
