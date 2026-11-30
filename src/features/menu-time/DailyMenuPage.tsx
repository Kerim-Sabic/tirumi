/**
 * Admin → Menu → Daily menu ("dnevni meni"): one short menu per day, on the
 * guest menu and the restaurant's website once published. Its dishes can be
 * ordered all that day, whatever their menu time, each at its "Price today"
 * when it has one (typed in the restaurant's currency, the menu price beside
 * it; empty = the menu price). The server charges it on every way of ordering
 * while the menu is published (20261217000100_daily_menu_price.sql).
 */
import * as React from 'react';
import { AlertCircle, ArrowDown, ArrowUp, CalendarDays, ChevronLeft, ChevronRight, ListPlus, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { AdminPageHeader, AdminToolbar } from '@/components/admin/AdminPage';
import { AdminCard, AdminCardContent, AdminCardHeader } from '@/components/admin/AdminCard';
import { moneyKM } from '@/components/admin/admin-format';
import { useNowBucketed } from '@/lib/clock';
import { CURRENCY, TIME_ZONE } from '@/lib/pack-locale';
import { localBusinessDay } from '@/lib/promotions';
import { cn } from '@/lib/utils';
import { usePublishDailyMenu, useDailyMenus, useSaveDailyMenu, type DailyMenuRow } from './api';
import { useMenuDishes } from './admin-data';
import {
  createActionKey, dailyDraftErrors, dailyDraftFrom, dailyDraftToInput, dailyPriceErrors, dayLabel, dayPriceNote, entryPriceText,
  errorText, moveEntry, sameDailyDraft, setEntryPrice, shiftDay, stableJson, toggleEntry, type DailyMenuDraft,
} from './admin-model';
import { Chip, DishPicker, ErrorNote, Field, FormDialog, ThreeLanguages, type LangKey } from './parts';

type Action = 'save' | 'publish' | 'unpublish';

export default function DailyMenuPage() {
  const nowMs = useNowBucketed(60_000);
  const today = localBusinessDay(nowMs);
  const [day, setDay] = React.useState(today);
  const [pendingDay, setPendingDay] = React.useState<string | null>(null);
  const menus = useDailyMenus(shiftDay(today, -14), shiftDay(today, 60));
  const dishes = useMenuDishes();
  const save = useSaveDailyMenu();
  const publish = usePublishDailyMenu();
  const keys = React.useRef(createActionKey());
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [tried, setTried] = React.useState<Action | null>(null);
  const [picking, setPicking] = React.useState(false);

  const rows = React.useMemo(() => menus.data ?? [], [menus.data]);
  const row: DailyMenuRow | null = rows.find((m) => m.day === day) ?? null;
  const todays = rows.find((m) => m.day === today) ?? null;
  const baseline = React.useMemo(() => dailyDraftFrom(row, day), [row, day]);
  const [draft, setDraft] = React.useState<DailyMenuDraft>(baseline);
  const dirty = !sameDailyDraft(draft, baseline);

  // The server's copy changed (loaded, saved, another tab): a draft nobody
  // touched since the last copy follows it; one being edited is kept.
  const baselineJson = stableJson(baseline);
  const previous = React.useRef(baseline);
  React.useEffect(() => {
    const before = previous.current;
    previous.current = baseline;
    setDraft((d) => (d.day !== baseline.day || sameDailyDraft(d, before) ? baseline : d));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- by content, not identity
  }, [baselineJson]);

  const byId = React.useMemo(() => new Map((dishes.data ?? []).map((d) => [d.id, d])), [dishes.data]);
  const selected = React.useMemo(() => new Set(draft.entries.map((e) => e.menu_item_id)), [draft.entries]);
  const errors = tried ? dailyDraftErrors(draft, tried === 'publish') : {};
  // A price that cannot be read is said at once: it is one field, and the fix is plain.
  const priceErrors = dailyPriceErrors(draft, CURRENCY.label);
  const loading = menus.isLoading || dishes.isLoading;
  const loadError = menus.error ?? dishes.error;
  const busy = save.isPending || publish.isPending;
  const published = !!row?.published;
  const set = <K extends keyof DailyMenuDraft>(key: K, value: DailyMenuDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const goTo = (next: string) => {
    if (!next || next === day) return;
    if (dirty) { setPendingDay(next); return; }
    switchDay(next);
  };
  const switchDay = (next: string) => {
    setDay(next);
    setDraft(dailyDraftFrom(rows.find((m) => m.day === next) ?? null, next));
    setTried(null);
    setServerError(null);
    keys.current = createActionKey();
  };

  const run = async (action: Action) => {
    setTried(action);
    setServerError(null);
    const problems = dailyDraftErrors(draft, action === 'publish');
    const first = (['title', 'title_bs', 'title_ar', 'note', 'note_bs', 'note_ar', 'entries'] as const).find((f) => problems[f]);
    if (first) {
      const field = first === 'entries' ? 'daily-add-dishes' : `${first.startsWith('note') ? 'daily-note' : 'daily-title'}-${first === 'title' || first === 'note' ? 'en' : first.slice(-2)}`;
      document.getElementById(field)?.focus();
      return;
    }
    const badPrice = draft.entries.find((e) => priceErrors[e.menu_item_id]);
    if (badPrice) {
      document.getElementById(`daily-price-${badPrice.menu_item_id}`)?.focus();
      return;
    }
    const input = dailyDraftToInput(draft, action === 'unpublish' ? false : undefined);
    const idempotencyKey = keys.current.keyFor({ action, input });
    try {
      const saved = action === 'publish'
        ? await publish.mutateAsync({ menu: input, idempotencyKey })
        : await save.mutateAsync({ menu: input, idempotencyKey });
      keys.current.done();
      setDraft(dailyDraftFrom(saved, saved.day));
      setTried(null);
      const when = dayLabel(saved.day, today).toLowerCase();
      toast.success(action === 'publish'
        ? `Published: guests see ${saved.title} ${saved.day === today ? 'now' : `on ${when}`}.`
        : action === 'unpublish' ? `${saved.title} is no longer shown to guests.` : `${saved.title} saved${saved.published ? '' : ' as a draft'}.`);
    } catch (e) {
      setServerError(errorText(e));
    }
  };

  const titles: Record<LangKey, string> = { en: draft.title, bs: draft.title_bs, ar: draft.title_ar };
  const status = !row ? 'none' : published ? 'published' : 'draft';

  return (
    <div className="max-w-5xl">
      <AdminPageHeader
        title="Daily menu"
        description="A short menu for one day (“dnevni meni”), on the guest menu and your website once you publish it. Its dishes can be ordered all that day, whatever their menu time."
        loading={menus.isFetching && !loading}
      >
        {!loading && !loadError && (
          <AdminToolbar aria-label="Today’s daily menu" className="text-xs font-sans text-muted-foreground">
            {todays?.published ? (
              <span className="rounded-full bg-primary/10 px-2.5 py-1 font-medium text-primary-strong">
                Published today: {todays.title}, {todays.entries.length === 1 ? '1 dish' : `${todays.entries.length} dishes`}
              </span>
            ) : (
              <span className="rounded-full bg-muted px-2.5 py-1 font-medium">Nothing published for today</span>
            )}
          </AdminToolbar>
        )}
      </AdminPageHeader>

      {loadError ? (
        <ErrorNote>Could not load the daily menus: {errorText(loadError)}</ErrorNote>
      ) : loading ? (
        <div className="space-y-4" aria-busy="true" aria-label="Loading the daily menu">
          <Skeleton className="h-[120px] w-full rounded-2xl" />
          <Skeleton className="h-[360px] w-full rounded-2xl" />
        </div>
      ) : (
        <div className="space-y-6">
          {/* ---- Which day ---- */}
          <AdminCard aria-labelledby="daily-day-title">
            <AdminCardHeader icon={CalendarDays} titleId="daily-day-title" title={dayLabel(day, today)} description={day === today ? 'Today’s business day: until 05:00 tomorrow morning.' : longDate(day)} />
            <AdminCardContent className="space-y-3">
              <div className="flex max-w-md items-end gap-2">
                <Button variant="outline" size="icon" className="h-11 w-11 shrink-0" aria-label="The day before" onClick={() => goTo(shiftDay(day, -1))}>
                  <ChevronLeft className="h-4 w-4" aria-hidden />
                </Button>
                <Field label="Day" htmlFor="daily-day" className="min-w-0 flex-1">
                  <Input id="daily-day" type="date" value={day} onChange={(e) => goTo(e.target.value)} className="h-11 min-w-0 text-base md:text-sm" />
                </Field>
                <Button variant="outline" size="icon" className="h-11 w-11 shrink-0" aria-label="The day after" onClick={() => goTo(shiftDay(day, 1))}>
                  <ChevronRight className="h-4 w-4" aria-hidden />
                </Button>
              </div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick choice of day">
                <Chip on={day === today} onClick={() => goTo(today)}>Today</Chip>
                <Chip on={day === shiftDay(today, 1)} onClick={() => goTo(shiftDay(today, 1))}>Tomorrow</Chip>
                {rows.filter((m) => m.day > shiftDay(today, 1)).slice(-4).reverse().map((m) => (
                  <Chip key={m.day} on={day === m.day} onClick={() => goTo(m.day)}>{dayLabel(m.day, today)}{m.published ? '' : ' (draft)'}</Chip>
                ))}
              </div>
              <p
                data-testid="daily-status"
                className={cn(
                  'rounded-lg px-3 py-2 text-sm font-sans',
                  status === 'published' ? 'bg-primary/10 font-medium text-primary' : 'bg-muted text-muted-foreground',
                )}
              >
                {status === 'published'
                  ? `Published${row?.published_at ? ` at ${publishedTime(row.published_at)}` : ''}: guests ${day < today ? 'saw' : 'see'} it ${whenSaid(day, today)}.`
                  : status === 'draft' ? 'A draft: guests do not see it until you publish it.' : 'No daily menu for this day yet. Add dishes, then publish.'}
                {day < today && ' This day has passed.'}
              </p>
            </AdminCardContent>
          </AdminCard>

          {/* ---- The menu ---- */}
          <AdminCard aria-labelledby="daily-menu-title">
            <AdminCardHeader titleId="daily-menu-title" title="Title and note" description="As guests see it at the top of the daily menu." />
            <AdminCardContent className="space-y-5">
              <ThreeLanguages
                legend="Title"
                idPrefix="daily-title"
                values={titles}
                maxLength={80}
                onChange={(lang, value) => set(lang === 'en' ? 'title' : lang === 'bs' ? 'title_bs' : 'title_ar', value)}
                placeholders={{ en: 'Daily menu', bs: 'Dnevni meni', ar: 'قائمة اليوم' }}
                errors={{ en: errors.title, bs: errors.title_bs, ar: errors.title_ar }}
              />
              <ThreeLanguages
                legend="Note (optional)"
                idPrefix="daily-note"
                values={{ en: draft.note, bs: draft.note_bs, ar: draft.note_ar }}
                maxLength={500}
                multiline
                onChange={(lang, value) => set(lang === 'en' ? 'note' : lang === 'bs' ? 'note_bs' : 'note_ar', value)}
                placeholders={{
                  en: 'Soup, main and dessert, served all day.',
                  bs: 'Juha, glavno jelo i desert, služi se cijeli dan.',
                  ar: 'شوربة وطبق رئيسي وحلوى، تُقدَّم طوال اليوم.',
                }}
                errors={{ en: errors.note, bs: errors.note_bs, ar: errors.note_ar }}
              />
            </AdminCardContent>
          </AdminCard>

          <AdminCard aria-labelledby="daily-dishes-title">
            <AdminCardHeader
              titleId="daily-dishes-title"
              title={`Dishes (${draft.entries.length})`}
              description="In the order guests see them, each at its price for today: leave it empty for the menu price. A dish that is sold out stays sold out."
            />
            <AdminCardContent className="space-y-5">
              {errors.entries && <ErrorNote>{errors.entries}</ErrorNote>}
              {draft.entries.length === 0 ? (
                <p className="rounded-lg bg-muted px-3 py-3 text-sm font-sans text-muted-foreground">No dishes yet: add the day’s soup, mains or dessert.</p>
              ) : (
                <ol className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border/80" aria-label="Dishes on this daily menu, in order">
                  {draft.entries.map((e, i) => {
                    const dish = byId.get(e.menu_item_id);
                    const name = dish?.name ?? 'A dish no longer on the menu';
                    const priceId = `daily-price-${e.menu_item_id}`;
                    const priceError = priceErrors[e.menu_item_id];
                    const regularMinor = dish ? Math.round(dish.price * 100) : 0;
                    return (
                      // A phone: number, name and the three buttons on one line, "Price today" under the name.
                      // A computer (lg): all on one line, the price between the name and the buttons.
                      <li key={e.menu_item_id} className="grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-x-1.5 py-1.5 pe-1.5 ps-3 lg:grid-cols-[1.25rem_minmax(0,1fr)_auto_auto] lg:gap-x-4">
                        <span className="text-xs font-sans font-semibold text-muted-foreground tabular-nums" aria-hidden>{i + 1}</span>
                        <span className="min-w-0">
                          <span className={cn('line-clamp-2 break-words text-sm font-sans font-medium leading-snug', !dish && 'text-muted-foreground')}>{name}</span>
                          {dish && !dish.is_available && <span className="block text-xs font-sans text-muted-foreground">Sold out</span>}
                        </span>
                        {dish && (
                          <div className="col-span-2 col-start-2 row-start-2 mb-1.5 mt-1 lg:col-span-1 lg:col-start-3 lg:row-start-1 lg:my-0 lg:flex lg:items-center lg:gap-3">
                            <Label htmlFor={priceId} className="text-xs font-sans font-medium text-foreground lg:shrink-0">Price today</Label>
                            <div className="mt-1 flex items-center gap-3 lg:mt-0">
                              <div className="relative w-[7.5rem] shrink-0">
                                <Input
                                  id={priceId}
                                  type="text"
                                  inputMode="decimal"
                                  autoComplete="off"
                                  placeholder={(regularMinor / 100).toFixed(2)}
                                  value={entryPriceText(e)}
                                  onChange={(ev) => set('entries', setEntryPrice(draft.entries, e.menu_item_id, ev.target.value))}
                                  aria-label={`Price today for ${name}, in ${CURRENCY.label}`}
                                  aria-invalid={!!priceError}
                                  aria-describedby={`${priceId}-note`}
                                  className={cn('h-11 pe-11 text-base tabular-nums md:h-10 md:text-sm', priceError && 'border-destructive focus-visible:ring-destructive')}
                                />
                                <span aria-hidden className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-xs font-sans text-muted-foreground">{CURRENCY.label}</span>
                              </div>
                              <p id={`${priceId}-note`} className="min-w-0 text-xs font-sans leading-snug text-muted-foreground lg:w-48">
                                <span className="block tabular-nums">Menu price {moneyKM(dish.price)}</span>
                                {priceError ? (
                                  <span className="mt-0.5 flex items-start gap-1 font-medium text-destructive" role="alert"><AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />{priceError}</span>
                                ) : (
                                  <span className="block tabular-nums">{dayPriceNote(e.price_override_minor, regularMinor, (m) => moneyKM(m / 100))}</span>
                                )}
                              </p>
                            </div>
                          </div>
                        )}
                        <div className="col-start-3 row-start-1 flex items-center lg:col-start-4">
                          <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label={`Move ${name} up`} disabled={i === 0} onClick={() => set('entries', moveEntry(draft.entries, i, -1))}>
                            <ArrowUp className="h-4 w-4" aria-hidden />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label={`Move ${name} down`} disabled={i === draft.entries.length - 1} onClick={() => set('entries', moveEntry(draft.entries, i, 1))}>
                            <ArrowDown className="h-4 w-4" aria-hidden />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 text-muted-foreground hover:text-destructive" aria-label={`Take ${name} off`} onClick={() => set('entries', toggleEntry(draft.entries, e.menu_item_id))}>
                            <X className="h-4 w-4" aria-hidden />
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
              <Button id="daily-add-dishes" variant="outline" className="min-h-[44px] gap-2" onClick={() => setPicking(true)}>
                <ListPlus className="h-4 w-4" aria-hidden /> {draft.entries.length ? 'Add or remove dishes' : 'Add dishes'}
              </Button>
            </AdminCardContent>
          </AdminCard>

          {/* Always in reach: above the phone's bottom bar, at the foot of the screen on a computer. */}
          <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+3.5rem+1px)] z-20 -mx-4 border-t border-border bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/85 sm:-mx-6 sm:px-6 lg:bottom-0 lg:mx-0 lg:rounded-2xl lg:border lg:px-5 lg:shadow-lux">
            {serverError && <ErrorNote className="mb-2">Could not {tried === 'publish' ? 'publish' : tried === 'unpublish' ? 'unpublish' : 'save'}: {serverError}</ErrorNote>}
            <div className="flex flex-wrap items-center gap-2">
              <p className="min-w-0 flex-1 basis-full text-xs font-sans text-muted-foreground sm:basis-auto" aria-live="polite">
                {dirty ? 'Changes not saved yet.' : status === 'published' ? 'Published. Changes reach guests when you save.' : status === 'draft' ? 'Saved as a draft.' : 'Nothing saved for this day yet.'}
              </p>
              {published ? (
                <>
                  <Button variant="outline" className="min-h-[44px] flex-1 sm:flex-none" disabled={busy} onClick={() => { void run('unpublish'); }}>
                    {busy && tried === 'unpublish' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null} Unpublish
                  </Button>
                  <Button className="min-h-[44px] flex-[2] gap-2 sm:min-w-[150px] sm:flex-none" disabled={busy || !dirty} onClick={() => { void run('save'); }}>
                    {busy && tried === 'save' ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Saving…</> : 'Save changes'}
                  </Button>
                </>
              ) : (
                <>
                  <Button variant="outline" className="min-h-[44px] flex-1 sm:flex-none" disabled={busy || (!dirty && !!row)} onClick={() => { void run('save'); }}>
                    {busy && tried === 'save' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null} Save draft
                  </Button>
                  <Button className="min-h-[44px] flex-[2] gap-2 sm:min-w-[150px] sm:flex-none" disabled={busy} onClick={() => { void run('publish'); }}>
                    {busy && tried === 'publish' ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Publishing…</> : 'Publish'}
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <FormDialog
        open={picking}
        onOpenChange={setPicking}
        title={`Dishes for ${whenSaid(day, today).replace(/^on /, '')}`}
        description="Tick the dishes for this daily menu. New ones go at the end; change the order on the page."
        footer={(
          <Button className="min-h-[44px] w-full sm:w-auto sm:min-w-[160px] sm:self-end" onClick={() => setPicking(false)}>
            Done{draft.entries.length ? ` (${draft.entries.length} chosen)` : ''}
          </Button>
        )}
      >
        <div className="px-5 pb-8 pt-5">
          <DishPicker
            idPrefix="daily-dishes"
            label="Dishes on this daily menu"
            dishes={dishes.data ?? []}
            selected={selected}
            onToggle={(id) => set('entries', toggleEntry(draft.entries, id))}
            note={(d) => (d.is_available ? null : ' · sold out')}
            summary
          />
        </div>
      </FormDialog>

      <AlertDialog open={!!pendingDay} onOpenChange={(o) => { if (!o) setPendingDay(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
            <AlertDialogDescription>
              The changes to the daily menu for {whenSaid(day, today).replace(/^on /, '')} are not saved. Switching days discards them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-[44px]">Keep editing</AlertDialogCancel>
            <AlertDialogAction className="min-h-[44px]" onClick={() => { if (pendingDay) switchDay(pendingDay); setPendingDay(null); }}>Discard changes</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** "today", "tomorrow", "on Wednesday 2 December". */
function whenSaid(day: string, today: string): string {
  if (day === today) return 'today';
  if (day === shiftDay(today, 1)) return 'tomorrow';
  return `on ${longDate(day)}`;
}

/** "Wednesday 2 December". */
function longDate(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
}

/** "09:41", on the restaurant's clock. */
function publishedTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: TIME_ZONE });
}
