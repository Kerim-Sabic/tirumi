/**
 * @vitest-environment node
 *
 * The guest CRM's channels, the part that is not SQL: what a WhatsApp or e-mail
 * message looks like on the wire, the sandbox that stands in for sending
 * (phase 1 sends nothing), the price estimate, Meta's webhook signature, and
 * how its payloads are read.
 *
 * What must hold: a template message when there is an approved template and a
 * text (24-hour window only) when there is not; every e-mail carries the
 * one-click unsubscribe headers; the sandbox never calls the network and
 * CRM_SEND_MODE=live cannot change that; a webhook is trusted only with a
 * correct signature; a STOP is recognised in each spelling, even when its
 * letters look like a code; and a bad message in a batch fails by itself.
 */
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  adapterFor, buildEmailPayload, buildWhatsAppPayload, dispatchClaimed, emailAdapter, parseClaimedMessage,
  validateEmailPayload, validateWhatsAppPayload, whatsappAdapter,
  type OutboundMessage, type SendResult,
} from '../functions/crm-send/adapters';
import { estimatePrice, sandboxSend, sendMode } from '../functions/crm-send/sandbox';
import {
  extractCode, isStop, parseWhatsAppWebhook, subscriptionReply, toE164, verifySignature,
} from '../functions/crm-whatsapp-webhook/parse';

const PHONE = '+38761000000';
const BUSINESS = '38761000111';
const SECRET = 'test-app-secret-not-real';

const message = (over: Partial<OutboundMessage> = {}): OutboundMessage => ({
  send_id: '00000000-0000-4000-8000-000000000001',
  venue_id: '00000000-0000-4000-8000-0000000000a1',
  venue_slug: 'fixture-venue',
  channel: 'whatsapp',
  purpose: 'marketing',
  template: 'welcome',
  to: PHONE,
  body: 'Zdravo Amra,\nhvala na posjeti!\nZa odjavu odgovorite STOP.',
  language: 'bs',
  first_marketing: true,
  provider_template: null,
  unsubscribe_url: null,
  ...over,
});

const emailMessage = (over: Partial<OutboundMessage> = {}): OutboundMessage =>
  message({
    channel: 'email', to: 'guest@example.test', unsubscribe_url: 'https://app.example/u/abc123',
    body: 'Hvala na posjeti!\n\nOdjava: https://app.example/u/abc123', ...over,
  });

const sign = (body: string, secret = SECRET) => `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;

afterEach(() => { vi.unstubAllGlobals(); });

describe('WhatsApp payloads (Meta Cloud API v23, /messages)', () => {
  it('is a template message when the message has an approved template', () => {
    const { payload, window_only } = buildWhatsAppPayload(message({ provider_template: 'crm_welcome' }));
    expect(window_only).toBe(false);
    expect(payload).toEqual({
      messaging_product: 'whatsapp', recipient_type: 'individual', to: '38761000000', type: 'template',
      template: {
        name: 'crm_welcome',
        // Meta has no Bosnian: Croatian is what Bosnian readers read as their own.
        language: { code: 'hr' },
        // One variable carries the whole text; a variable holds no line break.
        components: [{ type: 'body', parameters: [{ type: 'text', text: 'Zdravo Amra, hvala na posjeti! Za odjavu odgovorite STOP.' }] }],
      },
    });
    expect(validateWhatsAppPayload(payload)).toBeNull();
  });

  it('is a text message, marked as allowed only inside the 24-hour window, when it has none', () => {
    const { payload, window_only } = buildWhatsAppPayload(message({ language: 'en' }));
    expect(window_only).toBe(true);
    expect(payload).toEqual({
      messaging_product: 'whatsapp', recipient_type: 'individual', to: '38761000000', type: 'text',
      text: { preview_url: false, body: 'Zdravo Amra,\nhvala na posjeti!\nZa odjavu odgovorite STOP.' },
    });
    expect(validateWhatsAppPayload(payload)).toBeNull();
  });

  it('maps the guest\'s language to the language Meta knows', () => {
    const code = (language: OutboundMessage['language']) => {
      const { payload } = buildWhatsAppPayload(message({ language, provider_template: 't' }));
      return payload.type === 'template' ? payload.template.language.code : null;
    };
    expect([code('bs'), code('en'), code('ar')]).toEqual(['hr', 'en', 'ar']);
  });

  it('is refused by validation when Meta would refuse it', () => {
    const bad = (over: Partial<OutboundMessage>) => validateWhatsAppPayload(buildWhatsAppPayload(message(over)).payload);
    expect(bad({ to: '+123' })).toMatch(/phone number/);
    expect(bad({ body: '   ' })).toMatch(/empty/);
    expect(bad({ body: 'x'.repeat(4097) })).toMatch(/longer than 4096/);
    expect(bad({ provider_template: 'Not A Template' })).toMatch(/template name/);
    expect(bad({ provider_template: 'crm_welcome', body: 'x'.repeat(1025) })).toMatch(/longer than 1024/);
  });
});

describe('e-mail payloads', () => {
  it('carries the one-click unsubscribe headers (RFC 8058)', () => {
    const payload = buildEmailPayload(emailMessage(), { from: 'hello@sender.example' });
    expect(payload.headers).toEqual({
      'List-Unsubscribe': '<https://app.example/u/abc123>',
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    });
    expect(payload.from).toBe('hello@sender.example');
    expect(payload.to).toBe('guest@example.test');
    expect(payload.subject).toBe('Hvala na posjeti!');
    expect(payload.text).toBe('Hvala na posjeti!\n\nOdjava: https://app.example/u/abc123');
    expect(payload.html).toContain('Hvala na posjeti!');
    expect(validateEmailPayload(payload, 'marketing')).toBeNull();
  });

  it('escapes the text in its HTML copy and lays Arabic out right to left', () => {
    const payload = buildEmailPayload(emailMessage({ language: 'ar', body: 'a <b>&</b> "c"' }));
    expect(payload.html).toBe('<div dir="rtl">a &lt;b&gt;&amp;&lt;/b&gt; &quot;c&quot;</div>');
  });

  it('is never a marketing e-mail without an unsubscribe address, and never one with a line break in a header', () => {
    const noLink = buildEmailPayload(emailMessage({ unsubscribe_url: null }));
    expect(noLink.headers).toEqual({});
    expect(validateEmailPayload(noLink, 'marketing')).toMatch(/unsubscribe/);
    expect(validateEmailPayload(noLink, 'loyalty_service')).toBeNull();
    expect(validateEmailPayload(buildEmailPayload(emailMessage({ unsubscribe_url: 'http://app.example/u/x' })), 'marketing')).toMatch(/https/);
    expect(validateEmailPayload(buildEmailPayload(emailMessage({ to: 'a@b.test\r\nBcc: c@d.test' })), 'marketing')).toMatch(/line break/);
    expect(validateEmailPayload(buildEmailPayload(emailMessage({ to: 'not-an-address' })), 'marketing')).toMatch(/e-mail address/);
  });

  it('gets a subject of a sensible length from the first line', () => {
    const subject = buildEmailPayload(emailMessage({ body: `${'Riječ '.repeat(30)}\nostatak` })).subject;
    expect(subject.length).toBeLessThanOrEqual(70);
    expect(subject.endsWith('…')).toBe(true);
  });
});

describe('the sandbox', () => {
  it('never calls fetch, and answers sent with a sandbox id', async () => {
    const fetchStub = vi.fn(() => { throw new Error('the network was used'); });
    vi.stubGlobal('fetch', fetchStub);

    const whatsapp = await sandboxSend(message({ provider_template: 'crm_welcome' }));
    expect(whatsapp).toMatchObject({ status: 'sent', sandbox: true, error: null, currency: 'EUR', price_minor: 5 });
    expect(whatsapp.provider_message_id).toMatch(/^sandbox-whatsapp-[0-9a-f]{16}$/);

    const email = await sandboxSend(emailMessage());
    expect(email).toMatchObject({ status: 'sent', sandbox: true, error: null, currency: 'EUR', price_minor: 0 });
    expect(email.provider_message_id).toMatch(/^sandbox-email-[0-9a-f]{16}$/);

    expect(fetchStub).not.toHaveBeenCalled();
  });

  it('has no network call in its source, and no live path to switch on', () => {
    for (const file of ['adapters.ts', 'sandbox.ts', 'index.ts']) {
      const source = readFileSync(new URL(`../functions/crm-send/${file}`, import.meta.url), 'utf8');
      expect(source, file).not.toMatch(/\bfetch\b/);
      expect(source, file).not.toMatch(/graph\.facebook\.com/);
      expect(source, file).not.toMatch(/XMLHttpRequest|WebSocket|Deno\.connect/);
    }
  });

  it('gives each message its own id (the random part can be pinned for a test)', async () => {
    const a = await sandboxSend(message());
    const b = await sandboxSend(message());
    expect(a.provider_message_id).not.toBe(b.provider_message_id);
    expect((await sandboxSend(message(), { random: () => 'fixed' })).provider_message_id).toBe('sandbox-whatsapp-fixed');
  });

  it('fails, with the reason, a message its channel would refuse', async () => {
    expect(await sandboxSend(message({ to: 'nonsense' }))).toEqual({
      status: 'failed', provider_message_id: null, price_minor: null, currency: null, error: 'recipient is not a phone number', sandbox: true,
    });
    expect((await sandboxSend(emailMessage({ unsubscribe_url: null }))).error).toMatch(/unsubscribe/);
  });

  it('is in sandbox mode whatever the environment says', () => {
    const log = vi.fn();
    expect(sendMode({}, log)).toBe('sandbox');
    expect(sendMode({ CRM_SEND_MODE: 'sandbox' }, log)).toBe('sandbox');
    expect(log).not.toHaveBeenCalled();

    expect(sendMode({ CRM_SEND_MODE: 'live' }, log)).toBe('sandbox');
    expect(sendMode((name) => (name === 'CRM_SEND_MODE' ? ' LIVE ' : undefined), log)).toBe('sandbox');
    expect(log).toHaveBeenCalledTimes(2);
    expect(log.mock.calls[0][0]).toMatch(/live sending is not enabled in phase 1/);
  });

  it('is what a send does even with CRM_SEND_MODE=live in the process environment', async () => {
    vi.stubEnv('CRM_SEND_MODE', 'live');
    vi.stubGlobal('fetch', () => { throw new Error('the network was used'); });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(sendMode(process.env)).toBe('sandbox');
    expect((await sandboxSend(message())).provider_message_id).toMatch(/^sandbox-/);
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });
});

describe('the price estimate (Meta EUR rate card, effective 2026-10-01), in euro cents', () => {
  const price = (to: string, purpose: 'marketing' | 'loyalty_service') => estimatePrice('whatsapp', purpose, to);

  it('is 0.0500 EUR for marketing in BiH, Montenegro and Kosovo: 5 cents', () => {
    for (const to of ['+38761000000', '+38267000000', '+38344000000']) expect(price(to, 'marketing')).toEqual({ price_minor: 5, currency: 'EUR' });
  });

  it('is 0.0712 EUR for marketing in HR, RS, SI, MK and AL: 7 cents', () => {
    for (const to of ['+38591000000', '+38164000000', '+38631000000', '+38970000000', '+35567000000']) {
      expect(price(to, 'marketing')).toEqual({ price_minor: 7, currency: 'EUR' });
    }
  });

  it('is 0.0064 EUR for a utility/service message in BiH, ME and XK, rounded half up to 1 cent', () => {
    for (const to of ['+38761000000', '+38267000000', '+38344000000']) expect(price(to, 'loyalty_service')).toEqual({ price_minor: 1, currency: 'EUR' });
  });

  it('is 0.0175 EUR for a utility/service message in HR, RS, SI, MK and AL, rounded half up to 2 cents', () => {
    for (const to of ['+38591000000', '+38164000000', '+38631000000', '+38970000000', '+35567000000']) {
      expect(price(to, 'loyalty_service')).toEqual({ price_minor: 2, currency: 'EUR' });
    }
  });

  it('is priced at the higher group for any other country, so it never under-counts, and is nothing for e-mail', () => {
    expect(price('+4915100000000', 'marketing').price_minor).toBe(7);
    expect(price('+4915100000000', 'loyalty_service').price_minor).toBe(2);
    expect(estimatePrice('email', 'marketing', 'guest@example.test')).toEqual({ price_minor: 0, currency: 'EUR' });
  });
});

describe('the webhook signature', () => {
  const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });

  it('is true for the HMAC-SHA256 of the raw body under the app secret', async () => {
    expect(await verifySignature(body, sign(body), SECRET)).toBe(true);
    expect(await verifySignature(new TextEncoder().encode(body), sign(body).toUpperCase().replace('SHA256=', 'sha256='), SECRET)).toBe(true);
  });

  it('is false for a wrong secret, a changed body, or a header that is not a signature', async () => {
    expect(await verifySignature(body, sign(body, 'another-secret'), SECRET)).toBe(false);
    expect(await verifySignature(`${body} `, sign(body), SECRET)).toBe(false);
    expect(await verifySignature(body, 'sha256=abc', SECRET)).toBe(false);
    expect(await verifySignature(body, 'sha256=' + 'zz'.repeat(32), SECRET)).toBe(false);
    expect(await verifySignature(body, sign(body).replace('sha256=', 'sha1='), SECRET)).toBe(false);
    expect(await verifySignature(body, sign(body).slice(7), SECRET)).toBe(false);
  });

  it('is false when the header or the secret is missing', async () => {
    expect(await verifySignature(body, null, SECRET)).toBe(false);
    expect(await verifySignature(body, undefined, SECRET)).toBe(false);
    expect(await verifySignature(body, '', SECRET)).toBe(false);
    expect(await verifySignature(body, sign(body, ''), '')).toBe(false);
    expect(await verifySignature(body, sign(body), undefined)).toBe(false);
  });
});

describe('Meta\'s subscription check', () => {
  const query = (params: Record<string, string>) => new URLSearchParams(params);

  it('echoes the challenge when the mode and the token are right', () => {
    expect(subscriptionReply(query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'chosen-token', 'hub.challenge': '1158201444' }), 'chosen-token'))
      .toEqual({ status: 200, body: '1158201444' });
  });

  it('is 403 for a wrong or missing token, another mode, no challenge, or no token configured', () => {
    const ok = { 'hub.mode': 'subscribe', 'hub.verify_token': 'chosen-token', 'hub.challenge': 'c' };
    expect(subscriptionReply(query({ ...ok, 'hub.verify_token': 'wrong' }), 'chosen-token')).toEqual({ status: 403 });
    expect(subscriptionReply(query({ ...ok, 'hub.verify_token': 'chosen-token-and-more' }), 'chosen-token')).toEqual({ status: 403 });
    expect(subscriptionReply(query({ 'hub.mode': 'subscribe', 'hub.challenge': 'c' }), 'chosen-token')).toEqual({ status: 403 });
    expect(subscriptionReply(query({ ...ok, 'hub.mode': 'unsubscribe' }), 'chosen-token')).toEqual({ status: 403 });
    expect(subscriptionReply(query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'chosen-token' }), 'chosen-token')).toEqual({ status: 403 });
    // No token set on our side: nothing matches, not even an empty one.
    expect(subscriptionReply(query({ 'hub.mode': 'subscribe', 'hub.challenge': 'c' }), '')).toEqual({ status: 403 });
    expect(subscriptionReply(query({ ...ok, 'hub.verify_token': '' }), undefined)).toEqual({ status: 403 });
  });
});

describe('reading a webhook', () => {
  /** The shape Meta posts: entry > changes > value, with metadata, then messages and/or statuses. */
  const webhook = (value: Record<string, unknown>) => ({
    object: 'whatsapp_business_account',
    entry: [{ id: '100000000000000', changes: [{ field: 'messages', value: {
      messaging_product: 'whatsapp',
      metadata: { display_phone_number: BUSINESS, phone_number_id: '200000000000000' },
      ...value,
    } }] }],
  });
  const inbound = (msg: Record<string, unknown>) => webhook({
    contacts: [{ profile: { name: 'Test Guest' }, wa_id: '38761000000' }],
    messages: [{ from: '38761000000', id: 'wamid.IN1', timestamp: '1790000000', ...msg }],
  });
  const textMessage = (body: string) => inbound({ type: 'text', text: { body } });

  it('reads a text message with a code as a code, with the sender in E.164 and the business number in digits', () => {
    expect(parseWhatsAppWebhook(textMessage('K7Q2XA'))).toEqual([
      { kind: 'code', from: PHONE, code: 'K7Q2XA', business_number: BUSINESS },
    ]);
    expect(parseWhatsAppWebhook(textMessage('Moj kod: K7Q2XA'))).toMatchObject([{ kind: 'code', code: 'K7Q2XA' }]);
  });

  it('reads a business number written with a plus and spaces as digits', () => {
    const body = textMessage('K7Q2XA');
    body.entry[0].changes[0].value.metadata.display_phone_number = '+387 61 000 111';
    expect(parseWhatsAppWebhook(body)).toMatchObject([{ business_number: BUSINESS }]);
  });

  it('reads STOP in several spellings', () => {
    const stops = ['STOP', 'stop', ' Stop ', 'STOP ALL', 'stop   all', 'Unsubscribe', 'ODJAVA', 'odjavi', 'Odjavi me', 'PREKINI', 'إلغاء', 'stop.', 'STOP!'];
    for (const word of stops) {
      expect(parseWhatsAppWebhook(textMessage(word)), word).toEqual([{ kind: 'stop', from: PHONE, business_number: BUSINESS }]);
    }
  });

  it('does not take a sentence for a STOP, nor a STOP for a code', () => {
    expect(parseWhatsAppWebhook(textMessage('Please do not stop the loyalty program'))).toEqual([{ kind: 'other' }]);
    expect(parseWhatsAppWebhook(textMessage('hvala'))).toEqual([{ kind: 'other' }]);
    // ODJAVA and ODJAVI have six capitals, like a code: they are STOPs.
    for (const word of ['ODJAVA', 'ODJAVI']) expect(parseWhatsAppWebhook(textMessage(word))[0].kind).toBe('stop');
  });

  it('reads a delivered status', () => {
    const body = webhook({ statuses: [{ id: 'wamid.OUT1', status: 'delivered', timestamp: '1790000100', recipient_id: '38761000000' }] });
    expect(parseWhatsAppWebhook(body)).toEqual([{ kind: 'status', provider_message_id: 'wamid.OUT1', status: 'delivered', error: null }]);
  });

  it('reads a failed status with Meta\'s error', () => {
    const body = webhook({ statuses: [{
      id: 'wamid.OUT2', status: 'failed', timestamp: '1790000100', recipient_id: '38761000000',
      errors: [{ code: 131026, title: 'Message undeliverable', message: 'Message undeliverable', error_data: { details: 'Message Undeliverable.' } }],
    }] });
    expect(parseWhatsAppWebhook(body)).toEqual([
      { kind: 'status', provider_message_id: 'wamid.OUT2', status: 'failed', error: '131026 Message undeliverable' },
    ]);
  });

  it('reads sent and read statuses, and ignores a status it does not track', () => {
    const body = webhook({ statuses: [
      { id: 'wamid.A', status: 'sent', timestamp: '1', recipient_id: '38761000000' },
      { id: 'wamid.B', status: 'read', timestamp: '2', recipient_id: '38761000000' },
      { id: 'wamid.C', status: 'deleted', timestamp: '3', recipient_id: '38761000000' },
    ] });
    expect(parseWhatsAppWebhook(body)).toEqual([
      { kind: 'status', provider_message_id: 'wamid.A', status: 'sent', error: null },
      { kind: 'status', provider_message_id: 'wamid.B', status: 'read', error: null },
      { kind: 'other' },
    ]);
  });

  it('reads a message that is not text as other', () => {
    expect(parseWhatsAppWebhook(inbound({ type: 'image', image: { id: 'media-1', mime_type: 'image/jpeg' } }))).toEqual([{ kind: 'other' }]);
    expect(parseWhatsAppWebhook(inbound({ type: 'reaction', reaction: { emoji: '👍' } }))).toEqual([{ kind: 'other' }]);
  });

  it('reads every event of a batch, in order, and nothing from a body that is not a webhook', () => {
    const body = webhook({
      messages: [
        { from: '38761000000', id: 'wamid.1', timestamp: '1', type: 'text', text: { body: 'STOP' } },
        { from: '38761000001', id: 'wamid.2', timestamp: '2', type: 'text', text: { body: 'kod K7Q2XA' } },
      ],
      statuses: [{ id: 'wamid.OUT3', status: 'sent', timestamp: '3', recipient_id: '38761000002' }],
    });
    expect(parseWhatsAppWebhook(body).map((e) => e.kind)).toEqual(['stop', 'code', 'status']);
    for (const junk of [null, undefined, 'text', 42, [], {}, { entry: 'x' }, { entry: [null, { changes: 'x' }] }]) {
      expect(parseWhatsAppWebhook(junk)).toEqual([]);
    }
  });

  it('is what the WhatsApp adapter reads, and the e-mail adapter has nothing to read', () => {
    const body = textMessage('K7Q2XA');
    const opts = { send: async (): Promise<SendResult> => { throw new Error('not used'); } };
    expect(whatsappAdapter(opts).parseWebhook(body)).toEqual(parseWhatsAppWebhook(body));
    expect(emailAdapter(opts).parseWebhook(body)).toEqual([]);
  });
});

describe('the code a guest sends back', () => {
  it('picks the code inside a sentence', () => {
    expect(extractCode('Moj kod: K7Q2XA')).toBe('K7Q2XA');
    expect(extractCode('K7Q2XA')).toBe('K7Q2XA');
    expect(extractCode('  kod K7Q2XA, hvala\n')).toBe('K7Q2XA');
    expect(extractCode('123456')).toBe('123456');
  });

  it('ignores lowercase words, and anything longer or shorter than six', () => {
    expect(extractCode('Moj kod je ovdje, hvala lijepa')).toBeNull();
    expect(extractCode('kodovi poslano')).toBeNull();
    expect(extractCode('K7Q2X')).toBeNull();
    expect(extractCode('K7Q2XAB')).toBeNull();
    expect(extractCode('')).toBeNull();
    expect(extractCode(null)).toBeNull();
  });

  it('is a STOP only when the whole message is one', () => {
    expect(isStop('STOP')).toBe(true);
    expect(isStop('')).toBe(false);
    expect(isStop(null)).toBe(false);
    expect(isStop('stop it')).toBe(false);
  });

  it('turns the digits Meta gives into E.164', () => {
    expect(toE164('38761000000')).toBe('+38761000000');
    expect(toE164('+38761000000')).toBe('+38761000000');
    expect(toE164(38761000000)).toBe('+38761000000');
    expect(toE164('')).toBe('');
    expect(toE164(undefined)).toBe('');
  });
});

describe('the adapters', () => {
  const sent: SendResult = { status: 'sent', provider_message_id: 'x', price_minor: 5, currency: 'EUR', error: null, sandbox: true };
  const opts = { send: vi.fn(async () => sent) };

  it('are chosen by channel, and an unknown channel throws', () => {
    expect(adapterFor('whatsapp', opts).channel).toBe('whatsapp');
    expect(adapterFor('email', opts).channel).toBe('email');
    expect(() => adapterFor('sms', opts)).toThrow(/no adapter for channel "sms"/);
    expect(() => adapterFor('viber', opts)).toThrow(/viber/);
    expect(() => adapterFor('', opts)).toThrow();
  });

  it('hand a message of their own channel to the sender, and refuse one of another', async () => {
    expect(await adapterFor('whatsapp', opts).send(message())).toBe(sent);
    const refused = await adapterFor('whatsapp', opts).send(emailMessage());
    expect(refused).toMatchObject({ status: 'failed', error: 'whatsapp adapter was given a email message' });
    expect(opts.send).toHaveBeenCalledTimes(1);
  });
});

describe('what crm_claim_sends returns', () => {
  const item = (over: Record<string, unknown> = {}) => ({ ...message(), ...over });

  it('is read into a message, with the optional parts null when absent', () => {
    expect(parseClaimedMessage(item())).toEqual(message());
    expect(parseClaimedMessage(item({ provider_template: '', unsubscribe_url: undefined, first_marketing: undefined })))
      .toMatchObject({ provider_template: null, unsubscribe_url: null, first_marketing: false });
  });

  it('is null when anything an adapter needs is missing or unknown', () => {
    for (const over of [{ send_id: undefined }, { to: undefined }, { body: undefined }, { channel: 'sms' }, { purpose: 'other' }, { language: 'fr' }]) {
      expect(parseClaimedMessage(item(over)), JSON.stringify(over)).toBeNull();
    }
    expect(parseClaimedMessage(null)).toBeNull();
    expect(parseClaimedMessage('x')).toBeNull();
  });
});

describe('sending a claimed batch', () => {
  const ok: SendResult = { status: 'sent', provider_message_id: 'sandbox-whatsapp-1', price_minor: 5, currency: 'EUR', error: null, sandbox: true };

  it('sends each message, reports each outcome, and counts', async () => {
    const record = vi.fn(async () => {});
    const send = vi.fn(async (msg: OutboundMessage) => (msg.send_id === 'bad' ? { ...ok, status: 'failed' as const, error: 'refused' } : ok));
    const summary = await dispatchClaimed(
      [message({ send_id: 'a' }), message({ send_id: 'bad' }), emailMessage({ send_id: 'c' })],
      { opts: { send }, record },
    );
    expect(summary).toEqual({ claimed: 3, sent: 2, failed: 1, unrecorded: 0 });
    expect(record.mock.calls.map((c) => c as unknown[])).toEqual([
      ['a', ok], ['bad', { ...ok, status: 'failed', error: 'refused' }], ['c', ok],
    ]);
  });

  it('fails a message that throws, or is incomplete, or is of an unknown channel, without stopping the rest', async () => {
    const record = vi.fn(async () => {});
    const send = vi.fn(async (msg: OutboundMessage) => { if (msg.send_id === 'boom') throw new Error('adapter broke'); return ok; });
    const summary = await dispatchClaimed(
      [message({ send_id: 'boom' }), { send_id: 'half', channel: 'whatsapp' }, { ...message({ send_id: 'sms' }), channel: 'sms' }, message({ send_id: 'fine' })],
      { opts: { send }, record },
    );
    expect(summary).toEqual({ claimed: 4, sent: 1, failed: 3, unrecorded: 0 });
    const byId = Object.fromEntries(record.mock.calls.map((c) => c as unknown as [string, SendResult]));
    expect(byId.boom).toMatchObject({ status: 'failed', error: 'adapter broke' });
    expect(byId.half).toMatchObject({ status: 'failed', error: 'claimed message is incomplete' });
    expect(byId.sms).toMatchObject({ status: 'failed', error: 'claimed message is incomplete' });
    expect(byId.fine).toEqual(ok);
  });

  it('counts an outcome it could not write back, and an item with no id to write it to', async () => {
    const record = vi.fn(async () => { throw new Error('database down'); });
    const summary = await dispatchClaimed([message({ send_id: 'a' }), { nothing: true }], { opts: { send: async () => ok }, record });
    expect(summary).toEqual({ claimed: 2, sent: 1, failed: 1, unrecorded: 2 });
  });

  it('is an empty batch when nothing was claimed', async () => {
    const deps = { opts: { send: async () => ok }, record: async () => {} };
    for (const none of [[], null, undefined]) expect(await dispatchClaimed(none, deps)).toEqual({ claimed: 0, sent: 0, failed: 0, unrecorded: 0 });
  });

  it('goes through the sandbox end to end with no network', async () => {
    vi.stubGlobal('fetch', () => { throw new Error('the network was used'); });
    const record = vi.fn(async () => {});
    const summary = await dispatchClaimed(
      [message({ send_id: 'w' }), emailMessage({ send_id: 'e' }), emailMessage({ send_id: 'x', unsubscribe_url: null })],
      { opts: { send: (msg) => sandboxSend(msg) }, record },
    );
    expect(summary).toEqual({ claimed: 3, sent: 2, failed: 1, unrecorded: 0 });
    const results = record.mock.calls.map((c) => c as unknown as [string, SendResult]);
    expect(results.every(([, r]) => r.sandbox)).toBe(true);
  });
});
