/**
 * Two small cards for the guest's tab: a discount code the guest types
 * themselves, and the review ask. The review ask is the same for every guest,
 * shown whatever they rated, with no reward attached (Google's policy:
 * no selective solicitation, no incentives).
 */
import { useId, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Loader2, Star, Ticket } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatMoney } from '@/contracts/money';
import { useLanguageStore } from '@/lib/i18n';
import { guestRedeemCode, newIdempotencyKey } from '../api';
import { looksLikeDiscountCode } from '../guest-model';
import { useCrmText } from '../strings';

const panel = 'rounded-3xl border border-border/70 bg-card p-4 text-start shadow-[0_1px_2px_rgba(20,30,25,0.04)]';

export function CodeEntry({ sessionId, sessionToken, currency }: { sessionId: string; sessionToken: string; currency: string }) {
  const ct = useCrmText();
  const locale = useLanguageStore((s) => s.locale);
  const qc = useQueryClient();
  const id = useId();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  // One key per typed code: a retry after a dropped connection applies it once.
  const [intent, setIntent] = useState<{ code: string; key: string } | null>(null);

  const apply = async (e: React.FormEvent) => {
    e.preventDefault();
    const c = code.trim();
    if (!looksLikeDiscountCode(c)) return;
    const key = intent?.code === c.toLowerCase() ? intent.key : newIdempotencyKey();
    setIntent({ code: c.toLowerCase(), key });
    setBusy(true);
    try {
      const r = await guestRedeemCode({ sessionId, sessionToken, code: c, key });
      toast.success(ct('code_applied', { label: r.label ?? c.toUpperCase(), amount: formatMoney(r.amount_minor, currency as 'BAM', locale) }));
      setCode('');
      setIntent(null);
      void qc.invalidateQueries({ queryKey: ['guest-tab'] });
    } catch (err) {
      toast.error((err as Error).message || ct('error_generic'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={panel} aria-labelledby={`${id}-t`} data-crm-code-entry>
      <h2 id={`${id}-t`} className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <Ticket className="h-4 w-4 text-primary" aria-hidden /> {ct('code_title')}
      </h2>
      <form onSubmit={apply} className="mt-2 flex gap-2">
        <label htmlFor={`${id}-c`} className="sr-only">{ct('code_placeholder')}</label>
        <Input id={`${id}-c`} value={code} onChange={(e) => setCode(e.target.value)} placeholder={ct('code_placeholder')}
          autoCapitalize="characters" autoComplete="off" dir="ltr" maxLength={24} className="h-11 min-w-0 flex-1 rounded-xl uppercase" />
        <Button type="submit" variant="outline" disabled={busy || !looksLikeDiscountCode(code)} className="h-11 shrink-0 rounded-xl px-4">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : ct('code_apply')}
        </Button>
      </form>
    </section>
  );
}

export function ReviewAsk({ reviewUrl, venueName }: { reviewUrl: string; venueName: string }) {
  const ct = useCrmText();
  return (
    <section className={panel} data-crm-review-ask>
      <h2 className="flex items-center gap-2 font-serif text-lg font-semibold text-foreground">
        <Star className="h-4 w-4 text-accent" aria-hidden /> {ct('review_title')}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{ct('review_body', { venue: venueName })}</p>
      <Button asChild variant="outline" className="mt-3 h-11 w-full rounded-xl font-semibold">
        <a href={reviewUrl} target="_blank" rel="noopener noreferrer"><ExternalLink className="me-2 h-4 w-4" aria-hidden />{ct('review_button')}</a>
      </Button>
    </section>
  );
}
