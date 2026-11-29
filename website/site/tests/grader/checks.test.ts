import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHECKS, scoreOf, type CheckId } from '../../src/grader/contract.ts';
import { countPrices, countWords, runSiteChecks, SITE_CHECK_IDS } from '../../src/grader/checks.ts';
import { check, fixture, page } from './helpers.ts';

const status = (r: ReturnType<typeof check>) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.status]));

test('every site check id is emitted exactly once, nothing else', () => {
  for (const f of ['good.html', 'mid.html', 'bad.html', 'schema-partial.html']) {
    const results = runSiteChecks({ url: 'https://x.test/', html: fixture(f), robotsTxt: null, sitemapFound: false, llmsTxtFound: false });
    assert.deepEqual(results.map((r) => r.id).sort(), [...SITE_CHECK_IDS].sort(), f);
    for (const r of results) assert.equal(CHECKS[r.id].source, 'site');
  }
});

test('good.html: everything passes', () => {
  const r = check({ html: fixture('good.html'), robotsTxt: fixture('robots-good.txt'), sitemapFound: true, llmsTxtFound: true });
  assert.deepEqual(Object.values(r).filter((c) => c.status !== 'pass'), []);
  assert.equal(r.title.value, 45);
  assert.equal(r.h1.value, 1);
  assert.equal(r['schema-fields'].value, 6);
  assert.ok(r['menu-text'].value! >= 5);
  assert.ok(r['raw-content'].value! >= 150);
  assert.ok(r.schema.items!.includes('Restaurant') && r.schema.items!.includes('WebSite'));
  assert.equal(scoreOf(Object.values(r)).total, 100);
});

test('mid.html: the improve cases', () => {
  const r = check({ url: 'https://www.cafe-lindenhof.test/', html: fixture('mid.html'), robotsTxt: '', sitemapFound: false });
  const s = status(r);
  assert.equal(s.title, 'improve'); // over 65 chars
  assert.ok(r.title.value! > 65);
  assert.equal(s.description, 'improve'); // under 50
  assert.equal(r.description.value, 17);
  assert.equal(s.h1, 'improve');
  assert.equal(r.h1.value, 2);
  assert.equal(s.canonical, 'improve');
  assert.deepEqual(r.canonical.items, ['cafe-lindenhof.example-builder.test']);
  assert.equal(s.indexable, 'pass');
  assert.equal(s.sitemap, 'improve');
  assert.equal(s.robots, 'pass'); // an empty robots.txt allows all
  assert.equal(s.schema, 'improve'); // Organization only
  assert.deepEqual(r.schema.items, ['Organization']);
  assert.equal(s['schema-fields'], 'fail'); // no business node
  assert.deepEqual(r['schema-fields'].items, ['name', 'address', 'telephone', 'openingHours', 'hasMenu', 'servesCuisine']);
  assert.equal(s['menu-text'], 'improve');
  assert.deepEqual(r['menu-text'].items, ['pdf']);
  assert.equal(s['call-link'], 'improve');
  assert.equal(s['map-link'], 'improve');
  assert.equal(s['booking-link'], 'improve');
  assert.equal(s.viewport, 'improve'); // maximum-scale=1
  assert.equal(s['lang-attr'], 'improve');
  assert.equal(s.alternates, 'improve');
  assert.equal(s['raw-content'], 'improve');
  assert.equal(s['llms-txt'], 'improve');
  assert.equal(s.https, 'pass');
  assert.equal(s['mixed-content'], 'improve');
  assert.deepEqual(r['mixed-content'].items, ['cdn.old-host.test', 'tracker.old-host.test']);
});

test('bad.html on http: the fail cases', () => {
  const r = check({ url: 'http://grill.test/', html: fixture('bad.html'), robotsTxt: fixture('robots-block-all.txt') });
  const s = status(r);
  assert.equal(s.title, 'fail');
  assert.equal(s.description, 'fail');
  assert.equal(s.h1, 'fail');
  assert.equal(s.canonical, 'improve');
  assert.equal(s.indexable, 'fail');
  assert.equal(s.robots, 'fail');
  assert.equal(s.schema, 'fail');
  assert.deepEqual(r.schema.items, ['WebSite']);
  assert.equal(s['schema-fields'], 'fail');
  assert.equal(s['menu-text'], 'fail');
  assert.equal(s.viewport, 'fail');
  assert.equal(s['ai-bots'], 'fail');
  assert.deepEqual(r['ai-bots'].items, ['OAI-SearchBot', 'PerplexityBot', 'Claude-SearchBot', 'Googlebot', 'Bingbot']);
  assert.equal(s['raw-content'], 'fail');
  assert.ok(r['raw-content'].value! < 50);
  assert.equal(s.https, 'fail');
  assert.equal(s['mixed-content'], 'skip'); // http page
  const score = scoreOf(Object.values(r));
  assert.ok(score.total < 30, `score ${score.total}`);
  assert.equal(score.grade, 'F');
});

test('schema-partial.html: subtype, http schema.org, broken JSON-LD ignored, image menu, hreflang on links', () => {
  const r = check({ html: fixture('schema-partial.html') });
  assert.equal(r.schema.status, 'pass');
  assert.deepEqual(r.schema.items, ['CafeOrCoffeeShop']);
  assert.equal(r['schema-fields'].status, 'improve'); // name, address, telephone, menu = 4
  assert.equal(r['schema-fields'].value, 4);
  assert.deepEqual(r['schema-fields'].items, ['openingHours', 'servesCuisine']);
  assert.equal(r['menu-text'].status, 'improve');
  assert.deepEqual(r['menu-text'].items, ['image']);
  assert.equal(r['booking-link'].status, 'pass'); // thefork / "Prenota"
  assert.equal(r.alternates.status, 'pass'); // two hreflang values on <a>
  assert.equal(r['lang-attr'].status, 'pass');
});

test('JSON-LD: arrays, @graph, nested nodes, every food subtype; fewer than 3 fields fails', () => {
  const ld = (o: unknown) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;
  let r = check({ html: page(ld({ '@type': 'Restaurant', name: 'X', telephone: '' })) });
  assert.equal(r.schema.status, 'pass');
  assert.equal(r['schema-fields'].status, 'fail');
  assert.equal(r['schema-fields'].value, 1);
  r = check({
    html: page(ld({ '@type': 'WebPage', about: { '@type': 'https://schema.org/BarOrPub', name: 'Pub', address: 'a', telephone: '1', openingHours: 'Mo-Su', menu: '/m', servesCuisine: 'British' } })),
  });
  assert.equal(r.schema.status, 'pass');
  assert.equal(r['schema-fields'].status, 'pass');
  r = check({ html: page(ld([{ '@type': 'WebSite' }, { '@context': 'https://schema.org', '@graph': [{ '@type': ['Thing', 'Restaurant'], name: 'Y' }] }])) });
  assert.equal(r.schema.status, 'pass');
  assert.deepEqual(r.schema.items, ['WebSite', 'Thing', 'Restaurant']);
  for (const t of ['Bakery', 'Brewery', 'FastFoodRestaurant', 'IceCreamShop', 'Winery', 'Distillery', 'FoodEstablishment', 'LocalBusiness', 'CafeOrCoffeeShop']) {
    assert.equal(check({ html: page(ld({ '@graph': [{ '@type': t }] })) }).schema.status, 'pass', t);
  }
  assert.equal(check({ html: page('') }).schema.status, 'fail');
  assert.deepEqual(check({ html: page('') }).schema.items, []);
});

test('title, description, h1 edges', () => {
  assert.equal(check({ html: page('<title>Short</title>') }).title.status, 'improve');
  assert.equal(check({ html: page('<title>   </title>') }).title.status, 'fail');
  assert.equal(check({ html: page('<title>Ten chars!!</title>') }).title.status, 'pass');
  assert.equal(check({ html: page('<title>Caf&eacute; &amp; Bar Mostar Bridge</title>') }).title.value, 24);
  assert.equal(check({ html: page(`<meta name="Description" content="${'x'.repeat(171)}">`) }).description.status, 'improve');
  assert.equal(check({ html: page(`<meta name="description" content="${'x'.repeat(170)}">`) }).description.status, 'pass');
  assert.equal(check({ html: page('<meta name="description" content="">') }).description.status, 'fail');
});

test('canonical: relative same-site passes, www vs bare passes, other host improves', () => {
  assert.equal(check({ html: page('<link rel="canonical" href="/">') }).canonical.status, 'pass');
  assert.equal(check({ html: page('<link rel="canonical" href="https://trattoria-lucca.test/">') }).canonical.status, 'pass');
  assert.deepEqual(check({ html: page('<link rel="canonical" href="https://wix-site.test/page">') }).canonical, {
    id: 'canonical',
    status: 'improve',
    items: ['wix-site.test'],
  });
});

test('indexable: meta googlebot, none, X-Robots-Tag', () => {
  assert.equal(check({ html: page('<meta name="googlebot" content="noindex">') }).indexable.status, 'fail');
  assert.equal(check({ html: page('<meta name="robots" content="none">') }).indexable.status, 'fail');
  assert.equal(check({ html: page(''), xRobotsTag: 'noindex' }).indexable.status, 'fail');
  assert.equal(check({ html: page(''), xRobotsTag: 'googlebot: noindex' }).indexable.status, 'fail');
  assert.equal(check({ html: page(''), xRobotsTag: 'otherbot: noindex' }).indexable.status, 'pass');
  assert.equal(check({ html: page(''), xRobotsTag: 'noarchive' }).indexable.status, 'pass');
});

test('robots and ai-bots checks', () => {
  let r = check({ html: page(''), robotsTxt: fixture('robots-good.txt') });
  assert.equal(r.robots.status, 'pass');
  assert.equal(r['ai-bots'].status, 'pass'); // GPTBot (training crawler) blocked is not one of ours
  r = check({ html: page(''), robotsTxt: fixture('robots-ai-blocked.txt') });
  assert.equal(r.robots.status, 'pass');
  assert.equal(r['ai-bots'].status, 'fail');
  assert.deepEqual(r['ai-bots'].items, ['PerplexityBot', 'Claude-SearchBot']);
  r = check({ html: page(''), robotsTxt: null });
  assert.equal(r.robots.status, 'improve');
  assert.equal(r['ai-bots'].status, 'pass');
});

test('menu-text: prices, menu links in several languages, PDF, image, none', () => {
  const prices = '<p>Burger €12 · Fries 4,50 € · Cola 3 KM · Beer $9 · Salad £8.50</p>';
  assert.equal(check({ html: page('', prices) })['menu-text'].status, 'pass');
  assert.equal(check({ html: page('', '<a href="/jelovnik/">Jelovnik</a>') })['menu-text'].status, 'pass');
  assert.equal(check({ html: page('', '<a href="/speisekarte">Essen</a>') })['menu-text'].status, 'pass');
  assert.equal(check({ html: page('', '<a href="/la-carta/">Carta</a>') })['menu-text'].status, 'pass');
  assert.equal(check({ html: page('', '<a href="/x">Menü</a>') })['menu-text'].status, 'pass');
  assert.deepEqual(check({ html: page('', '<a href="/files/meni.pdf">Meni</a>') })['menu-text'].items, ['pdf']);
  assert.deepEqual(check({ html: page('', '<img src="/img/menu-board.jpg" alt="">') })['menu-text'].items, ['image']);
  assert.equal(check({ html: page('', '<a href="#menu">Menu</a><p>Open 08.00 - 23.00</p>') })['menu-text'].status, 'fail');
});

test('countPrices ignores opening times and dates', () => {
  assert.equal(countPrices('Mon–Fri 08.00 - 22.00, Sat 09.30–23.00, since 12.05.2024'), 0);
  assert.equal(countPrices('Pizza 12.50 Pasta 9,90 Wine 6.00'), 3);
  assert.equal(countPrices('€12 12 € 12,50 KM $9 £8.50 7 EUR'), 6);
});

test('call, map and booking links', () => {
  assert.equal(check({ html: page('', '<a href="TEL:+38761000000">Call</a>') })['call-link'].status, 'pass');
  for (const href of [
    'https://www.google.com/maps/place/x', 'https://maps.google.ba/?q=x', 'https://goo.gl/maps/x', 'https://maps.app.goo.gl/x',
    'https://maps.apple.com/?q=x', 'https://www.openstreetmap.org/#map', 'https://www.bing.com/maps?q=x', 'https://waze.com/ul?ll=1,2',
  ]) assert.equal(check({ html: page('', `<a href="${href}">Map</a>`) })['map-link'].status, 'pass', href);
  assert.equal(check({ html: page('', '<iframe src="https://www.google.com/maps/embed?pb=x"></iframe>') })['map-link'].status, 'pass');
  assert.equal(check({ html: page('', '<a href="https://www.google.com/search?q=x">Google</a>') })['map-link'].status, 'improve');
  const bookings: Array<[string, string]> = [
    ['/rezervacije', 'Rezervišite'], ['/kontakt', 'Naručite online'], ['https://www.opentable.com/r/x', 'Tables'],
    ['https://wolt.com/en/bih/sarajevo/x', 'Delivery'], ['/reserve', 'x'], ['https://resy.com/cities/ny/x', 'x'],
    ['/x', 'Tisch reservieren'], ['/x', 'Order online'],
  ];
  for (const [href, text] of bookings) {
    assert.equal(check({ html: page('', `<a href="${href}">${text}</a>`) })['booking-link'].status, 'pass', href);
  }
  assert.equal(check({ html: page('', '<a href="https://facebook.com/x">Facebook</a><a href="/about">Border town</a>') })['booking-link'].status, 'improve');
});

test('viewport variants', () => {
  assert.equal(check({ html: page('<meta name="viewport" content="width=device-width,initial-scale=1">') }).viewport.status, 'pass');
  assert.equal(check({ html: page('<meta name="viewport" content="width=device-width, user-scalable=no">') }).viewport.status, 'improve');
  assert.equal(check({ html: page('<meta name="viewport" content="width=1024">') }).viewport.status, 'improve');
  assert.equal(check({ html: page('') }).viewport.status, 'fail');
});

test('alternates via link rel=alternate hreflang', () => {
  assert.equal(check({ html: page('<link rel="alternate" hreflang="bs" href="/bs/">') }).alternates.status, 'pass');
  assert.equal(check({ html: page('<link rel="alternate" type="application/rss+xml" href="/feed">') }).alternates.status, 'improve');
});

test('raw-content counts visible words only', () => {
  const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');
  const hidden = `<script>${words(500)}</script><style>.a{}</style><noscript>${words(500)}</noscript><template>${words(500)}</template>`;
  assert.equal(check({ html: page('', words(49) + hidden) })['raw-content'].status, 'fail');
  assert.equal(check({ html: page('', words(50) + hidden) })['raw-content'].status, 'improve');
  assert.equal(check({ html: page('', words(150)) })['raw-content'].status, 'pass');
  assert.equal(countWords('  Ćevapi — 10 KM  '), 3);
});

test('mixed-content: srcset, stylesheet, poster, audio, iframe, source; max 5 hosts; icons ignored', () => {
  const html = page(
    '<link rel="stylesheet" href="http://a.test/s.css"><link rel="icon" href="http://ignored.test/i.png">',
    '<img srcset="https://ok.test/1.jpg 1x, http://b.test/2.jpg 2x"><video poster="http://c.test/p.jpg"></video><audio src="http://d.test/a.mp3"></audio><iframe src="http://e.test/"></iframe><source src="http://f.test/v.mp4"><img src="http://g.test/x.png">',
  );
  const r = check({ html });
  assert.equal(r['mixed-content'].status, 'improve');
  assert.equal(r['mixed-content'].items!.length, 5);
  assert.ok(!r['mixed-content'].items!.includes('ignored.test'));
  assert.ok(!r['mixed-content'].items!.includes('ok.test'));
  assert.equal(check({ html: page('', '<img src="https://ok.test/1.jpg">') })['mixed-content'].status, 'pass');
});

test('scoreOf sanity on the contract', () => {
  const all = Object.keys(CHECKS) as CheckId[];
  assert.equal(scoreOf(all.map((id) => ({ id, status: 'pass' as const }))).total, 100);
  assert.equal(scoreOf(all.map((id) => ({ id, status: 'fail' as const }))).total, 0);
  const half = scoreOf(all.map((id) => ({ id, status: 'improve' as const })));
  assert.equal(half.total, 50);
  assert.equal(half.grade, 'D');
  const siteOnly = scoreOf(all.filter((id) => CHECKS[id].source === 'site').map((id) => ({ id, status: 'pass' as const })));
  assert.equal(siteOnly.total, 100);
  assert.deepEqual(siteOnly.missing, ['speed']);
  assert.equal(scoreOf([{ id: 'https', status: 'skip' }]).total, 0);
});
