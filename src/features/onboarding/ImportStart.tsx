/**
 * The first screen of Import menu: what the owner has. A file (Excel, a till's item list, CSV, PDF), a photo,
 * or text to paste. Everything except the photo reader works in the browser; the photo card says plainly when
 * the restaurant's app has no reader switched on.
 */
import * as React from 'react';
import { Camera, ClipboardPaste, FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { AdminCard } from '@/components/admin/AdminCard';
import { cn } from '@/lib/utils';
import type { AiStatus } from './import/ai';

interface Props {
  busy: boolean;
  ai: AiStatus | null;
  problem: { message: string; scannedPdf?: File } | null;
  onFiles: (files: File[]) => void;
  onPhotos: (files: File[]) => void;
  onText: (text: string) => void;
  onReadAsPhoto: (file: File) => void;
}

const FILE_ACCEPT = '.xlsx,.xlsm,.xls,.csv,.tsv,.txt,.pdf,application/pdf,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export default function ImportStart({ busy, ai, problem, onFiles, onPhotos, onText, onReadAsPhoto }: Props) {
  const fileInput = React.useRef<HTMLInputElement>(null);
  const photoInput = React.useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = React.useState(false);
  const [pasting, setPasting] = React.useState(false);
  const [text, setText] = React.useState('');
  const photoOn = ai?.configured === true;

  const drop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const files = [...e.dataTransfer.files];
    if (files.length) onFiles(files);
  };

  return (
    <div className="space-y-5">
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={drop}
        className={cn('rounded-2xl border-2 border-dashed p-1 transition-colors motion-reduce:transition-none', dragging ? 'border-primary bg-primary/5' : 'border-transparent')}
      >
        <div className="grid gap-4 md:grid-cols-3">
          <AdminCard className="flex flex-col p-5">
            <span className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary" aria-hidden><FileSpreadsheet className="h-5 w-5" /></span>
            <h2 className="font-serif text-lg font-semibold">A file</h2>
            <p className="mt-1 flex-1 text-[13px] font-sans leading-relaxed text-muted-foreground">
              Excel, a till’s item list (RSS and others), CSV, or a PDF of the menu. Prices like 8,50 KM are fine. Drop it anywhere here.
            </p>
            <input ref={fileInput} type="file" accept={FILE_ACCEPT} multiple hidden data-testid="import-file-input" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onFiles(f); }} />
            <Button type="button" onClick={() => fileInput.current?.click()} disabled={busy} className="mt-4 min-h-[44px] w-full gap-2 rounded-lg font-sans">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Upload className="h-4 w-4" aria-hidden />} Choose a file
            </Button>
          </AdminCard>

          <AdminCard className="flex flex-col p-5">
            <span className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-accent/10 text-accent" aria-hidden><Camera className="h-5 w-5" /></span>
            <h2 className="font-serif text-lg font-semibold">A photo</h2>
            <p className="mt-1 flex-1 text-[13px] font-sans leading-relaxed text-muted-foreground">
              Take a photo of the printed menu or the board, or choose pictures or a scanned PDF. The photo is read, never kept.
            </p>
            {ai && !ai.configured && (
              <p role="status" data-testid="photo-unavailable" className="mt-3 rounded-lg bg-muted px-3 py-2 text-[12.5px] font-sans leading-snug text-foreground">{(ai as { message: string }).message}</p>
            )}
            <input ref={photoInput} type="file" accept="image/*,application/pdf" multiple hidden data-testid="import-photo-input" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onPhotos(f); }} />
            <Button type="button" variant="outline" onClick={() => photoInput.current?.click()} disabled={busy || !photoOn} className="mt-4 min-h-[44px] w-full gap-2 rounded-lg font-sans">
              <Camera className="h-4 w-4" aria-hidden /> {ai === null ? 'Checking…' : photoOn ? 'Take or choose a photo' : 'Not switched on'}
            </Button>
          </AdminCard>

          <AdminCard className="flex flex-col p-5">
            <span className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary" aria-hidden><ClipboardPaste className="h-5 w-5" /></span>
            <h2 className="font-serif text-lg font-semibold">Paste the text</h2>
            <p className="mt-1 flex-1 text-[13px] font-sans leading-relaxed text-muted-foreground">
              Copy the menu from a message, a website or a document and paste it. A dish and its price on each line.
            </p>
            <Button type="button" variant="outline" onClick={() => setPasting((v) => !v)} aria-expanded={pasting} disabled={busy} className="mt-4 min-h-[44px] w-full gap-2 rounded-lg font-sans">
              <ClipboardPaste className="h-4 w-4" aria-hidden /> {pasting ? 'Hide the box' : 'Paste text'}
            </Button>
          </AdminCard>
        </div>
      </div>

      {pasting && (
        <AdminCard className="p-5">
          <label htmlFor="import-paste" className="mb-2 block text-sm font-sans font-semibold">Your menu, as text</label>
          <Textarea
            id="import-paste" value={text} onChange={(e) => setText(e.target.value)} rows={9} data-testid="import-paste"
            placeholder={'PIZZE\nMargherita ........ 8,50 KM\nCapricciosa 10,00 KM\n\nPIĆE\nEspresso 2,00 KM'}
            className="rounded-lg bg-background font-mono text-base md:text-sm"
          />
          <div className="mt-3 flex justify-end">
            <Button type="button" onClick={() => onText(text)} disabled={busy || text.trim().length < 3} className="min-h-[44px] rounded-lg font-sans">Read the text</Button>
          </div>
        </AdminCard>
      )}

      {problem && (
        <div role="alert" data-testid="import-problem" className="rounded-2xl border border-destructive/40 bg-destructive/5 p-4 text-sm font-sans leading-relaxed">
          <p className="text-foreground">{problem.message}</p>
          {problem.scannedPdf && photoOn && (
            <Button type="button" variant="outline" onClick={() => onReadAsPhoto(problem.scannedPdf as File)} className="mt-3 min-h-[44px] gap-2 rounded-lg font-sans">
              <Camera className="h-4 w-4" aria-hidden /> Read this PDF as a picture
            </Button>
          )}
        </div>
      )}

      <p className="text-[13px] font-sans leading-relaxed text-muted-foreground">
        Nothing is saved until you have looked at every dish and pressed Import. Allergens are never filled in for you: the app only suggests, and you tick.
      </p>
    </div>
  );
}
