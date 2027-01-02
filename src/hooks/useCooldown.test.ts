import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCooldown } from './useCooldown';

describe('useCooldown', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('starts countdown, creates only one interval across ticks, and stops at 0', () => {
    const setIntervalSpy = vi.spyOn(window, 'setInterval');
    const clearIntervalSpy = vi.spyOn(window, 'clearInterval');

    const { result } = renderHook(() => useCooldown());

    expect(result.current.secondsLeft).toBe(0);
    expect(result.current.isCoolingDown).toBe(false);
    expect(setIntervalSpy).not.toHaveBeenCalled();

    act(() => {
      result.current.start(3.2);
    });

    expect(result.current.secondsLeft).toBe(4);
    expect(result.current.isCoolingDown).toBe(true);
    expect(setIntervalSpy).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.secondsLeft).toBe(3);
    expect(setIntervalSpy).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(result.current.secondsLeft).toBe(0);
    expect(result.current.isCoolingDown).toBe(false);
    expect(clearIntervalSpy).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);

    // Further time passing does not go negative or restart intervals
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(result.current.secondsLeft).toBe(0);
    expect(setIntervalSpy).toHaveBeenCalledTimes(1);
  });

  it('resets cleanly and clears the active interval', () => {
    const clearIntervalSpy = vi.spyOn(window, 'clearInterval');
    const { result } = renderHook(() => useCooldown());

    act(() => {
      result.current.start(10);
    });
    expect(result.current.isCoolingDown).toBe(true);
    expect(result.current.secondsLeft).toBe(10);

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(result.current.secondsLeft).toBe(8);

    act(() => {
      result.current.reset();
    });
    expect(result.current.secondsLeft).toBe(0);
    expect(result.current.isCoolingDown).toBe(false);
    expect(clearIntervalSpy).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
