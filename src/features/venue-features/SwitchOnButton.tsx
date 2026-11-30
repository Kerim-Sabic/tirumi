/**
 * "Switch on" for a notice that says a feature is off (Admin → Menu times,
 * Admin → Stock), so the owner switches it where they are rather than hunting
 * for Setup → Features. The same call as the Features page: one key per tap,
 * the same key on "Try again", the error said in words. Once on, every reader
 * of the switch refreshes and the notice goes away by itself.
 */
import * as React from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { newIdempotencyKey } from '@/contracts/idempotency';
import { cn } from '@/lib/utils';
import { useSetFeature } from './api';
import { errorText, featureName } from './model';

export function SwitchOnButton({ feature, className }: { feature: string; className?: string }) {
  const save = useSetFeature();
  const key = React.useRef<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const name = featureName(feature);

  const switchOn = async () => {
    // A retry after a failure sends the same key; a fresh tap after success a new one.
    key.current ??= newIdempotencyKey();
    setError(null);
    try {
      await save.mutateAsync({ feature, enabled: true, idempotencyKey: key.current });
      key.current = null;
      toast.success(`Switched on: ${name}.`);
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <div className={cn('flex shrink-0 flex-col items-stretch gap-2 sm:items-end', className)}>
      <Button className="min-h-[44px] gap-2" disabled={save.isPending} onClick={() => { void switchOn(); }}>
        {save.isPending && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />}
        {error ? 'Try again' : 'Switch on'}
      </Button>
      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-xs font-sans leading-relaxed text-destructive">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>Could not switch it on: {error}</span>
        </p>
      )}
    </div>
  );
}
