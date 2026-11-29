/**
 * robots.txt parsing and matching after RFC 9309 (and Google's documented behaviour):
 * - groups are one or more `User-agent` lines followed by rules; consecutive
 *   user-agent lines share the next rules;
 * - a crawler obeys the group(s) whose user-agent equals its product token
 *   (case-insensitive); several matching groups are merged; with none it obeys `*`;
 * - the longest matching rule wins, `Allow` wins a tie; `*` and a final `$` are
 *   supported in paths; an empty `Disallow:` allows everything.
 */

export interface RobotsRule { allow: boolean; path: string }
export interface RobotsGroup { agents: string[]; rules: RobotsRule[] }
export interface Robots { groups: RobotsGroup[]; sitemaps: string[] }

export function parseRobots(text: string): Robots {
  const groups: RobotsGroup[] = [];
  const sitemaps: string[] = [];
  let current: RobotsGroup | null = null;
  let lastWasAgent = false;
  for (const raw of text.replace(/^﻿/, '').split(/\r\n|\r|\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if (key === 'allow' || key === 'disallow') {
      lastWasAgent = false;
      if (!current) continue; // rules before any user-agent are ignored
      if (key === 'disallow' && value === '') continue; // "Disallow:" = allow all
      current.rules.push({ allow: key === 'allow', path: value });
    } else if (key === 'sitemap') {
      if (value) sitemaps.push(value);
    } else {
      lastWasAgent = false; // crawl-delay etc. end the user-agent run
    }
  }
  return { groups, sitemaps };
}

function ruleToRegex(path: string): RegExp {
  let p = path;
  const anchored = p.endsWith('$');
  if (anchored) p = p.slice(0, -1);
  const body = p
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp('^' + body + (anchored ? '$' : ''));
}

/** The rules that apply to a crawler, by its product token (e.g. "GPTBot"). */
export function rulesFor(robots: Robots, token: string): RobotsRule[] | null {
  const t = token.toLowerCase();
  const exact = robots.groups.filter((g) => g.agents.includes(t));
  if (exact.length) return exact.flatMap((g) => g.rules);
  const star = robots.groups.filter((g) => g.agents.includes('*'));
  if (star.length) return star.flatMap((g) => g.rules);
  return null; // no group applies: everything allowed
}

export function isAllowed(robots: Robots, token: string, path = '/'): boolean {
  const rules = rulesFor(robots, token);
  if (!rules) return true;
  let best: RobotsRule | null = null;
  let bestLen = -1;
  for (const r of rules) {
    if (!ruleToRegex(r.path).test(path)) continue;
    const len = r.path.length;
    if (len > bestLen || (len === bestLen && r.allow && best && !best.allow)) {
      best = r;
      bestLen = len;
    }
  }
  return best ? best.allow : true;
}

/** The crawlers the ai-bots check cares about: AI answer engines' search crawlers and the two big search engines. */
export const AI_BOTS = ['OAI-SearchBot', 'PerplexityBot', 'Claude-SearchBot', 'Googlebot', 'Bingbot'] as const;

export function blockedBots(robots: Robots, bots: readonly string[] = AI_BOTS): string[] {
  return bots.filter((b) => !isAllowed(robots, b, '/'));
}
