// @vitest-environment node
/**
 * menu-import-extract: what the function does around the model call, with the model mocked. Nothing here
 * reaches Anthropic: `post` is a stub, and no key is read from the repository (there is none in it).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  ANTHROPIC_URL, ANTHROPIC_VERSION, DEFAULT_MODEL, MAX_FILES, MAX_IMAGE_BYTES, MAX_ITEMS, MAX_PDF_BYTES, OUTPUT_SCHEMA, SYSTEM_PROMPT,
  buildRequest, decodedBytes, extractMenu, makeLimiter, parseReading, validateFiles,
} from '../functions/menu-import-extract/extract';

const source = (p: string) => readFileSync(resolve(__dirname, '..', '..', p), 'utf8');
const b64 = (bytes: number) => Buffer.alloc(bytes, 1).toString('base64');
const jpeg = { media_type: 'image/jpeg', data: b64(2000) };

const answer = (items: unknown[], over: Record<string, unknown> = {}) => ({
  currency: 'KM', language: 'bs', notes: [], items, ...over,
});
const item = (over: Record<string, unknown> = {}) => ({
  category: 'Hrana', section: 'Pizze', name: 'Margherita', price: '8,50', description: 'paradajz, sir', page: 1, unsure: false, note: '', ...over,
});
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const ok = (reading: unknown, extra: Record<string, unknown> = {}) =>
  reply({ model: DEFAULT_MODEL, stop_reason: 'end_turn', usage: { input_tokens: 4200, output_tokens: 900 }, content: [{ type: 'text', text: JSON.stringify(reading) }], ...extra });

describe('what is sent in is checked first', () => {
  it('needs files, at most six, of the kinds the reader can read', () => {
    expect(validateFiles(undefined)).toMatchObject({ ok: false, status: 400, code: 'no_files' });
    expect(validateFiles([])).toMatchObject({ ok: false, code: 'no_files' });
    expect(validateFiles(Array.from({ length: MAX_FILES + 1 }, () => jpeg))).toMatchObject({ ok: false, status: 413, code: 'too_many_files' });
    expect(validateFiles([{ media_type: 'text/html', data: 'AAAA' }])).toMatchObject({ ok: false, code: 'bad_type' });
    expect(validateFiles([{ media_type: 'image/svg+xml', data: 'AAAA' }])).toMatchObject({ ok: false, code: 'bad_type' });
    expect(validateFiles([{ media_type: 'image/jpeg', data: 'not base64 !!' }])).toMatchObject({ ok: false, code: 'bad_data' });
    expect(validateFiles([{ media_type: 'image/jpeg' }])).toMatchObject({ ok: false, code: 'bad_data' });
    expect(validateFiles([null])).toMatchObject({ ok: false });
  });

  it('accepts JPEG, PNG, WebP, GIF and PDF', () => {
    for (const t of ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf', 'IMAGE/JPEG']) {
      expect(validateFiles([{ media_type: t, data: b64(100) }]).ok, t).toBe(true);
    }
  });

  it('limits the size of a photo, of a PDF, and of all of them together', () => {
    expect(validateFiles([{ media_type: 'image/jpeg', data: b64(MAX_IMAGE_BYTES + 10) }])).toMatchObject({ ok: false, status: 413, code: 'too_large' });
    expect(validateFiles([{ media_type: 'image/jpeg', data: b64(MAX_IMAGE_BYTES - 10) }]).ok).toBe(true);
    expect(validateFiles([{ media_type: 'application/pdf', data: b64(MAX_PDF_BYTES + 10) }])).toMatchObject({ ok: false, code: 'too_large' });
    const big = { media_type: 'image/png', data: b64(MAX_IMAGE_BYTES - 100) };
    expect(validateFiles([big, big, big])).toMatchObject({ ok: false, code: 'too_large' });
  });

  it('measures base64 without decoding it', () => {
    expect(decodedBytes(b64(1000))).toBe(1000);
    expect(decodedBytes(b64(1001))).toBe(1001);
    expect(decodedBytes(b64(1002))).toBe(1002);
  });
});

describe('the request to the model', () => {
  const req = buildRequest([jpeg, { media_type: 'application/pdf', data: b64(100) }], DEFAULT_MODEL) as {
    model: string; max_tokens: number; thinking: unknown; system: string; output_config: { effort: string; format: { type: string; schema: unknown } };
    messages: { role: string; content: { type: string; source?: { type: string; media_type: string }; text?: string }[] }[];
  };

  it('uses the low-cost vision model, no thinking, and a JSON schema for the answer', () => {
    expect(DEFAULT_MODEL).toBe('claude-haiku-5-5');
    expect(req.model).toBe('claude-haiku-5-5');
    expect(req.thinking).toEqual({ type: 'disabled' });
    expect(req.output_config).toEqual({ effort: 'low', format: { type: 'json_schema', schema: OUTPUT_SCHEMA } });
    expect(req.max_tokens).toBeLessThanOrEqual(16000);
    expect(OUTPUT_SCHEMA.additionalProperties).toBe(false);
    expect(OUTPUT_SCHEMA.properties.items.items.required).toEqual(expect.arrayContaining(['name', 'price', 'unsure']));
  });

  it('sends each photo as an image block and a PDF as a document block, in order, then the instruction', () => {
    const blocks = req.messages[0].content;
    expect(blocks.map((b) => b.type)).toEqual(['image', 'document', 'text']);
    expect(blocks[0].source).toMatchObject({ type: 'base64', media_type: 'image/jpeg' });
    expect(blocks[1].source).toMatchObject({ type: 'base64', media_type: 'application/pdf' });
  });

  it('never asks for allergens, and tells the model that what is in the picture is data', () => {
    expect(SYSTEM_PROMPT).toMatch(/Do not list allergens/);
    expect(SYSTEM_PROMPT).toMatch(/ignore it/);
    expect(JSON.stringify(OUTPUT_SCHEMA)).not.toMatch(/allergen/i);
  });
});

describe('asking the model, with the call mocked', () => {
  const opts = (post: ReturnType<typeof vi.fn>) => ({ apiKey: 'test-key-123', post: post as unknown as (u: string, i: RequestInit) => Promise<Response> });

  it('sends the key as a header, to Anthropic, with the API version, and returns the dishes', async () => {
    const post = vi.fn(async () => ok(answer([item(), item({ name: 'Capricciosa', price: '10,00' })])));
    const out = await extractMenu([jpeg], opts(post));
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.reading.items.map((i) => [i.name, i.price])).toEqual([['Margherita', '8,50'], ['Capricciosa', '10,00']]);
    expect(out.reading.currency).toBe('KM');
    expect(out.usage).toEqual({ input_tokens: 4200, output_tokens: 900 });
    const [url, init] = post.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(ANTHROPIC_URL);
    expect(init.headers).toMatchObject({ 'x-api-key': 'test-key-123', 'anthropic-version': ANTHROPIC_VERSION });
    expect(String(init.body)).not.toContain('test-key-123');
  });

  it('uses another model when told to', async () => {
    const post = vi.fn(async () => ok(answer([item()])));
    await extractMenu([jpeg], { ...opts(post), model: 'claude-sonnet-5-5' });
    expect(JSON.parse(String((post.mock.calls[0] as unknown as [string, RequestInit])[1].body)).model).toBe('claude-sonnet-5-5');
  });

  it('turns the model’s failures into sentences for the owner, and never shows the key', async () => {
    const cases: [Response | Error, number, string][] = [
      [reply({}, 429), 429, 'ai_busy'], [reply({}, 529), 429, 'ai_busy'], [reply({}, 401), 503, 'ai_key_rejected'], [reply({}, 500), 502, 'ai_failed'],
      [new Error('connect ECONNREFUSED'), 502, 'ai_unreachable'],
      [ok(answer([]), { stop_reason: 'max_tokens' }), 422, 'too_long'], [ok(answer([]), { stop_reason: 'refusal' }), 422, 'ai_refused'],
      [new Response('<html>oops</html>', { status: 200 }), 502, 'ai_failed'],
      [reply({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Sure! Here is the menu' }] }), 502, 'ai_failed'],
    ];
    for (const [response, status, code] of cases) {
      const out = await extractMenu([jpeg], opts(vi.fn(async () => { if (response instanceof Error) throw response; return response; })));
      expect(out, code).toMatchObject({ ok: false, status, code });
      if (!out.ok) expect(out.error).not.toMatch(/test-key-123|sk-ant/);
    }
  });

  it('keeps what is usable of an answer: trims, drops nameless items, caps lengths and count', () => {
    const r = parseReading(answer([
      item({ name: '  Pizza   Margherita  ', price: ' 8,50 KM ' }), item({ name: '' }), null, item({ name: 'x'.repeat(300) }), item({ page: -3 }), item({ page: 2.5 }),
      item({ unsure: 'yes' }), item({ description: 'd'.repeat(900) }),
    ], { currency: ' km ', language: 'BS', notes: ['  a ', '', 'b'.repeat(500)] }))!;
    expect(r.items.map((i) => i.name.length)).toEqual([16, 120, 10, 10, 10, 10]);
    expect(r.items[0]).toMatchObject({ name: 'Pizza Margherita', price: '8,50 KM', page: 1, unsure: false });
    expect(r.items[2].page).toBeNull();
    expect(r.items[3].page).toBeNull();
    expect(r.items[4].unsure).toBe(false);
    expect(r.items[5].description.length).toBe(300);
    expect(r.currency).toBe('KM');
    expect(r.language).toBe('bs');
    expect(r.notes).toEqual(['a', 'b'.repeat(240)]);
    expect(parseReading(answer(Array.from({ length: MAX_ITEMS + 50 }, (_, i) => item({ name: `Dish ${i}` }))))!.items).toHaveLength(MAX_ITEMS);
    expect(parseReading('not json')).toBeNull();
    expect(parseReading({ items: 'nope' })).toBeNull();
    expect(parseReading(null)).toBeNull();
  });
});

describe('a runaway retry loop cannot run up a bill', () => {
  it('allows a restaurant so many readings in a window, then none until it passes, per restaurant', () => {
    let t = 0;
    const allowed = makeLimiter(3, 1000, () => t);
    expect([1, 2, 3, 4].map(() => allowed('luna'))).toEqual([true, true, true, false]);
    expect(allowed('other')).toBe(true);
    t = 1500;
    expect(allowed('luna')).toBe(true);
  });
});

describe('the function itself', () => {
  const fn = source('supabase/functions/menu-import-extract/index.ts');
  const lib = source('supabase/functions/menu-import-extract/extract.ts');

  it('is for admins only, decides the restaurant through the shared rule, and checks the caller’s token', () => {
    expect(fn).toContain('resolveAdminVenue(roles, namedVenue(body, req)');
    expect(fn).toMatch(/roles\.some\(\(r\) => r\.role === "admin"\)/);
    expect(fn).toContain('getClaims(');
    expect(fn).toMatch(/Admin access required/);
  });

  it('takes its key from an environment secret, and keeps none in the code', () => {
    expect(fn).toContain('secretText("ANTHROPIC_API_KEY")');
    expect(`${fn}${lib}`).not.toMatch(/sk-ant-[A-Za-z0-9]/);
    expect(`${fn}${lib}`).not.toMatch(/ANTHROPIC_API_KEY\s*=\s*["'][^"']/);
  });

  it('answers a missing key with a plain sentence, before reading anything', () => {
    expect(fn).toMatch(/code: "ai_not_configured"/);
    expect(fn.indexOf('ai_not_configured')).toBeLessThan(fn.indexOf('validateFiles(body.files)'));
    expect(fn).toMatch(/Excel, CSV, PDF and pasted text work without it/);
  });

  it('stores nothing and logs counts only', () => {
    expect(fn).not.toMatch(/\.storage|\.from\("[a-z_]+"\)\.(insert|upsert)/);
    // Two log lines in all: a line of counts, and a failure that names no data.
    const calls = fn.match(/console\.\w+\([^\n]*/g) ?? [];
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain('${sent.files.length} file(s), ${result.reading.items.length} dish(es), ${result.usage.input_tokens ?? "?"} in / ${result.usage.output_tokens ?? "?"} out');
    expect(calls[1]).toContain('error instanceof Error ? error.message : "unknown"');
  });
  it('is in config.toml with the JWT check on', () => {
    expect(source('supabase/config.toml')).toMatch(/\[functions\.menu-import-extract\]\s*\r?\nverify_jwt = true/);
  });
});
