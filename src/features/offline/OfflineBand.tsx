/**
 * The staff screens' offline band (docs/offline.md section 4): said at once when the connection
 * drops, with how many taps are waiting and how old the screen is, and a way to see them.
 *
 *   "Offline: 3 actions waiting"            Last sync 21:04. Keep working: …     [Show]
 *   "Back online: sending 3 actions…"
 *   "1 action needs a look"                                                       [Show]
 *
 * Nothing is drawn while all is well. `solid` is the kitchen display's loud banner (seen across
 * a kitchen); the phones and the till use the tinted band they already had.
 */
import { useEffect, useState } from 'react';
import { AlertTriangle, CloudOff, Loader2, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useOnline } from '@/hooks/useOnline';
import { cn } from '@/lib/utils';
import { clockText } from './model';
import OfflineSheet from './OfflineSheet';
import { useOfflineQueue, useOfflineReads, warmStaffScreens } from './runtime';
import { bandText, type Device } from './strings';

export default function OfflineBand({ device, variant = 'tint', compact = false, className }: {
  device: Device;
  variant?: 'tint' | 'solid';
  /** One line (title and last sync), for a sticky header on a phone; the rest is behind Show. */
  compact?: boolean;
  className?: string;
}) {
  // Keep this screen's answers for an outage, and put them back after a reload.
  useOfflineReads();
  // And the code of the screens it moves to, while the connection is there.
  useEffect(() => { warmStaffScreens(device); }, [device]);
  const online = useOnline();
  const state = useOfflineQueue();
  const [open, setOpen] = useState(false);
  const text = bandText({
    online, reachable: state.reachable, waiting: state.waiting, attention: state.attention, sending: state.sending,
    lastSync: clockText(state.lastSyncAt), device, durable: state.durable,
  });
  const count = state.items.length;
  const icon = cn('h-4 w-4 shrink-0', !compact && 'mt-0.5');

  return (
    <>
      {text && (
        <div
          role={text.tone === 'sending' ? 'status' : 'alert'}
          data-offline-band={text.tone}
          className={cn(
            'flex gap-3 rounded-2xl',
            compact ? 'items-center px-3 py-1.5' : 'items-start px-4 py-3',
            variant === 'solid'
              ? (text.tone === 'sending' ? 'bg-foreground text-background' : 'bg-destructive text-destructive-foreground')
              : text.tone === 'sending' ? 'border border-border bg-muted text-foreground'
                : 'border border-destructive/30 bg-destructive/10 text-destructive-strong',
            className,
          )}
        >
          {text.tone === 'sending' ? <Loader2 className={cn(icon, 'animate-spin')} aria-hidden />
            : text.tone === 'attention' ? <AlertTriangle className={icon} aria-hidden />
              : online ? <CloudOff className={icon} aria-hidden /> : <WifiOff className={icon} aria-hidden />}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold leading-snug">{text.title}</p>
            {compact
              ? <p className="text-[13px] leading-snug text-foreground/80">Last sync {clockText(state.lastSyncAt)}</p>
              : <p className={cn('mt-0.5 text-[13px] leading-snug', variant === 'solid' ? 'opacity-90' : 'text-foreground/80')}>{text.detail}</p>}
          </div>
          {count > 0 && (
            <Button
              type="button"
              variant="outline"
              className={cn('h-11 shrink-0 rounded-xl px-4 text-sm font-semibold', compact && 'h-10', variant === 'solid' ? 'border-transparent bg-background text-foreground hover:bg-background/90' : 'bg-card')}
              onClick={() => setOpen(true)}
            >
              Show
            </Button>
          )}
        </div>
      )}
      <OfflineSheet open={open} onOpenChange={setOpen} device={device} />
    </>
  );
}
