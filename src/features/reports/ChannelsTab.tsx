/**
 * Take-away against table (and delivery, when the restaurant has any): orders, net sales, the average order and each
 * one's share, by day, and how take-away orders were placed (as soon as possible or for a time, and for a later day).
 * Delivery orders also get their own card by platform (Wolt, Glovo, Korpa, phone): what each platform OWES the restaurant
 * for the products, "owed by platforms (not collected)". Nothing here is money received.
 */
import { Bike, ShoppingBag, TableProperties } from 'lucide-react';
import { AdminCard, AdminCardHeader, EmptyState } from '@/components/admin/AdminCard';
import { channelWord } from '@/features/delivery/model';
import { useChannels, useDeliveryReport } from './api';
import { dayText, errorText, money, pct, whole } from './model';
import { ErrorNote, NotFiscal, Rows, Tile, Tiles } from './parts';

const NAME = { table: 'Table', pickup: 'Take-away', delivery: 'Delivery' } as const;

export default function ChannelsTab({ range }: { range: { from: string; to: string } }) {
  const report = useChannels(range.from, range.to);
  // The delivery card is extra: when it cannot be read, the rest of the tab is shown as it was.
  const delivery = useDeliveryReport(range.from, range.to).data;
  const r = report.data;
  if (report.isError) return <ErrorNote>Could not load the take-away split: {errorText(report.error)}</ErrorNote>;
  if (report.isLoading || !r) return <Rows n={3} label="Loading the take-away split" />;
  const cur = r.currency;
  const table = r.channels.find((c) => c.channel === 'table');
  const pickup = r.channels.find((c) => c.channel === 'pickup');
  const home = r.channels.find((c) => c.channel === 'delivery');
  const hasDelivery = (home?.orders ?? 0) > 0 || (delivery?.channels ?? []).some((c) => c.orders + c.cancelled > 0);
  const total = (table?.orders ?? 0) + (pickup?.orders ?? 0) + (home?.orders ?? 0);
  const maxDay = Math.max(...r.by_day.map((d) => d.table_minor + d.pickup_minor + (d.delivery_minor ?? 0)), 1);
  const kinds = hasDelivery ? (['table', 'pickup', 'delivery'] as const) : (['table', 'pickup'] as const);

  return (
    <div className="max-w-5xl space-y-6">
      {total === 0 && (r.pickup.cancelled === 0) && !hasDelivery ? (
        <AdminCard><EmptyState icon={ShoppingBag} title="No orders in this period." hint="Table and take-away orders are compared here once they have been sold." className="py-12" /></AdminCard>
      ) : (
        <>
          <Tiles label="Take-away against table">
            {kinds.map((k) => {
              const c = r.channels.find((x) => x.channel === k);
              return <Tile key={k} testId={`channel-${k}`} label={`${NAME[k]} net sales`} value={money(c?.net_minor ?? 0, cur)} hint={`${whole(c?.orders ?? 0)} orders · ${pct(c?.share_pct ?? 0)} of sales`} />;
            })}
            <Tile testId="channel-avg-table" label="Average table order" value={money(table?.avg_order_minor ?? 0, cur)} hint={`${whole(table?.items ?? 0)} items`} />
            <Tile testId="channel-avg-pickup" label="Average take-away order" value={money(pickup?.avg_order_minor ?? 0, cur)} hint={`${whole(pickup?.items ?? 0)} items`} />
            {hasDelivery && <Tile testId="channel-avg-delivery" label="Average delivery order" value={money(home?.avg_order_minor ?? 0, cur)} hint={`${whole(home?.items ?? 0)} items`} />}
          </Tiles>

          <AdminCard aria-labelledby="channel-split">
            <AdminCardHeader icon={ShoppingBag} titleId="channel-split" title="Share of net sales" description="Net sales: less tips and refunds." />
            <div className="px-5 pb-5 sm:px-6 sm:pb-6">
              <div
                className="flex h-4 overflow-hidden rounded-full bg-muted"
                role="img"
                aria-label={`Table ${pct(table?.share_pct ?? 0)}, take-away ${pct(pickup?.share_pct ?? 0)}${hasDelivery ? `, delivery ${pct(home?.share_pct ?? 0)}` : ''}`}
                data-testid="channel-bar"
              >
                <span className="h-full bg-primary" style={{ width: `${table?.share_pct ?? 0}%` }} />
                <span className="h-full bg-primary/35" style={{ width: `${pickup?.share_pct ?? 0}%` }} />
                {hasDelivery && <span className="h-full bg-accent" style={{ width: `${home?.share_pct ?? 0}%` }} />}
              </div>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs font-sans text-muted-foreground">
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-primary" aria-hidden />Table {pct(table?.share_pct ?? 0)}</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-primary/35" aria-hidden />Take-away {pct(pickup?.share_pct ?? 0)}</span>
                {hasDelivery && <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-accent" aria-hidden />Delivery {pct(home?.share_pct ?? 0)}</span>}
              </div>
            </div>
          </AdminCard>

          <div className="grid gap-6 lg:grid-cols-2">
            <AdminCard aria-labelledby="channel-days">
              <AdminCardHeader icon={TableProperties} titleId="channel-days" title="By day" description="Net sales of each trading day, table and take-away." />
              <ul className="border-t border-border/70" data-testid="channel-days">
                {r.by_day.map((d) => (
                  <li key={d.day} className="border-b border-border/70 px-5 py-3 last:border-b-0 sm:px-6">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="text-sm font-sans font-medium">{dayText(d.day)}</p>
                      <p className="text-xs font-sans tabular-nums text-muted-foreground">
                        Table {money(d.table_minor, cur)} · Take-away {money(d.pickup_minor, cur)}{hasDelivery && ` · Delivery ${money(d.delivery_minor ?? 0, cur)}`}
                      </p>
                    </div>
                    <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                      <span className="h-full bg-primary" style={{ width: `${(d.table_minor / maxDay) * 100}%` }} />
                      <span className="h-full bg-primary/35" style={{ width: `${(d.pickup_minor / maxDay) * 100}%` }} />
                      {hasDelivery && <span className="h-full bg-accent" style={{ width: `${((d.delivery_minor ?? 0) / maxDay) * 100}%` }} />}
                    </div>
                  </li>
                ))}
              </ul>
            </AdminCard>

            <AdminCard aria-labelledby="channel-pickup">
              <AdminCardHeader icon={ShoppingBag} titleId="channel-pickup" title="How take-away orders came in" description="As soon as possible, or for a time the guest picked." />
              <dl className="border-t border-border/70 text-sm font-sans" data-testid="channel-pickup-facts">
                <Fact label="As soon as possible" value={whole(r.pickup.asap)} />
                <Fact label="For a time the guest picked" value={whole(r.pickup.ahead)} />
                <Fact label="Ordered for a later day" value={whole(r.pickup.placed_for_later_day)} />
                <Fact label="Cancelled before collection" value={`${whole(r.pickup.cancelled)}${r.pickup.cancelled_minor ? ` · ${money(r.pickup.cancelled_minor, cur)}` : ''}`} />
              </dl>
            </AdminCard>
          </div>

          {hasDelivery && delivery && (
            <AdminCard aria-labelledby="channel-delivery" data-testid="channel-delivery">
              <AdminCardHeader icon={Bike} titleId="channel-delivery" title="Delivery by channel" description="Orders from Wolt, Glovo, Korpa and the phone, at the platform's prices, less your own discounts." />
              <div className="border-t border-border/70 px-5 py-4 sm:px-6">
                <p className="text-[13px] font-sans font-medium text-muted-foreground">Owed by platforms (not collected)</p>
                <p className="mt-1 font-sans text-[26px] font-semibold leading-none tracking-tight tabular-nums text-foreground" data-testid="delivery-owed">{money(delivery.owed_minor, delivery.currency)}</p>
                <p className="mt-2 text-xs font-sans leading-snug text-muted-foreground">Not money received: no platform payment or payout is recorded here, and settlements are not tracked. This is not a fiscal document.</p>
              </div>
              <div className="overflow-x-auto border-t border-border/70">
                <table className="w-full min-w-[520px] text-sm font-sans" data-testid="delivery-channels">
                  <thead>
                    <tr className="text-xs text-muted-foreground">
                      <th scope="col" className="px-5 py-2 text-start font-medium sm:px-6">Channel</th>
                      <th scope="col" className="px-2 py-2 text-end font-medium">Orders</th>
                      <th scope="col" className="px-2 py-2 text-end font-medium">Products</th>
                      <th scope="col" className="px-2 py-2 text-end font-medium">Your discounts</th>
                      <th scope="col" className="px-2 py-2 text-end font-medium">Owed by platform</th>
                      <th scope="col" className="px-5 py-2 text-end font-medium sm:px-6">Cancelled</th>
                    </tr>
                  </thead>
                  <tbody>
                    {delivery.channels.filter((c) => c.orders + c.cancelled > 0).map((c) => (
                      <tr key={c.channel} className="border-t border-border/70" data-testid={`delivery-row-${c.channel}`}>
                        <th scope="row" className="px-5 py-2.5 text-start font-semibold sm:px-6">
                          {channelWord(c.channel)}
                          {c.needs_attention > 0 && <span className="ms-2 rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-semibold text-destructive-strong">{c.needs_attention} need attention</span>}
                        </th>
                        <td className="px-2 py-2.5 text-end tabular-nums">{whole(c.orders)}</td>
                        <td className="px-2 py-2.5 text-end tabular-nums">{money(c.items_minor, delivery.currency)}</td>
                        <td className="px-2 py-2.5 text-end tabular-nums">{money(c.merchant_discount_minor, delivery.currency)}</td>
                        <td className="px-2 py-2.5 text-end font-semibold tabular-nums">{money(c.owed_minor, delivery.currency)}</td>
                        <td className="px-5 py-2.5 text-end tabular-nums sm:px-6">{c.cancelled > 0 ? `${whole(c.cancelled)} · ${money(c.cancelled_minor, delivery.currency)}` : '0'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </AdminCard>
          )}
        </>
      )}
      <NotFiscal />
    </div>
  );
}

const Fact = ({ label, value }: { label: string; value: string }) => (
  <div className="flex items-baseline justify-between gap-3 border-b border-border/70 px-5 py-2.5 last:border-b-0 sm:px-6">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="font-semibold tabular-nums">{value}</dd>
  </div>
);
