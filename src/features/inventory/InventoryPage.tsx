/**
 * Admin → Menu → Inventory (/admin/inventory): what the kitchen and bar hold, what each dish uses, what came in
 * and what a count found. Six tabs, each a screen of its own; ?tab=<id> opens one.
 *
 * Stock records for your own control; your accountant keeps the books. Everything is read and written through
 * src/features/inventory/api.ts; the database checks that you are a manager of this restaurant every time.
 */
import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AdminPageHeader } from '@/components/admin/AdminPage';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useOverview } from './api';
import { INVENTORY_TABS, isInventoryTab, type InventoryTab } from './tabs';
import StockTab from './StockTab';
import IngredientsTab from './IngredientsTab';
import RecipesTab from './RecipesTab';
import GoodsInTab from './GoodsInTab';
import CountsTab from './CountsTab';
import ReportsTab from './ReportsTab';

export default function InventoryPage() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab');
  const tab: InventoryTab = isInventoryTab(raw) ? raw : 'stock';
  const overview = useOverview();
  const listRef = useRef<HTMLDivElement>(null);
  // On a phone the row scrolls: keep the open tab in sight (a link to ?tab=counts).
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>('[data-state="active"]');
    const list = listRef.current;
    if (el && list && list.scrollWidth > list.clientWidth) list.scrollTo({ left: el.offsetLeft - list.clientWidth / 2 + el.offsetWidth / 2, behavior: 'smooth' });
  }, [tab]);
  const go = (id: InventoryTab) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (id === 'stock') next.delete('tab'); else next.set('tab', id);
    return next;
  });

  /** A count beside a tab's name for what waits for the manager there. */
  const badge: Partial<Record<InventoryTab, { n: number; word: string }>> = {
    stock: { n: overview.data?.low_count ?? 0, word: 'low' },
    'goods-in': { n: overview.data?.goods_in_drafts ?? 0, word: 'drafts' },
    counts: { n: overview.data?.open_counts ?? 0, word: 'open' },
  };

  return (
    <Tabs value={tab} onValueChange={(v) => go(v as InventoryTab)} className="min-w-0">
      <AdminPageHeader
        title="Inventory"
        description="What the kitchen and bar hold, what each dish uses, what came in and what a count found. Stock records for your own control; your accountant keeps the books."
      >
        <TabsList
          ref={listRef}
          aria-label="Inventory"
          className="relative h-auto w-full max-w-full justify-start gap-1 overflow-x-auto rounded-xl p-1 [scrollbar-width:none] sm:w-auto [&::-webkit-scrollbar]:hidden"
        >
          {INVENTORY_TABS.map((t) => (
            <TabsTrigger key={t.id} value={t.id} className="min-h-[44px] shrink-0 gap-1.5 rounded-lg px-3.5 font-sans sm:min-h-[40px] sm:px-4">
              {t.label}
              {!!badge[t.id]?.n && (
                <span className="grid h-5 min-w-5 place-items-center rounded-full bg-destructive px-1 text-[11px] font-semibold leading-none text-destructive-foreground tabular-nums">
                  {badge[t.id]?.n}
                  <span className="sr-only"> {badge[t.id]?.word}</span>
                </span>
              )}
            </TabsTrigger>
          ))}
        </TabsList>
      </AdminPageHeader>

      <TabsContent value={tab} className="mt-0 min-w-0 focus-visible:ring-offset-4">
        {tab === 'stock' && <StockTab onOpen={go} />}
        {tab === 'ingredients' && <IngredientsTab />}
        {tab === 'recipes' && <RecipesTab />}
        {tab === 'goods-in' && <GoodsInTab />}
        {tab === 'counts' && <CountsTab />}
        {tab === 'reports' && <ReportsTab />}
      </TabsContent>
    </Tabs>
  );
}
