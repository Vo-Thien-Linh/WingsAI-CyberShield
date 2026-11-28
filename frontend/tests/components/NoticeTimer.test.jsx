// @vitest-environment jsdom
import { describe, test, expect, vi, afterEach } from 'vitest';
import { renderHook, cleanup } from '@testing-library/react';
import { useAutoDismissNotice } from '../../src/utils/noticeTimer';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useAutoDismissNotice hook (src/utils/noticeTimer.js)', () => {
  test('calls onDismiss after configured duration when active', () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();

    renderHook(() => useAutoDismissNotice(true, onDismiss, 2500));

    vi.advanceTimersByTime(2499);
    expect(onDismiss).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  test('does not schedule timer when inactive or unmounted before expiry', () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();

    const { rerender, unmount } = renderHook(
      ({ active }) => useAutoDismissNotice(active, onDismiss, 3000),
      { initialProps: { active: false } }
    );

    vi.advanceTimersByTime(5000);
    expect(onDismiss).not.toHaveBeenCalled();

    rerender({ active: true });
    vi.advanceTimersByTime(1000);
    unmount();
    vi.advanceTimersByTime(5000);
    expect(onDismiss).not.toHaveBeenCalled();
  });
});
