/**
 * Dashboard card (slot 'admin.dashboard.cards'): shown only when an ingredient is at or under the level you set,
 * or has gone below zero. A restaurant that keeps no inventory never sees it.
 */
import { Link } from 'react-router-dom';
import { Warehouse } from 'lucide-react';
import { AdminCard, AdminCardContent, AdminCardHeader } from '@/components/admin/AdminCard';
import { Button } from '@/components/ui/button';
import type { SlotProps } from '@/components/slots/types';
import { useOverview } from './api';
import { withUnit } from './units';

export default function LowStockCard(_props: SlotProps['admin.dashboard.cards']) {
  const { data } = useOverview();
  if (!data || (data.low_count === 0 && data.negative === 0)) return null;
  const shown = data.low.slice(0, 4);
  const more = data.low_count - shown.length;
  const parts = [data.low_count > 0 && `${data.low_count} running low`, data.negative > 0 && `${data.negative} below zero`].filter(Boolean);
  return (
    <AdminCard className="mb-6">
      <AdminCardHeader icon={Warehouse} tone="accent" title="Stock needs a look" description={parts.join(' · ')}
        action={<Button asChild size="sm" variant="outline" className="min-h-[44px]"><Link to="/admin/inventory">Open inventory</Link></Button>} />
      {shown.length > 0 && (
        <AdminCardContent>
          <ul className="space-y-1.5 text-[13px] font-sans" data-testid="low-stock-card">
            {shown.map((i) => (
              <li key={i.ingredient_id} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate font-medium">{i.name}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{withUnit(i.on_hand, i.unit)} left</span>
              </li>
            ))}
          </ul>
          {more > 0 && <p className="mt-2 text-xs text-muted-foreground">and {more} more</p>}
        </AdminCardContent>
      )}
    </AdminCard>
  );
}
