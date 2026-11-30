/**
 * Workstream D: the button that opens the "Sold out / stock" sheet, one for
 * the kitchen display header and one for the waiter phone (the same component,
 * two looks). It keeps the sheet's changes, so one that is still on its way,
 * or failed, is still there when the sheet is opened again.
 */
import { useState } from 'react';
import { Ban } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SoldOutSheet } from './SoldOutSheet';
import { useSoldOutActions } from './sold-out-data';

export function SoldOutButton({ variant }: { variant: 'kitchen' | 'waiter' }) {
  const [open, setOpen] = useState(false);
  const actions = useSoldOutActions();

  return (
    <>
      {variant === 'kitchen' ? (
        <Button
          type="button"
          variant="ghost"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          className="min-h-[48px] gap-1.5 rounded-full px-4 font-sans text-sm font-medium"
        >
          <Ban className="h-4 w-4" aria-hidden />
          Sold out / stock
        </Button>
      ) : (
        <Button
          type="button"
          variant="outline"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          className="h-auto min-h-[56px] w-full justify-start gap-3 rounded-xl px-4 py-3 font-sans"
        >
          <Ban className="h-5 w-5 shrink-0" aria-hidden />
          <span className="min-w-0 text-left">
            <span className="block text-base font-semibold text-foreground">Sold out / stock</span>
            <span className="block text-sm font-normal text-muted-foreground">86 a dish, or count portions</span>
          </span>
        </Button>
      )}
      <SoldOutSheet open={open} onOpenChange={setOpen} tracked={actions.tracked} actions={actions} />
    </>
  );
}

export default SoldOutButton;
