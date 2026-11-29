import { useCallback } from 'react';
import { useI18n } from '@/lib/i18n';

/** An option's price change as the guest reads it: "+0,50 KM", "−0,50 KM", or null when free. */
export function useDeltaLabel() {
  const { price } = useI18n();
  return useCallback((deltaMinor: number): string | null => {
    if (!deltaMinor) return null;
    const amount = price(Math.abs(deltaMinor) / 100);
    return deltaMinor > 0 ? `+${amount}` : `−${amount}`;
  }, [price]);
}
