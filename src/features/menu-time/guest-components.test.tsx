import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const rows = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: vi.fn(),
    from: () => ({ select: () => ({ in: (_c: string, ids: string[]) => Promise.resolve({ data: rows(ids), error: null }) }) }),
  },
}));

import { supabase } from '@/integrations/supabase/client';
import { useLanguageStore } from '@/lib/i18n';
import DailyMenuSection from './DailyMenuSection';
import SiteDailyMenu from '@/pages/site/SiteDailyMenu';
import { useGuestMenuTime } from './useGuestMenuTime';
import type { DailyMenu, MenuTimeState } from './model';
import { VENUES } from '@/lib/venues';

const rpc = supabase.rpc as unknown as ReturnType<typeof vi.fn>;
const TZ = 'Europe/Sarajevo';
const at = (local: string) => new Date(`2026-12-04T${local}+01:00`);

const daily: DailyMenu = {
  id: 'm', venue_id: 'v', day: '2026-12-04', title: 'Daily menu', title_bs: 'Dnevni meni', title_ar: 'قائمة اليوم',
  note: 'Soup, main and dessert, served all day.', note_bs: 'Juha, glavno jelo i desert.', note_ar: null, published: true, published_at: null, currency: 'BAM',
  entries: [
    { menu_item_id: 'risotto', sort_order: 2, name: 'Pesto risotto', name_bs: 'Rižoto s pestom', price_minor: 1650 },
    { menu_item_id: 'soup', sort_order: 1, name: 'Mushroom soup', name_bs: 'Čorba od gljiva', description: 'Wild mushrooms, cream', price_minor: 750 },
  ],
};

const state = (over: Partial<MenuTimeState> = {}): MenuTimeState => ({
  venue_id: 'v', now: at('09:00:00').toISOString(), business_day: '2026-12-04', time_zone: TZ, dayparts_enabled: true, stock_enabled: true,
  dayparts: [], items: [], daily_menu: daily, ...over,
});

const menuRow = (id: string, name: string, price: number, name_bs: string | null = null) => ({
  id, name, name_bs, name_ar: null, description: null, description_bs: null, description_ar: null, price,
  image_url: null, is_available: true, available_from: null, available_to: null, allergens: null,
});

function wrapper(path = '/menu') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}>{children}</MemoryRouter></QueryClientProvider>
  );
}

// The website's sections reveal as they scroll into view; jsdom has no IntersectionObserver.
class NoObserver { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
vi.stubGlobal('IntersectionObserver', NoObserver);

beforeEach(() => {
  useLanguageStore.getState().setLocale('en');
  rows.mockImplementation((ids: string[]) => [menuRow('soup', 'Mushroom soup', 7.5, 'Čorba od gljiva'), menuRow('risotto', 'Pesto risotto', 16.5, 'Rižoto s pestom')].filter((r) => ids.includes(r.id)));
});
afterEach(() => { cleanup(); rpc.mockReset(); rows.mockReset(); vi.useRealTimers(); });

describe('useGuestMenuTime', () => {
  it('reads once for every screen of a view, and flips "from 11:30" to orderable at 11:30 without a reload', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(at('11:29:50'));
    rpc.mockResolvedValue({
      data: state({ items: [{ menu_item_id: 'burger', orderable: false, reason: 'daypart', until: null, available_from: at('11:30:00').toISOString(), remaining: null, low_stock: false, on_daily_menu: false }] }),
      error: null,
    });
    const dish = { id: 'burger', is_available: true };
    const { result } = renderHook(() => [useGuestMenuTime(), useGuestMenuTime()] as const, { wrapper: wrapper() });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('guest_get_menu_time');
    expect(result.current[0].dish(dish).label).toBe('Available from 11:30');
    expect(result.current[1].dish(dish).label).toBe('Available from 11:30');

    // 11:30:00.5: the labels' clock has moved and the state was read again.
    await act(async () => { await vi.advanceTimersByTimeAsync(10_600); });
    expect(result.current[0].dish(dish).label).toBeNull();
    expect(rpc).toHaveBeenCalledTimes(2);

    // Nothing else changes on its own: the next read is a minute later.
    await act(async () => { await vi.advanceTimersByTimeAsync(59_000); });
    expect(rpc).toHaveBeenCalledTimes(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(1_500); });
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it('a server without D: every dish judged by its own row', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'function guest_get_menu_time() does not exist' } });
    const { result } = renderHook(() => useGuestMenuTime(), { wrapper: wrapper() });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(result.current.state).toBeNull();
    expect(result.current.dish({ id: 'x', is_available: false }).label).toBe('Sold out');
    expect(result.current.dish({ id: 'y', is_available: true }).label).toBeNull();
  });
});

describe('DailyMenuSection (guest menu home)', () => {
  it('shows today\'s daily menu in order with the charged prices, and opens a dish', async () => {
    rpc.mockResolvedValue({ data: state(), error: null });
    const onOpen = vi.fn();
    render(<DailyMenuSection onOpen={onOpen} />, { wrapper: wrapper() });
    expect(await screen.findByRole('heading', { name: 'Daily menu' })).toBeTruthy();
    expect(screen.getByText('Soup, main and dessert, served all day.')).toBeTruthy();
    const buttons = await screen.findAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual([expect.stringContaining('Mushroom soup'), expect.stringContaining('Pesto risotto')]);
    expect(buttons[0].textContent).toContain('7.50');
    expect(buttons[1].textContent).toContain('16.50');
    await vi.waitFor(() => expect((buttons[0] as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(buttons[0]);
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'soup' }));
  });

  it('shows the note in the guest\'s language, and the English one when that is missing', async () => {
    rpc.mockResolvedValue({ data: state(), error: null });
    useLanguageStore.getState().setLocale('bs');
    const { unmount } = render(<DailyMenuSection onOpen={vi.fn()} />, { wrapper: wrapper() });
    expect(await screen.findByText('Juha, glavno jelo i desert.')).toBeTruthy();
    unmount();
    useLanguageStore.getState().setLocale('ar');
    render(<DailyMenuSection onOpen={vi.fn()} />, { wrapper: wrapper() });
    expect(await screen.findByText('Soup, main and dessert, served all day.')).toBeTruthy();
    useLanguageStore.getState().setLocale('en');
  });

  it('marks a sold-out dish with the menu\'s own label, in Bosnian', async () => {
    useLanguageStore.getState().setLocale('bs');
    rpc.mockResolvedValue({
      data: state({ items: [{ menu_item_id: 'risotto', orderable: false, reason: 'stock', until: null, available_from: null, remaining: null, low_stock: false, on_daily_menu: true }] }),
      error: null,
    });
    render(<DailyMenuSection onOpen={() => {}} />, { wrapper: wrapper() });
    expect(await screen.findByRole('heading', { name: 'Dnevni meni' })).toBeTruthy();
    expect(await screen.findByText('Trenutno nema')).toBeTruthy();
    expect(screen.getByText('Čorba od gljiva')).toBeTruthy();
  });

  it('draws nothing when no daily menu is published', async () => {
    rpc.mockResolvedValue({ data: state({ daily_menu: null }), error: null });
    const { container } = render(<DailyMenuSection onOpen={() => {}} />, { wrapper: wrapper() });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(container.innerHTML).toBe('');
  });
});

describe('SiteDailyMenu (restaurant website)', () => {
  const venue = Object.values(VENUES)[0];

  it('shows the published daily menu with prices and a way into the menu', async () => {
    rpc.mockResolvedValue({ data: daily, error: null });
    render(<SiteDailyMenu venue={venue} />, { wrapper: wrapper('/') });
    expect(await screen.findByRole('heading', { name: 'Daily menu' })).toBeTruthy();
    expect(rpc).toHaveBeenCalledWith('public_get_daily_menu', { _venue: venue.slug, _day: undefined });
    const items = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(items[0]).toContain('Mushroom soup');
    expect(items[0]).toContain('7.50');
    expect(items[1]).toContain('Pesto risotto');
    expect(screen.getByRole('link', { name: /See the whole menu/ })).toBeTruthy();
  });

  it('in Arabic: the Arabic title', async () => {
    useLanguageStore.getState().setLocale('ar');
    rpc.mockResolvedValue({ data: daily, error: null });
    render(<SiteDailyMenu venue={venue} />, { wrapper: wrapper('/') });
    expect(await screen.findByRole('heading', { name: 'قائمة اليوم' })).toBeTruthy();
  });

  it('shows the note in the page\'s language, and the English one when that is missing', async () => {
    useLanguageStore.getState().setLocale('bs');
    rpc.mockResolvedValue({ data: daily, error: null });
    const { unmount } = render(<SiteDailyMenu venue={venue} />, { wrapper: wrapper('/') });
    expect(await screen.findByText('Juha, glavno jelo i desert.')).toBeTruthy();
    unmount();
    useLanguageStore.getState().setLocale('ar');
    render(<SiteDailyMenu venue={venue} />, { wrapper: wrapper('/') });
    expect(await screen.findByText('Soup, main and dessert, served all day.')).toBeTruthy();
    useLanguageStore.getState().setLocale('en');
  });

  it('draws nothing when none is published', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    const { container } = render(<SiteDailyMenu venue={venue} />, { wrapper: wrapper('/') });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(container.innerHTML).toBe('');
  });
});
