/**
 * /guest/me: the guest's own page. Everything the restaurant keeps about them,
 * and the controls the law gives them: see, correct, download, delete, and
 * turn any message off (as easy as it was to turn on). Opened from the stamp
 * card (this phone's token) or from a message's link (?t=<token>&u=<channel>,
 * which offers one tap to stop offers on that channel).
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Download, Loader2, ShieldCheck, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { formatMoney } from '@/contracts/money';
import type { ConsentChannel } from '@/contracts/guest';
import { useVenue } from '@/hooks/useVenue';
import { useLanguageStore, type Locale } from '@/lib/i18n';
import { menuHome } from '@/lib/venues';
import {
  guestDelete, guestExport, guestGrant, guestPage, guestUpdate, verifyEmail, withdrawConsent,
  type GuestPage as GuestPageData, type MarketingChannel,
} from '../api';
import { allGuestTokens, forgetGuestToken, fromBirthdayMd, guestToken, rewardWords, shortDate, stampSlots, stampsLeft, toBirthdayMd } from '../guest-model';
import { useCrmText } from '../strings';

const panel = 'rounded-3xl border border-border/70 bg-card p-4 shadow-[0_1px_2px_rgba(20,30,25,0.04)]';
/** A channel's name inside a sentence, in the guest's language (Viber and SMS read the same in all three). */
const channelName = (ct: ReturnType<typeof useCrmText>, channel: ConsentChannel): string =>
  channel === 'whatsapp' ? ct('channel_whatsapp') : channel === 'email' ? ct('channel_email_in') : channel === 'viber' ? 'Viber' : 'SMS';
const LANGS: { id: Locale; label: string }[] = [{ id: 'bs', label: 'Bosanski' }, { id: 'en', label: 'English' }, { id: 'ar', label: 'العربية' }];

function Details({ page, token, onSaved }: { page: GuestPageData; token: string; onSaved: (p: GuestPageData) => void }) {
  const ct = useCrmText();
  // The page answers in the language the phone shows now, not the one saved on the card.
  const locale = useLanguageStore((s) => s.locale);
  const g = page.guest!;
  const [first, setFirst] = useState(g.first_name ?? '');
  const [lang, setLang] = useState<Locale>(g.language);
  const [birthday, setBirthday] = useState(fromBirthdayMd(g.birthday_md));
  const [email, setEmail] = useState(g.email ?? '');
  const [emailCode, setEmailCode] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const patch: Record<string, unknown> = { first_name: first, language: lang, birthday_md: birthday ? toBirthdayMd(birthday) : null };
      if ((g.email ?? '') !== email.trim()) patch.email = email.trim();
      onSaved(await guestUpdate(token, patch, locale));
      toast.success(ct('saved'));
    } catch (err) {
      toast.error((err as Error).message || ct('error_generic'));
    } finally {
      setBusy(false);
    }
  };
  const confirmEmail = async () => {
    const r = await verifyEmail(token, emailCode).catch(() => null);
    if (r?.status === 'verified' || r?.status === 'already') {
      toast.success(ct('email_confirmed'));
      onSaved(await guestPage(token, locale));
    } else toast.error(ct('error_generic'));
  };
  const field = 'mt-1 h-11 rounded-xl';
  return (
    <form onSubmit={save} className={`${panel} space-y-3`} aria-labelledby="crm-details">
      <h2 id="crm-details" className="font-serif text-lg font-semibold">{ct('section_details')}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium">{ct('first_name')}
          <Input value={first} onChange={(e) => setFirst(e.target.value)} maxLength={40} autoComplete="given-name" className={field} />
        </label>
        <label className="block text-sm font-medium">{ct('language')}
          <select value={lang} onChange={(e) => setLang(e.target.value as Locale)}
            className={`${field} w-full border border-input bg-background px-3 text-sm`}>
            {LANGS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
        </label>
        <fieldset className="block text-sm font-medium">
          <legend>{ct('birthday')}</legend>
          {/* Day and month only: the year is never asked for or kept. */}
          <div className="mt-1 flex gap-2">
            <select aria-label={ct('birthday_day')} value={birthday.slice(8, 10)} onChange={(e) => setBirthday(e.target.value ? `2000-${birthday.slice(5, 7) || '01'}-${e.target.value}` : '')}
              className="h-11 w-24 rounded-xl border border-input bg-background px-3 text-sm">
              <option value="">—</option>
              {Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0')).map((d) => <option key={d} value={d}>{Number(d)}</option>)}
            </select>
            <select aria-label={ct('birthday_month')} value={birthday.slice(5, 7)} onChange={(e) => setBirthday(e.target.value ? `2000-${e.target.value}-${birthday.slice(8, 10) || '01'}` : '')}
              className="h-11 min-w-0 flex-1 rounded-xl border border-input bg-background px-3 text-sm">
              <option value="">—</option>
              {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map((m) => (
                <option key={m} value={m}>{new Date(2000, Number(m) - 1, 1).toLocaleDateString(lang === 'bs' ? 'bs-BA' : lang, { month: 'long' })}</option>
              ))}
            </select>
          </div>
        </fieldset>
        <div className="block text-sm font-medium">{ct('phone')}
          <p dir="ltr" className="mt-1 flex h-11 items-center rounded-xl bg-muted/60 px-3 font-mono text-sm">{g.phone ?? '—'}</p>
        </div>
        <label className="block text-sm font-medium sm:col-span-2">{ct('email')}
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} dir="ltr" autoComplete="email" className={field} />
        </label>
      </div>
      {g.email && !g.email_verified && (
        <div className="flex gap-2">
          <Input value={emailCode} onChange={(e) => setEmailCode(e.target.value.toUpperCase())} placeholder={ct('code_placeholder')}
            aria-label={ct('email_code_label')} dir="ltr" maxLength={6} className="h-11 min-w-0 flex-1 rounded-xl font-mono uppercase placeholder:font-sans placeholder:normal-case" />
          <Button type="button" variant="outline" onClick={confirmEmail} disabled={emailCode.length !== 6} className="h-11 shrink-0 rounded-xl">{ct('email_code_confirm')}</Button>
        </div>
      )}
      <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl font-semibold sm:w-auto sm:px-8">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : ct('save')}
      </Button>
    </form>
  );
}

function Choices({ page, token, onChanged, unsubscribe }: { page: GuestPageData; token: string; onChanged: () => void; unsubscribe: ConsentChannel | null }) {
  const ct = useCrmText();
  const [busy, setBusy] = useState<string | null>(null);
  const channels = (page.channels ?? []) as MarketingChannel[];
  const set = async (channel: MarketingChannel, on: boolean) => {
    setBusy(channel);
    try {
      if (on) {
        const text = page.texts?.marketing[channel];
        if (!text) return;
        await guestGrant({ guestToken: token, channel, textId: text.id, ageConfirmed: true });
      } else {
        await withdrawConsent(token, channel, 'marketing', unsubscribe === channel ? 'unsubscribe_link' : 'guest_page');
      }
      toast.success(on ? ct('turned_on') : ct('turned_off'));
      onChanged();
    } catch (err) {
      toast.error((err as Error).message || ct('error_generic'));
    } finally {
      setBusy(null);
    }
  };
  const stopService = async () => {
    setBusy('service');
    try {
      await withdrawConsent(token, 'whatsapp', 'loyalty_service');
      toast.success(ct('turned_off'));
      onChanged();
    } finally {
      setBusy(null);
    }
  };
  const serviceOn = !!page.consents?.whatsapp?.loyalty_service;
  return (
    <section className={`${panel} space-y-1`} aria-labelledby="crm-choices">
      <h2 id="crm-choices" className="mb-2 font-serif text-lg font-semibold">{ct('section_choices')}</h2>
      {channels.map((channel) => {
        const on = !!page.consents?.[channel]?.marketing;
        const text = page.texts?.marketing[channel];
        return (
          <div key={channel} className="py-2">
            <label className="flex min-h-[44px] items-center justify-between gap-3">
              <span className="text-sm font-medium">{ct('offers_on', { channel: channelName(ct, channel) })}</span>
              {busy === channel ? <Loader2 className="h-4 w-4 animate-spin" /> : (
                <Switch checked={on} onCheckedChange={(v) => void set(channel, v)} aria-label={ct('offers_on', { channel: channelName(ct, channel) })}
                  disabled={!on && (!text || (channel === 'email' && !page.guest?.email))} data-consent-switch={channel} />
              )}
            </label>
            {!on && text && <p className="text-xs leading-relaxed text-muted-foreground">{text.body}</p>}
            {!on && text?.legal_review_pending && <p className="mt-0.5 text-[11px] text-muted-foreground">{ct('draft_note')}</p>}
          </div>
        );
      })}
      <div className="py-2">
        <label className="flex min-h-[44px] items-center justify-between gap-3">
          <span className="text-sm font-medium">{ct('stamps_on')}</span>
          {busy === 'service' ? <Loader2 className="h-4 w-4 animate-spin" /> : (
            <Switch checked={serviceOn} disabled={!serviceOn} onCheckedChange={(v) => { if (!v) void stopService(); }} aria-label={ct('stamps_on')} />
          )}
        </label>
      </div>
    </section>
  );
}

export default function GuestPage() {
  const ct = useCrmText();
  const locale = useLanguageStore((s) => s.locale);
  const venue = useVenue();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const linkToken = params.get('t');
  const unsubscribe = (['whatsapp', 'email', 'viber', 'sms'] as const).find((c) => c === params.get('u')) ?? null;
  const token = useMemo(() => {
    if (linkToken && /^[0-9a-f]{32,128}$/.test(linkToken)) return linkToken;
    return guestToken(venue.dbId) ?? Object.values(allGuestTokens())[0] ?? null;
  }, [linkToken, venue.dbId]);
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState(false);
  // Worded in the phone's language now (consent wording, the reward's name); a language switch asks again.
  const pageKey = ['crm', 'guest-page', token, locale];
  const query = useQuery({ queryKey: pageKey, queryFn: () => guestPage(token as string, locale), enabled: !!token && !deleted, retry: false });
  const page = query.data;
  const reload = () => void qc.invalidateQueries({ queryKey: ['crm', 'guest-page', token] });

  useEffect(() => { document.title = `${ct('page_title')} · ${page?.venue_name ?? venue.name}`; }, [ct, page?.venue_name, venue.name]);

  const download = async () => {
    try {
      const data = await guestExport(token as string);
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: 'guest-card.json' });
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error((err as Error).message || ct('error_generic'));
    }
  };
  const erase = async () => {
    setDeleting(true);
    try {
      await guestDelete(token as string);
      forgetGuestToken(venue.dbId);
      setDeleted(true);
      toast.success(ct('deleted'));
    } catch (err) {
      toast.error((err as Error).message || ct('error_generic'));
    } finally {
      setDeleting(false);
    }
  };

  const loyalty = page?.loyalty;
  // A page with nothing on it still says where to go next.
  const backToMenu = (
    <Link to={menuHome(null, venue.slug)} className="flex h-12 w-full items-center justify-center rounded-2xl border border-border/70 bg-card text-sm font-semibold text-foreground hover:bg-muted">
      {ct('back_to_menu')}
    </Link>
  );
  return (
    <div className="min-h-screen bg-background pb-16">
      <div className="sticky top-0 z-30 glass">
        <div className="mx-auto flex h-14 max-w-2xl items-center gap-1 ps-2 pe-4">
          <Link to={menuHome(null, venue.slug)} aria-label={ct('back_to_menu')} className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-muted">
            <ArrowLeft className="h-5 w-5 rtl:rotate-180" aria-hidden />
          </Link>
          <h1 className="flex-1 ps-1 font-serif text-[22px] font-semibold tracking-tight">{ct('page_title')}</h1>
        </div>
      </div>
      <main className="mx-auto max-w-2xl space-y-3 px-4 pt-3">
        {deleted || !token ? (
          <>
            <p className={`${panel} text-sm text-muted-foreground`}>{deleted ? ct('deleted') : ct('page_no_card')}</p>
            {backToMenu}
          </>
        ) : query.isLoading ? (
          <div className="space-y-3"><Skeleton className="h-28 rounded-3xl" /><Skeleton className="h-48 rounded-3xl" /></div>
        ) : query.error ? (
          <>
            <p className={`${panel} text-sm text-muted-foreground`}>{ct('page_no_card')}</p>
            {backToMenu}
          </>
        ) : page && !page.verified ? (
          <p className={`${panel} text-sm text-muted-foreground`}>{ct('page_unverified')}</p>
        ) : page ? (
          <>
            <p className="px-1 text-sm text-muted-foreground">{ct('page_intro', { venue: page.venue_name })}</p>
            {unsubscribe && !page.consents?.[unsubscribe]?.marketing && (
              <p className="rounded-2xl bg-primary/10 px-4 py-3 text-sm font-medium text-foreground" role="status">
                {ct('unsubscribed_banner', { channel: channelName(ct, unsubscribe) })}
              </p>
            )}
            {loyalty && (
              <section className={panel} aria-label={ct('card_title')}>
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="font-serif text-lg font-semibold">{ct('card_title')}</h2>
                  <span className="text-sm font-semibold tabular-nums">{ct('card_progress', { stamps: page.stamps ?? 0, n: loyalty.stamps_required })}</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2" aria-hidden>
                  {stampSlots(page.stamps ?? 0, loyalty.stamps_required).map((on, i) => (
                    <span key={i} className={`h-8 w-8 rounded-full border-2 ${on ? 'border-primary bg-primary' : 'border-dashed border-border'}`} />
                  ))}
                </div>
                <p className="mt-2 text-sm text-muted-foreground" data-crm-page-reward>
                  {ct('card_left', { left: stampsLeft(page.stamps ?? 0, loyalty.stamps_required), reward: rewardWords(loyalty, locale) })}
                </p>
              </section>
            )}
            <Choices page={page} token={token} onChanged={reload} unsubscribe={unsubscribe} />
            <Details page={page} token={token} onSaved={(p) => qc.setQueryData(pageKey, p)} />
            <section className={panel} aria-labelledby="crm-visits">
              <h2 id="crm-visits" className="font-serif text-lg font-semibold">{ct('section_visits')}</h2>
              {page.visits?.length ? (
                <ul className="mt-2 divide-y divide-border/70 text-sm">
                  {page.visits.slice(0, 20).map((v, i) => (
                    <li key={i} className="flex justify-between gap-3 py-2">
                      <span>{shortDate(v.at, locale)}</span>
                      <span className="tabular-nums">{formatMoney(v.total_minor, (loyalty?.currency ?? 'BAM') as 'BAM', locale)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-1 text-sm text-muted-foreground">{ct('no_visits')}</p>}
            </section>
            <section className={panel} aria-labelledby="crm-history">
              <h2 id="crm-history" className="font-serif text-lg font-semibold">{ct('section_history')}</h2>
              <ul className="mt-2 space-y-1.5 text-sm">
                {(page.consent_history ?? []).map((h, i) => (
                  <li key={i} className="flex flex-wrap justify-between gap-x-3">
                    <span>{h.purpose === 'marketing' ? ct('offers_on', { channel: channelName(ct, h.channel) }) : ct('stamps_on')}: <strong className="font-medium">{h.action === 'granted' ? ct('granted') : ct('withdrawn')}</strong></span>
                    <span className="ms-auto text-muted-foreground tabular-nums">{shortDate(h.occurred_at, locale)} · v{h.text_version}</span>
                  </li>
                ))}
              </ul>
            </section>
            <section className={panel} aria-labelledby="crm-rights">
              <h2 id="crm-rights" className="flex items-center gap-2 font-serif text-lg font-semibold"><ShieldCheck className="h-4 w-4 text-primary" aria-hidden />{ct('section_rights')}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{ct('rights_body')}</p>
              {page.privacy_contact && <p className="mt-1 text-sm">{ct('contact', { contact: page.privacy_contact })}</p>}
              <p className="mt-1 text-[11px] text-muted-foreground">{ct('draft_note')}</p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <Button variant="outline" onClick={download} className="h-11 rounded-xl"><Download className="me-2 h-4 w-4" aria-hidden />{ct('download')}</Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="outline" className="h-11 rounded-xl border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive">
                      <Trash2 className="me-2 h-4 w-4" aria-hidden />{ct('delete')}
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent className="w-[calc(100%-2rem)] rounded-3xl">
                    <AlertDialogHeader>
                      <AlertDialogTitle>{ct('delete')}</AlertDialogTitle>
                      <AlertDialogDescription>{ct('delete_confirm')}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel className="h-11 rounded-xl">{ct('cancel')}</AlertDialogCancel>
                      <AlertDialogAction onClick={erase} disabled={deleting} className="h-11 rounded-xl bg-destructive text-destructive-foreground hover:bg-destructive/90">
                        {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : ct('delete_yes')}
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}
