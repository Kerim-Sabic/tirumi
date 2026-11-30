/**
 * On a table card of the waiter's phone ('waiter.table.actions' slot): take an order for
 * the table, or open its check. On the check's own screen these are its bottom buttons, so
 * nothing is drawn there.
 */
import { useLocation, useNavigate } from 'react-router-dom';
import { Plus, ReceiptText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { SlotProps } from '@/components/slots';

export default function TableOrderButtons({ checkId, tableNumber }: SlotProps['waiter.table.actions']) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  if (pathname.startsWith('/waiter/table/')) return null;
  return (
    <div className="flex gap-2">
      <Button className="min-h-[48px] flex-1 gap-1.5 rounded-xl text-sm font-semibold" aria-label={`Order for table ${tableNumber}`}
        onClick={() => navigate(`/waiter/table/${checkId}/order`)}>
        <Plus className="h-4 w-4" aria-hidden /> Order
      </Button>
      <Button variant="outline" className="min-h-[48px] flex-1 gap-1.5 rounded-xl bg-card text-sm font-semibold" aria-label={`Check of table ${tableNumber}`}
        onClick={() => navigate(`/waiter/table/${checkId}`)}>
        <ReceiptText className="h-4 w-4" aria-hidden /> Check
      </Button>
    </div>
  );
}
