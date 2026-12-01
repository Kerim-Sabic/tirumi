/**
 * Admin → Service → Delivery orders: the same counter list a waiter has, for the manager, with the switch where it lives.
 * Phase A: the orders come from the restaurant's own entry (the phone) or from an adapter that is not built yet; nothing
 * here collects money or issues a receipt.
 */
import { Link } from 'react-router-dom';
import { AdminPageHeader } from '@/components/admin/AdminPage';
import { AdminCard } from '@/components/admin/AdminCard';
import { SwitchOnButton } from '@/features/venue-features/SwitchOnButton';
import { useDeliveryBoard } from './api';
import { DeliveryCounter } from './DeliveryCounter';
import { useDeliveryText } from './strings';

export default function DeliveryAdminPage() {
  const { say } = useDeliveryText();
  const { data } = useDeliveryBoard();
  return (
    <div className="max-w-5xl" data-testid="delivery-admin">
      <AdminPageHeader title={say('title')} description={say('intro')} />
      {data && !data.enabled && (
        <AdminCard className="mb-6 flex flex-col gap-3 border-accent/40 bg-accent/5 px-5 py-4 text-sm font-sans sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <p className="text-foreground">{say('off')}</p>
          <SwitchOnButton feature="delivery" />
        </AdminCard>
      )}
      <p className="mb-2 text-sm font-sans text-muted-foreground">
        {say('admin_switch')} <Link to="/admin/features" className="font-semibold text-foreground underline underline-offset-2">{say('admin_features')}</Link>
      </p>
      <DeliveryCounter embedded />
    </div>
  );
}
