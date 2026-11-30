/**
 * Admin → Setup → Print safety: how every printer is doing, what needs a person, and what happens when one fails.
 *
 *  - Needs attention: the tickets that did not print, with Reprint and Mark handled.
 *  - Printers: online or offline, when it last answered, when it last printed, how many failed today, a test page.
 *  - Per station: the fallback printer, the batching window, how long to wait for a confirmation, how many retries.
 *
 * The printers themselves are added and set up under Printing; this page is about keeping them honest.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ChefHat, Check, CupSoda, Loader2, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { AdminCard, AdminCardContent, AdminCardHeader } from '@/components/admin/AdminCard';
import { AdminPageHeader, AdminSection } from '@/components/admin/AdminPage';
import { Segmented } from '@/components/admin/CloudPrinters';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { TONE } from '@/components/staff/status-tone';
import { requestTestPrint } from '@/lib/printers-api';
import { cn } from '@/lib/utils';
import {
  fallbackChoices, LIMITS, minutesSince, needsPerson, printerHealth, settingsChanged, settingsOf, sortFailures, STATIONS,
  type PrinterInfo, type PrintState, type Station, type StationSettings,
} from './model';
import { usePrintActions, usePrintState } from './api';
import FailureRow from './FailureRow';
import { agoText, usePrintText, type PrintStringKey } from './strings';

const HEALTH_LABEL: Record<ReturnType<typeof printerHealth>, PrintStringKey> = {
  online: 'health_online', offline: 'health_offline', off: 'health_off', never: 'health_never',
};

function PrinterCard({ printer }: { printer: PrinterInfo }) {
  const { t } = usePrintText();
  const health = printerHealth(printer);
  const [sending, setSending] = useState(false);
  const seen = minutesSince(printer.last_seen_at);
  const printed = minutesSince(printer.last_success_at);
  const station = printer.station === 'all' ? `${t('station_kitchen')} + ${t('station_bar')}` : t(printer.station === 'bar' ? 'station_bar' : 'station_kitchen');

  const test = async () => {
    setSending(true);
    try {
      await requestTestPrint(printer.id);
      toast.success(t('test_sent'));
    } catch {
      toast.error(t('action_failed'));
    } finally {
      setSending(false);
    }
  };

  return (
    <AdminCard data-testid="printer-card" data-health={health} className="flex flex-col p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-sans text-[15px] font-semibold text-foreground">{printer.name}</p>
          <p className="mt-0.5 font-sans text-xs text-muted-foreground">{station}</p>
        </div>
        <span
          className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 font-sans text-xs font-semibold',
            health === 'online' ? TONE.ready.chip : health === 'offline' ? TONE.late.chip : 'bg-muted text-muted-foreground')}
        >
          <span className={cn('h-1.5 w-1.5 rounded-full', health === 'online' ? TONE.ready.dot : health === 'offline' ? TONE.late.dot : 'bg-muted-foreground/50')} aria-hidden />
          {t(HEALTH_LABEL[health])}
        </span>
      </div>

      <dl className="mt-3 grid gap-1.5 font-sans text-[13px] text-muted-foreground">
        {health === 'offline' && seen !== null && <div>{t('last_seen', { when: agoText(t, seen) })}</div>}
        <div>{printer.last_success_at ? t('last_success', { when: agoText(t, printed) }) : t('nothing_printed')}</div>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <span className={cn(printer.failed_today > 0 && cn('font-semibold', TONE.late.text))}>{t('failed_today', { n: printer.failed_today })}</span>
          {printer.waiting > 0 && <span>{t('waiting_n', { n: printer.waiting })}</span>}
        </div>
        {printer.last_error && <div className={cn('text-xs', TONE.late.text)}>{printer.last_error}</div>}
      </dl>

      <div className="mt-4 pt-1">
        <Button type="button" variant="outline" size="sm" className="min-h-[44px] w-full sm:w-auto" disabled={!printer.enabled || sending} onClick={test}>
          {sending ? <Loader2 className="me-2 h-4 w-4 animate-spin" aria-hidden /> : <Printer className="me-2 h-4 w-4" aria-hidden />}
          {t('test_page')}
        </Button>
      </div>
    </AdminCard>
  );
}

/** Presets for the number fields; the saved value is always one of the choices, so an odd one set elsewhere still shows. */
const withCurrent = (presets: readonly number[], current: number): number[] => [...new Set([...presets, current])].sort((a, b) => a - b);

function StationCard({ station, state }: { station: Station; state: PrintState }) {
  const { t } = usePrintText();
  const { save } = usePrintActions();
  const info = state.stations[station];
  const saved = settingsOf(info);
  const [draft, setDraft] = useState<StationSettings>(saved);
  // A change saved on another screen (or by this one) becomes the form's starting point again.
  const savedKey = JSON.stringify(saved);
  useEffect(() => { setDraft(JSON.parse(savedKey) as StationSettings); }, [savedKey]);

  const printers = state.printers.filter((p) => p.enabled && (p.station === 'all' || p.station === station));
  const set = <K extends keyof StationSettings>(key: K, value: StationSettings[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const dirty = settingsChanged(saved, draft);
  const Icon = station === 'bar' ? CupSoda : ChefHat;
  const name = t(station === 'bar' ? 'station_bar' : 'station_kitchen');

  const onSave = async () => {
    try {
      await save.mutateAsync({ station, settings: draft });
      toast.success(t('saved'));
    } catch {
      toast.error(t('action_failed'));
    }
  };

  return (
    <AdminCard data-testid={`station-${station}`}>
      <AdminCardHeader
        icon={Icon}
        title={name}
        description={printers.length ? printers.map((p) => p.name).join(', ') : t('station_no_printer')}
      />
      <AdminCardContent className="space-y-5">
        <div>
          <label htmlFor={`fallback-${station}`} className="font-sans text-sm font-semibold text-foreground">{t('fallback_label')}</label>
          <select
            id={`fallback-${station}`}
            value={draft.fallback_printer_id ?? ''}
            onChange={(e) => set('fallback_printer_id', e.target.value || null)}
            className="mt-1.5 block h-11 w-full max-w-sm rounded-lg border border-input bg-background px-3 font-sans text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">{t('fallback_none')}</option>
            {fallbackChoices(state).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <p className="mt-1.5 font-sans text-xs text-muted-foreground">{t('fallback_hint')}</p>
        </div>

        <div>
          <p className="font-sans text-sm font-semibold text-foreground" id={`batch-${station}`}>{t('batch_label')}</p>
          <Segmented
            className="mt-1.5"
            label={t('batch_label')}
            value={draft.batch_window_seconds}
            options={withCurrent([0, 10, 15, 30, 45, 60], draft.batch_window_seconds).map((n) => ({ value: n, label: n === 0 ? '0' : `${n} s` }))}
            onChange={(v) => set('batch_window_seconds', v)}
          />
          <p className="mt-1.5 font-sans text-xs text-muted-foreground">
            {draft.batch_window_seconds === 0 ? t('batch_off') : t('batch_seconds', { n: draft.batch_window_seconds })}. {t('batch_hint')}
          </p>
        </div>

        <div>
          <p className="font-sans text-sm font-semibold text-foreground">{t('ack_label')}</p>
          <Segmented
            className="mt-1.5"
            label={t('ack_label')}
            value={draft.ack_timeout_seconds}
            options={withCurrent([60, 90, 120, 180, 300], draft.ack_timeout_seconds).map((n) => ({ value: n, label: `${n} s` }))}
            onChange={(v) => set('ack_timeout_seconds', v)}
          />
          <p className="mt-1.5 font-sans text-xs text-muted-foreground">{t('ack_hint')}</p>
        </div>

        <div>
          <p className="font-sans text-sm font-semibold text-foreground">{t('retries_label')}</p>
          <Segmented
            className="mt-1.5"
            label={t('retries_label')}
            value={draft.max_retries}
            options={Array.from({ length: LIMITS.max_retries.max + 1 }, (_, n) => ({ value: n, label: String(n) }))}
            onChange={(v) => set('max_retries', v)}
          />
          <p className="mt-1.5 font-sans text-xs text-muted-foreground">{t('retries_hint')}</p>
        </div>

        <div className="flex items-center gap-3">
          <Button type="button" className="min-h-[44px] px-6" disabled={!dirty || save.isPending} onClick={onSave}>
            {save.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" aria-hidden />}
            {t('save')}
          </Button>
          {!dirty && save.isSuccess && (
            <span className={cn('inline-flex items-center gap-1 font-sans text-sm', TONE.ready.text)}><Check className="h-4 w-4" aria-hidden /> {t('saved')}</span>
          )}
        </div>
      </AdminCardContent>
    </AdminCard>
  );
}

export default function PrintSafetyPage() {
  const { t, dir } = usePrintText();
  const { data: state, isLoading, isError } = usePrintState();

  const failures = sortFailures(state?.failures ?? []);
  const attention = failures.filter(needsPerson).length;

  return (
    <div dir={dir} className="mx-auto w-full max-w-5xl">
      <AdminPageHeader title={t('page_title')} description={t('page_intro')} loading={isLoading} />

      {isLoading && <Skeleton className="h-40 w-full rounded-2xl" />}
      {isError && !state && (
        <p role="alert" className={cn('font-sans text-sm', TONE.late.text)}><AlertTriangle className="me-1 inline h-4 w-4" aria-hidden />{t('action_failed')}</p>
      )}

      {state && (
        <>
          <AdminSection title={t('section_attention')} titleId="print-attention">
            {failures.length === 0 ? (
              <AdminCard className="flex items-center gap-3 p-4 sm:p-5" data-testid="print-all-clear">
                <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-full', TONE.ready.chip)} aria-hidden><Check className="h-4 w-4" /></span>
                <p className="font-sans text-sm text-foreground">{t('nothing_needs_you')}</p>
              </AdminCard>
            ) : (
              <ul className="space-y-2.5" aria-label={t('section_attention')} data-count={attention}>
                {failures.map((f) => <FailureRow key={f.id} failure={f} />)}
              </ul>
            )}
          </AdminSection>

          <AdminSection title={t('section_printers')} titleId="print-printers">
            {state.printers.length === 0 ? (
              <AdminCard className="p-4 sm:p-5">
                <p className="font-sans text-sm text-muted-foreground">
                  {t('no_printers')} <Link to="/admin/printing" className="font-semibold text-primary underline-offset-2 hover:underline">/admin/printing</Link>
                </p>
              </AdminCard>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {state.printers.map((p) => <PrinterCard key={p.id} printer={p} />)}
              </div>
            )}
          </AdminSection>

          <AdminSection title={t('section_stations')} titleId="print-stations">
            <div className="grid gap-4 lg:grid-cols-2">
              {STATIONS.map((s) => <StationCard key={s} station={s} state={state} />)}
            </div>
          </AdminSection>

          <AdminSection title={t('how_title')} titleId="print-how">
            <AdminCard className="p-4 sm:p-5">
              <ol className="list-decimal space-y-1.5 ps-5 font-sans text-[13px] leading-relaxed text-muted-foreground">
                <li>{t('how_1')}</li>
                <li>{t('how_2')}</li>
                <li>{t('how_3')}</li>
              </ol>
            </AdminCard>
          </AdminSection>
        </>
      )}
    </div>
  );
}
