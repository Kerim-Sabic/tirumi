/**
 * Admin → Menu → Menu times: the restaurant's dayparts (breakfast, lunch,
 * dinner), whether each runs now, and its editor. A dish in no menu time can
 * be ordered whenever the restaurant is open.
 */
import * as React from 'react';
import { Clock3, Pencil, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { AdminPageHeader, AdminToolbar } from '@/components/admin/AdminPage';
import { AdminCard, AdminCardHeader, EmptyState } from '@/components/admin/AdminCard';
import { useNowBucketed } from '@/lib/clock';
import { TIME_ZONE } from '@/lib/pack-locale';
import { cn } from '@/lib/utils';
import { useDayparts, useMenuTime, useSaveDaypart } from './api';
import { useMenuDishes } from './admin-data';
import { SwitchOnButton } from '@/features/venue-features/SwitchOnButton';
import {
  alwaysOnCount, daypartOnNow, daysLabel, draftFromDaypart, draftToForm, errorText, hoursLabel, startsLabel, untilLabel,
} from './admin-model';
import { daypartCurrentEnd, daypartNextStart, type Daypart } from './model';
import { DaypartEditor } from './DaypartEditor';
import { ErrorNote } from './parts';

export default function DaypartsPage() {
  const dayparts = useDayparts();
  const dishes = useMenuDishes();
  const menuTime = useMenuTime();
  const toggle = useSaveDaypart();
  const nowMs = useNowBucketed(30_000);
  const now = React.useMemo(() => new Date(nowMs), [nowMs]);
  const [editing, setEditing] = React.useState<{ daypart: Daypart | null } | null>(null);
  const [switching, setSwitching] = React.useState<string | null>(null);

  const list = React.useMemo(() => dayparts.data ?? [], [dayparts.data]);
  const dishList = React.useMemo(() => dishes.data ?? [], [dishes.data]);
  const onNow = list.filter((d) => daypartOnNow(d, now, TIME_ZONE));
  const alwaysOn = alwaysOnCount(dishList.map((d) => d.id), list);
  const loading = dayparts.isLoading || dishes.isLoading;
  const loadError = dayparts.error ?? dishes.error;
  const featureOff = menuTime.data && !menuTime.data.dayparts_enabled;

  const setActive = async (dp: Daypart, on: boolean) => {
    setSwitching(dp.id);
    try {
      // One press, one key: the hook keeps it for a retry after a dropped connection.
      await toggle.mutateAsync({ form: { ...draftToForm(draftFromDaypart(dp)), is_active: on } });
      toast.success(on ? `${dp.name} is on: its dishes can be ordered only while it runs.` : `${dp.name} is off: it no longer limits its dishes.`);
    } catch (e) {
      toast.error(`Could not switch ${dp.name} ${on ? 'on' : 'off'}: ${errorText(e)}`);
    } finally {
      setSwitching(null);
    }
  };

  return (
    <div className="max-w-5xl">
      <AdminPageHeader
        title="Menu times"
        description="Breakfast, lunch, dinner: when each part of the menu can be ordered. A dish in no menu time can be ordered whenever you are open."
        loading={dayparts.isFetching && !loading}
        actions={(
          <Button onClick={() => setEditing({ daypart: null })} disabled={loading || !!loadError} className="h-11 gap-1.5 sm:h-10">
            <Plus className="h-4 w-4" aria-hidden /> New menu time
          </Button>
        )}
      >
        {!loading && !loadError && (
          <AdminToolbar aria-label="Menu times at a glance" className="text-xs font-sans text-muted-foreground">
            <Fact>{list.length} menu time{list.length === 1 ? '' : 's'}</Fact>
            <Fact tone={onNow.length ? 'primary' : 'muted'}>{onNow.length ? `On now: ${onNow.map((d) => d.name).join(', ')}` : 'None on now'}</Fact>
            <Fact>{alwaysOn} of {dishList.length} dishes always on</Fact>
          </AdminToolbar>
        )}
      </AdminPageHeader>

      {featureOff && (
        <AdminCard className="mb-6 flex flex-col gap-3 border-accent/40 bg-accent/5 px-5 py-4 text-sm font-sans sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <p className="min-w-0">Menu times are switched off for this restaurant, so they limit no dish yet. You can set them up here; they take effect once they are switched on.</p>
          <SwitchOnButton feature="dayparts" />
        </AdminCard>
      )}

      {loadError ? (
        <ErrorNote>Could not load the menu times: {errorText(loadError)}</ErrorNote>
      ) : loading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading menu times">
          <Skeleton className="h-[76px] w-full rounded-2xl" />
          <Skeleton className="h-[76px] w-full rounded-2xl" />
          <Skeleton className="h-[76px] w-full rounded-2xl" />
        </div>
      ) : (
        <AdminCard aria-labelledby="menu-times-list">
          <AdminCardHeader
            icon={Clock3}
            titleId="menu-times-list"
            title="Your menu times"
            description="Highest priority first. Times are the restaurant’s clock."
          />
          {list.length === 0 ? (
            <EmptyState
              icon={Clock3}
              title="No menu times yet."
              hint="Every dish can be ordered whenever you are open. Add Breakfast, Lunch or a late-night menu to limit some dishes to their hours."
              className="pt-2"
            />
          ) : (
            <ul className="border-t border-border/70" data-testid="daypart-list">
              {list.map((dp) => {
                const runs = daypartOnNow(dp, now, TIME_ZONE);
                const ends = runs ? daypartCurrentEnd(dp, now, TIME_ZONE) : null;
                const next = !runs && dp.is_active ? daypartNextStart(dp, now, TIME_ZONE) : null;
                const others = [dp.name_bs, dp.name_ar].filter(Boolean).join(' · ');
                return (
                  <li key={dp.id} data-daypart-row={dp.name} className="flex items-center gap-2 border-b border-border/70 px-5 py-3.5 last:border-b-0 sm:gap-3 sm:px-6">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className={cn('min-w-0 text-[15px] font-sans font-semibold', !dp.is_active && 'text-muted-foreground')}>{dp.name}</span>
                        {runs && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2 py-px text-[11px] font-sans font-semibold leading-[18px] text-primary-strong">
                            <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden />On now{ends ? `, ${untilLabel(ends, now, TIME_ZONE)}` : ''}
                          </span>
                        )}
                        {!dp.is_active && <span className="rounded-full bg-muted px-2 py-px text-[11px] font-sans font-semibold leading-[18px] text-muted-foreground">Switched off</span>}
                        {others && <span dir="auto" className="min-w-0 truncate text-xs font-sans text-muted-foreground">{others}</span>}
                      </p>
                      <p className="mt-1 text-xs font-sans leading-relaxed text-muted-foreground tabular-nums">
                        {daysLabel(dp.days_of_week)} · {hoursLabel(dp)} · {dp.item_ids.length === 0 ? 'no dishes yet' : dp.item_ids.length === 1 ? '1 dish' : `${dp.item_ids.length} dishes`}
                        {next && ` · ${startsLabel(next, now, TIME_ZONE)}`}
                        {dp.days_of_week?.length === 0 && ' · daily menu only'}
                      </p>
                    </div>
                    {/* The label makes the whole 44 px square the switch's target. */}
                    <label className="flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center gap-2">
                      <span aria-hidden className="hidden w-6 text-end text-xs font-sans font-medium text-muted-foreground sm:inline">{dp.is_active ? 'On' : 'Off'}</span>
                      <Switch
                        checked={dp.is_active}
                        disabled={switching === dp.id}
                        onCheckedChange={(on) => { void setActive(dp, on); }}
                        aria-label={`${dp.name} switched on`}
                      />
                    </label>
                    <Button
                      variant="ghost" size="icon" aria-label={`Edit ${dp.name}`} onClick={() => setEditing({ daypart: dp })}
                      className="h-11 w-11 shrink-0 text-muted-foreground hover:text-foreground"
                    >
                      <Pencil className="h-4 w-4" aria-hidden />
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </AdminCard>
      )}

      {!loading && !loadError && (
        <p className="mt-6 max-w-3xl text-xs font-sans leading-relaxed text-muted-foreground">
          A dish in several menu times can be ordered while any of them runs. A dish on today’s published daily menu can be ordered all day, whatever its menu time. The order is checked again when it is placed, so a guest cannot order a dish outside its time.
        </p>
      )}

      <DaypartEditor
        open={!!editing}
        daypart={editing?.daypart ?? null}
        dayparts={list}
        dishes={dishList}
        onClose={() => setEditing(null)}
      />
    </div>
  );
}

const Fact = ({ children, tone = 'muted' }: { children: React.ReactNode; tone?: 'muted' | 'primary' }) => (
  <span className={cn('rounded-full px-2.5 py-1 font-medium tabular-nums', tone === 'primary' ? 'bg-primary/10 text-primary-strong' : 'bg-muted text-muted-foreground')}>{children}</span>
);
