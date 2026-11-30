import { useLayoutEffect, useRef } from 'react';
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
 * connection pill (components/staff/ConnectionPill.tsx).
 *
 * A band of its own above the page, not a card over it: floating over the top it hid the
 * back arrow and the page's title. While it shows, the page starts under it and the page's
 * sticky header sticks under it (index.css, html[data-offline]).
 */
const OfflineNotice = () => {
  const online = useOnline();
  const t = useT();
  const { pathname } = useLocation();
  const atTable = useCartStore((s) => !!s.sessionId);
  const show = !online && atTable && !isStaffPath(pathname);
  const band = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = document.documentElement;
    const el = band.current;
    if (!show || !el) return undefined;
    const measure = () => root.style.setProperty('--offline-h', `${Math.ceil(el.getBoundingClientRect().height)}px`);
    measure();
    root.setAttribute('data-offline', '');
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(el);
    return () => {
      observer?.disconnect();
      root.removeAttribute('data-offline');
      root.style.removeProperty('--offline-h');
    };
  }, [show]);

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          ref={band}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-x-0 top-0 z-[70] bg-foreground text-background pt-[env(safe-area-inset-top,0px)] pointer-events-none"
        >
          <p
            role="status"
            data-offline-notice
            className="mx-auto flex max-w-md items-start gap-2 px-4 py-2.5 text-[13px] font-sans leading-snug"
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
