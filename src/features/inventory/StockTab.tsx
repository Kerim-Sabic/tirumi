/**
 * Admin → Inventory → Stock: what is on hand and what it is worth, what is running low, a stock card for
 * each ingredient (every movement), and write-offs (breakage, spoilage, a staff drink). Stock records for
 * your own control; your accountant keeps the books.
 */
import * as React from 'react';
import { ClipboardMinus, History, Package, Plus, Search, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { AdminCard, AdminCardHeader, EmptyState } from '@/components/admin/AdminCard';
import { AdminToolbar } from '@/components/admin/AdminPage';
import { cn } from '@/lib/utils';
import { useIngredients, useInventoryWrite, useLocations, useOverview, useStockCard, useStockReport, useWriteOffs, writeOff as writeOffCall } from './api';
import {
  MOVEMENT_LABEL, WRITE_OFF_LABEL, WRITE_OFF_REASONS, errorText, fold, type Ingredient, type WriteOffReason,
} from './model';
import { Busy, Chip, ErrorNote, Fact, Field, FooterButtons, FormDialog, Pill, Rows } from './parts';
import { useIntent } from './intent';
import { IngredientSelect, UnitSelect } from './pickers';
import { formatQuantity, money, parseNumber, unitCost, withUnit, type Unit } from './units';
import type { InventoryTab } from './tabs';

export default function StockTab({ onOpen }: { onOpen: (tab: InventoryTab) => void }) {
  const overview = useOverview();
  const stock = useStockReport(null);
  const locations = useLocations();
  const writeOffs = useWriteOffs();
  const [query, setQuery] = React.useState('');
  const [place, setPlace] = React.useState<string>('all');
  const [lowOnly, setLowOnly] = React.useState(false);
  const [card, setCard] = React.useState<Ingredient | null>(null);
  const [writing, setWriting] = React.useState<{ ingredient: string | null } | null>(null);

  const list = React.useMemo(() => stock.data?.ingredients ?? [], [stock.data]);
  const words = fold(query).split(/\s+/).filter(Boolean);
  const shown = list.filter((i) => {
    if (lowOnly && !i.low && !i.negative) return false;
    if (place !== 'all' && i.location_id !== place) return false;
    return words.every((w) => fold(`${i.name} ${i.location_name ?? ''} ${i.supplier_name ?? ''}`).includes(w));
  });
  const o = overview.data;
  const places = (locations.data ?? []).filter((l) => l.is_active);

  return (
    <div className="max-w-5xl">
      {o && !stock.isLoading && (
        <AdminToolbar aria-label="Stock at a glance" className="mb-4">
          <Fact>{o.ingredients} ingredient{o.ingredients === 1 ? '' : 's'}</Fact>
          <Fact tone="ok">Worth {money(o.stock_value_minor)}</Fact>
          <Fact tone={o.low_count ? 'low' : 'muted'}>{o.low_count} low</Fact>
          {o.negative > 0 && <Fact tone="out">{o.negative} below zero</Fact>}
        </AdminToolbar>
      )}

      {stock.isError ? (
        <ErrorNote>Could not load the stock: {errorText(stock.error)}</ErrorNote>
      ) : stock.isLoading ? (
        <Rows label="Loading the stock" />
      ) : list.length === 0 ? (
        <AdminCard>
          <EmptyState
            icon={Package}
            title="No ingredients yet."
            hint="Add what you buy (coffee, milk, sugar, beef), then say what each dish uses. Stock then follows every sale, and a count tells you what went missing."
            className="py-10"
          />
          <div className="flex justify-center px-5 pb-8">
            <Button className="min-h-[44px] gap-2" onClick={() => onOpen('ingredients')}><Plus className="h-4 w-4" aria-hidden />Add ingredients</Button>
          </div>
        </AdminCard>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1 basis-60">
              <Search className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find an ingredient…" aria-label="Find an ingredient"
                className="h-12 rounded-xl bg-card ps-10 pe-12 text-base shadow-sm md:text-sm"
              />
              {query && (
                <button type="button" onClick={() => setQuery('')} aria-label="Clear the search" className="absolute end-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground">
                  <X className="h-4 w-4" aria-hidden />
                </button>
              )}
            </div>
            <Button variant="outline" className="min-h-[44px] gap-2" onClick={() => setWriting({ ingredient: null })}>
              <ClipboardMinus className="h-4 w-4" aria-hidden />Write off
            </Button>
          </div>
          <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="Which ingredients">
            <Chip on={place === 'all' && !lowOnly} onClick={() => { setPlace('all'); setLowOnly(false); }}>All</Chip>
            {places.map((l) => <Chip key={l.id} on={place === l.id} onClick={() => setPlace(place === l.id ? 'all' : l.id)}>{l.name}</Chip>)}
            <Chip on={lowOnly} onClick={() => setLowOnly(!lowOnly)}>Low or below zero</Chip>
          </div>

          <AdminCard>
            {shown.length === 0 ? (
              <EmptyState icon={Package} title="Nothing matches." hint="Try another word, or show all of them." className="py-10" />
            ) : (
              <ul data-testid="stock-list">
                {shown.map((i) => <StockRow key={i.id} ingredient={i} onCard={() => setCard(i)} onWriteOff={() => setWriting({ ingredient: i.id })} />)}
              </ul>
            )}
          </AdminCard>
          {stock.data && stock.data.total_value_minor > 0 && (
            <p className="mt-3 text-xs font-sans text-muted-foreground">Stock worth {money(stock.data.total_value_minor)} at the average purchase cost. Ingredients below zero count as nothing.</p>
          )}

          <RecentWriteOffs items={writeOffs.data ?? []} loading={writeOffs.isLoading} />
          <p className="mt-6 max-w-3xl text-xs font-sans leading-relaxed text-muted-foreground">
            Stock records for your own control; your accountant keeps the books. Each sale takes what the dish’s recipe uses; a cancelled order the kitchen had not started gives it back. Stock can go below zero until the next count, as it does in a real bar.
          </p>
        </>
      )}

      <StockCardDialog ingredient={card} onClose={() => setCard(null)} />
      <WriteOffDialog open={!!writing} firstIngredient={writing?.ingredient ?? null} onClose={() => setWriting(null)} />
    </div>
  );
}

function StockRow({ ingredient: i, onCard, onWriteOff }: { ingredient: Ingredient; onCard: () => void; onWriteOff: () => void }) {
  const nameId = `stock-${i.id}`;
  return (
    <li data-stock-row={i.name} aria-labelledby={nameId} className="flex flex-col gap-2.5 border-b border-border/70 px-4 py-3.5 last:border-b-0 sm:px-6 lg:flex-row lg:items-center lg:gap-4">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span id={nameId} className="min-w-0 text-[15px] font-sans font-semibold">{i.name}</span>
          {i.negative ? <Pill tone="out">Below zero</Pill> : i.low ? <Pill tone="low">Low</Pill> : null}
        </p>
        <p className="mt-0.5 text-xs font-sans text-muted-foreground">
          {[i.location_name, i.supplier_name, `${unitCost(i.cost_minor)} per ${i.unit === 'piece' ? 'piece' : i.unit}`].filter(Boolean).join(' · ')}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 lg:justify-end">
        <p className="min-w-[7rem] tabular-nums">
          <span className={cn('block text-base font-sans font-semibold', i.negative && 'text-destructive-strong')}>{withUnit(i.on_hand, i.unit)}</span>
          <span className="block text-xs font-sans text-muted-foreground">{i.low_threshold !== null ? `low at ${withUnit(i.low_threshold, i.unit)}` : money(i.value_minor)}</span>
        </p>
        <div className="flex gap-2">
          <Button variant="outline" className="min-h-[44px] gap-1.5 px-3" onClick={onCard} aria-label={`Stock card of ${i.name}`}><History className="h-4 w-4" aria-hidden />Card</Button>
          <Button variant="outline" className="min-h-[44px] gap-1.5 px-3" onClick={onWriteOff} aria-label={`Write off ${i.name}`}><Trash2 className="h-4 w-4" aria-hidden />Write off</Button>
        </div>
      </div>
    </li>
  );
}

function RecentWriteOffs({ items, loading }: { items: { id: string; reason_code: WriteOffReason; person_label: string | null; note: string | null; total_minor: number; created_at: string }[]; loading: boolean }) {
  if (loading || items.length === 0) return null;
  return (
    <AdminCard className="mt-6" aria-labelledby="recent-write-offs">
      <AdminCardHeader icon={ClipboardMinus} titleId="recent-write-offs" title="Recent write-offs" description="What was taken out of stock for a reason, and who by." />
      <ul className="border-t border-border/70">
        {items.slice(0, 6).map((w) => (
          <li key={w.id} className="flex items-start justify-between gap-3 border-b border-border/70 px-5 py-3 last:border-b-0 sm:px-6">
            <div className="min-w-0">
              <p className="text-sm font-sans font-semibold">{WRITE_OFF_LABEL[w.reason_code]}{w.person_label ? ` · ${w.person_label}` : ''}</p>
              <p className="text-xs font-sans text-muted-foreground">{new Date(w.created_at).toLocaleDateString([], { day: 'numeric', month: 'short' })}{w.note ? ` · ${w.note}` : ''}</p>
            </div>
            <p className="shrink-0 text-sm font-sans font-semibold tabular-nums">{money(w.total_minor)}</p>
          </li>
        ))}
      </ul>
    </AdminCard>
  );
}

/** Every movement of one ingredient, newest first, with the balance after each. */
function StockCardDialog({ ingredient, onClose }: { ingredient: Ingredient | null; onClose: () => void }) {
  const card = useStockCard(ingredient?.id ?? null);
  const unit = ingredient?.unit ?? 'g';
  return (
    <FormDialog
      open={!!ingredient}
      onOpenChange={(o) => { if (!o) onClose(); }}
      title={ingredient ? `Stock card: ${ingredient.name}` : 'Stock card'}
      description="Every change of this ingredient's stock, newest first."
      footer={<FooterButtons><Button variant="outline" className="min-h-[44px]" onClick={onClose}>Close</Button></FooterButtons>}
      wide
    >
      <div className="px-5 pb-6 pt-4">
        {card.isError ? <ErrorNote>Could not load the card: {errorText(card.error)}</ErrorNote>
          : card.isLoading ? <Rows n={3} label="Loading the stock card" />
            : card.data && card.data.movements.length === 0 ? <p className="py-6 text-center text-sm font-sans text-muted-foreground">Nothing has moved yet.</p>
              : (
                <ul data-testid="stock-card" className="divide-y divide-border/70 rounded-xl border border-border/70">
                  {card.data?.movements.map((m) => (
                    <li key={m.id} className="flex items-start justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-sm font-sans font-semibold">{MOVEMENT_LABEL[m.kind]}{m.order_code ? ` · ${m.order_code}` : ''}</p>
                        <p className="text-xs font-sans text-muted-foreground">
                          {new Date(m.at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                          {m.person ? ` · ${m.person}` : ''}{m.reason_code && m.kind === 'write_off' ? ` · ${WRITE_OFF_LABEL[m.reason_code as WriteOffReason] ?? m.reason_code}` : ''}
                          {m.note ? ` · ${m.note}` : ''}
                        </p>
                      </div>
                      <div className="shrink-0 text-end tabular-nums">
                        <p className={cn('text-sm font-sans font-semibold', m.quantity < 0 ? 'text-destructive-strong' : 'text-primary-strong')}>
                          {m.quantity > 0 ? '+' : ''}{formatQuantity(m.quantity)} {unit === 'piece' ? 'pcs' : unit}
                        </p>
                        <p className="text-xs font-sans text-muted-foreground">left {formatQuantity(m.balance)}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
      </div>
    </FormDialog>
  );
}

interface WriteOffLine { key: number; ingredient_id: string; quantity: string; unit: Unit }

/** Takes stock out for a reason. "Other" needs a note; a staff drink or meal needs who had it. */
function WriteOffDialog({ open, firstIngredient, onClose }: { open: boolean; firstIngredient: string | null; onClose: () => void }) {
  const ingredients = useIngredients();
  const { run, pending } = useInventoryWrite();
  const intent = useIntent();
  const list = React.useMemo(() => ingredients.data?.ingredients ?? [], [ingredients.data]);
  const byId = React.useMemo(() => new Map(list.map((i) => [i.id, i])), [list]);
  const [reason, setReason] = React.useState<WriteOffReason>('breakage');
  const [person, setPerson] = React.useState('');
  const [note, setNote] = React.useState('');
  const [lines, setLines] = React.useState<WriteOffLine[]>([]);
  const [tried, setTried] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const next = React.useRef(1);

  React.useEffect(() => {
    if (!open) return;
    setReason('breakage'); setPerson(''); setNote(''); setTried(false); setServerError(null);
    const unit = (firstIngredient && byId.get(firstIngredient)?.unit) || 'piece';
    setLines([{ key: next.current++, ingredient_id: firstIngredient ?? '', quantity: '', unit }]);
    // Opened (for an ingredient): start from it, once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, firstIngredient]);

  const problems = (): string | null => {
    if (reason === 'other' && !note.trim()) return 'Write a note for what is written off as other.';
    if ((reason === 'staff_drink' || reason === 'staff_meal') && !person.trim()) return 'Say who had it.';
    if (lines.length === 0) return 'Add what is written off.';
    for (const l of lines) {
      const name = byId.get(l.ingredient_id)?.name;
      if (!l.ingredient_id) return 'Pick an ingredient on every line.';
      const q = parseNumber(l.quantity);
      if (q === null || q <= 0) return `${name}: enter how much.`;
    }
    const ids = lines.map((l) => l.ingredient_id);
    if (new Set(ids).size !== ids.length) return 'An ingredient is on the list twice. Use one line.';
    return null;
  };
  const problem = tried ? problems() : null;

  const submit = async () => {
    setServerError(null);
    setTried(true);
    if (problems()) return;
    const doc = {
      reason_code: reason,
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(person.trim() ? { person: person.trim() } : {}),
      lines: lines.map((l) => ({ ingredient_id: l.ingredient_id, quantity: parseNumber(l.quantity) as number, unit: l.unit })),
    };
    const key = intent.keyFor(doc);
    try {
      await run(() => writeOffCall(doc, key));
      intent.done();
      toast.success(`Written off: ${WRITE_OFF_LABEL[reason].toLowerCase()}.`);
      onClose();
    } catch (e) {
      setServerError(errorText(e));
    }
  };

  const set = (key: number, patch: Partial<WriteOffLine>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  return (
    <FormDialog
      open={open}
      onOpenChange={(o) => { if (!o) onClose(); }}
      title="Write off"
      description="Take stock out for a reason: breakage, spoilage, a staff drink or meal. It is kept with who and why."
      footer={(
        <FooterButtons error={serverError ? `Could not write it off: ${serverError}` : problem}>
          <Button variant="outline" className="min-h-[44px]" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button className="min-h-[44px] gap-2 sm:min-w-[140px]" onClick={() => { void submit(); }} disabled={pending}><Busy busy={pending}>{serverError ? 'Try again' : 'Write off'}</Busy></Button>
        </FooterButtons>
      )}
    >
      <div className="space-y-5 px-5 pb-8 pt-5">
        <fieldset>
          <legend className="text-[13px] font-sans font-medium">Why</legend>
          <div className="mt-1.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Why it is written off">
            {WRITE_OFF_REASONS.map((r) => (
              <button
                key={r} type="button" role="radio" aria-checked={reason === r} onClick={() => setReason(r)}
                className={cn('inline-flex min-h-[44px] items-center rounded-full border px-3.5 text-[13px] font-sans font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  reason === r ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:text-foreground')}
              >
                {WRITE_OFF_LABEL[r]}
              </button>
            ))}
          </div>
        </fieldset>
        {(reason === 'staff_drink' || reason === 'staff_meal') && (
          <Field label="Who had it" htmlFor="wo-person"><Input id="wo-person" value={person} onChange={(e) => setPerson(e.target.value)} maxLength={80} className="h-11 text-base md:h-10 md:text-sm" placeholder="e.g. Marko" /></Field>
        )}
        <Field label={reason === 'other' ? 'Note' : 'Note (optional)'} htmlFor="wo-note" help={reason === 'other' ? 'Say what happened.' : undefined}>
          <Textarea id="wo-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} className="text-base md:text-sm" />
        </Field>

        <fieldset className="space-y-3">
          <legend className="text-[13px] font-sans font-medium">What</legend>
          {lines.map((l, idx) => {
            const ing = byId.get(l.ingredient_id);
            return (
              <div key={l.key} className="space-y-2 rounded-xl border border-border/70 p-3" data-write-off-line={idx}>
                <IngredientSelect label={`Ingredient ${idx + 1}`} ingredients={list} value={l.ingredient_id} exclude={lines.map((x) => x.ingredient_id)}
                  onChange={(id) => set(l.key, { ingredient_id: id, unit: byId.get(id)?.unit ?? l.unit })} />
                <div className="flex gap-2">
                  <Input inputMode="decimal" aria-label={`Quantity ${idx + 1}`} placeholder="How much" value={l.quantity} onChange={(e) => set(l.key, { quantity: e.target.value })} className="h-11 min-w-0 flex-1 text-base tabular-nums md:h-10 md:text-sm" />
                  <UnitSelect label={`Unit ${idx + 1}`} ingredientUnit={ing?.unit ?? null} value={l.unit} onChange={(u) => set(l.key, { unit: u })} className="w-36 shrink-0" />
                  {lines.length > 1 && (
                    <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 text-muted-foreground" aria-label={`Remove line ${idx + 1}`} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}><X className="h-4 w-4" aria-hidden /></Button>
                  )}
                </div>
                {ing && <p className="text-xs font-sans text-muted-foreground">{withUnit(ing.on_hand, ing.unit)} on hand</p>}
              </div>
            );
          })}
          <Button variant="outline" className="min-h-[44px] gap-1.5" onClick={() => setLines((ls) => [...ls, { key: next.current++, ingredient_id: '', quantity: '', unit: 'piece' }])}><Plus className="h-4 w-4" aria-hidden />Add another</Button>
        </fieldset>
      </div>
    </FormDialog>
  );
}

