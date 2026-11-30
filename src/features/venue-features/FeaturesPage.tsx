/**
 * Admin → Setup → Features: every part of tirumi a restaurant can switch on
 * or off, in plain words. One row per feature: its name, what switching it on
 * does for guests and staff, what it needs first, and a switch. Locked
 * features (card tips, the fiscal link) say why and have no switch.
 *
 * Switching off something in use asks first; anything else acts at once. One
 * idempotency key per tap: a failed switch says why under its row and offers
 * "Try again" with the same key, so a tap that did reach the server is not
 * repeated.
 */
import * as React from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Info, Loader2, Lock, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { AdminPageHeader, AdminSection, AdminToolbar } from '@/components/admin/AdminPage';
import { AdminCard } from '@/components/admin/AdminCard';
import { newIdempotencyKey } from '@/contracts/idempotency';
import { cn } from '@/lib/utils';
import { useFeatures, useSetFeature } from './api';
import {
  FEATURE_COPY, errorText, featureName, groupFeatures, needNotes, offConfirmation, type FeatureState,
} from './model';

export default function FeaturesPage() {
  const features = useFeatures();
  const list = features.data?.features ?? [];
  const groups = groupFeatures(list);
  const on = list.filter((f) => !f.locked && f.enabled).length;
  const off = list.filter((f) => !f.locked && !f.enabled).length;
  const locked = list.filter((f) => f.locked).length;

  return (
    <div className="max-w-4xl">
      <AdminPageHeader
        title="Features"
        description="Switch parts of tirumi on or off for this restaurant. A switch takes effect at once: the server checks it on every order."
        loading={features.isFetching && !features.isLoading}
      >
        {features.data && (
          <AdminToolbar aria-label="Features at a glance" className="text-xs font-sans text-muted-foreground">
            <Fact tone={on ? 'on' : 'muted'}>{on} on</Fact>
            <Fact>{off} off</Fact>
            {locked > 0 && <Fact>{locked} locked</Fact>}
          </AdminToolbar>
        )}
      </AdminPageHeader>

      {features.isError ? (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-destructive/30 bg-destructive/[0.06] px-5 py-4 font-sans text-sm text-destructive">
          <p className="flex items-start gap-2"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />Could not load the features: {errorText(features.error)}</p>
          <Button variant="outline" className="min-h-[44px]" onClick={() => { void features.refetch(); }}>Try again</Button>
        </div>
      ) : features.isLoading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading the features">
          <Skeleton className="h-[120px] w-full rounded-2xl" />
          <Skeleton className="h-[200px] w-full rounded-2xl" />
          <Skeleton className="h-[160px] w-full rounded-2xl" />
        </div>
      ) : (
        <>
          {groups.map(({ group, features: rows }) => (
            <AdminSection key={group.id} title={group.title} description={group.description} titleId={`features-${group.id}`}>
              <AdminCard className="overflow-hidden">
                <ul className="divide-y divide-border/70" data-testid={`features-${group.id}`}>
                  {rows.map((f) => <FeatureRow key={f.feature} state={f} />)}
                </ul>
              </AdminCard>
            </AdminSection>
          ))}
          <p className="mt-6 max-w-3xl text-xs font-sans leading-relaxed text-muted-foreground">
            Locked features are switched by tirumi, because the law or a provider has to say yes first. Every change here is in the audit log, with who made it.
          </p>
        </>
      )}
    </div>
  );
}

/** A tap that failed, kept so "Try again" sends the same key. */
interface Failed { enabled: boolean; key: string; message: string }

function FeatureRow({ state }: { state: FeatureState }) {
  const name = featureName(state.feature);
  const copy = FEATURE_COPY[state.feature];
  const save = useSetFeature();
  const [pending, setPending] = React.useState<boolean | null>(null);
  const [failed, setFailed] = React.useState<Failed | null>(null);
  const [confirming, setConfirming] = React.useState(false);
  const id = `feature-${state.feature.replace(/[^a-z0-9]+/g, '-')}`;
  const notes = needNotes(state);
  const confirmation = offConfirmation(state);
  const shown = pending ?? state.enabled;

  const run = async (enabled: boolean, key: string) => {
    setFailed(null);
    setPending(enabled);
    try {
      const r = await save.mutateAsync({ feature: state.feature, enabled, idempotencyKey: key });
      toast.success(r.enabled ? `Switched on: ${name}.` : `Switched off: ${name}.`);
    } catch (e) {
      const message = errorText(e);
      setFailed({ enabled, key, message });
      toast.error(`Could not switch ${name.toLowerCase()} ${enabled ? 'on' : 'off'}: ${message}`);
    } finally {
      setPending(null);
    }
  };

  const tap = (enabled: boolean) => {
    if (!enabled && confirmation) { setConfirming(true); return; }
    void run(enabled, newIdempotencyKey());
  };

  return (
    <li className="px-5 py-4 sm:px-6" data-feature={state.feature}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 id={`${id}-name`} className="text-[15px] font-sans font-semibold leading-snug text-foreground">{name}</h3>
            {state.locked ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-px text-[11px] font-sans font-semibold text-muted-foreground">
                <Lock className="h-3 w-3" aria-hidden />Locked
              </span>
            ) : null}
            <span className={cn('rounded-full px-2 py-px text-[11px] font-sans font-semibold', shown ? STATE_TONE.on : STATE_TONE.off)}>
              {shown ? 'On' : 'Off'}
            </span>
          </div>
          <p id={`${id}-does`} className="mt-1 text-[13px] font-sans leading-relaxed text-muted-foreground">{copy?.does}</p>

          {state.locked && state.locked_note && (
            <p className="mt-2 flex items-start gap-1.5 text-xs font-sans leading-relaxed text-muted-foreground">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>{state.locked_note}</span>
            </p>
          )}

          {!state.locked && notes.length > 0 && (
            <ul className="mt-2 space-y-1" aria-label={`${name}: before it does anything`}>
              {notes.map((n) => (
                <li
                  key={n.need}
                  className={cn('flex items-start gap-1.5 text-xs font-sans leading-relaxed',
                    n.need === 'live_sender' ? 'text-amber-800 dark:text-amber-300' : 'text-muted-foreground')}
                >
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                  <span>
                    {n.text}
                    {n.link && <>{' '}<Link to={n.link.path} className="font-medium text-primary underline-offset-2 hover:underline">{n.link.label}</Link></>}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {failed && (
            <div role="alert" className="mt-3 flex flex-col items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/[0.06] px-3 py-2.5 text-sm font-sans text-destructive sm:flex-row sm:items-center sm:justify-between">
              <span className="flex min-w-0 items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span className="min-w-0">Could not switch it {failed.enabled ? 'on' : 'off'}: {failed.message}</span>
              </span>
              <Button
                variant="outline" className="min-h-[44px] shrink-0 gap-1.5 border-destructive/40 bg-card text-destructive hover:text-destructive"
                disabled={pending !== null}
                onClick={() => { void run(failed.enabled, failed.key); }}
              >
                <RotateCcw className="h-4 w-4" aria-hidden /> Try again
              </Button>
            </div>
          )}
        </div>

        {!state.locked && (
          <label className="flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center gap-2">
            {pending !== null && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground motion-reduce:animate-none" aria-hidden />}
            <Switch
              checked={shown}
              disabled={pending !== null}
              onCheckedChange={tap}
              aria-labelledby={`${id}-name`}
              aria-describedby={`${id}-does`}
            />
          </label>
        )}
      </div>

      {confirmation && (
        <AlertDialog open={confirming} onOpenChange={setConfirming}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{confirmation.title}</AlertDialogTitle>
              <AlertDialogDescription>{confirmation.body}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="min-h-[44px]">Keep it on</AlertDialogCancel>
              <AlertDialogAction
                className="min-h-[44px] bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => { void run(false, newIdempotencyKey()); }}
              >
                {confirmation.action}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </li>
  );
}

const STATE_TONE = {
  on: 'bg-emerald-600/10 text-emerald-700 dark:text-emerald-400',
  off: 'bg-muted text-muted-foreground',
} as const;

const Fact = ({ children, tone = 'muted' }: { children: React.ReactNode; tone?: 'muted' | 'on' }) => (
  <span className={cn('rounded-full px-2.5 py-1 font-medium tabular-nums', tone === 'on' ? STATE_TONE.on : 'bg-muted text-muted-foreground')}>{children}</span>
);
