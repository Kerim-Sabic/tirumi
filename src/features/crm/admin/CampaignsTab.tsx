/**
 * Guests → Campaigns (crm-research 6.2 M7-M9): the three automations per channel, the
 * one-off composer with a live count of who it reaches, and each campaign's report against
 * its holdout. Every send passes the server's gate (consent, suppression, quiet hours,
 * one marketing message per 28 days, holdout); phase 1 sends nothing for real.
 */
import { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Loader2, Megaphone, Pencil, Plus, Send, ShieldCheck } from 'lucide-react';
import { formatMoney } from '@/contracts/money';
import type { AdminOutletContext } from '@/components/admin/AdminLayout';
import { AdminCard, AdminCardContent, AdminCardHeader, EmptyState } from '@/components/admin/AdminCard';
import { AdminSection } from '@/components/admin/AdminPage';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { cn } from '@/lib/utils';
import type { GuestLanguage } from '@/contracts/guest';
import {
  queueCampaign, saveCampaign, segmentPreview, setCampaignStatus, useCampaignReport, useCampaigns, useCrmOverview,
  type Campaign, type CampaignStatus, type MarketingChannel, type Segment,
} from '../api';
import {
  AUTOMATIONS, CHANNEL_LABEL, DEFAULT_WORDS, LANGUAGE_LABEL, MARKETING_CHANNELS, SEGMENT_PRESETS, STATUS_LABEL,
  armRate, automationFor, cleanSegment, countsText, dateText, liftText, moneyInput, oneOffs, parseMoney, parseWhole, plural, segmentSummary,
  toWords, wordsPayload, wordsProblem, type PresetId, type Words,
} from './model';
import CampaignWords from './CampaignWords';
import { ErrorCard, FULL_DIALOG, FULL_DIALOG_FOOTER, FULL_DIALOG_HEADER, Field, INPUT, Pill, RowsSkeleton, SELECT, SandboxNote, type PillTone } from './ui';
import { useCurrency, useWrite } from './hooks';

const STATUS_TONE: Record<CampaignStatus, PillTone> = { draft: 'muted', active: 'good', paused: 'warn', queued: 'primary', done: 'muted', cancelled: 'muted' };

function useVenueName(): string {
  return useOutletContext<AdminOutletContext | null>()?.venueName ?? 'the restaurant';
}

/** The marketing channels this restaurant has switched on; both while the overview loads. */
function useChannels(): { on: MarketingChannel[]; known: boolean } {
  const o = useCrmOverview().data;
  if (!o) return { on: [...MARKETING_CHANNELS], known: false };
  return { on: MARKETING_CHANNELS.filter((c) => o.features[c]), known: true };
}

const GateNote = () => (
  <p className="flex items-start gap-2 text-[13px] font-sans leading-relaxed text-muted-foreground">
    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
    <span>
      Every message passes the same check on the server before it goes: the guest ticked offers on that channel and has not withdrawn,
      the number is not on the do-not-contact list, it is not quiet hours, and the guest had no other marketing message in the last 28 days.
      Guests in the holdout never get one.
    </span>
  </p>
);

/* ---- Automations ------------------------------------------------------- */

type AutoType = (typeof AUTOMATIONS)[number]['type'];

const WordsDialog = ({ target, onClose }: { target: { type: AutoType; channel: MarketingChannel; campaign: Campaign | null; switchOn: boolean } | null; onClose: () => void }) => {
  const venue = useVenueName();
  const [words, setWords] = useState<Words>(toWords(null));
  const [tried, setTried] = useState(false);
  const { run, busy } = useWrite();
  useEffect(() => {
    if (!target) return;
    setWords(target.campaign ? toWords(target.campaign.template) : toWords(DEFAULT_WORDS[target.type]));
    setTried(false);
  }, [target]);
  if (!target) return null;
  const meta = AUTOMATIONS.find((a) => a.type === target.type)!;
  const status: CampaignStatus = target.switchOn ? 'active' : target.campaign?.status ?? 'paused';
  const save = async () => {
    setTried(true);
    if (wordsProblem(words)) return;
    const payload = {
      ...(target.campaign ? { id: target.campaign.id } : {}),
      type: target.type,
      name: target.campaign?.name ?? `${meta.title} · ${CHANNEL_LABEL[target.channel]}`,
      segment: target.campaign?.segment ?? {},
      channel: target.channel,
      status,
      template: wordsPayload(words),
    };
    const done = await run({
      intent: `auto:${JSON.stringify(payload)}`,
      work: (key) => saveCampaign(payload, key),
      success: status === 'active' ? `${meta.title} on ${CHANNEL_LABEL[target.channel]} is on.` : 'Words saved.',
      failure: 'Not saved',
    });
    if (done) onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className={FULL_DIALOG}>
        <DialogHeader className={FULL_DIALOG_HEADER}>
          <DialogTitle className="font-serif text-xl">{meta.title} · {CHANNEL_LABEL[target.channel]}</DialogTitle>
          <DialogDescription className="text-xs font-sans text-muted-foreground">{meta.when}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-8 pt-5">
          {target.type === 'review_ask' && <ReviewAskNote className="mb-4" />}
          <CampaignWords idPrefix={`crm-auto-${target.type}-${target.channel}`} words={words} onChange={setWords} venueName={venue} showProblem={tried} />
        </div>
        <DialogFooter className={FULL_DIALOG_FOOTER}>
          <div className="flex flex-row gap-2 sm:justify-end">
            <Button variant="outline" className="min-h-[44px] flex-1 sm:flex-none" disabled={!!busy} onClick={onClose}>Cancel</Button>
            <Button className="min-h-[44px] flex-[2] gap-2 sm:min-w-[160px] sm:flex-none" disabled={!!busy} onClick={() => { void save(); }}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : target.switchOn ? 'Save and switch on' : 'Save words'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const ReviewAskNote = ({ className }: { className?: string }) => (
  <p className={cn('rounded-xl border border-primary/20 bg-primary/[0.05] px-3.5 py-2.5 text-[13px] font-sans leading-relaxed text-foreground', className)}>
    The review ask goes to every guest who agreed to messages on this channel, with the same words for everyone. It is never filtered by the rating a guest gave, and it never offers a reward for a review.
  </p>
);

const AutomationCard = ({ meta, campaigns, channels, onWords }: {
  meta: (typeof AUTOMATIONS)[number];
  campaigns: Campaign[];
  channels: MarketingChannel[];
  onWords: (t: { type: AutoType; channel: MarketingChannel; campaign: Campaign | null; switchOn: boolean }) => void;
}) => {
  const currency = useCurrency();
  const { run, busy } = useWrite();
  const toggle = (c: Campaign, on: boolean) => run({
    intent: `status:${c.id}:${on}`,
    work: (key) => setCampaignStatus(c.id, on ? 'active' : 'paused', key),
    success: on ? `${meta.title} on ${CHANNEL_LABEL[c.channel]} is on.` : `${meta.title} on ${CHANNEL_LABEL[c.channel]} is paused.`,
    failure: on ? 'Not switched on' : 'Not paused',
  });
  return (
    <AdminCard className="flex h-full flex-col">
      <AdminCardHeader title={meta.title} description={meta.when} />
      <AdminCardContent className="space-y-3">
        {meta.type === 'review_ask' && <ReviewAskNote />}
        {channels.length === 0 ? (
          <p className="text-[13px] font-sans text-muted-foreground">No message channel is switched on for this restaurant.</p>
        ) : (
          <ul className="divide-y divide-border/60 rounded-xl border border-border/70">
            {channels.map((ch) => {
              const c = automationFor(campaigns, meta.type, ch);
              const on = c?.status === 'active';
              const id = `crm-auto-${meta.type}-${ch}`;
              const sent = c ? c.counts.sent + c.counts.delivered : 0;
              return (
                <li key={ch} className="flex items-center gap-1 py-1 ps-3 pe-1.5">
                  <div className="min-w-0 flex-1 py-1">
                    <label htmlFor={id} className="block text-sm font-sans font-medium text-foreground">{CHANNEL_LABEL[ch]}</label>
                    <p className="text-xs font-sans text-muted-foreground">
                      {c ? `${on ? 'On' : STATUS_LABEL[c.status]} · ${plural(sent, 'message')}${c.cost_minor ? ` · ${formatMoney(c.cost_minor, currency)}` : ''}` : 'Off · words not written yet'}
                    </p>
                  </div>
                  <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 text-muted-foreground" aria-label={`Edit the words of ${meta.title} on ${CHANNEL_LABEL[ch]}`} onClick={() => onWords({ type: meta.type, channel: ch, campaign: c, switchOn: false })}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <span className="grid h-11 w-12 shrink-0 place-items-center">
                    {c && busy?.startsWith(`status:${c.id}:`) ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Saving" /> : (
                      <Switch
                        id={id}
                        checked={on}
                        aria-label={`${meta.title} on ${CHANNEL_LABEL[ch]}`}
                        onCheckedChange={(v) => {
                          if (!c) onWords({ type: meta.type, channel: ch, campaign: null, switchOn: true });
                          else void toggle(c, v);
                        }}
                      />
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </AdminCardContent>
    </AdminCard>
  );
};

/* ---- One-off composer -------------------------------------------------- */

interface Draft {
  id?: string;
  name: string;
  channel: MarketingChannel;
  preset: PresetId;
  minVisits: string;
  recency: 'any' | 'within' | 'not';
  days: string;
  language: GuestLanguage | '';
  minSpend: string;
  words: Words;
}

const draftFrom = (c: Campaign | null, channel: MarketingChannel): Draft => {
  const s = c?.segment ?? {};
  return {
    id: c?.id,
    name: c?.name ?? '',
    channel: (c?.channel === 'email' || c?.channel === 'whatsapp' ? c.channel : channel),
    preset: s.preset ?? 'all',
    minVisits: s.min_visits ? String(s.min_visits) : '',
    recency: s.visited_within_days ? 'within' : s.not_visited_days ? 'not' : 'any',
    days: String(s.visited_within_days ?? s.not_visited_days ?? 30),
    language: s.language ?? '',
    minSpend: moneyInput(s.min_spend_minor ?? 0),
    words: toWords(c?.template),
  };
};

function draftSegment(d: Draft): Segment | null {
  const minVisits = parseWhole(d.minVisits, 0);
  const days = parseWhole(d.days, 0);
  const minSpend = parseMoney(d.minSpend);
  if (minVisits === null || minSpend === null || (d.recency !== 'any' && (days === null || days < 1))) return null;
  return cleanSegment({
    preset: d.preset,
    min_visits: minVisits || undefined,
    visited_within_days: d.recency === 'within' ? days ?? undefined : undefined,
    not_visited_days: d.recency === 'not' ? days ?? undefined : undefined,
    language: d.language || undefined,
    min_spend_minor: minSpend || undefined,
  });
}

/** Waits for typing to stop before asking the server for a count. */
function useDebounced<T>(value: T, ms = 400): T {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

const PreviewCounts = ({ segment, channel }: { segment: Segment | null; channel: MarketingChannel }) => {
  const key = useDebounced(JSON.stringify([segment, channel]));
  const [seg, ch] = JSON.parse(key) as [Segment | null, MarketingChannel];
  const q = useQuery({ queryKey: ['crm', 'preview', key], queryFn: () => segmentPreview(seg as Segment, ch), enabled: !!seg });
  const cells: [string, number | undefined, string][] = [
    ['In the group', q.data?.total, 'text-foreground'],
    ['Will get it', q.data?.reachable, 'text-primary'],
    ['Held out', q.data?.holdout, 'text-muted-foreground'],
    ['No consent', q.data?.no_consent, 'text-muted-foreground'],
  ];
  return (
    <div aria-live="polite">
      <div className="grid grid-cols-2 gap-2 min-[480px]:grid-cols-4">
        {cells.map(([label, n, tone]) => (
          <div key={label} className="rounded-xl bg-muted/60 px-3 py-2.5">
            <p className="text-[11px] font-sans font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
            <p className={cn('mt-0.5 font-sans text-lg font-semibold tabular-nums', tone)}>
              {!seg ? '—' : q.isLoading ? <span className="mt-1 inline-block h-5 w-10 animate-pulse rounded-md bg-muted" aria-label="Counting" /> : q.error ? '?' : (n ?? 0).toLocaleString('en-GB')}
            </p>
          </div>
        ))}
      </div>
      {q.error && <p className="mt-1.5 text-xs font-sans text-destructive">The count could not be made. You can still save the draft.</p>}
      <p className="mt-1.5 text-xs font-sans text-muted-foreground">
        Counted now. At sending, the server checks each guest again (quiet hours, the 28-day limit), so fewer may get it.
      </p>
    </div>
  );
};

const Composer = ({ open, campaign, onClose }: { open: boolean; campaign: Campaign | null; onClose: () => void }) => {
  const venue = useVenueName();
  const currency = useCurrency();
  const { on: channels } = useChannels();
  const [d, setD] = useState<Draft>(() => draftFrom(campaign, channels[0] ?? 'whatsapp'));
  const [tried, setTried] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const { run, busy } = useWrite();
  useEffect(() => {
    if (open) { setD(draftFrom(campaign, channels[0] ?? 'whatsapp')); setTried(false); setConfirm(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the composer opens
  }, [open, campaign]);
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));
  const segment = useMemo(() => draftSegment(d), [d]);
  const nameProblem = tried && !d.name.trim() ? 'Give it a name only you see, e.g. “December lunch”.' : null;
  const segmentProblem = tried && !segment ? 'Check the numbers: visits and days are whole numbers, the spend an amount.' : null;
  const valid = !!d.name.trim() && !!segment && !wordsProblem(d.words);

  const payload = () => ({
    ...(d.id ? { id: d.id } : {}),
    type: 'one_off' as const,
    name: d.name.trim(),
    segment: segment as Segment,
    channel: d.channel,
    status: 'draft' as const,
    template: wordsPayload(d.words),
  });

  const saveDraft = async (): Promise<string | null> => {
    setTried(true);
    if (!valid) return null;
    const p = payload();
    const r = await run({ intent: `campaign:${JSON.stringify(p)}`, work: (key) => saveCampaign(p, key), success: 'Draft saved.', failure: 'Draft not saved' });
    if (r) set({ id: r.campaign_id });
    return r?.campaign_id ?? null;
  };

  const queue = async () => {
    setConfirm(false);
    const p = payload();
    const saved = await run({ intent: `campaign:${JSON.stringify(p)}`, work: (key) => saveCampaign(p, key), failure: 'Not saved' });
    if (!saved) return;
    set({ id: saved.campaign_id });
    const r = await run({
      intent: `queue:${saved.campaign_id}`,
      work: (key) => queueCampaign(saved.campaign_id, key),
      success: (x) => `Queued for ${plural(x.queued, 'guest')} · ${x.holdout} held out · ${x.blocked} blocked.`,
      failure: 'Not queued',
    });
    if (r) onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className={FULL_DIALOG}>
        <DialogHeader className={FULL_DIALOG_HEADER}>
          <DialogTitle className="font-serif text-xl">{d.id ? 'Edit campaign' : 'New campaign'}</DialogTitle>
          <DialogDescription className="text-xs font-sans text-muted-foreground">One message to a group of guests, once. Saved as a draft until you queue it.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="space-y-8 px-5 pb-10 pt-5">
            <section className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2">
              <Field id="crm-c-name" label="Name" problem={nameProblem} help="Only you see it.">
                <Input id="crm-c-name" value={d.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} className={INPUT} placeholder="e.g. December lunch" />
              </Field>
              <Field id="crm-c-channel" label="Channel">
                <select id="crm-c-channel" className={SELECT} value={d.channel} onChange={(e) => set({ channel: e.target.value as MarketingChannel })}>
                  {MARKETING_CHANNELS.map((c) => <option key={c} value={c} disabled={!channels.includes(c)}>{CHANNEL_LABEL[c]}{channels.includes(c) ? '' : ' (switched off)'}</option>)}
                </select>
              </Field>
            </section>

            <section className="space-y-4" aria-labelledby="crm-c-who">
              <h3 id="crm-c-who" className="font-serif text-base font-semibold text-foreground">Who gets it</h3>
              <div role="radiogroup" aria-label="Group" className="grid grid-cols-2 gap-2 min-[560px]:grid-cols-4">
                {SEGMENT_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={d.preset === p.id}
                    onClick={() => set({ preset: p.id })}
                    className={cn('min-h-[52px] rounded-xl border px-3 py-2 text-start transition-colors',
                      d.preset === p.id ? 'border-primary bg-primary/[0.07]' : 'border-border hover:bg-muted/60')}
                  >
                    <span className="block text-sm font-sans font-medium text-foreground">{p.label}</span>
                    <span className="block text-[11px] font-sans leading-snug text-muted-foreground">{p.hint}</span>
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2">
                <Field id="crm-c-minvisits" label="At least this many visits" optional>
                  <Input id="crm-c-minvisits" inputMode="numeric" value={d.minVisits} onChange={(e) => set({ minVisits: e.target.value.replace(/\D/g, '').slice(0, 4) })} className={INPUT} placeholder="Any" />
                </Field>
                <Field id="crm-c-spend" label={`Spent at least (${currency === 'BAM' ? 'KM' : currency})`} optional>
                  <Input id="crm-c-spend" inputMode="decimal" value={d.minSpend} onChange={(e) => set({ minSpend: e.target.value })} className={INPUT} placeholder="Any" />
                </Field>
                <Field id="crm-c-recency" label="Last visit">
                  <select id="crm-c-recency" className={SELECT} value={d.recency} onChange={(e) => set({ recency: e.target.value as Draft['recency'] })}>
                    <option value="any">Any time</option>
                    <option value="within">Came within the last…</option>
                    <option value="not">Has not come for…</option>
                  </select>
                </Field>
                {d.recency !== 'any' ? (
                  <Field id="crm-c-days" label="Days">
                    <Input id="crm-c-days" inputMode="numeric" value={d.days} onChange={(e) => set({ days: e.target.value.replace(/\D/g, '').slice(0, 4) })} className={INPUT} />
                  </Field>
                ) : <div className="hidden min-[480px]:block" />}
                <Field id="crm-c-lang" label="Language">
                  <select id="crm-c-lang" className={SELECT} value={d.language} onChange={(e) => set({ language: e.target.value as Draft['language'] })}>
                    <option value="">Any language</option>
                    {(Object.keys(LANGUAGE_LABEL) as GuestLanguage[]).map((l) => <option key={l} value={l}>{LANGUAGE_LABEL[l]}</option>)}
                  </select>
                </Field>
              </div>
              {segmentProblem && <p className="text-xs font-sans text-destructive">{segmentProblem}</p>}
              {segment && <p className="rounded-lg bg-muted/60 px-3 py-2 text-[13px] font-sans text-foreground">{segmentSummary(segment, currency)}</p>}
              <PreviewCounts segment={segment} channel={d.channel} />
            </section>

            <section>
              <CampaignWords idPrefix="crm-c-words" words={d.words} onChange={(w) => set({ words: w })} venueName={venue} showProblem={tried} />
            </section>

            <SandboxNote />
          </div>
        </div>
        <DialogFooter className={FULL_DIALOG_FOOTER}>
          <div className="flex flex-row flex-wrap gap-2 sm:justify-end">
            <Button variant="outline" className="min-h-[44px] flex-1 sm:flex-none" disabled={!!busy} onClick={() => { void saveDraft(); }}>
              {busy?.startsWith('campaign:') && !confirm ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save draft'}
            </Button>
            <Button
              className="min-h-[44px] flex-1 gap-1.5 sm:flex-none"
              disabled={!!busy}
              onClick={() => { setTried(true); if (valid) setConfirm(true); }}
            >
              <Send className="h-4 w-4" /> Queue now
            </Button>
          </div>
        </DialogFooter>

        <AlertDialog open={confirm} onOpenChange={setConfirm}>
          <AlertDialogContent className="max-w-md">
            <AlertDialogHeader className="text-start">
              <AlertDialogTitle className="font-serif">Queue “{d.name.trim()}”?</AlertDialogTitle>
              <AlertDialogDescription>
                It goes on {CHANNEL_LABEL[d.channel]} to {segment ? segmentSummary(segment, currency).toLowerCase() : 'the group'} who agreed to offers there. The server leaves out anyone held out, on the do-not-contact list or messaged in the last 28 days, and waits for quiet hours to end. A queued campaign cannot be changed. Sandbox: nothing is sent yet.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="flex-row gap-2 sm:justify-end">
              <AlertDialogCancel className="mt-0 min-h-[44px] flex-1 sm:flex-none">Not yet</AlertDialogCancel>
              <AlertDialogAction className="min-h-[44px] flex-1 sm:flex-none" onClick={() => { void queue(); }}>Queue it</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
};

/* ---- Report ------------------------------------------------------------ */

const ReportDialog = ({ campaign, onClose }: { campaign: Campaign | null; onClose: () => void }) => {
  const currency = useCurrency();
  const q = useCampaignReport(campaign?.id ?? null);
  const r = q.data;
  return (
    <Dialog open={!!campaign} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader className="pe-8 text-start">
          <DialogTitle className="font-serif">{campaign?.name}</DialogTitle>
          <DialogDescription>
            {campaign && <>{CHANNEL_LABEL[campaign.channel]} · {STATUS_LABEL[campaign.status]}{campaign.queued_at ? ` ${dateText(campaign.queued_at)}` : ''} · {segmentSummary(campaign.segment, currency)}</>}
          </DialogDescription>
        </DialogHeader>
        {campaign && <p className="text-[13px] font-sans text-muted-foreground">{countsText(campaign.counts)}</p>}
        {q.isLoading ? (
          <div className="space-y-2"><Skeleton className="h-20 w-full" /><Skeleton className="h-10 w-full" /></div>
        ) : q.error || !r ? (
          <p className="text-[13px] font-sans text-destructive">The report could not be loaded.</p>
        ) : (
          <div className="space-y-4">
            <p className="text-[13px] font-sans text-muted-foreground">Guests who came back within {plural(r.window_days, 'day')}, against the guests held out of it.</p>
            <div className="grid grid-cols-2 gap-2">
              {([['Got the message', r.treated], ['Held out', r.holdout]] as const).map(([label, arm]) => (
                <div key={label} className="rounded-xl bg-muted/60 px-3 py-3">
                  <p className="text-[11px] font-sans font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
                  <p className="mt-1 font-sans text-2xl font-semibold tabular-nums text-foreground">{armRate(arm)}</p>
                  <p className="text-xs font-sans text-muted-foreground tabular-nums">{arm.returned} of {plural(arm.guests, 'guest')} came back</p>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl border border-border/70 px-3 py-2.5">
              <span className="text-sm font-sans font-medium text-foreground">Difference</span>
              <span className="font-sans text-lg font-semibold tabular-nums text-foreground">{liftText(r.lift_pts)}</span>
            </div>
            {r.small_sample && (
              <p className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] px-3 py-2.5 text-[13px] font-sans leading-relaxed text-foreground">
                Too few guests to be sure: one restaurant with a few hundred guests can only tell a large effect from chance. Read the difference as a hint, not a result.
              </p>
            )}
            <p className="text-[13px] font-sans text-muted-foreground">Cost: <span className="font-medium text-foreground tabular-nums">{formatMoney(r.cost_minor, currency)}</span></p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

/* ---- The tab ----------------------------------------------------------- */

const CampaignsTab = () => {
  const q = useCampaigns();
  const currency = useCurrency();
  const { on: channels, known } = useChannels();
  const [words, setWords] = useState<Parameters<typeof WordsDialog>[0]['target']>(null);
  const [composer, setComposer] = useState<{ campaign: Campaign | null } | null>(null);
  const [report, setReport] = useState<Campaign | null>(null);
  const all = q.data ?? [];
  const list = oneOffs(all);
  const byStatus = (Object.keys(STATUS_LABEL) as CampaignStatus[])
    .map((s) => [s, list.filter((c) => c.status === s).length] as const)
    .filter(([, n]) => n > 0);

  return (
    <div className="space-y-8">
      <SandboxNote />

      <AdminSection title="Automatic messages" description="Written once, sent by themselves to each guest at the right moment.">
        {q.isLoading ? (
          <div className="grid gap-4 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-56 rounded-2xl" />)}</div>
        ) : q.error ? (
          <ErrorCard what="The campaigns" error={q.error} onRetry={() => { void q.refetch(); }} />
        ) : (
          <div className="grid gap-4 lg:grid-cols-3">
            {AUTOMATIONS.map((a) => <AutomationCard key={a.type} meta={a} campaigns={all} channels={known ? channels : [...MARKETING_CHANNELS]} onWords={setWords} />)}
          </div>
        )}
        <div className="mt-4"><GateNote /></div>
      </AdminSection>

      <AdminSection
        title="Campaigns"
        description="A message to a group of guests, once."
        action={(
          <Button className="min-h-[44px] gap-1.5 md:min-h-[38px]" onClick={() => setComposer({ campaign: null })} disabled={known && channels.length === 0}>
            <Plus className="h-4 w-4" /> New campaign
          </Button>
        )}
      >
        {q.isLoading ? (
          <RowsSkeleton label="Loading campaigns" rows={3} />
        ) : q.error ? null : list.length === 0 ? (
          <AdminCard>
            <EmptyState
              icon={Megaphone}
              title="No campaign yet"
              hint={known && channels.length === 0 ? 'Switch on WhatsApp or e-mail for this restaurant first.' : 'Pick a group, write a message, see how many guests it reaches, then queue it.'}
            />
          </AdminCard>
        ) : (
          <AdminCard className="overflow-hidden">
            <p className="flex flex-wrap gap-x-3 gap-y-1 border-b border-border/70 px-4 py-2.5 text-[13px] font-sans text-muted-foreground sm:px-5">
              {byStatus.map(([s, n]) => <span key={s}><span className="font-semibold text-foreground tabular-nums">{n}</span> {STATUS_LABEL[s].toLowerCase()}</span>)}
            </p>
            <ul className="divide-y divide-border/60" aria-label="Campaigns">
              {list.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => (c.status === 'draft' ? setComposer({ campaign: c }) : setReport(c))}
                    className="flex w-full min-h-[64px] items-center gap-3 px-4 py-3 text-start transition-colors hover:bg-muted/60 sm:px-5"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="min-w-0 break-words text-sm font-sans font-medium text-foreground">{c.name}</span>
                        <Pill tone={STATUS_TONE[c.status]}>{STATUS_LABEL[c.status]}</Pill>
                        <span className="text-xs font-sans text-muted-foreground">{CHANNEL_LABEL[c.channel]}</span>
                      </span>
                      <span className="mt-0.5 block text-xs font-sans text-muted-foreground">{segmentSummary(c.segment, currency)}</span>
                      <span className="mt-0.5 block text-xs font-sans text-muted-foreground tabular-nums">
                        {c.status === 'draft' ? `Draft from ${dateText(c.created_at)}` : countsText(c.counts)}
                        {c.cost_minor > 0 && ` · ${formatMoney(c.cost_minor, currency)}`}
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </AdminCard>
        )}
      </AdminSection>

      <WordsDialog target={words} onClose={() => setWords(null)} />
      <Composer open={!!composer} campaign={composer?.campaign ?? null} onClose={() => setComposer(null)} />
      <ReportDialog campaign={report} onClose={() => setReport(null)} />
    </div>
  );
};

export default CampaignsTab;
