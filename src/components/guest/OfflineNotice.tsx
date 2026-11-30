import { AnimatePresence, motion } from 'framer-motion';
import { WifiOff } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useOnline } from '@/hooks/useOnline';
import { isStaffPath, useT } from '@/lib/i18n';
import { useCartStore } from '@/lib/cart-store';

/**
 * A guest at a table whose phone loses its connection (café Wi-Fi drops, a basement room):
 * said at once, at the top of every guest screen, with what it means for their order.
 * Before this, nothing changed on screen until a send failed. Staff screens have their own
 * connection pill (components/staff/ConnectionPill.tsx). It takes no taps: the back arrow
 * under it still works.
 */
const OfflineNotice = () => {
  const online = useOnline();
  const t = useT();
  const { pathname } = useLocation();
  const atTable = useCartStore((s) => !!s.sessionId);
  const show = !online && atTable && !isStaffPath(pathname);
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ y: -16, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -16, opacity: 0 }}
          className="fixed inset-x-0 top-0 z-[70] flex justify-center px-3 pt-[calc(0.5rem+env(safe-area-inset-top,0px))] pointer-events-none"
        >
          <p
            role="status"
            data-offline-notice
            className="flex max-w-md items-start gap-2 rounded-2xl bg-foreground px-4 py-2.5 text-[13px] font-sans leading-snug text-background shadow-lux-lg"
          >
            <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            {t('offline_notice')}
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default OfflineNotice;
