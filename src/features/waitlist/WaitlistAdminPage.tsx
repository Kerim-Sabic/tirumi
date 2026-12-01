/**
 * Admin → Service → Waitlist: switch it on, the settings (largest party, call time, queue length,
 * the default wait per party, open only while the restaurant is open, pause), and the door QR
 * code to print. Every limit is enforced by the server; this page only sets it.
 */
import * as React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { toast } from 'sonner';
import { Check, Copy, Info, Link2, Loader2, Printer, Save, Settings2, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { AdminPageHeader } from '@/components/admin/AdminPage';
import { AdminCard, AdminCardContent, AdminCardHeader } from '@/components/admin/AdminCard';
import { SwitchOnButton } from '@/features/venue-features/SwitchOnButton';
import { newIdempotencyKey } from '@/contracts/idempotency';
import { qrOrigin } from '@/lib/venues';
import { useAdminWaitlist, useSaveWaitlist } from './api';
import { paceExplanation, WAITLIST_PATH, WAITLIST_STAFF_PATH, type WaitlistSettings } from './model';

/** Only the door sign prints: the app's print rules hide everything else (src/index.css), so the sign shows itself and the page behind it stays out of the way. */
const PRINT_CSS = `
@media print {
  .wl-sign, .wl-sign * { visibility: visible !important; }
  .wl-sign { display: flex !important; position: absolute; inset: 0 auto auto 0; width: 100%; min-height: 250mm; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
  .wl-sign svg { width: 110mm !important; height: 110mm !important; max-width: none !important; }
}`;

const errText = (e: unknown) => (e as { message?: string })?.message ?? 'Something went wrong';
const int = (v: string, fallback: number) => (v.trim() === '' ? fallback : Math.round(Number(v)));

export default function WaitlistAdminPage() {
  const q = useAdminWaitlist();
  const save = useSaveWaitlist();
  const [settings, setSettings] = React.useState<WaitlistSettings | null>(null);
  const [copied, setCopied] = React.useState(false);
  const saveKey = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (q.data && !settings) setSettings({ ...q.data.settings });
  }, [q.data, settings]);

  const data = q.data;
  const link = `${qrOrigin(data?.venue_slug ?? '')}${WAITLIST_PATH}`;
  const dirty = !!(data && settings) && JSON.stringify(settings) !== JSON.stringify(data.settings);
  const upd = (patch: Partial<WaitlistSettings>) => setSettings((s) => (s ? { ...s, ...patch } : s));
  const problems = settings ? [
    settings.max_party_size < 1 || settings.max_party_size > 30 ? 'Largest party: 1 to 30.' : null,
    settings.call_timeout_minutes < 1 || settings.call_timeout_minutes > 60 ? 'Call time: 1 to 60 minutes.' : null,
    settings.queue_cap < 1 || settings.queue_cap > 200 ? 'Queue length: 1 to 200.' : null,
    settings.minutes_per_party < 2 || settings.minutes_per_party > 60 ? 'Minutes per party: 2 to 60.' : null,
  ].filter(Boolean) as string[] : [];

  const onSave = async () => {
    if (!settings || problems.length) return;
    saveKey.current ??= newIdempotencyKey();
    try {
      await save.mutateAsync({ settings, key: saveKey.current });
      saveKey.current = null;
      toast.success('Waitlist settings saved');
    } catch (e) { toast.error(`Not saved: ${errText(e)}`); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* no clipboard */ }
  };

  return (
    <div className="max-w-5xl" data-testid="waitlist-admin">
      <div className="print:hidden">
        <AdminPageHeader
          title="Waitlist"
          description="Guests who walk in when the room is full join a queue at the door and follow their place on their own phone. No phone number is asked for, and names are deleted within 24 hours."
          loading={q.isFetching && !q.isLoading}
          actions={(
            <Button onClick={onSave} disabled={!dirty || save.isPending || problems.length > 0} className="h-11 gap-1.5 sm:h-10" data-testid="waitlist-save">
              {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />} Save
            </Button>
          )}
        />

        {q.error && <p className="mb-4 text-sm text-destructive">{errText(q.error)}</p>}
        {q.isLoading && <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" aria-hidden />}

        {data && !data.enabled && (
          <AdminCard className="mb-6 flex flex-col gap-3 border-accent/40 bg-accent/5 px-5 py-4 text-sm font-sans sm:flex-row sm:items-center sm:justify-between sm:gap-4" data-testid="waitlist-admin-off">
            <p className="text-foreground"><strong>The waitlist is off.</strong> Guests who open the link see that you do not have one, and staff see nothing in the waiter app. Check the settings below, then switch it on.</p>
            <SwitchOnButton feature="waitlist" />
          </AdminCard>
        )}

        {data && settings && (
          <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
            <div className="space-y-6">
              <AdminCard>
                <AdminCardHeader icon={Settings2} title="Settings" description="Enforced by the server, not only on screen." />
                <AdminCardContent className="grid gap-4 sm:grid-cols-2">
                  <Field label="Largest party on a phone" hint="Bigger groups ask at the door. Staff can add any size up to 50.">
                    <input type="number" min={1} max={30} inputMode="numeric" value={settings.max_party_size} data-testid="waitlist-max-party"
                      onChange={(e) => upd({ max_party_size: int(e.target.value, 1) })} className={inputClass} />
                  </Field>
                  <Field label="Call time (minutes)" hint="A called party that has not come after this long is flagged for staff. Nobody is removed automatically.">
                    <input type="number" min={1} max={60} inputMode="numeric" value={settings.call_timeout_minutes} data-testid="waitlist-call-timeout"
                      onChange={(e) => upd({ call_timeout_minutes: int(e.target.value, 1) })} className={inputClass} />
                  </Field>
                  <Field label="Queue length" hint="Guests cannot join on their phones once this many parties are in the queue.">
                    <input type="number" min={1} max={200} inputMode="numeric" value={settings.queue_cap} data-testid="waitlist-queue-cap"
                      onChange={(e) => upd({ queue_cap: int(e.target.value, 1) })} className={inputClass} />
                  </Field>
                  <Field label="Minutes per party (default)" hint="Used for the estimate until there are 8 closed table checks in the last 21 days to measure it from.">
                    <input type="number" min={2} max={60} inputMode="numeric" value={settings.minutes_per_party} data-testid="waitlist-minutes-per-party"
                      onChange={(e) => upd({ minutes_per_party: int(e.target.value, 2) })} className={inputClass} />
                  </Field>
                  <label className="flex min-h-[44px] items-center justify-between gap-3 rounded-md border border-border px-3 py-2">
                    <span>
                      <span className="block font-sans text-sm font-medium text-foreground">Only while the restaurant is open</span>
                      <span className="block text-xs font-sans text-muted-foreground">
                        {data.service_open && data.service_close
                          ? `Your service hours are ${data.service_open.slice(0, 5)}–${data.service_close.slice(0, 5)}.`
                          : 'No service hours are set (Admin → Service), so the queue is always open.'}
                      </span>
                    </span>
                    <Switch checked={settings.only_when_open} onCheckedChange={(v) => upd({ only_when_open: v })} aria-label="Only while the restaurant is open" data-testid="waitlist-only-open" />
                  </label>
                  <label className="flex min-h-[44px] items-center justify-between gap-3 rounded-md border border-border px-3 py-2">
                    <span>
                      <span className="block font-sans text-sm font-medium text-foreground">Pause new guests</span>
                      <span className="block text-xs font-sans text-muted-foreground">Guests already in the queue keep their place. Staff can still add parties.</span>
                    </span>
                    <Switch checked={settings.paused} onCheckedChange={(v) => upd({ paused: v })} aria-label="Pause new guests" data-testid="waitlist-paused" />
                  </label>
                </AdminCardContent>
                {problems.length > 0 && <p className="px-5 pb-4 text-xs font-sans text-destructive" role="alert">{problems.join(' ')}</p>}
              </AdminCard>

              <AdminCard>
                <AdminCardHeader icon={Info} title="How the wait is estimated" description="Plain arithmetic, shown to guests as “about N min”, never as a promise." />
                <AdminCardContent>
                  <p className="font-sans text-sm leading-relaxed text-foreground" data-testid="waitlist-pace">{paceExplanation(data.pace)}</p>
                  <p className="mt-2 font-sans text-sm leading-relaxed text-muted-foreground">
                    A party&rsquo;s wait is the parties ahead of it plus itself, times that number, rounded up to 5 minutes. Party size is not used. Staff can type their own figure for a party; it then counts down.
                  </p>
                </AdminCardContent>
              </AdminCard>
            </div>

            <div className="space-y-6">
              <AdminCard>
                <AdminCardHeader icon={Users} title={data.enabled ? 'In the queue now' : 'In the queue'} description="Parties waiting, and parties called." />
                <AdminCardContent>
                  <p className="font-sans text-3xl font-semibold tabular-nums text-foreground" data-testid="waitlist-admin-counts">{data.waiting}<span className="ms-2 font-sans text-sm font-normal text-muted-foreground">waiting · {data.called} called</span></p>
                  <Button asChild variant="outline" className="mt-3 h-11 w-full"><a href={WAITLIST_STAFF_PATH}>Open the host&rsquo;s list</a></Button>
                </AdminCardContent>
              </AdminCard>

              <AdminCard>
                <AdminCardHeader icon={Link2} title="Door QR code" description="Print it for the door. Guests scan it and join with a first name and a party size." />
                <AdminCardContent>
                  <div className="mx-auto w-fit rounded-xl border border-border bg-white p-3">
                    <QRCodeSVG value={link} size={168} level="M" aria-label="Waitlist QR code" data-testid="waitlist-qr" />
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    <code className="min-w-0 flex-1 truncate rounded-md bg-muted px-2 py-2 text-xs" title={link} data-testid="waitlist-link">{link}</code>
                    <Button variant="outline" className="h-11 w-11 shrink-0 p-0" onClick={copy} aria-label="Copy the link">
                      {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
                    </Button>
                  </div>
                  <Button className="mt-3 h-11 w-full gap-1.5" onClick={() => window.print()} data-testid="waitlist-print"><Printer className="h-4 w-4" aria-hidden /> Print the door sign</Button>
                </AdminCardContent>
              </AdminCard>
            </div>
          </div>
        )}
      </div>

      {/* The printed door sign: only this prints. */}
      {data && (
        <div className="wl-sign hidden" data-testid="waitlist-sign">
          <style>{PRINT_CSS}</style>
          <p className="font-sans text-lg uppercase tracking-[0.2em] text-neutral-600">{data.venue_name}</p>
          <h1 className="mt-4 font-serif text-6xl font-semibold text-black">No table free?</h1>
          <p className="mt-4 max-w-xl font-serif text-3xl text-black">Join the waitlist from your phone.</p>
          <div className="mt-10 rounded-3xl border-2 border-black bg-white p-6"><QRCodeSVG value={link} size={360} level="M" aria-label="Waitlist QR code on the door sign" /></div>
          <p className="mt-8 max-w-xl font-sans text-xl text-neutral-800">Scan, add your first name, and watch your place on your phone. No phone number needed.</p>
          <p className="mt-6 font-sans text-base text-neutral-600">Bez stola? Skenirajte kod i stavite se na listu čekanja.</p>
        </div>
      )}
    </div>
  );
}

const inputClass = 'h-11 w-full rounded-md border border-border bg-background px-3 font-sans text-sm';

function Field({ label, hint, children }: { label: string; hint: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block font-sans text-sm font-medium text-foreground">{label}</span>
      <span className="mt-1.5 block">{children}</span>
      <span className="mt-1 block text-xs font-sans text-muted-foreground">{hint}</span>
    </label>
  );
}
