import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useT } from '@/lib/i18n';
import { fade, sheetUp } from '@/lib/motion';
import { useDialog } from '@/lib/use-dialog';
import { GUEST_NAME_MAX, rememberedGuestName } from '@/lib/guest-name';

interface Props {
  open: boolean;
  /** What the button says, e.g. "Send order · 35.50 KM". */
  sendLabel: string;
  busy?: boolean;
  onSubmit: (name: string) => void;
  onClose: () => void;
}

/**
 * The guest's name, asked at the moment they first send an order instead of in front of
 * the menu (me&u and sunday open the menu at once). One field and the send button in the
 * same sheet, so it costs the typing and nothing else; prefilled with the name this phone
 * gave last time. The name goes on the kitchen ticket, the waiter's "by guest" split and
 * the table's shared cart.
 */
const NameSheet = ({ open, sendLabel, busy = false, onSubmit, onClose }: Props) => {
  const t = useT();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const safeClose = () => { if (!busy) onClose(); };
  const { dialogProps } = useDialog({ open, onClose: safeClose, labelledBy: 'name-sheet-title' });

  useEffect(() => {
    if (open) { setName(rememberedGuestName() ?? ''); setError(''); }
  }, [open]);

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (busy) return;
    const trimmed = name.trim();
    if (!trimmed) { setError(t('name_required')); return; }
    onSubmit(trimmed.slice(0, GUEST_NAME_MAX));
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div variants={fade} initial="hidden" animate="show" exit="exit" className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          <div className="absolute inset-0 bg-foreground/40 backdrop-blur-sm" onClick={safeClose} />
          <motion.div
            variants={sheetUp}
            initial="hidden"
            animate="show"
            exit="exit"
            className="relative w-full max-w-lg bg-card rounded-t-3xl sm:rounded-3xl p-6 pb-safe sm:pb-6 shadow-lux-lg outline-none max-h-[92vh] overflow-y-auto"
            {...dialogProps}
          >
            <div className="w-10 h-1.5 rounded-full bg-foreground/15 mx-auto mb-4 sm:hidden" />
            <h2 id="name-sheet-title" className="font-serif text-[22px] font-semibold text-foreground">{t('name_sheet_title')}</h2>
            <p id="name-sheet-sub" className="mt-1 text-sm font-sans text-muted-foreground leading-relaxed">{t('name_sheet_sub')}</p>
            <form onSubmit={submit} className="mt-4 space-y-3" noValidate>
              <Input
                aria-label={t('name_placeholder')}
                aria-describedby={error ? 'name-sheet-error' : 'name-sheet-sub'}
                aria-invalid={!!error}
                placeholder={t('name_placeholder')}
                value={name}
                onChange={(e) => { setName(e.target.value); setError(''); }}
                maxLength={GUEST_NAME_MAX}
                autoFocus
                autoComplete="given-name"
                enterKeyHint="send"
                className="h-14 rounded-2xl text-lg bg-background"
              />
              {error && <p id="name-sheet-error" className="text-sm text-destructive font-sans" role="alert">{error}</p>}
              <Button
                type="submit"
                aria-busy={busy}
                disabled={busy}
                className="w-full h-14 rounded-2xl bg-primary text-primary-foreground font-sans font-semibold text-base hover:bg-sage-dark disabled:opacity-60 tap"
              >
                <span className="flex items-center gap-2">
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Send className="w-4 h-4 rtl:-scale-x-100" aria-hidden />}
                  {sendLabel}
                </span>
              </Button>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default NameSheet;
