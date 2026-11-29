import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import zlib from 'node:zlib';
import type { AddressInfo } from 'node:net';
import { GraderError } from '../../src/grader/errors.ts';
import { isBlockedIp, normaliseUrl, resolvePublic, type Resolver } from '../../src/grader/ssrf.ts';
import { safeFetch, USER_AGENT } from '../../src/grader/safe-fetch.ts';
import { runSiteCheck } from '../../src/grader/site-check.ts';
import { runSpeedCheck } from '../../src/grader/psi.ts';
import { fixture } from './helpers.ts';

const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return 'ok';
  } catch (e) {
    return e instanceof GraderError ? e.code : `other: ${e}`;
  }
};
const syncCode = (f: () => unknown) => code(Promise.resolve().then(f));

/** a resolver that answers from a table; anything else is NXDOMAIN */
const table = (t: Record<string, string[]>): Resolver => async (h) => {
  const a = t[h];
  if (!a) throw new GraderError('unreachable');
  return a.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
};
const PUBLIC_IP = '93.184.215.14';

// ---------------------------------------------------------------- URL normalisation

test('normaliseUrl: bare domains, lowercase host, no fragment, default path', () => {
  assert.equal(normaliseUrl('Example.COM').href, 'https://example.com/');
  assert.equal(normaliseUrl('  https://Www.Example.com./menu?x=1#top ').href, 'https://www.example.com/menu?x=1');
  assert.equal(normaliseUrl('http://example.com').href, 'http://example.com/');
  assert.equal(normaliseUrl('https://example.com:443/').href, 'https://example.com/');
  assert.equal(normaliseUrl('http://example.com:80').href, 'http://example.com/');
});

test('normaliseUrl refuses non-http schemes, credentials, other ports, long URLs, junk', async () => {
  for (const bad of [
    'ftp://example.com/', 'file:///etc/passwd', 'javascript:alert(1)', 'mailto:a@b.com', 'data:text/html,hi',
    'https://user:pass@example.com/', 'https://user@example.com/', 'https://example.com:8080/', 'http://example.com:443/',
    'example.com:22', 'https://' + 'a'.repeat(2040) + '.com/', '', '   ', 'https://', 'not a url at all', 'intranet',
  ]) {
    assert.equal(await syncCode(() => normaliseUrl(bad)), 'invalid_url', bad);
  }
});

test('blocked hostnames: localhost, *.localhost, *.internal, *.local', async () => {
  for (const h of ['localhost', 'LOCALHOST.', 'app.localhost', 'metadata.google.internal', 'printer.local', 'router.home.arpa']) {
    assert.equal(await code(resolvePublic(new URL(`https://${h}/`), { resolver: table({}) })), 'blocked_address', h);
  }
  assert.equal(await syncCode(() => normaliseUrl('localhost')), 'blocked_address');
});

// ---------------------------------------------------------------- IP ranges

test('blocked IPv4 ranges', () => {
  for (const ip of [
    '0.0.0.0', '0.1.2.3', '10.0.0.1', '10.255.255.255', '100.64.0.1', '100.127.255.254', '127.0.0.1', '127.8.9.10',
    '169.254.169.254', '169.254.0.1', '172.16.0.1', '172.31.255.255', '192.0.0.8', '192.0.2.1', '192.168.1.1',
    '198.18.0.1', '198.19.255.255', '198.51.100.7', '203.0.113.9', '224.0.0.1', '239.255.255.250', '240.0.0.1', '255.255.255.255',
  ]) assert.equal(isBlockedIp(ip), true, ip);
  for (const ip of ['8.8.8.8', '1.1.1.1', '93.184.215.14', '100.63.255.255', '100.128.0.0', '172.15.255.255', '172.32.0.0', '192.169.0.1', '198.17.255.255', '198.20.0.0'])
    assert.equal(isBlockedIp(ip), false, ip);
});

test('blocked IPv6 ranges, incl. mapped and NAT64 forms of private IPv4', () => {
  for (const ip of [
    '::', '::1', '[::1]', 'fc00::1', 'fd12:3456::1', 'fd00:ec2::254', 'fe80::1', 'fe80::1%eth0', 'febf::1', 'ff02::1',
    '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:10.0.0.1', '::ffff:169.254.169.254', '64:ff9b::127.0.0.1', '64:ff9b::a00:1',
    '2001:db8::1', '2002:7f00:1::', '2001:0:4136:e378::1', '::127.0.0.1', '64:ff9b:1::1',
  ]) assert.equal(isBlockedIp(ip), true, ip);
  for (const ip of ['2606:4700:4700::1111', '2a00:1450:4001:80b::200e', '::ffff:8.8.8.8', '64:ff9b::808:808', '2002:808:808::1'])
    assert.equal(isBlockedIp(ip), false, ip);
});

test('literal IP hosts in every spelling are refused', async () => {
  for (const u of [
    'http://127.0.0.1/', 'http://10.0.0.1/', 'http://169.254.169.254/latest/meta-data/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/',
    'http://0x7f000001/', 'http://2130706433/', 'http://0177.0.0.1/', 'http://127.1/', 'http://0/', 'http://[fd00:ec2::254]/',
    'http://[::ffff:a9fe:a9fe]/', '0x7f.1',
  ]) {
    assert.equal(await code(resolvePublic(normaliseUrl(u))), 'blocked_address', u);
    assert.equal(await code(safeFetch(u)), 'blocked_address', u);
  }
});

test('a hostname resolving to a private address is refused, even if only one of its records is', async () => {
  const resolver = table({
    'evil.test': ['10.0.0.5'],
    'mixed.test': [PUBLIC_IP, '127.0.0.1'],
    'v6.test': [PUBLIC_IP, '::1'],
    'meta.test': ['169.254.169.254'],
    'mapped.test': ['::ffff:192.168.0.1'],
    'ok.test': [PUBLIC_IP, '2606:4700:4700::1111'],
  });
  for (const h of ['evil.test', 'mixed.test', 'v6.test', 'meta.test', 'mapped.test']) {
    assert.equal(await code(resolvePublic(new URL(`https://${h}/`), { resolver })), 'blocked_address', h);
  }
  assert.deepEqual(await resolvePublic(new URL('https://ok.test/'), { resolver }), { address: PUBLIC_IP, family: 4 });
  assert.equal(await code(resolvePublic(new URL('https://nxdomain.test/'), { resolver })), 'unreachable');
  assert.equal(await code(resolvePublic(new URL('https://empty.test/'), { resolver: async () => [] })), 'unreachable');
});

test('the speed check runs the same guard before asking Google', async () => {
  let called = false;
  const fetchImpl = (async () => {
    called = true;
    return new Response('{}');
  }) as typeof fetch;
  assert.equal(await code(runSpeedCheck('http://127.0.0.1/', { fetchImpl })), 'blocked_address');
  assert.equal(await code(runSpeedCheck('https://evil.test/', { fetchImpl, resolver: table({ 'evil.test': ['10.1.1.1'] }) })), 'blocked_address');
  assert.equal(await code(runSpeedCheck('ftp://x.test/', { fetchImpl })), 'invalid_url');
  assert.equal(called, false);
});

// ---------------------------------------------------------------- live local server

let server: http.Server;
let port = 0;
const seen: Array<{ url: string; ua: string; host: string }> = [];
const bigText = 'x'.repeat(3 * 1024 * 1024);

before(async () => {
  server = http.createServer((req, res) => {
    seen.push({ url: req.url ?? '', ua: String(req.headers['user-agent']), host: String(req.headers.host) });
    const u = req.url ?? '/';
    const html = (body: string | Buffer, extra: Record<string, string> = {}) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...extra });
      res.end(body);
    };
    if (u === '/to-loopback') return res.writeHead(302, { Location: 'http://127.0.0.1/secret' }).end();
    if (u === '/to-metadata') return res.writeHead(301, { Location: 'http://169.254.169.254/latest/meta-data/' }).end();
    if (u === '/to-private-name') return res.writeHead(307, { Location: 'http://internal-db.test/' }).end();
    if (u === '/to-v6') return res.writeHead(308, { Location: 'http://[::ffff:127.0.0.1]/' }).end();
    if (u === '/to-ftp') return res.writeHead(302, { Location: 'ftp://public.test/' }).end();
    if (u.startsWith('/loop')) {
      const n = Number(u.slice(5) || 0);
      return res.writeHead(302, { Location: `/loop/${n + 1}` }).end();
    }
    if (u === '/hop1') return res.writeHead(301, { Location: '/hop2' }).end();
    if (u === '/hop2') return res.writeHead(302, { Location: '/final' }).end();
    if (u === '/final') return html('<html><body>final</body></html>');
    if (u === '/gzip') return html(zlib.gzipSync('<html><body>gzipped café</body></html>'), { 'Content-Encoding': 'gzip' });
    if (u === '/br') return html(zlib.brotliCompressSync('<html><body>brotli</body></html>'), { 'Content-Encoding': 'br' });
    if (u === '/deflate') return html(zlib.deflateSync('<html><body>deflate</body></html>'), { 'Content-Encoding': 'deflate' });
    if (u === '/big') return html(bigText);
    if (u === '/bomb') return html(zlib.gzipSync(Buffer.alloc(20 * 1024 * 1024)), { 'Content-Encoding': 'gzip' });
    if (u === '/slow') return; // never answers
    if (u === '/pdf') {
      res.writeHead(200, { 'Content-Type': 'application/pdf' });
      return res.end('%PDF-1.4');
    }
    if (u === '/missing') return res.writeHead(404, { 'Content-Type': 'text/html' }).end('nope');
    if (u === '/latin1') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=iso-8859-1' });
      return res.end(Buffer.from('<html><head><title>Caf\xe9 M\xfcller</title></head></html>', 'latin1'));
    }
    // the restaurant site for the end-to-end check
    if (u === '/') return html(fixture('good.html'));
    if (u === '/robots.txt') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      return res.end(fixture('robots-good.txt').replace('https://www.trattoria-lucca.test/sitemap.xml', 'http://public.test/sitemap.xml'));
    }
    if (u === '/sitemap.xml') {
      res.writeHead(200, { 'Content-Type': 'application/xml', 'Content-Encoding': 'gzip' });
      return res.end(zlib.gzipSync(fixture('sitemap.xml')));
    }
    if (u === '/llms.txt') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      return res.end('# Trattoria Lucca\n> Italian restaurant in Leeds.\n');
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  port = (server.address() as AddressInfo).port;
});
after(() => {
  server.closeAllConnections();
  server.close();
});

/** public.test "resolves" to a public IP; the test-only connectOverride sends the socket to our local server */
const viaPublic = () => ({
  resolver: table({ 'public.test': [PUBLIC_IP], 'internal-db.test': ['10.0.0.7'] }),
  connectOverride: { address: '127.0.0.1', port },
});

test('a redirect from a public URL to a private address is refused on every hop', async () => {
  for (const path of ['/to-loopback', '/to-metadata', '/to-private-name', '/to-v6']) {
    const before = seen.length;
    assert.equal(await code(safeFetch(`http://public.test${path}`, viaPublic())), 'blocked_address', path);
    // the first hop was fetched, nothing after it
    assert.deepEqual(seen.slice(before).map((s) => s.url), [path]);
  }
  assert.equal(await code(safeFetch('http://public.test/to-ftp', viaPublic())), 'invalid_url');
  assert.equal(await code(runSiteCheck('http://public.test/to-loopback', viaPublic())), 'blocked_address');
});

test('redirects: followed up to 3, the 4th refused', async () => {
  const r = await safeFetch('http://public.test/hop1', viaPublic());
  assert.equal(r.status, 200);
  assert.equal(r.url, 'http://public.test/final');
  assert.equal(r.redirects, 2);
  assert.equal(await code(safeFetch('http://public.test/loop/0', viaPublic())), 'too_many_redirects');
});

test('User-Agent, Host header and SNI stay the hostname while the socket goes to the pinned IP', async () => {
  const before = seen.length;
  await safeFetch('http://public.test/final', viaPublic());
  const s = seen[before];
  assert.equal(s.ua, USER_AGENT);
  assert.ok(s.ua.startsWith('tirumi-site-check'));
  assert.ok(s.host.startsWith('public.test'));
});

test('gzip, br and deflate are decoded; decompressed size is capped', async () => {
  const opts = { allowPrivate: true };
  const base = `http://127.0.0.1:${port}`;
  assert.match((await safeFetch(base + '/gzip', opts)).body.toString(), /gzipped café/);
  assert.match((await safeFetch(base + '/br', opts)).body.toString(), /brotli/);
  assert.match((await safeFetch(base + '/deflate', opts)).body.toString(), /deflate/);
  assert.equal(await code(safeFetch(base + '/big', opts)), 'too_large');
  assert.equal(await code(safeFetch(base + '/bomb', opts)), 'too_large'); // 20 MB of zeros in a few KB of gzip
  const t = await safeFetch(base + '/big', { ...opts, maxBytes: 1000, truncate: true });
  assert.equal(t.body.length, 1000);
  assert.equal(t.truncated, true);
});

test('timeout, refused connection', async () => {
  assert.equal(await code(safeFetch(`http://127.0.0.1:${port}/slow`, { allowPrivate: true, timeoutMs: 300 })), 'timeout');
  assert.equal(await code(safeFetch('http://127.0.0.1:1/', { allowPrivate: true })), 'unreachable');
});

test('runSiteCheck: http_error, not_html, charset', async () => {
  const base = `http://127.0.0.1:${port}`;
  const e = await runSiteCheck(base + '/missing', { allowPrivate: true }).catch((x) => x);
  assert.ok(e instanceof GraderError);
  assert.equal(e.code, 'http_error');
  assert.equal(e.status, 404);
  assert.equal(await code(runSiteCheck(base + '/pdf', { allowPrivate: true })), 'not_html');
  const r = await runSiteCheck(base + '/latin1', { allowPrivate: true });
  assert.equal(r.checks.find((c) => c.id === 'title')?.value, 'Café Müller'.length);
});

test('runSiteCheck end to end: page, robots.txt, gzipped sitemap from the Sitemap line, llms.txt', async () => {
  const r = await runSiteCheck('http://public.test', viaPublic());
  assert.equal(r.kind, 'site');
  assert.equal(r.url, 'http://public.test/');
  assert.equal(r.finalUrl, 'http://public.test/');
  const s = Object.fromEntries(r.checks.map((c) => [c.id, c.status]));
  assert.equal(s.robots, 'pass');
  assert.equal(s.sitemap, 'pass');
  assert.equal(s['llms-txt'], 'pass');
  assert.equal(s.https, 'fail'); // served over http
  assert.equal(s['mixed-content'], 'skip');
  assert.equal(r.checks.length, 21);
});
