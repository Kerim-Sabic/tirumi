/**
 * Admin → Guests (/admin/crm): the restaurant's own guest list and what it does with it.
 * Six tabs, each a screen of its own: Overview, Guests, Campaigns, Loyalty, Codes, Privacy.
 * ?tab=<id> opens one, so a link (an alert, the docs) can point straight at it.
 *
 * Why each exists: crm-research.md 6.1-6.7. Everything is read and written through
 * src/features/crm/api.ts; the server checks every permission again.
 */
import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AdminPageHeader } from '@/components/admin/AdminPage';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useCrmOverview } from '../api';
import { CRM_TABS, type CrmTabId } from './model';
import OverviewTab from './OverviewTab';
import GuestsTab from './GuestsTab';
import CampaignsTab from './CampaignsTab';
import LoyaltyTab from './LoyaltyTab';
import CodesTab from './CodesTab';
import PrivacyTab from './PrivacyTab';

const isTab = (v: string | null): v is CrmTabId => CRM_TABS.some((t) => t.id === v);

const CrmAdminPage = () => {
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab');
  const tab: CrmTabId = isTab(raw) ? raw : 'overview';
  const overview = useCrmOverview();
  const listRef = useRef<HTMLDivElement>(null);
  // On a phone the row scrolls: keep the open tab in sight (a link to ?tab=privacy).
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>('[data-state="active"]');
    const list = listRef.current;
    if (el && list && list.scrollWidth > list.clientWidth) list.scrollTo({ left: el.offsetLeft - list.clientWidth / 2 + el.offsetWidth / 2, behavior: 'smooth' });
  }, [tab]);
  const go = (id: CrmTabId) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (id === 'overview') next.delete('tab'); else next.set('tab', id);
    return next;
  });

  /** A count beside a tab's name for what waits for the manager there. */
  const badge: Partial<Record<CrmTabId, number>> = {
    overview: overview.data?.unseen_alerts ?? 0,
    privacy: overview.data?.overdue_data_requests ?? 0,
  };

  return (
    <Tabs value={tab} onValueChange={(v) => go(v as CrmTabId)} className="min-w-0">
      <AdminPageHeader
        title="Guests"
        description="Your own guest list: who comes back, the stamp card, discount codes and the messages you send. Guests join after they order; offers go only to those who ticked a box for them."
      >
          <TabsList
            ref={listRef}
            aria-label="Guests"
            className="relative h-auto w-full max-w-full justify-start gap-1 overflow-x-auto rounded-xl p-1 [scrollbar-width:none] sm:w-auto [&::-webkit-scrollbar]:hidden"
          >
            {CRM_TABS.map((t) => (
              <TabsTrigger key={t.id} value={t.id} className="min-h-[44px] shrink-0 gap-1.5 rounded-lg px-3.5 font-sans sm:min-h-[40px] sm:px-4">
                {t.label}
                {!!badge[t.id] && (
                  <span className="grid h-5 min-w-5 place-items-center rounded-full bg-destructive px-1 text-[11px] font-semibold leading-none text-destructive-foreground tabular-nums">
                    {badge[t.id]}
                    <span className="sr-only"> waiting</span>
                  </span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>
      </AdminPageHeader>

      <TabsContent value={tab} className="mt-0 min-w-0 focus-visible:ring-offset-4">
        {tab === 'overview' && <OverviewTab onOpen={go} />}
        {tab === 'guests' && <GuestsTab />}
        {tab === 'campaigns' && <CampaignsTab />}
        {tab === 'loyalty' && <LoyaltyTab />}
        {tab === 'codes' && <CodesTab />}
        {tab === 'privacy' && <PrivacyTab />}
      </TabsContent>
    </Tabs>
  );
};

export default CrmAdminPage;
