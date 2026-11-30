/**
 * The original, beside the dishes: the photos, the PDF, or the first lines of the file, so the owner can
 * check a dish against what they gave us. On a phone it sits under the list, folded.
 */
import * as React from 'react';
import { FileText, ImageIcon } from 'lucide-react';
import { AdminCard } from '@/components/admin/AdminCard';

export type Preview =
  | { kind: 'images'; urls: string[]; names: string[] }
  | { kind: 'pdf'; url: string; name: string }
  | { kind: 'text'; title: string; lines: string[] }
  | null;

export default function SourcePreview({ preview }: { preview: Preview }) {
  if (!preview) return null;
  const title = preview.kind === 'images' ? 'Your photos' : preview.kind === 'pdf' ? preview.name : `The start of ${preview.title}`;
  const Icon = preview.kind === 'images' ? ImageIcon : FileText;
  return (
    <AdminCard className="overflow-hidden" data-testid="source-preview">
      <details open className="group lg:[&>summary]:pointer-events-none" aria-label="The original">
        <summary className="flex min-h-[48px] cursor-pointer list-none items-center gap-2.5 px-4 text-[13px] font-sans font-semibold [&::-webkit-details-marker]:hidden">
          <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />
          <span className="min-w-0 flex-1 truncate">{title}</span>
          <span className="text-[12px] font-normal text-muted-foreground lg:hidden">show / hide</span>
        </summary>
        <div className="max-h-[70vh] overflow-auto border-t border-border/70 bg-muted/40 lg:max-h-[calc(100vh-9rem)]">
          {preview.kind === 'images' && (
            <div className="space-y-2 p-2">
              {preview.urls.map((u, i) => <img key={u} src={u} alt={preview.names[i] ?? `Photo ${i + 1}`} className="w-full rounded-lg" />)}
            </div>
          )}
          {preview.kind === 'pdf' && (
            <object data={preview.url} type="application/pdf" aria-label={preview.name} className="h-[60vh] w-full lg:h-[calc(100vh-10rem)]">
              <p className="p-4 text-[13px] font-sans text-muted-foreground">This browser cannot show the PDF here. <a className="text-primary underline" href={preview.url} target="_blank" rel="noreferrer">Open it in a new tab</a>.</p>
            </object>
          )}
          {preview.kind === 'text' && (
            <pre className="whitespace-pre-wrap break-words p-3 font-mono text-[12px] leading-relaxed text-foreground">{preview.lines.join('\n')}</pre>
          )}
        </div>
      </details>
    </AdminCard>
  );
}
