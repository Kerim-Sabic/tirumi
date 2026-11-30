/**
 * Dashboard card (slot 'admin.dashboard.cards'): shown only when a till did not
 * accept events after every retry, or a fiscal receipt's outcome is unknown.
 * This is how the owner is alerted to dead letters.
 */
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { AdminCard, AdminCardContent, AdminCardHeader } from '@/components/admin/AdminCard';
import { Button } from '@/components/ui/button';
import type { SlotProps } from '@/components/slots/types';
import { useConnectorsOverview } from './api';
import { attentionCount, blockedDevices } from './model';

export default function ConnectionsAttentionCard({ venueId }: SlotProps['admin.dashboard.cards']) {
  const { data } = useConnectorsOverview(venueId);
  const n = attentionCount(data);
  if (!data || n === 0) return null;
  const parts = [
    data.dead_letters.length > 0 && `${data.dead_letters.length} event${data.dead_letters.length === 1 ? '' : 's'} a till did not accept`,
    data.fiscal_attention.length > 0 && `${data.fiscal_attention.length} fiscal receipt${data.fiscal_attention.length === 1 ? '' : 's'} to check`,
    blockedDevices(data).length > 0 && 'a fiscal device is blocked',
  ].filter(Boolean);
  return (
    <AdminCard>
      <AdminCardHeader icon={AlertTriangle} tone="accent" title="Connections need you" description={parts.join(' · ')}
        action={<Button asChild size="sm" variant="outline"><Link to="/admin/connections">Open connections</Link></Button>} />
      <AdminCardContent>
        <p className="text-[13px] text-muted-foreground">tirumi retried each one and stopped. Nothing is sent twice.</p>
      </AdminCardContent>
    </AdminCard>
  );
}
