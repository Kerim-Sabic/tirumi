import React, { useEffect, useRef, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ShoppingBag, UserPlus } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useCartStore } from '@/lib/cart-store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { GUEST_NAME_MAX, rememberedGuestName, saveGuestName } from '@/lib/guest-name';
import { useI18n, useT } from '@/lib/i18n';
import { springSheet, exitTransition, fade } from '@/lib/motion';
import { listPendingJoinRequests, resolveJoinRequest } from '@/lib/guest-api';
import { othersIn, startSharedCart, syncSharedCart, useSharedCart } from '@/lib/shared-cart';
import { useTableText } from '@/features/waiter/strings';
import OfflineNotice from './OfflineNotice';

interface JoinReq {
  id: string;
  guest_name: string;
  client_id: string;
  status: 'pending' | 'approved' | 'declined';
}

/** Where the guest's own pages live; the staff screens and the back office are not a table. */
const GUEST_PATH = /^\/((bs|ar)\/)?(menu|cart|tab)(\/|$)/;
/** The menu: the one place the cart bar is, and the table's cart is a tap away from. */
const MENU_PATH = /^\/((bs|ar)\/)?menu(\/|$)/;

/**
 * The table's shared cart, kept in step for as long as this phone is at a table
 * (src/lib/shared-cart.ts), and the words for what happens to the guest's own lines:
 * somebody sent them with the table's order, or took one off.
 *
 * On the menu, while others at the table have something in the cart, a small pill says
 * so and opens the tab, where the cart is and where it can be sent.
 */
const TableCartPresence = ({ atTable }: { atTable: boolean }) => {
  const tt = useTableText();
  const { list } = useI18n();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const cart = useSharedCart((s) => s.cart);
  const notice = useSharedCart((s) => s.notice);
  const clearNotice = useSharedCart((s) => s.clearNotice);
  const tableNumber = useCartStore((s) => s.tableNumber);
  const qrToken = useCartStore((s) => s.qrToken);
  const onGuestPage = GUEST_PATH.test(pathname);

  // Asking only while a guest page is on screen: a waiter's phone that once sat at a table stays quiet.
  useEffect(() => {
    if (!atTable || !onGuestPage) return;
    return startSharedCart();
  }, [atTable, onGuestPage]);

  const openTab = useCallback(() => {
    const params = new URLSearchParams();
    if (tableNumber) params.set('table', String(tableNumber));
    if (qrToken) params.set('token', qrToken);
    const qs = params.toString();
    navigate(`/tab${qs ? `?${qs}` : ''}#table-cart`);
  }, [navigate, tableNumber, qrToken]);

  useEffect(() => {
    if (!notice) return;
    if (notice.kind === 'removed') {
      toast.info(tt('removed_by_table', { dish: list(notice.dishes) }), { duration: 7000 });
    } else if (notice.kind === 'own_sent') {
      toast.success(tt('sent', { code: notice.code ?? '' }));
    } else {
      toast.success(
        notice.by ? tt('yours_sent', { name: notice.by, code: notice.code ?? '' }) : tt('yours_sent_anon', { code: notice.code ?? '' }),
        { duration: 9000 },
      );
    }
    clearNotice();
  }, [notice, clearNotice, tt, list]);

  // Somebody who has just sat down (a late joiner) is told once what the table has already put together.
  const greeted = useRef<string | null>(null);
  const others = othersIn(cart);
  useEffect(() => {
    if (!cart || !atTable || greeted.current === cart.check_id) return;
    greeted.current = cart.check_id;
    if (others.count > 0 && !pathname.startsWith('/tab')) {
      toast(tt('others_have', { n: others.count }), { duration: 8000, action: { label: tt('view'), onClick: openTab } });
    }
  }, [cart, atTable, others.count, pathname, tt, openTab]);

  if (!atTable || !cart || cart.enabled === false || others.count === 0 || !MENU_PATH.test(pathname)) return null;
  return (
    <button
      type="button"
      onClick={openTab}
      aria-label={tt('pill_label', { n: others.count })}
      data-table-cart-pill
      className="fixed start-4 z-40 flex min-h-[44px] items-center gap-2 rounded-full border border-border bg-card/95 px-3.5 font-sans text-sm font-semibold text-foreground shadow-lg backdrop-blur-lg bottom-[calc(env(safe-area-inset-bottom)+5.75rem)]"
    >
      <ShoppingBag className="h-4 w-4 text-primary" aria-hidden />
      {tt('pill', { n: others.count })}
    </button>
  );
};

/**
 * Mounted globally for guests. When this device is in an active table session,
 * it polls for other phones requesting to join and shows an Accept/Decline
 * prompt. Anyone already at the table can approve; polling closes the prompt
 * once one person acts (or the 30s auto-approve fires).
 *
 * It also keeps the table's shared cart in step (TableCartPresence above).
 */
const TablePresence = () => {
  const sessionId = useCartStore((s) => s.sessionId);
  const sessionToken = useCartStore((s) => s.sessionToken);
  const clientId = useCartStore((s) => s.clientId);
  const guestName = useCartStore((s) => s.guestName);
  const t = useT();
  const [pending, setPending] = useState<JoinReq[]>([]);
  /**
   * This phone opened the table without a name (it is asked at the first send). When the table
   * becomes shared, the newcomer sees whose dishes are whose: offer the name here, optional.
   */
  const [myName, setMyName] = useState('');
  const askMyName = !guestName;
  const firstPending = pending[0]?.id;
  useEffect(() => { if (firstPending && askMyName) setMyName(rememberedGuestName() ?? ''); }, [firstPending, askMyName]);

  const load = useCallback(async () => {
    if (!sessionId || !sessionToken) { setPending([]); return; }
    const data = await listPendingJoinRequests(sessionId, sessionToken, clientId).catch(() => []);
    // This component is mounted globally for every guest, so a non-array
    // response (an RPC returning NULL, an offline stub) must not be able to
    // take the whole app down with it.
    setPending(Array.isArray(data) ? (data as JoinReq[]) : []);
  }, [sessionId, sessionToken, clientId]);

  useEffect(() => {
    if (!sessionId || !sessionToken) { setPending([]); return; }
    load();
    const id = setInterval(load, 5000);
    return () => { clearInterval(id); };
  }, [sessionId, sessionToken, load]);

  const resolve = async (id: string, status: 'approved' | 'declined') => {
    setPending((p) => p.filter((r) => r.id !== id)); // optimistic
    if (!sessionId || !sessionToken) return;
    const named = askMyName && myName.trim() ? myName.trim().slice(0, GUEST_NAME_MAX) : null;
    if (named) void saveGuestName(named);
    await resolveJoinRequest(sessionId, sessionToken, id, status, named ?? guestName ?? null).catch(() => load());
    // Whoever has just been let in may add to the table's cart at once: look again soon.
    if (status === 'approved') setTimeout(() => { void syncSharedCart(); }, 1500);
  };

  const current = pending[0];

  return (
    <>
    <OfflineNotice />
    <TableCartPresence atTable={!!sessionId && !!sessionToken} />
    <AnimatePresence>
      {current && (
        <motion.div
          key={current.id}
          variants={fade}
          initial="hidden"
          animate="show"
          exit="exit"
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center"
        >
          <div className="absolute inset-0 bg-foreground/40 backdrop-blur-sm" />
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%', transition: exitTransition }}
            transition={springSheet}
            className="relative w-full max-w-sm bg-card rounded-t-3xl sm:rounded-3xl p-6 text-center shadow-lux-lg"
          >
            <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
              <UserPlus className="w-8 h-8 text-primary" />
            </div>
            <h2 className="font-serif text-xl font-bold text-primary">{current.guest_name}</h2>
            <p className="text-sm text-muted-foreground font-sans mt-1">{t('wants_to_join')}</p>
            {askMyName && (
              <div className="mt-4 text-start">
                <label htmlFor="join-my-name" className="text-sm font-sans text-muted-foreground">{t('your_name_for_table')}</label>
                <Input
                  id="join-my-name"
                  value={myName}
                  onChange={(e) => setMyName(e.target.value)}
                  maxLength={GUEST_NAME_MAX}
                  autoComplete="given-name"
                  placeholder={t('name_placeholder')}
                  className="mt-1 h-12 rounded-2xl text-base"
                />
              </div>
            )}
            <div className="mt-6 flex gap-3">
              <Button variant="outline" className="flex-1 rounded-full tap" onClick={() => resolve(current.id, 'declined')}>
                {t('decline')}
              </Button>
              <Button
                className="flex-1 rounded-full bg-primary text-primary-foreground hover:bg-sage-dark tap"
                onClick={() => resolve(current.id, 'approved')}
              >
                {t('accept')}
              </Button>
            </div>
            {pending.length > 1 && (
              <p className="text-[11px] text-muted-foreground mt-3 font-sans tabular-nums">{t('more_waiting_n', { n: pending.length - 1 })}</p>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
    </>
  );
};

export default TablePresence;
