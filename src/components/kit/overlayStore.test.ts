import { describe, expect, it, vi } from 'vitest';
import { handleBack, pushBack } from './overlayStore';

const nav = (canGoBack: boolean) => ({ canGoBack, back: vi.fn(), exit: vi.fn() });

describe('Android Back order (NCC#437)', () => {
  it('closes the topmost overlay first: confirm over a form sheet over nothing', () => {
    const sheet = vi.fn();
    const confirm = vi.fn();
    const offSheet = pushBack(sheet);
    const offConfirm = pushBack(confirm);
    const n = nav(true);

    expect(handleBack(n)).toBe('overlay');
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(sheet).not.toHaveBeenCalled();
    expect(n.back).not.toHaveBeenCalled();

    offConfirm(); // the confirm closed
    expect(handleBack(n)).toBe('overlay');
    expect(sheet).toHaveBeenCalledTimes(1);
    expect(n.back).not.toHaveBeenCalled();

    offSheet(); // the sheet closed
    expect(handleBack(n)).toBe('back');
    expect(n.back).toHaveBeenCalledTimes(1);
    expect(n.exit).not.toHaveBeenCalled();
  });

  it('exits at the root when nothing is open and there is no history', () => {
    const n = nav(false);
    expect(handleBack(n)).toBe('exit');
    expect(n.exit).toHaveBeenCalledTimes(1);
  });

  it('a dirty form that asks stays registered, so nothing navigates', () => {
    const ask = vi.fn(); // FormSheet's requestClose: opens "Discard changes?", doesn't close
    const off = pushBack(ask);
    const n = nav(true);
    handleBack(n);
    handleBack(n);
    expect(ask).toHaveBeenCalledTimes(2);
    expect(n.back).not.toHaveBeenCalled();
    off();
  });

  it('unregistering out of order removes the right handler', () => {
    const a = vi.fn();
    const b = vi.fn();
    const offA = pushBack(a);
    const offB = pushBack(b);
    offA();
    handleBack(nav(true));
    expect(b).toHaveBeenCalledTimes(1);
    expect(a).not.toHaveBeenCalled();
    offB();
  });
});
