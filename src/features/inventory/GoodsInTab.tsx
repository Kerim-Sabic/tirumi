/**
 * Admin → Inventory → Goods in (primka): one document per delivery, with the supplier's document number and
 * date, and a line for each ingredient with its quantity, net price and VAT. Saved as a draft, then posted:
 * posting raises stock and moves the average cost. A posted document is never edited; a mistake is reversed
 * with a counter-document (storno) and a reason.
 */
import * as React from 'react';
import { ChevronRight, PackagePlus, Plus, Undo2, X } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { AdminCard, EmptyState } from '@/components/admin/AdminCard';
import {
  deleteReceipt as deleteReceiptCall, fetchReceiptLines, postReceipt as postReceiptCall, reverseReceipt as reverseReceiptCall, saveReceipt as saveReceiptCall,
  useIngredients, useInventoryWrite, useReceiptLines, useReceipts, useSuppliers,
} from './api';
import {
  VAT_RATES, errorText, goodsDraftErrors, goodsDraftTotals, hasGoodsErrors, isoDay, lineTotals, receiptState, type GoodsDraft, type GoodsLineDraft, type Receipt,
} from './model';
import { Busy, ErrorNote, Field, FooterButtons, FormDialog, INPUT, Pill, Rows, SELECT } from './parts';
import { useIntent } from './intent';
import { IngredientSelect, UnitSelect } from './pickers';
import { formatQuantity, minorToInput, money, parseMoneyToMinor, parseNumber, unitCost, withUnit } from './units';
import { cn } from '@/lib/utils';

type Row = Omit<Receipt, 'lines'>;

let lineSeq = 1;
const newLine = (): GoodsLineDraft => ({ key: `l${lineSeq++}`, ingredient_id: '', quantity: '', unit: 'kg', price: '', vat_bp: 1700 });
const blankDraft = (): GoodsDraft => ({ id: null, supplier_id: '', document_number: '', document_date: isoDay(), note: '', lines: [newLine()] });

const dateText = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });

export default function GoodsInTab() {
  const receipts = useReceipts();
  const suppliers = useSuppliers();
  const [editing, setEditing] = React.useState<GoodsDraft | null>(null);
  const [viewing, setViewing] = React.useState<Row | null>(null);
  const [opening, setOpening] = React.useState<string | null>(null);
  const supplierName = React.useMemo(() => new Map((suppliers.data ?? []).map((s) => [s.id, s.name])), [suppliers.data]);
  const list = receipts.data ?? [];
  const drafts = list.filter((r) => r.status === 'draft');
  const posted = list.filter((r) => r.status !== 'draft');

  // A draft opens in the editor with its saved lines.
  const openDraft = async (r: Row) => {
    setOpening(r.id);
    try {
      const lines = await fetchReceiptLines(r.id);
      setEditing({
        id: r.id, supplier_id: r.supplier_id ?? '', document_number: r.document_number ?? '', document_date: r.document_date, note: r.note ?? '',
        lines: lines.length ? lines.map((l) => ({ key: `l${lineSeq++}`, ingredient_id: l.ingredient_id, quantity: formatQuantity(l.quantity, 4), unit: l.unit, price: minorToInput(l.unit_cost_minor), vat_bp: l.vat_rate_bp })) : [newLine()],
      });
    } catch (e) {
      toast.error(`Could not open the draft: ${errorText(e)}`);
    } finally {
      setOpening(null);
    }
  };

  const rowView = (r: Row) => (
    <li key={r.id} data-receipt-row={r.document_number ?? 'draft'}>
      <button type="button" onClick={() => { if (r.status === 'draft') void openDraft(r); else setViewing(r); }} disabled={opening === r.id}
        aria-label={`${r.status === 'draft' ? 'Continue' : 'Open'} ${r.document_number ?? 'the draft'}${r.supplier_id ? ` from ${supplierName.get(r.supplier_id) ?? 'a supplier'}` : ''}`}
        className="flex min-h-[64px] w-full items-center gap-3 border-b border-border/70 px-4 py-3 text-start transition-colors last:border-b-0 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-6">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="min-w-0 text-[15px] font-sans font-semibold">{r.document_number ?? 'No number yet'}</span>
            <Pill tone={r.status === 'draft' ? 'low' : r.kind === 'storno' || r.status === 'reversed' ? 'muted' : 'ok'}>{receiptState(r)}</Pill>
          </span>
          <span className="mt-0.5 block text-xs font-sans text-muted-foreground">{[r.supplier_id ? supplierName.get(r.supplier_id) : null, dateText(r.document_date)].filter(Boolean).join(' · ')}</span>
        </span>
        <span className={cn('shrink-0 text-sm font-sans font-semibold tabular-nums', r.gross_minor < 0 && 'text-destructive-strong')}>{money(r.gross_minor)}</span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      </button>
    </li>
  );

  return (
    <div className="max-w-5xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm font-sans leading-relaxed text-muted-foreground">One document for each delivery. Posting it raises the stock and updates the average cost; a mistake is reversed with a new document, never edited.</p>
        <Button className="min-h-[44px] gap-2" onClick={() => setEditing(blankDraft())}><Plus className="h-4 w-4" aria-hidden />New goods-in</Button>
      </div>

      {receipts.isError ? (
        <ErrorNote>Could not load the goods-in documents: {errorText(receipts.error)}</ErrorNote>
      ) : receipts.isLoading ? (
        <Rows label="Loading goods in" />
      ) : list.length === 0 ? (
        <AdminCard><EmptyState icon={PackagePlus} title="No goods in yet." hint="When a delivery arrives, enter it here from the supplier's delivery note or invoice." className="py-10" /></AdminCard>
      ) : (
        <>
          {drafts.length > 0 && (
            <section className="mb-5" aria-label="Drafts">
              <h2 className="mb-2 px-1 font-serif text-base font-semibold">Drafts</h2>
              <AdminCard><ul data-testid="goods-drafts">{drafts.map(rowView)}</ul></AdminCard>
            </section>
          )}
          <section aria-label="Posted">
            <h2 className="mb-2 px-1 font-serif text-base font-semibold">Posted</h2>
            <AdminCard>{posted.length === 0 ? <p className="px-5 py-6 text-sm font-sans text-muted-foreground">Nothing posted yet.</p> : <ul data-testid="goods-posted">{posted.map(rowView)}</ul>}</AdminCard>
          </section>
        </>
      )}

      <GoodsDialog draft={editing} onClose={() => setEditing(null)} />
      <ReceiptDialog receipt={viewing} supplier={viewing?.supplier_id ? supplierName.get(viewing.supplier_id) ?? null : null} onClose={() => setViewing(null)} />
    </div>
  );
}

/** The editor: supplier, the document's number and date, the lines, the totals. Save it as a draft or post it. */
function GoodsDialog({ draft: initial, onClose }: { draft: GoodsDraft | null; onClose: () => void }) {
  const ingredients = useIngredients();
  const suppliers = useSuppliers();
  const { run, pending } = useInventoryWrite();
  const saveIntent = useIntent();
  const postIntent = useIntent();
  const deleteIntent = useIntent();
  const [draft, setDraft] = React.useState<GoodsDraft>(blankDraft);
  const [tried, setTried] = React.useState<'save' | 'post' | null>(null);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [confirmPost, setConfirmPost] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  React.useEffect(() => { if (initial) { setDraft(initial); setTried(null); setServerError(null); } }, [initial]);
  const list = React.useMemo(() => ingredients.data?.ingredients ?? [], [ingredients.data]);
  const byId = React.useMemo(() => new Map(list.map((i) => [i.id, i])), [list]);
  const errors = tried ? goodsDraftErrors(draft, tried === 'post') : null;
  const totals = goodsDraftTotals(draft);
  const set = (patch: Partial<GoodsDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const setLine = (key: string, patch: Partial<GoodsLineDraft>) => setDraft((d) => ({ ...d, lines: d.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) }));

  const payload = (d: GoodsDraft) => ({
    ...(d.id ? { id: d.id } : {}),
    supplier_id: d.supplier_id || null,
    document_number: d.document_number.trim(),
    document_date: d.document_date,
    note: d.note.trim() || null,
    lines: d.lines.filter((l) => l.ingredient_id).map((l) => ({
      ingredient_id: l.ingredient_id, quantity: parseNumber(l.quantity) ?? 0, unit: l.unit, unit_cost_minor: parseMoneyToMinor(l.price) ?? -1, vat_rate_bp: l.vat_bp,
    })),
  });

  const save = async (andPost: boolean) => {
    setServerError(null);
    setTried(andPost ? 'post' : 'save');
    if (hasGoodsErrors(goodsDraftErrors(draft, andPost))) return;
    const body = payload(draft);
    try {
      const saved = await run(() => saveReceiptCall(body, saveIntent.keyFor(body)));
      saveIntent.done();
      // From here the draft exists: a failed post below is retried on it, not on a copy.
      setDraft((d) => ({ ...d, id: saved.id }));
      if (andPost) {
        await run(() => postReceiptCall(saved.id, postIntent.keyFor({ id: saved.id })));
        postIntent.done();
        toast.success(`Goods-in ${draft.document_number.trim()} is posted: ${money(saved.gross_minor)}.`);
      } else {
        toast.success('The draft is saved.');
      }
      onClose();
    } catch (e) {
      setServerError(errorText(e));
    }
  };

  const discard = async () => {
    if (!draft.id) return;
    setServerError(null);
    try {
      await run(() => deleteReceiptCall(draft.id as string, deleteIntent.keyFor({ id: draft.id })));
      deleteIntent.done();
      toast.success('The draft is deleted.');
      onClose();
    } catch (e) {
      setServerError(errorText(e));
    }
  };

  return (
    <>
      <FormDialog
        open={!!initial}
        onOpenChange={(o) => { if (!o) onClose(); }}
        title={initial?.id ? 'Goods in (draft)' : 'New goods-in'}
        description="From the supplier's delivery note or invoice. Prices are without VAT."
        wide
        footer={(
          <>
            <div className="flex w-full flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm font-sans" data-testid="goods-totals" aria-live="polite">
              <span className="text-muted-foreground">Without VAT <span className="font-semibold tabular-nums text-foreground">{money(totals.net)}</span></span>
              <span className="text-muted-foreground">VAT <span className="font-semibold tabular-nums text-foreground">{money(totals.vat)}</span></span>
              <span className="text-muted-foreground">Total <span className="text-base font-semibold tabular-nums text-foreground">{money(totals.gross)}</span></span>
            </div>
            <FooterButtons error={serverError ? `Could not save: ${serverError}` : null}>
              {draft.id && <Button variant="ghost" className="min-h-[44px] text-destructive hover:text-destructive sm:me-auto" onClick={() => setConfirmDelete(true)} disabled={pending}>Delete the draft</Button>}
              <Button variant="outline" className="min-h-[44px]" onClick={() => { void save(false); }} disabled={pending}>Save draft</Button>
              <Button className="min-h-[44px] gap-2 sm:min-w-[160px]" onClick={() => { setTried('post'); if (!hasGoodsErrors(goodsDraftErrors(draft, true))) setConfirmPost(true); }} disabled={pending}>
                <Busy busy={pending}>Post goods-in</Busy>
              </Button>
            </FooterButtons>
          </>
        )}
      >
        <div className="space-y-5 px-5 pb-8 pt-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Supplier" htmlFor="gi-supplier">
              <select id="gi-supplier" className={SELECT} value={draft.supplier_id} onChange={(e) => set({ supplier_id: e.target.value })}>
                <option value="">Not set</option>
                {(suppliers.data ?? []).filter((s) => s.is_active || s.id === draft.supplier_id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <Field label="Document number" htmlFor="gi-number" error={errors?.document_number} help="The supplier's own.">
              <Input id="gi-number" value={draft.document_number} maxLength={60} onChange={(e) => set({ document_number: e.target.value })} aria-invalid={!!errors?.document_number} className={INPUT} placeholder="e.g. RN-1001" />
            </Field>
            <Field label="Document date" htmlFor="gi-date" error={errors?.document_date}>
              <Input id="gi-date" type="date" value={draft.document_date} onChange={(e) => set({ document_date: e.target.value })} aria-invalid={!!errors?.document_date} className={INPUT} />
            </Field>
          </div>

          <fieldset className="space-y-3">
            <legend className="text-[13px] font-sans font-medium">What came in</legend>
            {errors?.lines && <p role="alert" className="text-xs font-sans font-medium text-destructive">{errors.lines}</p>}
            {draft.lines.map((l, idx) => {
              const ing = byId.get(l.ingredient_id);
              const q = parseNumber(l.quantity);
              const p = parseMoneyToMinor(l.price);
              const t = q !== null && p !== null ? lineTotals(q, p, l.vat_bp) : null;
              return (
                <div key={l.key} className="space-y-2 rounded-xl border border-border/70 p-3" data-goods-line={idx}>
                  <div className="flex gap-2">
                    <IngredientSelect label={`Ingredient ${idx + 1}`} ingredients={list} value={l.ingredient_id} exclude={draft.lines.map((x) => x.ingredient_id)} className="min-w-0 flex-1"
                      onChange={(id) => { const i = byId.get(id); setLine(l.key, { ingredient_id: id, unit: i?.unit ?? l.unit, price: l.price || (i && i.cost_minor ? minorToInput(i.cost_minor) : '') }); }} />
                    {draft.lines.length > 1 && (
                      <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 text-muted-foreground" aria-label={`Remove line ${idx + 1}`} onClick={() => setDraft((d) => ({ ...d, lines: d.lines.filter((x) => x.key !== l.key) }))}><X className="h-4 w-4" aria-hidden /></Button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <Input inputMode="decimal" aria-label={`Quantity ${idx + 1}`} placeholder="How much" value={l.quantity} onChange={(e) => setLine(l.key, { quantity: e.target.value })} className="h-11 min-w-0 text-base tabular-nums md:h-10 md:text-sm" />
                    <UnitSelect label={`Unit ${idx + 1}`} ingredientUnit={ing?.unit ?? null} value={l.unit} onChange={(u) => setLine(l.key, { unit: u })} />
                    <Input inputMode="decimal" aria-label={`Price per unit ${idx + 1}`} placeholder={`Price per ${l.unit === 'piece' ? 'piece' : l.unit}`} value={l.price} onChange={(e) => setLine(l.key, { price: e.target.value })} className="h-11 min-w-0 text-base tabular-nums md:h-10 md:text-sm" />
                    <select aria-label={`VAT ${idx + 1}`} className={SELECT} value={l.vat_bp} onChange={(e) => setLine(l.key, { vat_bp: Number(e.target.value) })}>
                      {VAT_RATES.map((v) => <option key={v.bp} value={v.bp}>VAT {v.label}</option>)}
                    </select>
                  </div>
                  {errors?.line[l.key] && <p role="alert" className="text-xs font-sans font-medium text-destructive">{errors.line[l.key]}</p>}
                  {t && <p className="text-xs font-sans tabular-nums text-muted-foreground">{money(t.net)} without VAT · {money(t.gross)} with it{ing && ing.cost_minor ? ` · you paid ${unitCost(ing.cost_minor)} on average` : ''}</p>}
                </div>
              );
            })}
            <Button variant="outline" className="min-h-[44px] gap-1.5" onClick={() => setDraft((d) => ({ ...d, lines: [...d.lines, newLine()] }))}><Plus className="h-4 w-4" aria-hidden />Add ingredient</Button>
          </fieldset>

          <Field label="Note (optional)" htmlFor="gi-note">
            <Textarea id="gi-note" value={draft.note} maxLength={500} rows={2} onChange={(e) => set({ note: e.target.value })} className="text-base md:text-sm" />
          </Field>
        </div>
      </FormDialog>

      <AlertDialog open={confirmPost} onOpenChange={setConfirmPost}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Post {draft.document_number.trim() || 'this goods-in'}?</AlertDialogTitle>
            <AlertDialogDescription>
              {draft.lines.filter((l) => l.ingredient_id).length} ingredient{draft.lines.filter((l) => l.ingredient_id).length === 1 ? '' : 's'} are added to stock, worth {money(totals.net)} without VAT, and their average cost is updated. A posted document is never edited: a mistake is reversed with a new document.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-[44px]">Not yet</AlertDialogCancel>
            <AlertDialogAction className="min-h-[44px]" onClick={() => { void save(true); }}>Post it</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this draft?</AlertDialogTitle>
            <AlertDialogDescription>Nothing was added to stock. The draft is thrown away.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-[44px]">Keep it</AlertDialogCancel>
            <AlertDialogAction className="min-h-[44px] bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => { void discard(); }}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** A posted document, read only, with its lines and totals; a posted receipt can be reversed. */
function ReceiptDialog({ receipt, supplier, onClose }: { receipt: Row | null; supplier: string | null; onClose: () => void }) {
  const lines = useReceiptLines(receipt?.id ?? null);
  const ingredients = useIngredients();
  const { run, pending } = useInventoryWrite();
  const intent = useIntent();
  const [reversing, setReversing] = React.useState(false);
  const [reason, setReason] = React.useState('');
  const [serverError, setServerError] = React.useState<string | null>(null);
  const names = React.useMemo(() => new Map((ingredients.data?.ingredients ?? []).map((i) => [i.id, i.name])), [ingredients.data]);
  React.useEffect(() => { setReversing(false); setReason(''); setServerError(null); }, [receipt?.id]);

  const reverse = async () => {
    if (!receipt) return;
    setServerError(null);
    if (!reason.trim()) { setServerError('Say why you are reversing it.'); return; }
    try {
      await run(() => reverseReceiptCall(receipt.id, reason.trim(), intent.keyFor({ id: receipt.id, reason: reason.trim() })));
      intent.done();
      toast.success(`${receipt.document_number ?? 'The goods-in'} is reversed.`);
      onClose();
    } catch (e) {
      setServerError(errorText(e));
    }
  };

  return (
    <FormDialog
      open={!!receipt}
      onOpenChange={(o) => { if (!o) onClose(); }}
      title={receipt ? `${receipt.document_number ?? 'Goods in'}` : 'Goods in'}
      description={receipt ? `${receiptState(receipt)} · ${supplier ?? 'No supplier'} · ${dateText(receipt.document_date)}` : undefined}
      wide
      footer={reversing ? (
        <FooterButtons error={serverError}>
          <Button variant="outline" className="min-h-[44px]" onClick={() => { setReversing(false); setServerError(null); }} disabled={pending}>Back</Button>
          <Button className="min-h-[44px] gap-2 bg-destructive text-destructive-foreground hover:bg-destructive/90 sm:min-w-[140px]" onClick={() => { void reverse(); }} disabled={pending}><Busy busy={pending}>Reverse it</Busy></Button>
        </FooterButtons>
      ) : (
        <FooterButtons>
          {receipt?.status === 'posted' && receipt.kind === 'receipt' && (
            <Button variant="outline" className="min-h-[44px] gap-1.5 sm:me-auto" onClick={() => setReversing(true)}><Undo2 className="h-4 w-4" aria-hidden />Reverse…</Button>
          )}
          <Button variant="outline" className="min-h-[44px]" onClick={onClose}>Close</Button>
        </FooterButtons>
      )}
    >
      <div className="space-y-4 px-5 pb-8 pt-5">
        {receipt?.status === 'reversed' && <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm font-sans">This goods-in was reversed{receipt.reason ? '' : ''}. Its stock is out again; the reversal is its own document in the list.</p>}
        {receipt?.kind === 'storno' && <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm font-sans">A reversal takes the goods of an earlier document out of stock again.{receipt.reason ? ` Reason: ${receipt.reason}.` : ''}</p>}
        {reversing && (
          <Field label="Why are you reversing it?" htmlFor="gi-reason" help="Kept with the reversal. The stock is taken out again and the average cost is undone for these goods.">
            <Textarea id="gi-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={3} className="text-base md:text-sm" autoFocus />
          </Field>
        )}
        {lines.isError ? <ErrorNote>Could not load the lines: {errorText(lines.error)}</ErrorNote> : lines.isLoading ? <Rows n={2} label="Loading the lines" /> : (
          <ul data-testid="receipt-lines" className="divide-y divide-border/70 rounded-xl border border-border/70">
            {(lines.data ?? []).map((l) => (
              <li key={l.id} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-sans font-semibold">{names.get(l.ingredient_id) ?? 'An ingredient'}</p>
                  <p className="text-xs font-sans tabular-nums text-muted-foreground">{withUnit(l.quantity, l.unit)} at {unitCost(l.unit_cost_minor)} per {l.unit === 'piece' ? 'piece' : l.unit} · VAT {l.vat_rate_bp / 100} %</p>
                </div>
                <p className={cn('shrink-0 text-sm font-sans font-semibold tabular-nums', l.gross_minor < 0 && 'text-destructive-strong')}>{money(l.gross_minor)}</p>
              </li>
            ))}
          </ul>
        )}
        {receipt && (
          <p className="flex flex-wrap items-baseline justify-end gap-x-5 gap-y-1 text-sm font-sans tabular-nums text-muted-foreground">
            <span>Without VAT {money(receipt.net_minor)}</span><span>VAT {money(receipt.vat_minor)}</span><span>Total <span className="text-base font-semibold text-foreground">{money(receipt.gross_minor)}</span></span>
          </p>
        )}
      </div>
    </FormDialog>
  );
}
