// NCC#526 (NCC-5): a goal's ⋯ holds the moves that can happen, and the pace
// sentence asks for whole workouts.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { createElement } from 'react';
import { find, installMiniDom, press, render, type El } from '../test/miniDom';

vi.mock('../lib/supabase', () => ({ supabase: { auth: { onAuthStateChange: () => ({}) } } }));
vi.mock('react-i18next', async (original) => ({
  ...(await original<object>()),
  useTranslation: () => ({
    t: (k: string, o?: { amount?: string }) => (o?.amount ? `${k}:${o.amount}` : k),
    i18n: { language: 'en' },
  }),
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => () => {} }));
vi.mock('../components/AppHeader', () => ({ default: ({ action }: { action: unknown }) => action }));

beforeAll(() => {
  installMiniDom();
  vi.stubGlobal('requestAnimationFrame', (fn: () => void) => { fn(); return 0; });
  Object.assign(document, { documentElement: {} });
  Object.assign((document.body as unknown as object).constructor.prototype, {
    getBoundingClientRect: () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }),
  });
});

const body = () => document.body as unknown as El;
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

describe('Goals in a roadmap', () => {
  it('offers only the moves that can happen, and rounds a count up', async () => {
    const { useGoalsStore } = await import('../store/useGoalsStore');
    const { useRoadmapsStore } = await import('../store/useRoadmapsStore');
    const goal = (id: string, position: number) => ({
      id, title: id, goalType: 'workout_count' as const, targetValue: 30, completed: false, roadmapId: 'r', position,
      startDate: day(-100), targetDate: day(110), syncStatus: 'synced' as const, createdAt: day(-10), updatedAt: day(-10),
    });
    useGoalsStore.setState({ goals: [goal('first', 1), goal('last', 2)] });
    useRoadmapsStore.setState({
      roadmaps: [{ id: 'r', title: 'Plan', position: 1, syncStatus: 'synced', createdAt: day(-10), updatedAt: day(-10) } as never],
      load: async () => {},
    });
    const { default: Goals } = await import('./Goals');
    const { ConfirmProvider } = await import('../components/ConfirmDialog');
    const { box, unmount } = await render(createElement(ConfirmProvider, null, createElement(Goals)));

    // 30 workouts, none done, under 16 weeks left: 1.9 a week, asked as 2.
    expect(box.textContent).toContain('goals.paceBehind:2');

    // The roadmap's own ⋯ comes first, then one per goal.
    const more = box.all().filter((e) => e.tagName === 'BUTTON' && e.attributes['aria-haspopup'] === 'menu' && e.attributes['aria-label'] === 'kit.actionsFor');
    expect(more).toHaveLength(3);
    const items = () => body().all().filter((e) => e.attributes.role === 'menuitem').map((e) => e.textContent);
    await press(more[1], 'onClick');
    expect(items()).toEqual(['common.edit', 'roadmaps.moveDown', 'roadmaps.takeOut', 'common.delete']);
    await press(more[1], 'onClick');
    await press(more[2], 'onClick');
    expect(items()).toEqual(['common.edit', 'roadmaps.moveUp', 'roadmaps.takeOut', 'common.delete']);
    expect(find(body(), (e) => e.attributes.role === 'menu').attributes['aria-label']).toBe('kit.actionsFor');
    await unmount();
  });
});
