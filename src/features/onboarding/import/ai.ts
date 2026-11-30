/**
 * The photo reader, client side: shrink a photo in the browser, send it (with a scanned PDF, as it is) to
 * the menu-import-extract function, and turn what the model read into the same rows every other reader
 * gives. The server decides nothing about prices: the model returns each price as printed and it is
 * parsed here with the money rules. A photo is read less surely than a spreadsheet, so every row from it
 * starts at a lower confidence, and the model's own doubt ("unsure") lowers it further.
 */
import { supabase } from '@/integrations/supabase/client';
import { shownVenueSlug } from '@/lib/current-venue';
import { buildRow, localiseCourses } from './build';
import { guessLanguage } from './guess';
import { type ParsedMenu } from './model';

/** The longest edge of a photo sent to the reader: 1600 px keeps small print legible for about 2,500 tokens. */
export const MAX_EDGE = 1600;
export const JPEG_QUALITY = 0.82;
export const MAX_PHOTOS = 6;
export const MAX_PDF_BYTES = 10 * 1024 * 1024;

export interface SentFile { media_type: string; data: string }

export interface Reading {
  currency: string | null;
  language: string | null;
  notes: string[];
  items: { category: string; section: string; name: string; price: string; description: string; page: number | null; unsure: boolean; note: string }[];
}

export type AiProblemCode = 'ai_not_configured' | 'too_large' | 'unreadable' | 'rate_limited' | 'ai_busy' | 'too_long' | 'failed' | 'offline';
export interface AiProblem { code: AiProblemCode; message: string }

/** Whether photo reading is switched on for this restaurant (a key is set on the server). */
export type AiStatus = { configured: true } | { configured: false; message: string };

export const NOT_CONFIGURED = 'Reading a photo is not switched on for this restaurant yet. Whoever runs the app sets the ANTHROPIC_API_KEY secret to turn it on. Excel, CSV, PDF and pasted text work without it.';

export function fitWithin(width: number, height: number, max = MAX_EDGE): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= max) return { width, height };
  const scale = max / longest;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

const toBase64 = async (blob: Blob): Promise<string> => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};

/** A photo as the reader will get it: upright, at most 1600 px, JPEG. Nothing is uploaded here. */
export async function prepareImage(file: File): Promise<SentFile> {
  if (typeof createImageBitmap !== 'function') throw new Error('This browser cannot open photos here.');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('This photo could not be opened. Take it again, or send a screenshot of it.');
  }
  const { width, height } = fitWithin(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot resize photos.');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
  if (!blob) throw new Error('This photo could not be prepared.');
  return { media_type: 'image/jpeg', data: await toBase64(blob) };
}

export async function prepareFile(file: File): Promise<SentFile> {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    if (file.size > MAX_PDF_BYTES) throw new Error('The PDF is larger than 10 MB. Export it again smaller, or send photos of its pages.');
    return { media_type: 'application/pdf', data: await toBase64(file) };
  }
  return prepareImage(file);
}

/** What a function's error response says, in the server's own words when it gave any. */
async function problemFrom(error: unknown): Promise<AiProblem> {
  const ctx = (error as { context?: unknown } | null)?.context;
  if (ctx instanceof Response) {
    try {
      const body = (await ctx.clone().json()) as { code?: string; error?: string };
      const code = (body.code ?? 'failed') as AiProblemCode;
      const known: AiProblemCode[] = ['ai_not_configured', 'too_large', 'rate_limited', 'ai_busy', 'too_long'];
      return { code: known.includes(code) ? code : 'failed', message: body.error ?? 'The photo could not be read. Try again, or use a CSV or Excel file.' };
    } catch { /* not JSON */ }
    if (ctx.status === 404) return { code: 'ai_not_configured', message: NOT_CONFIGURED };
  }
  return { code: 'offline', message: 'The photo reader could not be reached. Check the connection and try again.' };
}

/** Asks the server whether a key is set, without reading anything. */
export async function aiStatus(venue: string = shownVenueSlug()): Promise<AiStatus> {
  try {
    const { data, error } = await supabase.functions.invoke<{ configured?: boolean }>('menu-import-extract', { body: { check: true, venue } });
    if (error) return { configured: false, message: (await problemFrom(error)).message };
    return data?.configured ? { configured: true } : { configured: false, message: NOT_CONFIGURED };
  } catch {
    return { configured: false, message: NOT_CONFIGURED };
  }
}

/** The rows for what the model read. A photo starts at 0.8 (a spreadsheet at 1), a line the model doubted at 0.5. */
export function rowsFromReading(reading: Reading): ParsedMenu | null {
  const rows = reading.items.map((item, i) => buildRow({
    category: item.category, section: item.section, name: item.name, description: item.description, price: item.price,
    source: { line: i + 1, ...(item.page ? { page: item.page } : {}) },
    ceiling: item.unsure ? 0.5 : 0.8, readerNote: item.unsure ? (item.note || 'The reader was not sure of this line.') : undefined,
  }));
  if (!rows.length) return null;
  const language = reading.language === 'en' || reading.language === 'bs' ? reading.language : guessLanguage(rows.map((r) => `${r.name} ${r.section}`));
  localiseCourses(rows, language);
  return { kind: 'photo', rows, notes: reading.notes, currency: reading.currency ?? undefined, language };
}

export type PhotoOutcome = { menu: ParsedMenu; model?: string; usage?: { input_tokens?: number; output_tokens?: number } } | { menu: null; problem: AiProblem };

/** Reads photos (and scanned PDFs) of a menu with the server's vision model. */
export async function readPhotos(files: File[], venue: string = shownVenueSlug()): Promise<PhotoOutcome> {
  if (!files.length) return { menu: null, problem: { code: 'unreadable', message: 'Choose at least one photo.' } };
  if (files.length > MAX_PHOTOS) return { menu: null, problem: { code: 'too_large', message: `Choose at most ${MAX_PHOTOS} photos at a time.` } };
  let sent: SentFile[];
  try {
    sent = await Promise.all(files.map(prepareFile));
  } catch (error) {
    return { menu: null, problem: { code: 'unreadable', message: error instanceof Error ? error.message : 'A photo could not be prepared.' } };
  }
  const { data, error } = await supabase.functions.invoke<Reading & { ok?: boolean; model?: string; usage?: { input_tokens?: number; output_tokens?: number } }>('menu-import-extract', { body: { venue, files: sent } });
  if (error) return { menu: null, problem: await problemFrom(error) };
  if (!data || !Array.isArray(data.items)) return { menu: null, problem: { code: 'failed', message: 'The reader sent back nothing usable. Try again.' } };
  const menu = rowsFromReading(data);
  if (!menu) return { menu: null, problem: { code: 'unreadable', message: 'No dishes could be read in this photo. Try a straighter, brighter photo of the menu itself.' } };
  return { menu, model: data.model, usage: data.usage };
}
