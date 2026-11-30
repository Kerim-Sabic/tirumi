/**
 * The daily menu's price for the day on D's screens (integration i2): the guest read fills the
 * day-price book, the daily menu section and the website show the price for the day with the
 * menu price struck through, the badge says "Daily menu", the waiter's pad lists the price that
 * will be charged, and the admin types a "Price today" that is checked and sent.
 */
import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const rows = vi.fn();
const from = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: vi.fn(), from: (t: string) => from(t) } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { supabase } from '@/integrations/supabase/client';
import { useLanguageStore } from '@/lib/i18n';
import { __clearDayPrices, __clearPriceBook, dayPrice, localBusinessDay } from '@/lib/promotions';
import { CURRENCY } from '@/lib/pack-locale';
import { SaleBadge } from '@/components/guest/PriceTag';
import SiteDailyMenu from '@/pages/site/SiteDailyMenu';
import { VENUES } from '@/lib/venues';
import { buildPadItems } from '@/features/waiter/useOrderMenu';
import { fetchMenuTime } from './api';
import DailyMenuSection from './DailyMenuSection';
import DailyMenuPage from './DailyMenuPage';
import { useDayPrices } from './useGuestMenuTime';
import {
  DAY_PRICE_MAX_MINOR, dailyDraftFrom, dailyDraftToInput, dailyPriceErrors, dayPriceError, dayPriceNote, dayPriceText,
  entryPriceText, parseDayPrice, sameDailyDraft, setEntryPrice,
} from './admin-model';
import type { DailyMenu, MenuTimeState } from './model';

const rpc = supabase.rpc as unknown as ReturnType<typeof vi.fn>;

const daily: DailyMenu = {
  id: 'm', venue_id: 'v', day: '2026-12-04', title: 'Daily menu', title_bs: 'Dnevni meni', title_ar: 'قائمة اليوم',
  note: null, note_bs: null, note_ar: null, published: true, published_at: null, currency: 'BAM',
  entries: [
    { menu_item_id: 'soup', sort_order: 1, name: 'Mushroom soup', price_minor: 650, regular_price_minor: 850, day_price_minor: 650 },
    { menu_item_id: 'risotto', sort_order: 2, name: 'Pesto risotto', price_minor: 1700, regular_price_minor: 1700 },
  ],
};
const state = (over: Partial<MenuTimeState> = {}): MenuTimeState => ({
  venue_id: 'v', now: '2026-12-04T11:00:00Z', business_day: '2026-12-04', time_zone: 'Europe/Sarajevo',
  dayparts_enabled: true, stock_enabled: true, dayparts: [], items: [], daily_menu: daily, ...over,
});
const menuRow = (id: string, name: string, price: number) => ({
  id, name, name_bs: null, name_ar: null, description: null, description_bs: null, description_ar: null, price,
  image_url: null, is_available: true, available_from: null, available_to: null, allergens: null,
});

/** A PostgREST query builder that resolves to `result` whatever is chained on it. */
const builder = (result: unknown) => {
  const b: Record<string, unknown> = {};
  for (const m of ['select', 'order', 'gte', 'lte', 'in', 'eq']) b[m] = () => b;
  b.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return b;
};

function wrapper(path = '/menu') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}>{children}</MemoryRouter></QueryClientProvider>
  );
}

class NoObserver { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
vi.stubGlobal('IntersectionObserver', NoObserver);
beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
});

beforeEach(() => {
  useLanguageStore.getState().setLocale('en');
  rows.mockImplementation((ids: string[]) => [menuRow('soup', 'Mushroom soup', 8.5), menuRow('risotto', 'Pesto risotto', 17)].filter((r) => ids.includes(r.id)));
  from.mockImplementation(() => ({ select: () => ({ in: (_c: string, ids: string[]) => Promise.resolve({ data: rows(ids), error: null }) }) }));
});
afterEach(() => { cleanup(); rpc.mockReset(); from.mockReset(); __clearDayPrices(); __clearPriceBook(); });

describe('the guest read fills the day-price book', () => {
  it('with today\'s prices for the day, and empties it when nothing is published', async () => {
    rpc.mockResolvedValue({ data: state(), error: null });
    await fetchMenuTime();
    expect(dayPrice('soup')).toBe(6.5);
    expect(dayPrice('risotto')).toBeNull();
    rpc.mockResolvedValue({ data: state({ daily_menu: null }), error: null });
    await fetchMenuTime();
    expect(dayPrice('soup')).toBeNull();
  });

  it('keeps the last prices when the read fails (the screen keeps its last answer too)', async () => {
    rpc.mockResolvedValue({ data: state(), error: null });
    await fetchMenuTime();
    rpc.mockResolvedValue({ data: null, error: { message: 'Failed to fetch' } });
    await expect(fetchMenuTime()).rejects.toThrow('Failed to fetch');
    expect(dayPrice('soup')).toBe(6.5);
  });
});

describe('useDayPrices', () => {
  it('settles once the read answers, and changes its version only when the prices for the day change', async () => {
    rpc.mockResolvedValue({ data: state(), error: null });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrap = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useDayPrices(), { wrapper: wrap });
    await waitFor(() => expect(result.current.settled).toBe(true));
    expect(result.current.version).toBe('soup:650|risotto:');
    // A minute's refresh with the same prices: the same version (the cart does not re-price on it).
    await act(async () => { await client.refetchQueries(); });
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(result.current.version).toBe('soup:650|risotto:');
    // The restaurant changed the soup's price for the day.
    rpc.mockResolvedValue({ data: state({ daily_menu: { ...daily, entries: [{ ...daily.entries[0], price_minor: 600, day_price_minor: 600 }, daily.entries[1]] } }), error: null });
    await act(async () => { await client.refetchQueries(); });
    await waitFor(() => expect(result.current.version).toBe('soup:600|risotto:'));
    expect(dayPrice('soup')).toBe(6);
  });
});

describe('the guest menu home and the website', () => {
  it('the daily menu section shows the price for the day with the menu price struck through', async () => {
    rpc.mockResolvedValue({ data: state(), error: null });
    render(<DailyMenuSection onOpen={vi.fn()} />, { wrapper: wrapper() });
    const [soup, risotto] = await screen.findAllByRole('button');
    await waitFor(() => expect(soup.querySelector('s')?.textContent).toMatch(/8[.,]50/));
    expect(soup.textContent).toMatch(/6[.,]50/);
    expect(soup.textContent).toMatch(/Was .*8[.,]50.*, now .*6[.,]50/);
    // No price for the day: its menu price, nothing struck through.
    expect(risotto.textContent).toMatch(/17/);
    expect(risotto.querySelector('s')).toBeNull();
  });

  it('the website block shows the price for the day with the menu price struck through', async () => {
    rpc.mockResolvedValue({ data: daily, error: null });
    render(<SiteDailyMenu venue={Object.values(VENUES)[0]} />, { wrapper: wrapper('/') });
    await screen.findByRole('heading', { name: 'Daily menu' });
    const [soup, risotto] = screen.getAllByRole('listitem');
    expect(soup.querySelector('s')?.textContent).toMatch(/8[.,]50/);
    expect(soup.textContent).toMatch(/6[.,]50/);
    expect(within(soup).getByText(/^Was .*, now /)).toBeTruthy();
    expect(risotto.querySelector('s')).toBeNull();
    expect(risotto.textContent).toMatch(/17[.,]00/);
  });

  it('the badge says "Daily menu" in the guest\'s language, also for a cart line labelled as the day\'s', () => {
    const { unmount } = render(<SaleBadge day percentOff={24} />);
    expect(screen.getByText('Daily menu')).toBeTruthy();
    unmount();
    useLanguageStore.getState().setLocale('bs');
    render(<SaleBadge label="daily_menu" percentOff={24} />);
    expect(screen.getByText('Dnevni meni')).toBeTruthy();
  });
});

describe('the waiter\'s order pad', () => {
  it('lists a dish of today\'s daily menu at its price for the day, over its sale', async () => {
    rpc.mockResolvedValue({ data: state(), error: null });
    await fetchMenuTime();
    const items = buildPadItems({
      categories: [{ id: 'food', name: 'Food', sort_order: 1 }],
      subcategories: [{ id: 'mains', category_id: 'food', name: 'Mains', sort_order: 1 }],
      items: [
        { id: 'soup', name: 'Mushroom soup', name_bs: null, subcategory_id: 'mains', sort_order: 1, price: 8.5, sale_kind: 'percent', sale_value: 10, is_available: true },
        { id: 'risotto', name: 'Pesto risotto', name_bs: null, subcategory_id: 'mains', sort_order: 2, price: 17, is_available: true },
      ],
      options: { items: {}, groups: [] },
    } as never, () => false);
    expect(items.map((i) => [i.id, i.price_minor])).toEqual([['soup', 650], ['risotto', 1700]]);
  });
});

describe('"Price today", as the admin types it', () => {
  it('reads what a manager types, exactly, in minor units', () => {
    expect(parseDayPrice('')).toEqual({ ok: true, minor: null });
    expect(parseDayPrice('  ')).toEqual({ ok: true, minor: null });
    expect(parseDayPrice('9')).toEqual({ ok: true, minor: 900 });
    expect(parseDayPrice('9,5')).toEqual({ ok: true, minor: 950 });
    expect(parseDayPrice('9.50')).toEqual({ ok: true, minor: 950 });
    expect(parseDayPrice('18.55')).toEqual({ ok: true, minor: 1855 }); // 18.55 * 100 is 1855.0000000000002
    expect(parseDayPrice(`6.50 ${CURRENCY.label}`)).toEqual({ ok: true, minor: 650 });
    expect(parseDayPrice('0')).toEqual({ ok: true, minor: 0 });
    expect(parseDayPrice('1000')).toEqual({ ok: true, minor: DAY_PRICE_MAX_MINOR });
  });

  it('refuses below zero, past the ceiling, and what is not a price', () => {
    expect(parseDayPrice('-1')).toEqual({ ok: false, problem: 'negative' });
    expect(parseDayPrice('1000.01')).toEqual({ ok: false, problem: 'too_high' });
    for (const bad of ['9.505', '1e2', 'abc', '9,50,1', '.5']) expect(parseDayPrice(bad)).toEqual({ ok: false, problem: 'format' });
    expect(dayPriceError('-2', 'KM')).toBe('A price cannot be below zero.');
    expect(dayPriceError('1800', 'KM')).toBe('Over 1000 KM: check for a slipped zero.');
    expect(dayPriceError('nine', 'KM')).toMatch(/Use a number like 9,50 or 9.50/);
    expect(dayPriceError('', 'KM')).toBeNull();
  });

  it('keeps the text as typed, the price follows when it reads as one, and the draft is changed until it is saved', () => {
    const d = dailyDraftFrom({ day: '2026-12-04', title: 'Daily menu', title_bs: null, title_ar: null, note: null,
      entries: [{ menu_item_id: 'soup', sort_order: 1, price_override_minor: 650 }, { menu_item_id: 'risotto', sort_order: 2, price_override_minor: null }] }, '2026-12-04');
    expect(d.entries.map(entryPriceText)).toEqual(['6.50', '']);
    expect(dayPriceText(1205)).toBe('12.05');

    let entries = setEntryPrice(d.entries, 'risotto', '13,5');
    expect(entries[1]).toEqual({ menu_item_id: 'risotto', price_override_minor: 1350, price_text: '13,5' });
    expect(dailyDraftToInput({ ...d, entries }).entries).toEqual([
      { menu_item_id: 'soup', sort_order: 1, price_override_minor: 650 },
      { menu_item_id: 'risotto', sort_order: 2, price_override_minor: 1350 },
    ]);
    // Cleared: the menu price again, nothing sent for it.
    entries = setEntryPrice(entries, 'soup', '');
    expect(dailyDraftToInput({ ...d, entries }).entries[0]).toEqual({ menu_item_id: 'soup', sort_order: 1 });

    // Something that is not a price: the last good one stays, the draft counts as changed and cannot be saved.
    const bad = { ...d, entries: setEntryPrice(d.entries, 'soup', '6.5.0') };
    expect(bad.entries[0].price_override_minor).toBe(650);
    expect(sameDailyDraft(bad, d)).toBe(false);
    expect(dailyPriceErrors(bad)).toEqual({ soup: expect.stringMatching(/Use a number/) });
    // Typed back to what was saved: the same draft.
    expect(sameDailyDraft({ ...d, entries: setEntryPrice(d.entries, 'soup', '6,50') }, d)).toBe(true);
  });

  it('says how it compares with the menu price', () => {
    const money = (m: number) => `${(m / 100).toFixed(2)} KM`;
    expect(dayPriceNote(null, 850, money)).toBe('Empty: guests pay the menu price.');
    expect(dayPriceNote(650, 850, money)).toBe('2.00 KM less than the menu price.');
    expect(dayPriceNote(850, 850, money)).toBe('The same as the menu price.');
    expect(dayPriceNote(900, 850, money)).toBe('0.50 KM more than the menu price.');
  });
});

describe('the daily menu editor', () => {
  const MENU = [{
    id: 'cat', name: 'Mains', sort_order: 0,
    subcategories: [{
      id: 'sub', name: 'Soups', sort_order: 0,
      menu_items: [
        { id: 'soup', name: 'Wild Mushroom Soup', name_bs: null, name_ar: null, price: 8.5, sort_order: 0, is_available: true, unavailable_until: null },
        { id: 'risotto', name: 'Basil Pesto Risotto', name_bs: null, name_ar: null, price: 17, sort_order: 1, is_available: true, unavailable_until: null },
      ],
    }],
  }];

  it('takes a price for today beside the menu price, refuses a wrong one on the page, and sends a good one', async () => {
    const today = localBusinessDay();
    from.mockImplementation((t: string) => builder(t === 'categories' ? { data: MENU, error: null } : { data: [], error: null }));
    rpc.mockResolvedValue({
      data: { id: 'm', venue_id: 'v', day: today, title: 'Daily menu', title_bs: 'Dnevni meni', title_ar: null, note: null, note_bs: null, note_ar: null,
        published: true, published_at: null, currency: 'BAM',
        entries: [{ menu_item_id: 'soup', sort_order: 1, price_minor: 650, regular_price_minor: 850, day_price_minor: 650, price_override_minor: 650 }] },
      error: null,
    });
    render(<DailyMenuPage />, { wrapper: wrapper('/admin/daily-menu') });
    await screen.findByText('No daily menu for this day yet. Add dishes, then publish.');
    fireEvent.click(screen.getByRole('button', { name: 'Add dishes' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /Wild Mushroom Soup/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Done (1 chosen)' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    const field = screen.getByLabelText(`Price today for Wild Mushroom Soup, in ${CURRENCY.label}`);
    expect(field).toHaveValue('');
    expect(field).toHaveAttribute('placeholder', '8.50');
    const row = field.closest('li')!;
    expect(row).toHaveTextContent(/Menu price 8\.50/);
    expect(row).toHaveTextContent('Empty: guests pay the menu price.');

    // Below zero: said on the page, nothing sent.
    fireEvent.change(field, { target: { value: '-6' } });
    expect(within(row).getByRole('alert')).toHaveTextContent('A price cannot be below zero.');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Publish' })); });
    expect(rpc).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field);

    fireEvent.change(field, { target: { value: '6,50' } });
    expect(row).toHaveTextContent(/2\.00 .*less than the menu price\./);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Publish' })); });
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('admin_publish_daily_menu', {
      _menu: {
        day: today, title: 'Daily menu', title_bs: 'Dnevni meni', title_ar: 'قائمة اليوم', note: null, note_bs: null, note_ar: null,
        entries: [{ menu_item_id: 'soup', sort_order: 1, price_override_minor: 650 }],
      },
      _idempotency_key: expect.stringMatching(/^[0-9a-f-]{36}$/),
    }));
    // The saved menu comes back: the field shows the price as stored.
    await waitFor(() => expect(screen.getByLabelText(`Price today for Wild Mushroom Soup, in ${CURRENCY.label}`)).toHaveValue('6.50'));
  });
});
