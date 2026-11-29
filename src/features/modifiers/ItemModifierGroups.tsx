/**
 * The dish editor's "Options" panel: which option groups this dish offers, in order.
 * Add a group from the library, remove one, move one up or down.
 *
 * Registered into the slot `admin.menu-item.panel` (slots.tsx). The dish editor's own Save
 * knows nothing of it, so every change is saved at once (admin_set_item_modifier_groups,
 * one idempotency key per change), in the order made: the newest list always wins. A
 * failure stays on screen with Try again, which sends the same list with the same key.
 *
 * `itemId` is empty for a dish that is not saved yet: it has no id to link to.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowDown, ArrowUp, Check, Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { supabase } from '@/integrations/supabase/client';
import type { SlotProps } from '@/components/slots';
import { cn } from '@/lib/utils';
import { fetchItemGroupIds, modifierKeys, newIdempotencyKey, setItemGroups, useInvalidateModifiers, useLibrary } from './api';
import { addableGroups, errorText, linkedGroups, move, plural, retryOnce, ruleLabel } from './admin-model';

/** Is this dish a combo? Guests choose its parts instead, so it takes no options. */
async function isCombo(itemId: string): Promise<boolean> {
  const { data, error } = await supabase.from('menu_combo_slots').select('id').eq('combo_item_id', itemId).limit(1);
  if (error) return false;
  return (data ?? []).length > 0;
}

const Panel = ({ children }: { children: ReactNode }) => (
  <section id="item-group-options" aria-labelledby="item-group-options-title" className="scroll-mt-16 space-y-4">
    <div>
      <h3 id="item-group-options-title" className="font-serif text-base font-semibold text-foreground">Options</h3>
      <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground font-sans">
        Choices guests make on this dish, like milk or size. Groups are made in Dishes → Options.
      </p>
    </div>
    {children}
  </section>
);

const Note = ({ children }: { children: ReactNode }) => (
  <p className="rounded-lg bg-muted px-3 py-2 text-xs font-sans text-muted-foreground">{children}</p>
);

type Job = { ids: string[]; key: string };

const ItemModifierGroups = ({ venueId, itemId }: SlotProps['admin.menu-item.panel']) => {
  const library = useLibrary(itemId ? venueId : null);
  const links = useQuery({ queryKey: modifierKeys.links(itemId), queryFn: () => fetchItemGroupIds(itemId), enabled: !!itemId });
  const combo = useQuery({ queryKey: ['modifiers', 'is-combo', itemId], queryFn: () => isCombo(itemId), enabled: !!itemId });
  const invalidate = useInvalidateModifiers();

  /** What the screen shows: the newest list, saved or on its way. */
  const [ids, setIds] = useState<string[] | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const want = useRef<Job | null>(null);
  const failed = useRef<Job | null>(null);
  const running = useRef(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  // A new dish (or another one) starts from what is saved.
  useEffect(() => { setIds(null); setState('idle'); setError(null); want.current = null; failed.current = null; }, [itemId]);
  // Take the saved list whenever nothing of ours is on its way.
  useEffect(() => {
    if (links.data && !running.current && !want.current && !failed.current) setIds(links.data);
  }, [links.data]);

  const flush = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setState('saving');
    while (want.current) {
      const job = want.current;
      try {
        await retryOnce(() => setItemGroups(itemId, job.ids, job.key));
        if (want.current === job) want.current = null;
      } catch (e) {
        if (want.current === job) want.current = null;
        // A newer change is already waiting: it replaces the whole list, so it is the one to send.
        if (want.current) continue;
        failed.current = job;
        running.current = false;
        if (alive.current) { setError(errorText(e)); setState('error'); }
        return;
      }
    }
    running.current = false;
    if (alive.current) setState('saved');
    void invalidate();
  }, [itemId, invalidate]);

  const commit = (next: string[]) => {
    setIds(next);
    setError(null);
    failed.current = null;
    want.current = { ids: next, key: newIdempotencyKey() };
    void flush();
  };
  const retry = () => {
    if (!failed.current) return;
    want.current = failed.current;
    failed.current = null;
    setError(null);
    void flush();
  };
  const putBack = () => {
    failed.current = null;
    setError(null);
    setState('idle');
    setIds(null);
    void links.refetch().then((r) => { if (r.data) setIds(r.data); });
  };

  if (!itemId) {
    return <Panel><Note>Save the dish first, then add options.</Note></Panel>;
  }
  if (combo.data) {
    return <Panel><Note>This dish is a combo: guests choose its parts, so it has no options of its own. Options go on the dishes inside it.</Note></Panel>;
  }
  if (library.isLoading || links.isLoading || ids === null) {
    if (library.error || links.error) {
      return (
        <Panel>
          <div role="alert" className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-[13px] font-sans text-destructive">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span className="min-w-0 break-words">The dish's options could not be loaded: {errorText(library.error ?? links.error)}</span>
          </div>
        </Panel>
      );
    }
    return <Panel><div className="space-y-2" aria-busy="true" aria-label="Loading options"><Skeleton className="h-14 w-full rounded-xl" /><Skeleton className="h-11 w-full rounded-md" /></div></Panel>;
  }

  const all = library.data ?? [];
  const linked = linkedGroups(ids, all);
  const addable = addableGroups(ids, all);
  const known = linked.map((g) => g.id!);

  return (
    <Panel>
      {linked.length > 0 ? (
        <ol className="space-y-2" aria-label="This dish's option groups, in the order guests see them">
          {linked.map((g, i) => (
            <li key={g.id} className="flex items-center gap-1 rounded-xl border border-border bg-card ps-3 pe-1" data-linked-group>
              <div className="min-w-0 flex-1 py-2">
                <p className={cn('flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-sans font-medium', g.is_active ? 'text-foreground' : 'text-muted-foreground')}>
                  <span className="break-words">{g.name}</span>
                  {!g.is_active && <span className="rounded-full bg-destructive/10 px-1.5 py-px text-[11px] font-semibold text-destructive">Off</span>}
                </p>
                <p className="text-xs text-muted-foreground font-sans">{ruleLabel(g.min_select, g.max_select)} · {plural(g.options.length, 'option')}</p>
              </div>
              <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0 text-muted-foreground md:h-9 md:w-9" disabled={i === 0} aria-label={`Move ${g.name} up`} onClick={() => commit(move(known, i, -1))}>
                <ArrowUp className="h-4 w-4" />
              </Button>
              <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0 text-muted-foreground md:h-9 md:w-9" disabled={i === linked.length - 1} aria-label={`Move ${g.name} down`} onClick={() => commit(move(known, i, 1))}>
                <ArrowDown className="h-4 w-4" />
              </Button>
              <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive md:h-9 md:w-9" aria-label={`Remove ${g.name} from this dish`} onClick={() => commit(known.filter((id) => id !== g.id))}>
                <X className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ol>
      ) : (
        <Note>{all.length === 0 ? 'No option groups yet. Make them in Dishes → Options, then add them here.' : 'Guests order this dish as it is. Add a group to offer choices.'}</Note>
      )}

      {addable.length > 0 && (
        <div>
          <Label htmlFor="item-add-modifier-group" className="text-[13px] font-sans font-medium text-foreground">Add a group</Label>
          <select
            id="item-add-modifier-group"
            value=""
            onChange={(e) => { const id = e.target.value; if (id) commit([...known, id]); }}
            className="mt-1.5 h-11 w-full rounded-md border border-input bg-background px-3 text-base md:h-10 md:text-sm"
          >
            <option value="">Choose a group…</option>
            {addable.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({ruleLabel(g.min_select, g.max_select).toLowerCase()}{g.is_active ? '' : ', off'})
              </option>
            ))}
          </select>
        </div>
      )}

      <div aria-live="polite" className="min-h-[1.25rem] text-xs font-sans">
        {state === 'saving' && <span className="inline-flex items-center gap-1.5 text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…</span>}
        {state === 'saved' && <span className="inline-flex items-center gap-1.5 text-muted-foreground"><Check className="h-3.5 w-3.5 text-primary" /> Saved. Guests see the change now.</span>}
        {state === 'idle' && <span className="text-muted-foreground">Changes here are saved straight away.</span>}
      </div>
      {state === 'error' && error && (
        <div role="alert" className="space-y-2 rounded-lg bg-destructive/10 px-3 py-2 text-[13px] font-sans text-destructive">
          <p className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><span className="min-w-0 break-words">Not saved: {error}</span></p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" className="min-h-[44px] md:min-h-[32px]" onClick={retry}>Try again</Button>
            <Button type="button" size="sm" variant="ghost" className="min-h-[44px] md:min-h-[32px]" onClick={putBack}>Show what is saved</Button>
          </div>
        </div>
      )}
    </Panel>
  );
};

export default ItemModifierGroups;
