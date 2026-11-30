/**
 * The admin dashboard's count of tickets that did not print today (slot 'admin.dashboard.cards').
 * Always there once the read works: a quiet "None today" is the point, so a manager sees the number whether it is
 * zero or not. Red while some still need a person.
 */
import { Link } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { AdminCard, AdminCardContent, AdminCardHeader } from '@/components/admin/AdminCard';
import { Button } from '@/components/ui/button';
import type { SlotProps } from '@/components/slots/types';
import { cn } from '@/lib/utils';
import { usePrintState } from './api';
import { usePrintText } from './strings';

export default function PrintFailuresCard(_props: SlotProps['admin.dashboard.cards']) {
  const { say, dir } = usePrintText();
  const { data } = usePrintState();
  if (!data) return null;
  const { failed_today: failed, open, printed_today: printed } = data.counts;

  return (
    <AdminCard className="mb-6" data-testid="print-failures-card" data-open={open} dir={dir}>
      <AdminCardHeader
        icon={Printer}
        tone={open > 0 ? 'destructive' : 'primary'}
        title={say('card_title')}
        action={<Button asChild size="sm" variant="outline"><Link to="/admin/print-safety">{say('card_open_page')}</Link></Button>}
      />
      <AdminCardContent className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <p className={cn('font-sans text-[28px] font-semibold leading-none tracking-tight', open > 0 ? 'text-destructive' : 'text-foreground')} data-testid="print-failures-count">
          {failed}
        </p>
        <p className="font-sans text-[13px] text-muted-foreground">
          {failed === 0 ? say('card_none') : open > 0 ? say('card_open', { n: open }) : say('card_all_done')}
          {' · '}
          {say('card_printed', { n: printed })}
        </p>
      </AdminCardContent>
    </AdminCard>
  );
}
