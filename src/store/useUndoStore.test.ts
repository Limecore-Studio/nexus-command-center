import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  commitPendingDelete, deleteWithUndo, pauseUndo, resumeUndo, undoPendingDelete, useUndoStore, UNDO_MIN_LEFT_MS, UNDO_WINDOW_MS,
} from './useUndoStore';

// v1.22 (NCC#293) — a delete is held for the undo window, never run and
// reverted, so nothing is pushed unless it stands.

beforeEach(async () => {
  vi.useRealTimers();
  await commitPendingDelete();
  vi.useFakeTimers();
});

describe('deleteWithUndo', () => {
  it('hides the row at once and deletes it only when the window ends', async () => {
    const commit = vi.fn();
    deleteWithUndo('t1', 'Milk', commit);
    expect(useUndoStore.getState().hidden.has('t1')).toBe(true);
    expect(commit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(UNDO_WINDOW_MS);
    expect(commit).toHaveBeenCalledOnce();
    expect(useUndoStore.getState().hidden.has('t1')).toBe(false);
    expect(useUndoStore.getState().pending).toBeNull();
  });

  it('Undo shows the row again and nothing is deleted', async () => {
    const commit = vi.fn();
    deleteWithUndo('t2', 'Rent', commit);
    undoPendingDelete();
    await vi.advanceTimersByTimeAsync(UNDO_WINDOW_MS * 2);
    expect(commit).not.toHaveBeenCalled();
    expect(useUndoStore.getState().hidden.size).toBe(0);
  });

  it('a second delete commits the first right away', async () => {
    const first = vi.fn();
    const second = vi.fn();
    deleteWithUndo('a', 'A', first);
    deleteWithUndo('b', 'B', second);
    await vi.advanceTimersByTimeAsync(0);
    expect(first).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();
    expect(useUndoStore.getState().pending?.id).toBe('b');
  });
});

// NCC#526 (NCC-4): the window stands still while the bar is hovered or focused.
describe('pausing the window', () => {
  it('nothing is deleted while paused, and at least 3 s are left after', async () => {
    const commit = vi.fn();
    deleteWithUndo('p1', 'Milk', commit);
    await vi.advanceTimersByTimeAsync(UNDO_WINDOW_MS - 1000);
    pauseUndo();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(commit).not.toHaveBeenCalled();
    resumeUndo();
    await vi.advanceTimersByTimeAsync(UNDO_MIN_LEFT_MS - 1);
    expect(commit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(commit).toHaveBeenCalledOnce();
  });

  it('pausing twice keeps the time left, and resuming with nothing held does nothing', async () => {
    const commit = vi.fn();
    deleteWithUndo('p2', 'Rent', commit);
    await vi.advanceTimersByTimeAsync(1000);
    pauseUndo();
    pauseUndo();
    resumeUndo();
    resumeUndo();
    await vi.advanceTimersByTimeAsync(UNDO_WINDOW_MS - 1000 - 1);
    expect(commit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(commit).toHaveBeenCalledOnce();
    resumeUndo();
    await vi.advanceTimersByTimeAsync(UNDO_WINDOW_MS);
    expect(commit).toHaveBeenCalledOnce();
  });
});
