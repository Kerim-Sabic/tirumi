/**
 * Admin -> Connections (workstream F): the restaurant's till integrations
 * (webhooks and the open POS API), its venue agent, its fiscal adapter, and
 * what needs a person: events a till never accepted (dead letters) and fiscal
 * receipts whose outcome is unknown.
 */
import { useId, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { AlertTriangle, Cable, Check, Copy, Plug, Receipt, RotateCw, Server } from 'lucide-react';
import { toast } from 'sonner';
import type { AdminOutletContext } from '@/components/admin/AdminLayout';
import { AdminPageHeader, AdminSection } from '@/components/admin/AdminPage';
import { AdminCard, AdminCardContent, AdminCardHeader, EmptyState } from '@/components/admin/AdminCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { venueBySlug } from '@/lib/venues';
import { newIdempotencyKey } from '@/contracts/idempotency';
import type { FiscalAdapterId } from '@/contracts/fiscal';
import { type ConnectorSummary, type FiscalAttention, type SavedConnector, useConnectorActions, useConnectorsOverview } from './api';
import {
  ADAPTER_LABEL, BLOCKED_TITLE, blockedDevices, connectorHealth, fiscalExplainer, JURISDICTION_LABEL, KIND_LABEL, relativeTime, webhookUrlProblem,
} from './model';

const HEALTH_DOT: Record<string, string> = {
  ok: 'bg-emerald-500',
  attention: 'bg-amber-500',
  off: 'bg-muted-foreground/40',
};

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const id = useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>
      <div className="flex gap-2">
        <Input id={id} readOnly value={value} className="h-11 font-mono text-xs md:h-10" onFocus={(e) => e.currentTarget.select()} />
        <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0 md:h-10 md:w-10" aria-label="Copy" title="Copy"
          onClick={async () => { await navigator.clipboard?.writeText(value); setCopied(true); }}>
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        </Button>
      </div>
    </div>
  );
}

function SecretsDialog({ saved, onClose }: { saved: SavedConnector | null; onClose: () => void }) {
  return (
    <Dialog open={!!saved} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Copy these now</DialogTitle>
          <DialogDescription>
            tirumi keeps only a fingerprint of the token, so it is shown this once. Give it to the till vendor or put it in the agent's token file.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {saved?.token && <CopyField label="Connection token (Authorization: Bearer …)" value={saved.token} />}
          {saved?.signing_secret && <CopyField label="Webhook signing secret (X-Tirumi-Signature)" value={saved.signing_secret} />}
          {saved?.connector.kind === 'webhook' && !saved.signing_secret && (
            <p className="text-[13px] text-muted-foreground">
              No signing secret was made: this database has no secret store. Webhooks stay unsigned and are not sent until one exists.
            </p>
          )}
        </div>
        <DialogFooter><Button className="min-h-[44px] md:min-h-[40px]" onClick={onClose}>I have copied them</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AddConnection({ onSaved, save }: { onSaved: (s: SavedConnector) => void; save: ReturnType<typeof useConnectorActions>['save'] }) {
  const [kind, setKind] = useState<'webhook' | 'agent' | null>(null);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [key] = useState(() => newIdempotencyKey());
  const problem = kind === 'webhook' ? webhookUrlProblem(url) : null;
  const submit = async () => {
    if (!kind || !name.trim() || problem) return;
    setBusy(true);
    try {
      const saved = await save(kind === 'webhook'
        ? { kind, name: name.trim(), config: { url: url.trim() } }
        : { kind, name: name.trim() }, key);
      onSaved(saved);
      setKind(null); setName(''); setUrl('');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save the connection');
    } finally {
      setBusy(false);
    }
  };
  if (!kind) {
    return (
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="min-h-[44px] md:min-h-[40px]" onClick={() => setKind('webhook')}><Cable className="mr-1.5 h-4 w-4" />Add a till</Button>
        <Button variant="outline" className="min-h-[44px] md:min-h-[40px]" onClick={() => setKind('agent')}><Server className="mr-1.5 h-4 w-4" />Add a venue agent</Button>
      </div>
    );
  }
  return (
    <AdminCard>
      <AdminCardHeader icon={kind === 'webhook' ? Cable : Server} title={kind === 'webhook' ? 'Add a till' : 'Add a venue agent'}
        description={kind === 'webhook'
          ? 'A cloud till receives tirumi\'s events at its address and sends orders back with its token.'
          : 'A small program on the restaurant\'s PC that connects out to tirumi and talks to devices on the local network.'} />
      <AdminCardContent className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="conn-name">Name</Label>
          <Input id="conn-name" className="h-11 md:h-10" value={name} maxLength={80} placeholder={kind === 'webhook' ? 'Bar till' : 'Counter PC'} onChange={(e) => setName(e.target.value)} />
        </div>
        {kind === 'webhook' && (
          <div className="space-y-1.5">
            <Label htmlFor="conn-url">Webhook address</Label>
            <Input id="conn-url" className="h-11 md:h-10" value={url} inputMode="url" placeholder="https://till.example/tirumi/events" onChange={(e) => setUrl(e.target.value)} />
            {url && problem && <p className="text-[13px] text-destructive">{problem}</p>}
          </div>
        )}
        <p className="text-[13px] text-muted-foreground">The connection starts switched off. Switch it on once the other side is set up.</p>
        <div className="flex gap-2">
          <Button className="min-h-[44px] md:min-h-[40px]" onClick={submit} disabled={busy || !name.trim() || !!problem}>Create</Button>
          <Button variant="ghost" className="min-h-[44px] md:min-h-[40px]" onClick={() => setKind(null)}>Cancel</Button>
        </div>
      </AdminCardContent>
    </AdminCard>
  );
}

function ConnectorRow({ c, now, onToggle, onRotate }: { c: ConnectorSummary; now: Date; onToggle: (on: boolean) => void; onRotate: () => void }) {
  const health = connectorHealth(c, now);
  const isFiscal = c.kind === 'fiscal';
  const locked = isFiscal && c.adapter !== 'manual' && c.flag_enabled === false;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5">
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${HEALTH_DOT[health]}`} aria-label={health} />
      <div className="min-w-0 flex-1 basis-56">
        <p className="truncate font-medium text-foreground">{c.name}</p>
        <p className="text-[13px] text-muted-foreground">
          {isFiscal ? ADAPTER_LABEL[c.adapter as FiscalAdapterId] : KIND_LABEL[c.kind]}
          {c.kind === 'webhook' && typeof c.config.url === 'string' && <> · <span className="break-all">{c.config.url}</span></>}
          {c.kind === 'agent' && <> · last seen {relativeTime(c.last_seen_at, now)}</>}
        </p>
        {!isFiscal && (
          <p className="text-[12px] tabular-nums text-muted-foreground">
            {c.deliveries.delivered} delivered · {c.deliveries.pending} waiting
            {c.deliveries.dead > 0 && <span className="text-amber-700 dark:text-amber-400"> · {c.deliveries.dead} not accepted</span>}
          </p>
        )}
        {locked && <p className="text-[12px] text-muted-foreground">Locked until tirumi switches this adapter on for your restaurant.</p>}
      </div>
      {!isFiscal && (
        <Button variant="ghost" size="sm" className="min-h-[44px] md:min-h-[36px]" onClick={onRotate}><RotateCw className="mr-1.5 h-3.5 w-3.5" />New token</Button>
      )}
      <div className="flex items-center gap-2">
        <Label htmlFor={`on-${c.id}`} className="text-[13px] text-muted-foreground">{c.enabled ? 'On' : 'Off'}</Label>
        <Switch id={`on-${c.id}`} checked={c.enabled} disabled={locked && !c.enabled} onCheckedChange={onToggle} />
      </div>
    </li>
  );
}

/** A fiscal device that takes no more requests: why, since when, and the one button that can clear it. */
function BlockedNotice({ c, now, onRead }: { c: ConnectorSummary; now: Date; onRead: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const s = c.fiscal_state;
  if (!s?.blocked) return null;
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3">
      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden />
      <div className="min-w-0 flex-1 basis-56">
        <p className="font-medium text-foreground">{BLOCKED_TITLE[s.category ?? ''] ?? 'The fiscal device is blocked'}</p>
        <p className="text-[13px] text-muted-foreground">
          {s.reason ?? ''}{s.since ? ` · since ${relativeTime(s.since, now)}` : ''} · new receipts are not asked of the device until it passes a status check.
        </p>
      </div>
      <Button size="sm" variant="outline" className="min-h-[44px] md:min-h-[36px]" disabled={busy}
        onClick={async () => {
          setBusy(true);
          try { await onRead(); toast.success('Asked the venue agent to read the device. This takes a few seconds.'); }
          catch (e) { toast.error(e instanceof Error ? e.message : 'Could not ask the device'); }
          finally { setBusy(false); }
        }}>Read the device status</Button>
    </div>
  );
}

function ResolveDialog({ doc, onClose, resolve }: {
  doc: FiscalAttention | null; onClose: () => void;
  resolve: (outcome: 'issued' | 'not_issued', receipt: string | null, reason: string) => Promise<void>;
}) {
  const [outcome, setOutcome] = useState<'issued' | 'not_issued'>('issued');
  const [receipt, setReceipt] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = reason.trim().length > 0 && (outcome === 'not_issued' || receipt.trim().length > 0);
  return (
    <Dialog open={!!doc} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Check the fiscal device</DialogTitle>
          <DialogDescription>
            tirumi never sends a receipt twice. Look in the device's journal for this payment and say what you found.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="What the device shows">
            {(['issued', 'not_issued'] as const).map((o) => (
              <Button key={o} type="button" role="radio" aria-checked={outcome === o} variant={outcome === o ? 'default' : 'outline'} className="min-h-[44px] md:min-h-[40px]" onClick={() => setOutcome(o)}>
                {o === 'issued' ? 'It was issued' : 'It was not issued'}
              </Button>
            ))}
          </div>
          {outcome === 'issued' && (
            <div className="space-y-1.5">
              <Label htmlFor="resolve-number">Receipt number on the device</Label>
              <Input id="resolve-number" className="h-11 md:h-10" value={receipt} onChange={(e) => setReceipt(e.target.value)} />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="resolve-reason">How you checked</Label>
            <Textarea id="resolve-reason" value={reason} maxLength={500} placeholder="Found in the device journal at 21:14" onChange={(e) => setReason(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" className="min-h-[44px] md:min-h-[40px]" onClick={onClose}>Cancel</Button>
          <Button className="min-h-[44px] md:min-h-[40px]" disabled={!ok || busy} onClick={async () => {
            setBusy(true);
            try { await resolve(outcome, outcome === 'issued' ? receipt.trim() : null, reason.trim()); onClose(); }
            catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save'); }
            finally { setBusy(false); }
          }}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function ConnectionsPage() {
  const outlet = useOutletContext<AdminOutletContext | null>();
  const venueId = venueBySlug(outlet?.venueSlug ?? undefined)?.dbId ?? null;
  const { data, isLoading, error } = useConnectorsOverview(venueId);
  const actions = useConnectorActions(venueId);
  const [saved, setSaved] = useState<SavedConnector | null>(null);
  const [resolving, setResolving] = useState<FiscalAttention | null>(null);
  const now = new Date();

  const integrations = (data?.connectors ?? []).filter((c) => c.kind !== 'fiscal');
  const fiscal = (data?.connectors ?? []).filter((c) => c.kind === 'fiscal');
  const nameOf = (id: string) => data?.connectors.find((c) => c.id === id)?.name ?? 'A connection';

  const toggle = async (c: ConnectorSummary, enabled: boolean) => {
    try { await actions.save({ id: c.id, enabled }); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Could not change it'); }
  };

  return (
    <div>
      <AdminPageHeader eyebrow="Setup" title="Connections" loading={isLoading}
        description="Connect a till, a PC at the restaurant and the fiscal device. See what reached them and what needs you." />
      {error && <p className="mb-6 text-sm text-destructive">{error instanceof Error ? error.message : 'Could not load connections'}</p>}

      {data && (data.dead_letters.length > 0 || data.fiscal_attention.length > 0) && (
        <AdminSection title="Needs you" titleId="conn-attention">
          <AdminCard>
            <AdminCardContent className="pt-5 sm:pt-6">
              <ul className="divide-y divide-border/70">
                {data.fiscal_attention.map((f) => (
                  <li key={f.id} className="flex flex-wrap items-center gap-3 py-3">
                    <Receipt className="h-4 w-4 shrink-0 text-amber-600" aria-hidden />
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="font-medium">{f.status === 'unknown' ? 'Fiscal receipt: outcome unknown' : 'Fiscal receipt failed'}</p>
                      <p className="text-[13px] text-muted-foreground">{f.error ?? ''} · {relativeTime(f.requested_at, now)}{f.environment !== 'production' && ` · ${f.environment}`}</p>
                    </div>
                    {f.status === 'unknown' && <Button size="sm" variant="outline" className="min-h-[44px] md:min-h-[36px]" onClick={() => setResolving(f)}>Check the device</Button>}
                  </li>
                ))}
                {data.dead_letters.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center gap-3 py-3">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden />
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="font-medium">{nameOf(d.connector_id)} did not accept {d.event_type}</p>
                      <p className="text-[13px] text-muted-foreground">{d.attempts} tries · {d.last_error ?? 'no answer'}</p>
                    </div>
                    <Button size="sm" variant="outline" className="min-h-[44px] md:min-h-[36px]" onClick={() => actions.retryDelivery(d.id).catch((e) => toast.error(e.message))}>Send again</Button>
                  </li>
                ))}
              </ul>
            </AdminCardContent>
          </AdminCard>
        </AdminSection>
      )}

      <AdminSection title="Tills and venue agents" titleId="conn-integrations"
        description="Events go out signed, every few seconds, and are tried again for about 14 hours before they need you."
        action={data && (
          <div className="flex items-center gap-2">
            <Label htmlFor="pos-api" className="text-[13px] text-muted-foreground">Open POS API</Label>
            <Switch id="pos-api" checked={data.pos_api_enabled}
              onCheckedChange={(on) => actions.setPosApi(on).catch((e) => toast.error(e.message))} />
          </div>
        )}>
        <div className="space-y-4">
          {integrations.length > 0 ? (
            <AdminCard>
              <AdminCardContent className="pt-1 sm:pt-1">
                <ul className="divide-y divide-border/70">
                  {integrations.map((c) => (
                    <ConnectorRow key={c.id} c={c} now={now} onToggle={(on) => toggle(c, on)}
                      onRotate={async () => {
                        try { setSaved(await actions.save({ id: c.id, rotate_token: true })); }
                        catch (e) { toast.error(e instanceof Error ? e.message : 'Could not make a new token'); }
                      }} />
                  ))}
                </ul>
              </AdminCardContent>
            </AdminCard>
          ) : data && (
            <EmptyState icon={Plug} title="No till connected yet"
              hint="Any till vendor can connect with the open POS API described in tirumi's documentation." />
          )}
          {data && <AddConnection save={actions.save} onSaved={setSaved} />}
        </div>
      </AdminSection>

      {data && (
        <AdminSection title="Fiscal receipts" titleId="conn-fiscal" description={JURISDICTION_LABEL[data.jurisdiction]}>
          <AdminCard>
            <AdminCardContent className="space-y-3 pt-5 sm:pt-6">
              <p className="text-sm leading-relaxed text-foreground">{fiscalExplainer(data.jurisdiction)}</p>
              {blockedDevices(data).map((c) => <BlockedNotice key={c.id} c={c} now={now} onRead={() => actions.readDeviceStatus()} />)}
              {fiscal.length > 0 && (
                <ul className="divide-y divide-border/70">
                  {fiscal.map((c) => <ConnectorRow key={c.id} c={c} now={now} onToggle={(on) => toggle(c, on)} onRotate={() => undefined} />)}
                </ul>
              )}
            </AdminCardContent>
          </AdminCard>
        </AdminSection>
      )}

      <SecretsDialog saved={saved && (saved.token || saved.signing_secret || saved.connector.kind === 'webhook') ? saved : null} onClose={() => setSaved(null)} />
      <ResolveDialog doc={resolving} onClose={() => setResolving(null)}
        resolve={(o, r, reason) => actions.resolveFiscal(resolving!.id, o, r, reason)} />
    </div>
  );
}
