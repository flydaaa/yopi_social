import { useCallback, useEffect, useRef, useState } from 'react';
import { copyText } from '../utils/clipboard';

export interface UseCopyToastResult {
  copiedKey: string | null;
  toastMsg: string | null;
  copy: (
    key: string,
    value: string,
    successMsg: string,
    failMsg?: string
  ) => Promise<boolean>;
}

export function useCopyToast(durationMs = 2400): UseCopyToastResult {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const copy = useCallback(
    async (
      key: string,
      value: string,
      successMsg: string,
      failMsg?: string
    ): Promise<boolean> => {
      const ok = await copyText(value);
      if (ok) {
        setCopiedKey(key);
        setToastMsg(successMsg);
      } else {
        setCopiedKey(null);
        setToastMsg(failMsg ?? null);
      }

      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }

      if (ok || failMsg) {
        timerRef.current = window.setTimeout(() => {
          setCopiedKey(null);
          setToastMsg(null);
          timerRef.current = null;
        }, durationMs);
      } else {
        timerRef.current = null;
      }

      return ok;
    },
    [durationMs]
  );

  return { copiedKey, toastMsg, copy };
}
