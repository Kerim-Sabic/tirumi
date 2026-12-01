/**
 * Admin → Menu → Courses: the restaurant's courses in order (names in its three languages, which are sent with the
 * order at once), when the next course goes to the kitchen by itself, each category's course, and the dishes that
 * have their own. The server checks everything again (admin_save_courses, admin_set_course).
 */
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowDown, ArrowUp, Flame, Layers, ListOrdered, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { AdminPageHeader } from '@/components/admin/AdminPage';
import { AdminCard, AdminCardContent, AdminCardHeader } from '@/components/admin/AdminCard';
import { SwitchOnButton } from '@/features/venue-features/SwitchOnButton';
import { newIdempotencyKey } from '@/contracts/idempotency';
import { cn } from '@/lib/utils';
import { COURSE_KEYS, fetchAdminCourses, saveCourses, setCourse } from './api';
import {
  AUTO_FIRE_LABEL, MAX_COURSES, NAME_MAX, draftProblem, errorText, moveDraft, removeDraft, toDraft,
  type AutoFire, type CourseDraft,
} from './model';

const INPUT = 'h-11 w-full rounded-md border border-border bg-background px-3 font-sans text-sm';

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn('block space-y-1', className)}>
      <span className="block font-sans text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

export default function AdminCoursesPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: COURSE_KEYS.admin(), queryFn: fetchAdminCourses });
  const [drafts, setDrafts] = React.useState<CourseDraft[] | null>(null);
  const [autoFire, setAutoFire] = React.useState<AutoFire>('off');
  const [minutes, setMinutes] = React.useState(15);
  const [defaultCourse, setDefaultCourse] = React.useState(3);
  const [saving, setSaving] = React.useState(false);
  const [settingCategory, setSettingCategory] = React.useState<string | null>(null);
  const saveKey = React.useRef<string | null>(null);

  const data = q.data;
  React.useEffect(() => {
    if (!data || drafts) return;
    setDrafts(data.courses.map(toDraft));
    setAutoFire(data.auto_fire);
    setMinutes(data.auto_fire_minutes);
    setDefaultCourse(data.default_course);
  }, [data, drafts]);

  const problem = drafts ? draftProblem(drafts, defaultCourse) : null;
  const dirty = !!(data && drafts) && (
    JSON.stringify(drafts) !== JSON.stringify(data.courses.map(toDraft))
    || autoFire !== data.auto_fire || minutes !== data.auto_fire_minutes || defaultCourse !== data.default_course);

  const edit = (i: number, patch: Partial<CourseDraft>) => {
    saveKey.current = null;
    setDrafts((d) => (d ? d.map((x, j) => (j === i ? { ...x, ...patch } : x)) : d));
  };

  const onSave = async () => {
    if (!drafts || problem || saving) return;
    saveKey.current ??= newIdempotencyKey();
    setSaving(true);
    try {
      const saved = await saveCourses({ courses: drafts, autoFire, minutes, defaultCourse, idempotencyKey: saveKey.current });
      saveKey.current = null;
      qc.setQueryData(COURSE_KEYS.admin(), saved);
      void qc.invalidateQueries({ queryKey: COURSE_KEYS.all });
      setDrafts(saved.courses.map(toDraft));
      toast.success('Courses saved');
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  const onCategory = async (id: string, value: string) => {
    setSettingCategory(id);
    try {
      await setCourse('category', id, value === '' ? null : Number(value));
      await qc.invalidateQueries({ queryKey: COURSE_KEYS.admin() });
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setSettingCategory(null);
    }
  };

  const savedCourses = data?.courses ?? [];
  const defaultName = savedCourses.find((c) => c.course === data?.default_course)?.name ?? 'the default course';

  return (
    <div className="max-w-5xl" data-testid="courses-admin">
      <AdminPageHeader
        title="Courses"
        description="The kitchen gets the first course at once. Later courses wait, shown as “Wait” on the kitchen screen, until a waiter taps Fire or your timing sends them. Drinks are never held."
        loading={q.isFetching && !q.isLoading}
        actions={(
          <Button onClick={() => { void onSave(); }} disabled={!dirty || saving || !!problem} className="h-11 gap-1.5 sm:h-10" data-testid="courses-save">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />} Save
          </Button>
        )}
      />

      {q.error && <p className="mb-4 text-sm text-destructive">{errorText(q.error)}</p>}
      {q.isLoading && <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" aria-hidden />}

      {data && !data.enabled && (
        <AdminCard className="mb-6 flex flex-col gap-3 border-accent/40 bg-accent/5 px-5 py-4 text-sm font-sans sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <p className="text-foreground"><strong>Courses are off.</strong> Every dish goes to the kitchen as soon as it is ordered. Set your courses below, then switch them on.</p>
          <SwitchOnButton feature="courses" />
        </AdminCard>
      )}

      {data && drafts && (
        <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
          <div className="space-y-6">
            <AdminCard>
              <AdminCardHeader icon={ListOrdered} title="Courses, in order" description={`Up to ${MAX_COURSES}. Guests see the names in their language; the kitchen and the tickets use the first.`} />
              <AdminCardContent className="space-y-3">
                {drafts.map((d, i) => (
                  <div key={i} className="rounded-xl border border-border/70 p-3" data-testid={`course-row-${i + 1}`}>
                    <div className="flex items-center gap-2">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-muted font-sans text-sm font-bold tabular-nums">{i + 1}</span>
                      <Field label="Name" className="min-w-0 flex-1">
                        <input value={d.name} maxLength={NAME_MAX} onChange={(e) => edit(i, { name: e.target.value })} className={INPUT} aria-label={`Course ${i + 1} name`} />
                      </Field>
                      <div className="flex shrink-0 gap-0.5 self-end">
                        <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={`Move ${d.name || `course ${i + 1}`} up`} disabled={i === 0}
                          onClick={() => { const r = moveDraft(drafts, i, -1, defaultCourse); saveKey.current = null; setDrafts(r.drafts); setDefaultCourse(r.defaultCourse); }}>
                          <ArrowUp className="h-4 w-4" aria-hidden />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-11 w-11" aria-label={`Move ${d.name || `course ${i + 1}`} down`} disabled={i === drafts.length - 1}
                          onClick={() => { const r = moveDraft(drafts, i, 1, defaultCourse); saveKey.current = null; setDrafts(r.drafts); setDefaultCourse(r.defaultCourse); }}>
                          <ArrowDown className="h-4 w-4" aria-hidden />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-11 w-11 text-muted-foreground" aria-label={`Remove ${d.name || `course ${i + 1}`}`} disabled={drafts.length <= 1}
                          onClick={() => { const r = removeDraft(drafts, i, defaultCourse); saveKey.current = null; setDrafts(r.drafts); setDefaultCourse(r.defaultCourse); }}>
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </Button>
                      </div>
                    </div>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <Field label="Bosnian">
                        <input value={d.name_bs} maxLength={NAME_MAX} onChange={(e) => edit(i, { name_bs: e.target.value })} className={INPUT} placeholder={d.name} />
                      </Field>
                      <Field label="Arabic">
                        <input value={d.name_ar} maxLength={NAME_MAX} dir="rtl" onChange={(e) => edit(i, { name_ar: e.target.value })} className={INPUT} placeholder={d.name} />
                      </Field>
                    </div>
                    <label className="mt-2 flex min-h-[44px] items-center justify-between gap-3 rounded-md border border-border px-3 py-2">
                      <span>
                        <span className="block font-sans text-sm font-medium text-foreground">Sent at once</span>
                        <span className="block text-xs font-sans text-muted-foreground">Never held: drinks, bread, anything the guest wants straight away.</span>
                      </span>
                      <Switch checked={d.fire_at_once} onCheckedChange={(v) => edit(i, { fire_at_once: v })} aria-label={`${d.name || `Course ${i + 1}`}: sent at once`} />
                    </label>
                  </div>
                ))}
                {problem && <p className="text-sm font-sans text-destructive" role="alert">{problem}</p>}
                <Button variant="outline" className="h-11 gap-1.5" disabled={drafts.length >= MAX_COURSES}
                  onClick={() => { saveKey.current = null; setDrafts([...drafts, { name: '', name_bs: '', name_ar: '', fire_at_once: false }]); }}>
                  <Plus className="h-4 w-4" aria-hidden /> Add a course
                </Button>
              </AdminCardContent>
            </AdminCard>

            <AdminCard>
              <AdminCardHeader icon={Layers} title="Each category's course" description={`A dish takes its category's course unless its own editor says otherwise. Not set: ${defaultName}.`} />
              <AdminCardContent className="divide-y divide-border/60">
                {data.categories.length === 0 && <p className="py-2 text-sm font-sans text-muted-foreground">No categories yet.</p>}
                {data.categories.map((cat) => (
                  <div key={cat.id} className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <p className="font-sans text-sm font-medium text-foreground">{cat.name}{cat.name_bs && cat.name_bs !== cat.name ? <span className="text-muted-foreground"> · {cat.name_bs}</span> : null}</p>
                    <select value={cat.course ?? ''} disabled={settingCategory === cat.id} onChange={(e) => { void onCategory(cat.id, e.target.value); }}
                      aria-label={`${cat.name}: course`} className={cn(INPUT, 'sm:w-56')} data-testid={`category-course-${cat.id}`}>
                      <option value="">Not set ({defaultName})</option>
                      {savedCourses.map((c) => <option key={c.course} value={c.course}>{c.name}</option>)}
                    </select>
                  </div>
                ))}
              </AdminCardContent>
            </AdminCard>
          </div>

          <div className="space-y-6">
            <AdminCard>
              <AdminCardHeader icon={Flame} title="When the next course goes" description="A waiter can always fire a course from the phone or the till." />
              <AdminCardContent className="space-y-2" role="radiogroup" aria-label="When the next course goes">
                {(['off', 'ready', 'minutes'] as AutoFire[]).map((v) => (
                  <label key={v} className={cn('flex min-h-[44px] cursor-pointer items-center gap-3 rounded-md border px-3 py-2 font-sans text-sm',
                    autoFire === v ? 'border-primary bg-primary/5' : 'border-border')}>
                    <input type="radio" name="auto-fire" value={v} checked={autoFire === v} onChange={() => { saveKey.current = null; setAutoFire(v); }} className="h-4 w-4 accent-[hsl(var(--primary))]" />
                    <span className="text-foreground">{AUTO_FIRE_LABEL[v]}</span>
                  </label>
                ))}
                {autoFire === 'minutes' && (
                  <Field label="Minutes after the previous course went">
                    <input type="number" inputMode="numeric" min={1} max={120} value={minutes}
                      onChange={(e) => { saveKey.current = null; setMinutes(Math.min(120, Math.max(1, Math.round(Number(e.target.value) || 1)))); }} className={INPUT} />
                  </Field>
                )}
              </AdminCardContent>
            </AdminCard>

            <AdminCard>
              <AdminCardHeader icon={ListOrdered} title="Dishes with no course set" description="Kitchen dishes whose category has no course go to this one. Bar dishes go with the first course sent at once." />
              <AdminCardContent>
                <select value={defaultCourse} onChange={(e) => { saveKey.current = null; setDefaultCourse(Number(e.target.value)); }} className={INPUT} aria-label="Course for dishes with no course set">
                  {drafts.map((d, i) => <option key={i} value={i + 1} disabled={d.fire_at_once}>{d.name || `Course ${i + 1}`}</option>)}
                </select>
              </AdminCardContent>
            </AdminCard>

            {data.overrides.length > 0 && (
              <AdminCard>
                <AdminCardHeader icon={Layers} title="Dishes with their own course" description="Change it in the dish's editor." />
                <AdminCardContent>
                  <ul className="space-y-1 font-sans text-sm">
                    {data.overrides.map((o) => (
                      <li key={o.id} className="flex justify-between gap-2"><span className="text-foreground">{o.name}</span><span className="text-muted-foreground">{savedCourses.find((c) => c.course === o.course)?.name ?? '—'}</span></li>
                    ))}
                  </ul>
                </AdminCardContent>
              </AdminCard>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
