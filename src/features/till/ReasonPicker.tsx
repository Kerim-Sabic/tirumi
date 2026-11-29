import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/** One tap for the usual reasons, a box for anything else. Every void, discount and refund needs one. */
export default function ReasonPicker({ value, onChange, presets }: { value: string; onChange: (v: string) => void; presets: string[] }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {presets.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onChange(p)}
            className={cn('min-h-[44px] rounded-full border px-4 text-sm font-medium transition-colors',
              value === p ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:bg-muted')}
          >
            {p}
          </button>
        ))}
      </div>
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder="Reason" aria-label="Reason" className="h-11" />
    </div>
  );
}
