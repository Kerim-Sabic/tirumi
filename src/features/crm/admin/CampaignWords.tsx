/**
 * The words of a message in three languages (Bosnian required), with the placeholders the
 * server fills in, a check for unknown ones, and a preview as a guest would read it.
 * Shared by the automations and the one-off composer.
 */
import { AlertTriangle } from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { PLACEHOLDERS, previewWords, wordsProblem, type Words } from './model';

const LANGS = [
  { key: 'body_bs', tag: 'BS', name: 'Bosnian', required: true },
  { key: 'body_en', tag: 'EN', name: 'English', required: false },
  { key: 'body_ar', tag: 'AR', name: 'Arabic', required: false },
] as const;

const CampaignWords = ({ idPrefix, words, onChange, venueName, showProblem }: {
  idPrefix: string; words: Words; onChange: (w: Words) => void; venueName: string; showProblem: boolean;
}) => {
  const problem = showProblem ? wordsProblem(words) : null;
  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="text-[13px] font-sans font-medium text-foreground">Words</legend>
      <p className="-mt-1 text-xs leading-relaxed text-muted-foreground font-sans">
        Each guest gets their own language; empty English or Arabic sends the Bosnian. Placeholders:{' '}
        {PLACEHOLDERS.map((p) => <code key={p} className="mx-0.5 rounded bg-muted px-1 py-px text-[11px] text-foreground">{p}</code>)}
      </p>
      {LANGS.map((l) => (
        <div key={l.key} className="min-w-0">
          <Label htmlFor={`${idPrefix}-${l.key}`} className="flex items-center gap-2 text-xs font-sans font-medium text-muted-foreground">
            <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-semibold tracking-wide">{l.tag}</span>
            {l.name}{!l.required && <span className="font-normal">(optional)</span>}
          </Label>
          <Textarea
            id={`${idPrefix}-${l.key}`}
            value={words[l.key]}
            onChange={(e) => onChange({ ...words, [l.key]: e.target.value })}
            dir={l.key === 'body_ar' ? 'rtl' : undefined}
            rows={3}
            maxLength={1000}
            aria-invalid={!!problem && l.required && !words.body_bs.trim()}
            className="mt-1 min-h-[76px] text-base md:text-sm"
          />
        </div>
      ))}
      {problem && (
        <p role="alert" className="flex items-start gap-2 text-xs font-sans text-destructive"><AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />{problem}</p>
      )}
      {words.body_bs.trim() && (
        <div className="rounded-xl bg-muted/60 p-3">
          <p className="text-[11px] font-sans font-semibold uppercase tracking-wide text-muted-foreground">Preview (Bosnian)</p>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm font-sans text-foreground">{previewWords(words.body_bs, { venue: venueName })}</p>
        </div>
      )}
    </fieldset>
  );
};

export default CampaignWords;
