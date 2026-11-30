/**
 * The admin side of options (phase 1, workstream A): what the library editor and the
 * dish panel need that is not a screen. Drafts as the form holds them (typed text),
 * the KM ↔ minor-unit boundary, the checks before a save, reordering, and the plain
 * words a list shows ("Required · choose 1").
 *
 * Pure: no network, no React, so all of it is unit-tested (admin-model.test.ts).
 */
import type { AdminGroup, AdminOption } from './api';

/** The database's own limits (20261203000100_a_modifiers.sql), checked here first so the owner reads a sentence, not a constraint name. */
export const LIMITS = {
  nameLength: 60,
  kitchenLabelLength: 40,
  options: 40,
  /** ±1000 KM, in minor units. */
  deltaMinor: 100_000,
  maxQuantity: 10,
} as const;

// ---------------------------------------------------------------- money

const MINUS = /^[-−–]/;

/**
 * A price change as an owner types it, in KM: "0,50", "-0.5", "+1", "1.50 KM", "−0,50".
 * Empty means no change (0). Returns minor units, or null when it is not an amount.
 */
export function parseDeltaKm(raw: string): number | null {
  // "- 0,50" is fine; "1 2" is not an amount.
  const s = raw.trim().replace(/\s*(km|bam)$/i, '').replace(/^([+\-−–])\s+/, '$1');
  if (s === '' || s === '+' || s === '-') return s === '' ? 0 : null;
  const negative = MINUS.test(s);
  const body = s.replace(/^[+\-−–]/, '');
  const m = /^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(body);
  if (!m) return null;
  const value = Number(m[1]) * 100 + Number(((m[2] ?? '') + '00').slice(0, 2));
  return negative ? -value : value;
}

/** Minor units as the field shows them for editing: "0.50", "-1.00"; empty for no change. */
export function deltaInput(minor: number): string {
  if (!minor) return '';
  const sign = minor < 0 ? '-' : '';
  const abs = Math.abs(minor);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/** Minor units as a list shows them: "+0.50", "−1.00" (a real minus sign); "" for no change. */
export function deltaLabel(minor: number): string {
  if (!minor) return '';
  const abs = Math.abs(minor);
  return `${minor < 0 ? '−' : '+'}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

// ---------------------------------------------------------------- words

/** "Required · choose 1", "Optional · up to 3", "Required · choose 2 to 4". */
export function ruleLabel(min: number, max: number): string {
  const need = min > 0 ? 'Required' : 'Optional';
  if (min > 0 && min === max) return `${need} · choose ${min}`;
  if (min > 0) return `${need} · choose ${min} to ${max}`;
  return max === 1 ? `${need} · choose 1` : `${need} · up to ${max}`;
}

/** One sentence under the two numbers, so the owner sees what the guest will be asked. */
export function ruleSentence(min: number, max: number): string {
  if (min > 0 && min === max) return `Guests must pick exactly ${min === 1 ? 'one option' : `${min} options`} before they can add the dish.`;
  if (min > 0) return `Guests must pick at least ${min} and may pick up to ${max} before they can add the dish.`;
  return max === 1 ? 'Guests may pick one option, or none.' : `Guests may pick up to ${max} options, or none.`;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---------------------------------------------------------------- drafts

/** An option as the form holds it. `key` stays with the row when it moves; `id` is the saved row's. */
export interface OptionDraft {
  key: string;
  id?: string;
  name: string;
  name_bs: string;
  name_ar: string;
  /** Typed in KM; empty = no change. */
  price: string;
  is_default: boolean;
  max_quantity: number;
  is_available: boolean;
  kitchen_label: string;
  is_removal: boolean;
}

export interface GroupDraft {
  id?: string;
  name: string;
  name_bs: string;
  name_ar: string;
  min_select: number;
  max_select: number;
  sort_order: number;
  is_active: boolean;
  options: OptionDraft[];
}

let keySeq = 0;
const nextKey = () => `opt-${(keySeq += 1)}`;

export function newOptionDraft(): OptionDraft {
  return { key: nextKey(), name: '', name_bs: '', name_ar: '', price: '', is_default: false, max_quantity: 1, is_available: true, kitchen_label: '', is_removal: false };
}

/** A new group: optional, one choice, one empty option to start typing into. */
export function newGroupDraft(sortOrder = 0): GroupDraft {
  return { name: '', name_bs: '', name_ar: '', min_select: 0, max_select: 1, sort_order: sortOrder, is_active: true, options: [newOptionDraft()] };
}

export function toDraft(group: AdminGroup): GroupDraft {
  return {
    id: group.id,
    name: group.name, name_bs: group.name_bs ?? '', name_ar: group.name_ar ?? '',
    min_select: group.min_select, max_select: group.max_select, sort_order: group.sort_order, is_active: group.is_active,
    options: group.options.map((o) => ({
      key: o.id ?? nextKey(), id: o.id,
      name: o.name, name_bs: o.name_bs ?? '', name_ar: o.name_ar ?? '',
      price: deltaInput(o.price_delta_minor), is_default: o.is_default, max_quantity: o.max_quantity,
      is_available: o.is_available, kitchen_label: o.kitchen_label ?? '', is_removal: o.is_removal,
    })),
  };
}

const orNull = (s: string) => (s.trim() ? s.trim() : null);

/** What admin_save_modifier_group is sent. Call after `checkGroup` found nothing. */
export function toPayload(draft: GroupDraft): AdminGroup {
  const options: AdminOption[] = draft.options.map((o) => ({
    ...(o.id ? { id: o.id } : {}),
    name: o.name.trim(), name_bs: orNull(o.name_bs), name_ar: orNull(o.name_ar),
    price_delta_minor: parseDeltaKm(o.price) ?? 0,
    is_default: o.is_default, max_quantity: o.max_quantity, is_available: o.is_available,
    kitchen_label: orNull(o.kitchen_label), is_removal: o.is_removal,
  }));
  return {
    ...(draft.id ? { id: draft.id } : {}),
    name: draft.name.trim(), name_bs: orNull(draft.name_bs), name_ar: orNull(draft.name_ar),
    min_select: draft.min_select, max_select: draft.max_select, sort_order: draft.sort_order, is_active: draft.is_active,
    options,
  };
}

/** A saved group with one thing changed (the list's on/off switch), as the RPC wants it: every option, or the rest are deleted. */
export function withActive(group: AdminGroup, isActive: boolean): AdminGroup {
  const { item_count: _count, ...rest } = group;
  return { ...rest, is_active: isActive };
}

// ---------------------------------------------------------------- checks

/** Where a problem is: the group's own fields, or one option's (by its row key). */
export interface Problem {
  /** 'name' | 'name_bs' | 'name_ar' | 'rule' | 'options', or `<option key>:<field>`. */
  field: string;
  message: string;
}

const optionName = (o: OptionDraft, i: number) => (o.name.trim() ? `“${o.name.trim()}”` : `Option ${i + 1}`);

/** Everything that stops a group from being saved, each as a sentence. Empty = ready. */
export function checkGroup(draft: GroupDraft): Problem[] {
  const out: Problem[] = [];
  const say = (field: string, message: string) => out.push({ field, message });

  if (!draft.name.trim()) say('name', 'Give the group a name in English, e.g. Milk or Size.');
  for (const [field, label] of [['name', 'English'], ['name_bs', 'Bosnian'], ['name_ar', 'Arabic']] as const) {
    if (draft[field].trim().length > LIMITS.nameLength) say(field, `The ${label} name is ${draft[field].trim().length} characters long; the most is ${LIMITS.nameLength}.`);
  }

  const n = draft.options.length;
  const min = draft.min_select;
  const max = draft.max_select;
  if (!Number.isInteger(min) || min < 0) say('rule', '“Guests must choose” must be 0 or more.');
  else if (!Number.isInteger(max) || max < 1) say('rule', '“Guests may choose up to” must be 1 or more.');
  else if (min > max) say('rule', `“Guests must choose” (${min}) can't be more than “Guests may choose up to” (${max}).`);
  else if (n > 0 && max > n) say('rule', `Guests may choose up to ${max}, but the group has ${plural(n, 'option')}. Lower the number or add options.`);

  if (n === 0) say('options', 'Add at least one option.');
  if (n > LIMITS.options) say('options', `A group can have at most ${LIMITS.options} options; this one has ${n}.`);

  const defaults = draft.options.filter((o) => o.is_default).length;
  if (max === 1 && defaults > 1) say('options', `Guests choose one here, so only one option can be selected at the start (${defaults} are).`);
  else if (max > 1 && defaults > max) say('options', `Only ${max} options can be selected at the start, because guests may choose up to ${max} (${defaults} are).`);

  const seen = new Map<string, number>();
  draft.options.forEach((o, i) => {
    const what = optionName(o, i);
    const f = (field: string) => `${o.key}:${field}`;
    const name = o.name.trim();
    if (!name) say(f('name'), `Option ${i + 1}: give it a name in English.`);
    else {
      const k = name.toLocaleLowerCase();
      if (seen.has(k)) say(f('name'), `Two options are called ${what}. Give each a different name.`);
      seen.set(k, i);
    }
    for (const [field, label] of [['name', 'English'], ['name_bs', 'Bosnian'], ['name_ar', 'Arabic']] as const) {
      if (o[field].trim().length > LIMITS.nameLength) say(f(field), `${what}: the ${label} name is longer than ${LIMITS.nameLength} characters.`);
    }
    const delta = parseDeltaKm(o.price);
    if (delta === null) say(f('price'), `${what}: the price change must be an amount like 0,50 or -0,50.`);
    else if (Math.abs(delta) > LIMITS.deltaMinor) say(f('price'), `${what}: the price change must be between −1000 and +1000 KM.`);
    if (!Number.isInteger(o.max_quantity) || o.max_quantity < 1 || o.max_quantity > LIMITS.maxQuantity) {
      say(f('max_quantity'), `${what}: a guest can take it 1 to ${LIMITS.maxQuantity} times.`);
    }
    if (o.kitchen_label.trim().length > LIMITS.kitchenLabelLength) say(f('kitchen_label'), `${what}: the kitchen label is longer than ${LIMITS.kitchenLabelLength} characters.`);
  });
  return out;
}

/** The option row keys that have a problem (to open them in the editor). */
export const optionKeysWithProblems = (problems: Problem[]): Set<string> =>
  new Set(problems.filter((p) => p.field.includes(':')).map((p) => p.field.split(':')[0]));

// ---------------------------------------------------------------- lists

/** The list with one entry moved up (-1) or down (+1); unchanged at the ends. */
export function move<T>(list: readonly T[], index: number, dir: -1 | 1): T[] {
  const j = index + dir;
  if (index < 0 || index >= list.length || j < 0 || j >= list.length) return [...list];
  const next = [...list];
  [next[index], next[j]] = [next[j], next[index]];
  return next;
}

/** A dish's groups in its order, from the library. A linked id the library no longer has is left out. */
export function linkedGroups(ids: readonly string[], library: readonly AdminGroup[]): AdminGroup[] {
  const byId = new Map(library.map((g) => [g.id, g]));
  return ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
}

/** Groups a dish could still take, switched-on ones first, then by name. */
export function addableGroups(ids: readonly string[], library: readonly AdminGroup[]): AdminGroup[] {
  const taken = new Set(ids);
  return library
    .filter((g) => g.id && !taken.has(g.id))
    .sort((a, b) => Number(b.is_active) - Number(a.is_active) || a.name.localeCompare(b.name));
}

/** The next library position for a new group. */
export const nextSortOrder = (library: readonly AdminGroup[]): number =>
  library.reduce((m, g) => Math.max(m, g.sort_order), 0) + 1;

// ---------------------------------------------------------------- saving

/** A server answer as one sentence for the screen, never swallowed. */
export function errorText(error: unknown): string {
  const e = error as { message?: unknown; code?: unknown; details?: unknown } | null;
  if (e && e.code === '42501') return 'Only an admin of this restaurant can change options.';
  const message = e && typeof e.message === 'string' && e.message.trim() ? e.message.trim() : String(error ?? 'Unknown error');
  return message;
}

/** A failure worth one more try with the same idempotency key: the request may never have arrived. */
export function isTransient(error: unknown): boolean {
  const e = error as { message?: unknown; code?: unknown; status?: unknown } | null;
  const message = e && typeof e.message === 'string' ? e.message : String(error ?? '');
  return /failed to fetch|network|timeout|timed out|load failed|ECONN|socket/i.test(message)
    || (typeof e?.status === 'number' && (e.status === 0 || e.status >= 502));
}

/**
 * Runs `work` and, when it fails in a way that may never have reached the server, once more.
 * The caller passes the same idempotency key into both tries (contract 2.9), so a request
 * that did arrive the first time is answered from the stored response, not done twice.
 */
export async function retryOnce<T>(work: () => Promise<T>, transient: (e: unknown) => boolean = isTransient): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (!transient(error)) throw error;
    return work();
  }
}

/**
 * One idempotency key per intent: the key of the last failed attempt when the same thing is
 * sent again (a retry), a new one otherwise.
 */
export function keyFor(body: string, last: { key: string; body: string } | null, fresh: () => string): { key: string; body: string } {
  return last && last.body === body ? last : { key: fresh(), body };
}
