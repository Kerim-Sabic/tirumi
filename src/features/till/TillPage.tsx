/** /till: the till on the bar's tablet, for any signed-in staff member. /admin/till: the same inside the admin. */
import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useStaffVenue } from '@/hooks/useStaffVenue';
import { useStaffDocument } from '@/components/staff/useStaffDocument';
import { HOME } from '@/components/staff/staff-brand';
import type { AdminOutletContext } from '@/components/admin/AdminLayout';
import { AdminPageHeader } from '@/components/admin/AdminPage';
import TillScreen from './TillScreen';

export function TillStandalone() {
  const [userId, setUserId] = useState<string | null>(null);
  const venueName = useStaffVenue(userId)?.venue.name ?? HOME.name;
  useStaffDocument(`Till · ${venueName}`, 'floor');
  useEffect(() => {
    void supabase.auth.getSession().then(({ data: { session } }) => setUserId(session?.user.id ?? null));
  }, []);
  return (
    <div className="flex min-h-[100dvh] flex-col bg-background">
      <header className="flex items-center gap-2 border-b border-border/70 px-3 py-2">
        <Link to="/waiter" className="inline-flex min-h-[44px] items-center gap-1 rounded-xl px-2 text-sm text-muted-foreground hover:bg-muted">
          <ArrowLeft className="h-4 w-4" /> Waiter
        </Link>
        <h1 className="font-serif text-xl font-bold">Till</h1>
        <span className="truncate text-sm text-muted-foreground">· {venueName}</span>
      </header>
      <main className="min-h-0 flex-1"><TillScreen venueName={venueName} /></main>
    </div>
  );
}

export function TillAdminPage() {
  const outlet = useOutletContext<AdminOutletContext | null>();
  const venueName = outlet?.venueName ?? HOME.name;
  return (
    <div>
      <AdminPageHeader title="Till" description="Take payments, split, void and discount with a reason, and count the drawer." />
      <TillScreen venueName={venueName} />
    </div>
  );
}
