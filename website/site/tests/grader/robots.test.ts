import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AI_BOTS, blockedBots, isAllowed, parseRobots, rulesFor } from '../../src/grader/robots.ts';
import { fixture } from './helpers.ts';

test('groups: consecutive user-agents share rules; sitemaps collected', () => {
  const r = parseRobots(fixture('robots-ai-blocked.txt'));
  assert.equal(r.groups.length, 3);
  assert.deepEqual(r.groups[0].agents, ['perplexitybot', 'claude-searchbot']);
  assert.deepEqual(parseRobots(fixture('robots-good.txt')).sitemaps, ['https://www.trattoria-lucca.test/sitemap.xml']);
});

test('a named group replaces *, case-insensitively', () => {
  const r = parseRobots(fixture('robots-ai-blocked.txt'));
  assert.equal(isAllowed(r, 'PerplexityBot', '/'), false);
  assert.equal(isAllowed(r, 'claude-searchbot', '/'), false);
  assert.equal(isAllowed(r, 'Googlebot', '/private'), true); // own group allows all, * does not apply
  assert.equal(isAllowed(r, 'Bingbot', '/private'), false); // falls back to *
  assert.equal(isAllowed(r, 'Bingbot', '/'), true);
  assert.deepEqual(blockedBots(r), ['PerplexityBot', 'Claude-SearchBot']);
});

test('longest match wins, Allow wins ties, wildcards and $', () => {
  const r = parseRobots(['User-agent: *', 'Disallow: /', 'Allow: /$', 'Allow: /menu', 'Disallow: /*.pdf$', 'Disallow: /a', 'Allow: /a'].join('\n'));
  assert.equal(isAllowed(r, 'x', '/'), true); // "/$" (2 chars) beats "/" (1)
  assert.equal(isAllowed(r, 'x', '/about'), true); // tie on "/a": allow
  assert.equal(isAllowed(r, 'x', '/contact'), false);
  assert.equal(isAllowed(r, 'x', '/menu/today'), true);
  assert.equal(isAllowed(r, 'x', '/menu/card.pdf'), false); // "/*.pdf$" (7) beats "/menu" (5)
});

test('empty Disallow allows all; no groups allow all; comments and CRLF; BOM', () => {
  assert.equal(isAllowed(parseRobots('User-agent: *\r\nDisallow:\r\n'), 'Googlebot', '/'), true);
  assert.equal(rulesFor(parseRobots('# nothing here\n'), 'Googlebot'), null);
  assert.equal(isAllowed(parseRobots('﻿User-agent: * # all\nDisallow: / # everything'), 'Bingbot', '/'), false);
});

test('blocking everyone blocks all five bots; blocking only training crawlers blocks none of ours', () => {
  assert.deepEqual(blockedBots(parseRobots(fixture('robots-block-all.txt'))), [...AI_BOTS]);
  const training = parseRobots('User-agent: GPTBot\nDisallow: /\n\nUser-agent: ClaudeBot\nDisallow: /\n\nUser-agent: Google-Extended\nDisallow: /\n');
  assert.deepEqual(blockedBots(training), []);
  // "Disallow: /" for * but explicit allow for the search bots
  const allowSearch = parseRobots('User-agent: *\nDisallow: /\n\nUser-agent: OAI-SearchBot\nUser-agent: PerplexityBot\nUser-agent: Claude-SearchBot\nUser-agent: Googlebot\nUser-agent: Bingbot\nAllow: /\n');
  assert.deepEqual(blockedBots(allowSearch), []);
});
