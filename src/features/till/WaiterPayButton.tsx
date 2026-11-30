/**
 * On the waiter phone's table card ('waiter.table.actions' slot): "Pay or split"
 * opens the same pay sheet as the till, for this table.
 */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import type { SlotProps } from '@/components/slots';
import { checkView, tillSettings } from './api';
import { km } from './format';
import PaySheet from './PaySheet';
import { TILL_KEYS } from './keys';

export default function WaiterPayButton({ checkId, tableNumber }: SlotProps['waiter.table.actions']) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const check = useQuery({ queryKey: TILL_KEYS.check(checkId), queryFn: () => checkView(checkId), enabled: open });
  const settings = useQuery({ queryKey: TILL_KEYS.settings, queryFn: tillSettings, enabled: open, staleTime: 60_000 });
  return (
    <>
      <Button variant="outline" className="w-full min-h-[44px] rounded-xl" onClick={() => setOpen(true)}>
        <CreditCard className="mr-1.5 h-4 w-4" /> Pay or split
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="mx-auto max-h-[92dvh] max-w-3xl overflow-y-auto rounded-t-3xl">
          <SheetHeader className="mb-3 text-start">
            <SheetTitle>Table {tableNumber}{check.data ? ` · ${km(check.data.due_minor)}` : ''}</SheetTitle>
            <SheetDescription>Record what the table paid.</SheetDescription>
          </SheetHeader>
          {check.data && settings.data ? (
            <PaySheet check={check.data} settings={settings.data} onPaid={(due) => {
              void qc.invalidateQueries({ queryKey: ['till'] });
              void check.refetch();
              if (due <= 0) setOpen(false);
            }} />
          ) : check.error ? (
            <p className="text-destructive">{(check.error as Error).message}</p>
          ) : (
            <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
