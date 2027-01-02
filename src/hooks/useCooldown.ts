import { useCallback, useEffect, useState } from 'react';

export interface CooldownState {
  secondsLeft: number;
  isCoolingDown: boolean;
  start: (seconds: number) => void;
  reset: () => void;
}

/** tracks a button/form cooldown using a single interval for its whole duration */
export function useCooldown(): CooldownState {
  const [secondsLeft, setSecondsLeft] = useState(0);
  const active = secondsLeft > 0;

  useEffect(() => {
    if (!active) return;

    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [active]);

  const start = useCallback((seconds: number) => {
    setSecondsLeft(Math.max(0, Math.ceil(seconds)));
  }, []);

  const reset = useCallback(() => {
    setSecondsLeft(0);
  }, []);

  return {
    secondsLeft,
    isCoolingDown: active,
    start,
    reset,
  };
}
