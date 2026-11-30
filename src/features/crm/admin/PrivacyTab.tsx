/**
 * Guests → Privacy (crm-research 6.2 M3-M5, M10; 6.5): the CRM's settings, the consent
 * wordings guests are shown (versioned, never edited: a change is a new version), and the
 * data requests with their 30-day deadline. Legal readings are marked as drafts until a
 * lawyer confirms them.
 */
import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, FileText, Inbox, Loader2, Plus } from 'lucide-react';
import { AdminCard, AdminCardContent, AdminCardHeader, EmptyState } from '@/components/admin/AdminCard';
import { AdminSection } from '@/components/admin/AdminPage';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import type { ConsentChannel, ConsentPurpose, GuestLanguage } from '@/contracts/guest';
import {
  closeDataRequest, publishConsentText, saveSettings, useConsentTexts, useCrmSettings, useDataRequests, type CrmSettings,
} from '../api';
import {
  CHANNEL_LABEL, LANGUAGE_LABEL, PURPOSE_LABEL, REQUEST_CHANNEL_LABEL, REQUEST_TYPE_LABEL, checkSettings, dateText, groupTexts,
  requestDueText, requestState, settingsDraft, sortRequests, type SettingsDraft, type TextGroup,
} from './model';
import { DraftBadge, ErrorCard, Field, INPUT, LawyerNote, Pill, RowsSkeleton, SELECT } from './ui';
import { useWrite } from './hooks';

/* ---- Settings ---------------------------------------------------------- */

const SettingsForm = ({ s }: { s: CrmSettings }) => {
  const [d, setD] = useState<SettingsDraft>(settingsDraft(s));
  const [tried, setTried] = useState(false);
  const { run, busy } = useWrite();
  useEffect(() => { setD(settingsDraft(s)); }, [s]);
  const checked = checkSettings(d);
  const of = (f: keyof SettingsDraft) => (tried ? checked.problems.find((p) => p.field === f)?.message ?? null : null);
  const set = (patch: Partial<SettingsDraft>) => setD((x) => ({ ...x, ...patch }));
  const save = async () => {
    setTried(true);
    if (!checked.value) return;
    const v = checked.value;
    await run({ intent: `settings:${JSON.stringify(v)}`, work: (key) => saveSettings(v, key), success: 'Settings saved.', failure: 'Not saved' });
  };
  return (
    <AdminCard>
      <AdminCardHeader title="Settings" description="Admins only. They apply to every message and campaign of this restaurant." />
      <AdminCardContent className="space-y-6">
        <div className="grid grid-cols-1 gap-5 min-[480px]:grid-cols-2 xl:grid-cols-3">
          <Field id="crm-s-wa" label="WhatsApp Business number" optional problem={of('whatsapp_number')} help="Guests confirm their number by sending a code to it.">
            <Input id="crm-s-wa" type="tel" inputMode="tel" value={d.whatsapp_number} onChange={(e) => set({ whatsapp_number: e.target.value })} className={INPUT} placeholder="+387 61 234 567" />
          </Field>
          <Field id="crm-s-cc" label="Country code for guests' numbers" problem={of('phone_country_code')} help="Filled in when a guest types a local number.">
            <Input id="crm-s-cc" inputMode="numeric" value={d.phone_country_code} onChange={(e) => set({ phone_country_code: e.target.value })} className={INPUT} placeholder="387" />
          </Field>
          <fieldset className="min-w-0">
            <legend className="text-[13px] font-sans font-medium text-foreground">Quiet hours</legend>
            <div className="mt-1.5 flex items-center gap-2">
              <Input id="crm-s-qf" type="time" aria-label="Quiet from" value={d.quiet_from} onChange={(e) => set({ quiet_from: e.target.value })} className={cn(INPUT, 'min-w-0 flex-1')} />
              <span className="text-sm text-muted-foreground" aria-hidden>to</span>
              <Input id="crm-s-qt" type="time" aria-label="Quiet until" value={d.quiet_to} onChange={(e) => set({ quiet_to: e.target.value })} className={cn(INPUT, 'min-w-0 flex-1')} />
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground font-sans">No marketing message goes out in these hours; it waits until they end.</p>
            {of('quiet_from') && <p className="mt-1 text-xs font-sans text-destructive">{of('quiet_from')}</p>}
          </fieldset>
          <Field id="crm-s-holdout" label="Holdout (%)" problem={of('holdout_pct')} help="Guests drawn at joining who never get campaigns, so you can see what campaigns change. Applies to guests who join from now.">
            <Input id="crm-s-holdout" inputMode="numeric" value={d.holdout_pct} onChange={(e) => set({ holdout_pct: e.target.value })} className={INPUT} />
          </Field>
          <Field id="crm-s-cap" label="Days between marketing messages" problem={of('marketing_cap_days')} help="At most one per guest in this many days. 28 is the least.">
            <Input id="crm-s-cap" inputMode="numeric" value={d.marketing_cap_days} onChange={(e) => set({ marketing_cap_days: e.target.value })} className={INPUT} />
          </Field>
          <Field id="crm-s-winback" label="Win-back after at least (days)" problem={of('winback_min_days')} help="A guest is not “lapsed” sooner than this, however often they came.">
            <Input id="crm-s-winback" inputMode="numeric" value={d.winback_min_days} onChange={(e) => set({ winback_min_days: e.target.value })} className={INPUT} />
          </Field>
          <Field id="crm-s-contact" label="Privacy contact" optional help="An e-mail or phone on the guest's privacy page, for questions about their data.">
            <Input id="crm-s-contact" value={d.privacy_contact} onChange={(e) => set({ privacy_contact: e.target.value })} className={INPUT} placeholder="privacy@example.ba" />
          </Field>
          <Field id="crm-s-url" label="Guest app address" optional problem={of('public_url')} help="Where guests open your menu, e.g. https://menu.example.ba. Every message links from here to the guest's own page and to unsubscribe, so e-mail offers are held until it is set.">
            <Input id="crm-s-url" type="url" inputMode="url" value={d.public_url} onChange={(e) => set({ public_url: e.target.value })} className={INPUT} placeholder="https://" />
          </Field>
          <Field id="crm-s-low" label="Alert me at a rating of" problem={of('low_rating_alert_at')} help="A visit rated this or lower shows in Overview. It never changes what the guest sees.">
            <select id="crm-s-low" className={SELECT} value={d.low_rating_alert_at} onChange={(e) => set({ low_rating_alert_at: e.target.value })}>
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} {n === 1 ? 'star' : 'stars'} or lower</option>)}
            </select>
          </Field>
        </div>
        {tried && checked.problems.length > 0 && (
          <p role="alert" className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-[13px] font-sans text-destructive">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{checked.problems[0].message}
          </p>
        )}
        <div className="flex justify-end">
          <Button className="min-h-[44px] w-full gap-2 sm:w-auto sm:min-w-[140px]" disabled={!!busy} onClick={() => { void save(); }}>
            {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving…</> : 'Save settings'}
          </Button>
        </div>
      </AdminCardContent>
    </AdminCard>
  );
};

/* ---- Consent texts ----------------------------------------------------- */

interface PublishTarget { channel: ConsentChannel; purpose: ConsentPurpose; language: GuestLanguage; body: string; fixed: boolean }

const PublishDialog = ({ target, onClose }: { target: PublishTarget | null; onClose: () => void }) => {
  const [t, setT] = useState<PublishTarget | null>(target);
  const { run, busy } = useWrite();
  useEffect(() => { setT(target); }, [target]);
  if (!target || !t) return null;
  const publish = async () => {
    if (!t.body.trim()) return;
    const a = { channel: t.channel, purpose: t.purpose, language: t.language, body: t.body.trim() };
    const r = await run({
      intent: `publish:${JSON.stringify(a)}`,
      work: (key) => publishConsentText(a, key),
      success: (x) => `Version ${x.version} published. Guests see it from now.`,
      failure: 'Not published',
    });
    if (r) onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader className="pe-8 text-start">
          <DialogTitle className="font-serif">Publish a new version</DialogTitle>
          <DialogDescription>
            Wordings are never edited: this adds a version. Guests who already agreed keep the version they saw, which is their proof.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-3">
            <Field id="crm-p-ch" label="Channel">
              <select id="crm-p-ch" className={SELECT} value={t.channel} disabled={t.fixed} onChange={(e) => setT({ ...t, channel: e.target.value as ConsentChannel })}>
                {(['whatsapp', 'email', 'viber', 'sms'] as ConsentChannel[]).map((c) => <option key={c} value={c}>{CHANNEL_LABEL[c]}</option>)}
              </select>
            </Field>
            <Field id="crm-p-pu" label="For">
              <select id="crm-p-pu" className={SELECT} value={t.purpose} disabled={t.fixed} onChange={(e) => setT({ ...t, purpose: e.target.value as ConsentPurpose })}>
                {(Object.keys(PURPOSE_LABEL) as ConsentPurpose[]).map((p) => <option key={p} value={p}>{PURPOSE_LABEL[p]}</option>)}
              </select>
            </Field>
            <Field id="crm-p-la" label="Language">
              <select id="crm-p-la" className={SELECT} value={t.language} disabled={t.fixed} onChange={(e) => setT({ ...t, language: e.target.value as GuestLanguage })}>
                {(Object.keys(LANGUAGE_LABEL) as GuestLanguage[]).map((l) => <option key={l} value={l}>{LANGUAGE_LABEL[l]}</option>)}
              </select>
            </Field>
          </div>
          <Field id="crm-p-body" label="Wording" help="Name the restaurant as the one responsible, what the number is used for, and that the guest can withdraw at any time.">
            <Textarea id="crm-p-body" rows={6} value={t.body} dir={t.language === 'ar' ? 'rtl' : undefined} onChange={(e) => setT({ ...t, body: e.target.value })} className="text-base md:text-sm" />
          </Field>
          <LawyerNote>A new wording is marked as pending a lawyer's review until it is confirmed.</LawyerNote>
        </div>
        <DialogFooter className="flex-row gap-2 sm:justify-end">
          <Button variant="outline" className="min-h-[44px] flex-1 sm:flex-none" disabled={!!busy} onClick={onClose}>Cancel</Button>
          <Button className="min-h-[44px] flex-[2] sm:flex-none" disabled={!!busy || !t.body.trim()} onClick={() => { void publish(); }}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Publish'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const TextCard = ({ g, onPublish }: { g: TextGroup; onPublish: () => void }) => {
  const cur = g.current;
  return (
    <AdminCard className="flex h-full flex-col p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-sans font-semibold text-foreground">{CHANNEL_LABEL[g.channel]} · {PURPOSE_LABEL[g.purpose]}</p>
          <p className="text-xs font-sans text-muted-foreground">{LANGUAGE_LABEL[g.language]}{cur ? ` · version ${cur.version} since ${dateText(cur.published_at)}` : ''}{cur && !cur.venue_id ? ' · the app’s default' : ''}</p>
        </div>
        {cur?.legal_review_pending && <DraftBadge />}
      </div>
      {cur ? (
        <p className="mt-3 whitespace-pre-wrap break-words rounded-xl border border-primary/25 bg-primary/[0.04] p-3 text-[13px] font-sans leading-relaxed text-foreground" dir={g.language === 'ar' ? 'rtl' : undefined}>
          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-primary" dir="ltr">Guests see now</span>
          {cur.body}
        </p>
      ) : (
        <p className="mt-3 text-[13px] font-sans text-muted-foreground">No version is current: guests are not asked on this channel in this language.</p>
      )}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
        {g.history.length > 0 ? (
          <Collapsible className="w-full">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CollapsibleTrigger asChild>
                <Button variant="ghost" className="group min-h-[44px] gap-1.5 px-2 text-muted-foreground md:min-h-[36px]">
                  <ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" aria-hidden /> {g.history.length} earlier {g.history.length === 1 ? 'version' : 'versions'}
                </Button>
              </CollapsibleTrigger>
              <Button variant="outline" className="min-h-[44px] md:min-h-[36px]" onClick={onPublish}>New version</Button>
            </div>
            <CollapsibleContent>
              <ul className="mt-2 space-y-2">
                {g.history.map((h) => (
                  <li key={h.id} className="rounded-lg bg-muted/60 p-2.5 text-xs font-sans text-muted-foreground">
                    <p className="flex flex-wrap items-center gap-2 font-medium text-foreground">Version {h.version} · {dateText(h.published_at)}{h.legal_review_pending && <DraftBadge />}</p>
                    <p className="mt-1 whitespace-pre-wrap break-words" dir={g.language === 'ar' ? 'rtl' : undefined}>{h.body}</p>
                  </li>
                ))}
              </ul>
            </CollapsibleContent>
          </Collapsible>
        ) : (
          <>
            <span className="text-xs font-sans text-muted-foreground">No earlier version</span>
            <Button variant="outline" className="min-h-[44px] md:min-h-[36px]" onClick={onPublish}>New version</Button>
          </>
        )}
      </div>
    </AdminCard>
  );
};

const ConsentTexts = () => {
  const q = useConsentTexts();
  const [publish, setPublish] = useState<PublishTarget | null>(null);
  const groups = groupTexts(q.data ?? []);
  return (
    <AdminSection
      title="Consent wordings"
      description="The exact words beside each box a guest ticks. Every tick is stored with the version shown."
      action={<Button variant="outline" className="min-h-[44px] gap-1.5 md:min-h-[38px]" onClick={() => setPublish({ channel: 'whatsapp', purpose: 'marketing', language: 'bs', body: '', fixed: false })}><Plus className="h-4 w-4" /> New wording</Button>}
    >
      {q.isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">{[0, 1].map((i) => <Skeleton key={i} className="h-48 rounded-2xl" />)}</div>
      ) : q.error ? (
        <ErrorCard what="The wordings" error={q.error} onRetry={() => { void q.refetch(); }} />
      ) : groups.length === 0 ? (
        <AdminCard><EmptyState icon={FileText} title="No wording yet" hint="Without a wording guests cannot be asked for consent on that channel." /></AdminCard>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {groups.map((g) => (
            <TextCard key={g.key} g={g} onPublish={() => setPublish({ channel: g.channel, purpose: g.purpose, language: g.language, body: g.current?.body ?? '', fixed: true })} />
          ))}
        </div>
      )}
      <PublishDialog target={publish} onClose={() => setPublish(null)} />
    </AdminSection>
  );
};

/* ---- Data requests ----------------------------------------------------- */

const DataRequests = () => {
  const q = useDataRequests();
  const { run, busy } = useWrite();
  const rows = sortRequests(q.data ?? []);
  const open = rows.filter((r) => !r.done_at).length;
  return (
    <AdminSection title="Data requests" description="A guest asking to see, correct or delete their data, or objecting to marketing. The answer is due within 30 days.">
      {q.isLoading ? (
        <RowsSkeleton label="Loading data requests" rows={2} />
      ) : q.error ? (
        <ErrorCard what="The data requests" error={q.error} onRetry={() => { void q.refetch(); }} />
      ) : rows.length === 0 ? (
        <AdminCard><EmptyState icon={Inbox} title="No requests" hint="Requests from the guest's own page arrive here; log one from a guest's sheet when they ask in person." /></AdminCard>
      ) : (
        <AdminCard className="overflow-hidden">
          <p className="border-b border-border/70 px-4 py-2.5 text-[13px] font-sans text-muted-foreground sm:px-5">
            <span className="font-semibold text-foreground tabular-nums">{open}</span> open · {rows.length - open} answered
          </p>
          <ul className="divide-y divide-border/60" aria-label="Data requests">
            {rows.map((r) => {
              const state = requestState(r);
              return (
                <li key={r.id} className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-5', state === 'overdue' && 'bg-destructive/[0.04]')}>
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-sans font-medium text-foreground">
                      {REQUEST_TYPE_LABEL[r.type]}
                      {state === 'overdue' && <Pill tone="bad">Overdue</Pill>}
                      {state === 'due_soon' && <Pill tone="warn">Due soon</Pill>}
                      {state === 'done' && <Pill tone="good">Answered</Pill>}
                    </p>
                    <p className="mt-0.5 text-xs font-sans text-muted-foreground">
                      {r.guest_label ?? 'Erased guest'} · {REQUEST_CHANNEL_LABEL[r.channel]} · received {dateText(r.received_at)}
                    </p>
                    <p className={cn('mt-0.5 text-xs font-sans tabular-nums', state === 'overdue' ? 'font-semibold text-destructive' : 'text-muted-foreground')}>
                      {requestDueText(r)}{!r.done_at && ` (${dateText(r.due_at)})`}
                    </p>
                    {r.note && <p className="mt-0.5 break-words text-xs font-sans text-muted-foreground">“{r.note}”</p>}
                  </div>
                  {!r.done_at && (
                    <Button
                      variant="outline"
                      className="min-h-[44px] gap-1.5 md:min-h-[36px]"
                      disabled={busy === `close:${r.id}`}
                      onClick={() => { void run({ intent: `close:${r.id}`, work: (key) => closeDataRequest(r.id, key), success: 'Marked answered.', failure: 'Not closed' }); }}
                    >
                      {busy === `close:${r.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Mark answered
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </AdminCard>
      )}
    </AdminSection>
  );
};

const PrivacyTab = () => {
  const s = useCrmSettings();
  return (
    <div className="space-y-10">
      {s.isLoading ? (
        <Skeleton className="h-[420px] rounded-2xl" />
      ) : s.error || !s.data ? (
        <ErrorCard what="The settings" error={s.error} onRetry={() => { void s.refetch(); }} />
      ) : (
        <SettingsForm s={s.data} />
      )}
      <ConsentTexts />
      <DataRequests />
      <LawyerNote>
        The restaurant is the controller of its guests' data and the app's maker the processor; consent proof is kept for the processing plus a limitation window,
        suppression entries survive deletion in hashed form, and marketing needs consent from guests aged 16 or more. These are our readings of
        BiH ZZLP 12/25 (Art 4, 9, 23, 30, 113) and the consumer laws; a lawyer must confirm them, with the processor agreement each restaurant signs.
      </LawyerNote>
    </div>
  );
};

export default PrivacyTab;
