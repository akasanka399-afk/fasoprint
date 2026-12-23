import { useCallback, useRef } from 'react';

/**
 * Triggers a callback after 3 rapid consecutive clicks/taps
 * within `maxDelayMs` (default 900ms).
 */
export function useTripleClick(onTripleClick: () => void, maxDelayMs = 900) {
  const countRef = useRef(0);
  const timerRef = useRef<number | null>(null);

  return useCallback(() => {
    countRef.current += 1;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }

    if (countRef.current >= 3) {
      countRef.current = 0;
      timerRef.current = null;
      onTripleClick();
      return;
    }

    timerRef.current = window.setTimeout(() => {
      countRef.current = 0;
      timerRef.current = null;
    }, maxDelayMs);
  }, [onTripleClick, maxDelayMs]);
}
