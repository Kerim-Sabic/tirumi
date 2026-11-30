/**
 * Admin → Menu → Options: the restaurant's option groups ("Milk", "Size", "Leave out"),
 * each with what guests must or may choose, how many options it has, how many dishes
 * use it and whether guests are offered it. Create, edit, switch off.
 *
 * Registered into the slot `admin.menu.tabs` (slots.tsx). Dishes take groups in the
 * dish editor (ItemModifierGroups).
 */
import { useState } from 'react';
import { AlertTriangle, ListChecks, Loader2, Pencil, Plus, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { AdminCard, EmptyState } from '@/components/admin/AdminCard';
import type { SlotProps } from '@/components/slots';
import { cn } from '@/lib/utils';
import { newIdempotencyKey, saveGroup, useInvalidateModifiers, useLibrary, type AdminGroup } from './api';
import { errorText, nextSortOrder, plural, retryOnce, ruleLabel, withActive } from './admin-model';
import GroupEditor from './GroupEditor';

const GroupRow = ({ group, busy, onEdit, onToggle }: {
  group: AdminGroup;
  busy: boolean;
  onEdit: () => void;
  onToggle: (on: boolean) => void;
}) => {
  const dishes = group.item_count ?? 0;
  const off = group.options.filter((o) => !o.is_available).length;
  const switchId = `mod-lib-active-${group.id}`;
  return (
    <li className="flex items-center gap-2 py-2.5 ps-4 pe-2 sm:gap-3 sm:ps-5 sm:pe-3" data-group-row>
      <button type="button" onClick={onEdit} className="min-w-0 flex-1 rounded-lg py-1 text-start" aria-label={`Edit ${group.name}`}>
        <span className={cn('flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-sans font-medium leading-snug', group.is_active ? 'text-foreground' : 'text-muted-foreground')}>
          <span className="break-words">{group.name}</span>
          <span className={cn('rounded-full px-1.5 py-px text-[11px] font-semibold', group.min_select > 0 ? 'bg-primary/10 text-primary-strong' : 'bg-muted text-muted-foreground')}>
            {ruleLabel(group.min_select, group.max_select)}
          </span>
          {/* On a wider screen the switch's own label says it. */}
          {!group.is_active && <span className="rounded-full bg-destructive/10 px-1.5 py-px text-[11px] font-semibold text-destructive sm:hidden">Off</span>}
        </span>
        <span className="mt-0.5 block text-xs text-muted-foreground font-sans">
          {plural(group.options.length, 'option')}
          {off > 0 && ` (${off} off)`}
          {' · '}
          {dishes === 0 ? 'on no dish yet' : `on ${plural(dishes, 'dish', 'dishes')}`}
        </span>
      </button>
      <Button variant="ghost" size="icon" className="hidden h-9 w-9 shrink-0 text-muted-foreground hover:text-foreground md:inline-flex" aria-label={`Edit ${group.name}`} onClick={onEdit}>
        <Pencil className="h-4 w-4" />
      </Button>
      {/* A 44px target on a phone; the switch's own label says what it does. */}
      <label htmlFor={switchId} className="flex min-h-[44px] shrink-0 cursor-pointer items-center gap-2 ps-1 text-xs font-sans text-muted-foreground">
        <span className="hidden w-[52px] text-end sm:inline">{group.is_active ? 'Offered' : 'Off'}</span>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Saving" /> : null}
        <Switch
          id={switchId}
          checked={group.is_active}
          disabled={busy}
          onCheckedChange={onToggle}
          aria-label={group.is_active ? `Stop offering ${group.name}` : `Offer ${group.name} again`}
        />
      </label>
    </li>
  );
};

const ModifierLibrary = ({ venueId }: SlotProps['admin.menu.tabs']) => {
  const library = useLibrary(venueId);
  const invalidate = useInvalidateModifiers();
  const [editing, setEditing] = useState<{ group: AdminGroup | null } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const groups = library.data ?? [];

  /** On or off from the list: the whole group goes back with every option, so nothing else changes. */
  const toggle = async (group: AdminGroup, on: boolean) => {
    if (!group.id) return;
    setBusy(group.id);
    const key = newIdempotencyKey();
    try {
      await retryOnce(() => saveGroup(withActive(group, on), key));
      toast.success(on ? `${group.name} is offered again` : `${group.name} is off: guests don't see it on any dish`);
      await invalidate();
    } catch (error) {
      toast.error(`Could not switch ${group.name} ${on ? 'on' : 'off'}: ${errorText(error)}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-labelledby="mod-lib-title">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 max-w-2xl flex-1 basis-64">
          <h2 id="mod-lib-title" className="font-serif text-xl font-semibold leading-snug text-foreground">Option groups</h2>
          <p className="mt-0.5 text-[13px] font-sans leading-relaxed text-muted-foreground">
            Choices guests make on a dish, like milk, size or “leave out”. Make a group once here, then add it to dishes in each dish's editor.
          </p>
        </div>
        <Button className="min-h-[44px] gap-1.5 rounded-lg font-sans md:min-h-[38px]" onClick={() => setEditing({ group: null })} disabled={!venueId || library.isLoading}>
          <Plus className="h-4 w-4" /> New group
        </Button>
      </div>

      {library.isLoading || !venueId ? (
        <AdminCard className="divide-y divide-border/60 overflow-hidden" aria-busy="true" aria-label="Loading option groups">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
              <div className="flex-1 space-y-2"><Skeleton className="h-4 w-40" /><Skeleton className="h-3 w-56" /></div>
              <Skeleton className="h-6 w-11 rounded-full" />
            </div>
          ))}
        </AdminCard>
      ) : library.error ? (
        <AdminCard className="p-4 sm:p-5">
          <div role="alert" className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-sans font-medium text-foreground">The option groups could not be loaded.</p>
              <p className="mt-0.5 break-words text-[13px] font-sans text-muted-foreground">{errorText(library.error)}</p>
              <Button variant="outline" className="mt-3 min-h-[44px] gap-1.5 md:min-h-[36px]" onClick={() => { void library.refetch(); }}>
                <RefreshCw className="h-4 w-4" /> Try again
              </Button>
            </div>
          </div>
        </AdminCard>
      ) : groups.length === 0 ? (
        <AdminCard>
          <EmptyState
            icon={ListChecks}
            title="No option groups yet"
            hint="Start with one guests often ask about: milk for coffees, a size, or “leave out” for burgers."
          />
          <div className="flex justify-center pb-8">
            <Button variant="outline" className="min-h-[44px] gap-1.5 md:min-h-[38px]" onClick={() => setEditing({ group: null })}>
              <Plus className="h-4 w-4" /> New group
            </Button>
          </div>
        </AdminCard>
      ) : (
        <AdminCard className="overflow-hidden">
          <p className="border-b border-border/70 px-4 py-2.5 text-[13px] font-sans text-muted-foreground sm:px-5" aria-live="polite">
            <span className="font-semibold text-foreground tabular-nums">{groups.length}</span> {groups.length === 1 ? 'group' : 'groups'}
            {groups.some((g) => !g.is_active) && <> · {groups.filter((g) => !g.is_active).length} off</>}
          </p>
          <ul className="divide-y divide-border/60" aria-label="Option groups">
            {groups.map((g) => (
              <GroupRow
                key={g.id}
                group={g}
                busy={busy === g.id}
                onEdit={() => setEditing({ group: g })}
                onToggle={(on) => { void toggle(g, on); }}
              />
            ))}
          </ul>
        </AdminCard>
      )}

      <GroupEditor
        open={!!editing}
        onOpenChange={(o) => { if (!o) setEditing(null); }}
        group={editing?.group ?? null}
        sortOrder={nextSortOrder(groups)}
        onSaved={() => { void invalidate(); }}
      />
    </section>
  );
};

export default ModifierLibrary;
