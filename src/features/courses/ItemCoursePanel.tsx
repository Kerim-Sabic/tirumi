/**
 * The dish editor's "Course" panel (slot 'admin.menu-item.panel'): this dish's own course, when it differs from
 * its category's. Saved at once (admin_set_course), like the other panels of the editor; the dish's own Save
 * knows nothing of it. Hidden while courses are off, and for a dish not saved yet (it has no id).
 */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import type { SlotProps } from '@/components/slots';
import { COURSE_KEYS, fetchAdminCourses, setCourse } from './api';
import { errorText } from './model';

async function itemCourse(itemId: string): Promise<number | null> {
  const { data, error } = await supabase.from('menu_items').select('course').eq('id', itemId).maybeSingle();
  if (error) throw new Error(error.message);
  return ((data as { course?: number | null } | null)?.course) ?? null;
}

export default function ItemCoursePanel({ itemId }: SlotProps['admin.menu-item.panel']) {
  const qc = useQueryClient();
  const courses = useQuery({ queryKey: COURSE_KEYS.admin(), queryFn: fetchAdminCourses, staleTime: 30_000 });
  const own = useQuery({ queryKey: ['courses', 'item', itemId], queryFn: () => itemCourse(itemId), enabled: !!itemId });
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  if (!itemId || !courses.data?.enabled) return null;

  const change = async (value: string) => {
    setState('saving');
    try {
      await setCourse('item', itemId, value === '' ? null : Number(value));
      await Promise.all([own.refetch(), qc.invalidateQueries({ queryKey: COURSE_KEYS.all })]);
      setState('saved');
    } catch (error) {
      setState('idle');
      toast.error(errorText(error));
    }
  };

  return (
    <section aria-labelledby="item-course-title" className="space-y-2">
      <div>
        <h3 id="item-course-title" className="font-serif text-base font-semibold text-foreground">Course</h3>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground font-sans">When this dish goes to the kitchen. Most dishes take their category's course.</p>
      </div>
      <div className="flex items-center gap-2">
        <select value={own.data ?? ''} disabled={own.isLoading || state === 'saving'} onChange={(e) => { void change(e.target.value); }}
          aria-label="This dish's course" data-testid="item-course"
          className="h-11 w-full rounded-md border border-border bg-background px-3 font-sans text-sm sm:max-w-xs">
          <option value="">Its category's course</option>
          {courses.data.courses.map((c) => <option key={c.course} value={c.course}>{c.name}</option>)}
        </select>
        {state === 'saving' && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Saving" />}
        {state === 'saved' && <Check className="h-4 w-4 text-primary" aria-label="Saved" />}
      </div>
    </section>
  );
}
