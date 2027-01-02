import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCountdown } from './useCountdown';

describe('useCountdown', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-29T00:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('ticks every second while active and updates formatted countdown', () => {
    const targetIso = '2026-12-29T00:00:05.000Z';
    const { result } = renderHook(() => useCountdown(targetIso));

    expect(result.current.isExpired).toBe(false);
    expect(result.current.seconds).toBe(5);
    expect(result.current.formatted).toBe('00h 00m 05s');

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.seconds).toBe(4);
    expect(result.current.formatted).toBe('00h 00m 04s');

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(result.current.seconds).toBe(2);
    expect(result.current.formatted).toBe('00h 00m 02s');
  });

  it('clears the interval cleanly as soon as the target expires', () => {
    const clearIntervalSpy = vi.spyOn(window, 'clearInterval');
    const targetIso = '2026-12-29T00:00:02.000Z';
    const { result } = renderHook(() => useCountdown(targetIso));

    expect(result.current.isExpired).toBe(false);
    expect(vi.getTimerCount()).toBe(1);

    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect(result.current.isExpired).toBe(true);
    expect(result.current.formatted).toBe('00d 00h 00m 00s');
    expect(clearIntervalSpy).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);

    // No extra ticks or interval restarts after expiry
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(clearIntervalSpy).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not start an interval if targetIso is already expired or invalid', () => {
    const setIntervalSpy = vi.spyOn(window, 'setInterval');

    const expired = renderHook(() => useCountdown('2026-12-28T23:59:59.000Z'));
    expect(expired.result.current.isExpired).toBe(true);
    expect(expired.result.current.formatted).toBe('00d 00h 00m 00s');
    expect(setIntervalSpy).not.toHaveBeenCalled();

    const invalid = renderHook(() => useCountdown('not-a-date'));
    expect(invalid.result.current.isExpired).toBe(true);
    expect(invalid.result.current.formatted).toBe('00d 00h 00m 00s');
    expect(setIntervalSpy).not.toHaveBeenCalled();
  });

  it('formats days when target is more than 24 hours away', () => {
    const { result } = renderHook(() => useCountdown('2026-12-31T03:04:05.000Z'));
    expect(result.current.isExpired).toBe(false);
    expect(result.current.days).toBe(2);
    expect(result.current.hours).toBe(3);
    expect(result.current.minutes).toBe(4);
    expect(result.current.seconds).toBe(5);
    expect(result.current.formatted).toBe('2d 03h 04m 05s');
  });
});
