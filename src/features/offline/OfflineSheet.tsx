/**
 * Everything this device has waiting, in the order it will be sent, and what came back:
 * a note to read, or a refusal to settle (docs/offline.md section 3). Nothing leaves this list
 * without the server's answer or a person's decision.
 */
import { useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useOnline } from '@/hooks/useOnline';
import { cn } from '@/lib/utils';
import { clockText, type Intent } from './model';
import { resolutionsFor } from './resolutions';
import { offlineRuntime, useOfflineQueue } from './runtime';
import { STATUS_WORD, type Device } from './strings';

export default function OfflineSheet({ open, onOpenChange, device }: { open: boolean; onOpenChange: (open: boolean) => void; device: Device }) {
  const { items, waiting } = useOfflineQueue();
  const online = useOnline();
  const queue = offlineRuntime().queue;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto max-h-[88dvh] max-w-3xl overflow-y-auto rounded-t-3xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <SheetHeader className="mb-2 pe-10 text-start">
          <SheetTitle className="font-serif text-xl">Saved on this {device}</SheetTitle>
          <SheetDescription>
            Sent in this order when the connection is back; the server applies each one once. A refusal stays here until you decide.
          </SheetDescription>
        </SheetHeader>
        {items.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border/60 bg-muted/30 px-4 py-8 text-center text-sm text-muted-foreground">Nothing is waiting.</p>
        ) : (
          <ol className="divide-y divide-border/70 rounded-2xl border border-border/70 bg-card" aria-label="Saved actions">
            {items.map((intent) => <Row key={intent.id} intent={intent} />)}
          </ol>
        )}
        {waiting > 0 && (
          <Button
            type="button"
            variant="outline"
            className="mt-3 h-12 w-full rounded-xl bg-card text-sm font-semibold"
            disabled={!online}
            onClick={() => { void queue.flush({ force: true }); }}
          >
            <RefreshCw className="mr-2 h-4 w-4" aria-hidden /> {online ? 'Send now' : 'Sends by itself when the connection is back'}
          </Button>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Row({ intent }: { intent: Intent }) {
  const queue = offlineRuntime().queue;
  const [busy, setBusy] = useState<string | null>(null);
  const actions = resolutionsFor(intent, queue);
  const bad = intent.status === 'conflict' || intent.status === 'failed';
  const message = intent.status === 'done' ? intent.notice : bad ? intent.conflict?.message ?? intent.lastError : null;

  return (
    <li className="px-4 py-3" data-offline-intent={intent.status} data-offline-kind={intent.kind}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[15px] font-medium leading-snug">{intent.label}</p>
          <p className="text-xs text-muted-foreground tabular-nums">Tapped at {clockText(intent.createdAt)}{intent.attempts > 1 && intent.status !== 'done' ? ` · tried ${intent.attempts} times` : ''}</p>
        </div>
        <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold',
          bad ? 'bg-destructive/10 text-destructive-strong' : intent.status === 'done' ? 'bg-primary/10 text-primary-strong' : 'bg-muted text-foreground')}>
          {intent.status === 'sending' && <Loader2 className="mr-1 inline h-3 w-3 animate-spin" aria-hidden />}
          {STATUS_WORD[intent.status]}
        </span>
      </div>
      {message && <p className={cn('mt-1.5 text-sm leading-snug', bad ? 'font-semibold text-destructive-strong' : 'text-foreground')}>{message}</p>}
      {actions.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {actions.map((a) => (
            <Button
              key={a.id}
              type="button"
              variant={a.primary ? 'default' : 'outline'}
              className={cn('h-11 rounded-xl px-4 text-sm font-semibold', !a.primary && 'bg-card')}
              disabled={busy !== null}
              onClick={async () => { setBusy(a.id); try { await a.run(); } finally { setBusy(null); } }}
            >
              {busy === a.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : a.label}
            </Button>
          ))}
        </div>
      )}
    </li>
  );
}
