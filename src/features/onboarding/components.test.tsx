/**
 * The screens' parts, rendered: a row of the review (suggestions are dashed and unticked until the owner
 * ticks them; a price typed with a comma is read), the dashboard card (shown while the restaurant is not
 * live, gone when it is, and put away on request), and the photo reader's client side with the function mocked.
 */
import * as React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OnboardingState } from './api';
import { buildRow } from './import/build';
import type { ImportRow } from './import/model';
import { ReviewRow } from './ReviewRow';

const invoke = vi.fn();
const rpc = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a), functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));

const base = (): OnboardingState => ({
  venue: { id: 'v1', name: 'Luna', slug: 'luna', is_live: false, currency: 'BAM' },
  counts: { categories: 1, items: 4, items_available: 4, tables: 0, sections: 0, waiters: 0, waiters_with_pin: 0, printers: 0, printers_seen: 0, orders: 0 },
  settings: { print_header: 'Luna', service_open: null, service_close: null, ordering_enabled: true },
  state: { marks: {}, test_started_at: null, test_seen_at: null, test_cleared_at: null, live_at: null, test_table: null },
  test_order: null,
});

const wrap = (node: React.ReactNode) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter>{node}</MemoryRouter></QueryClientProvider>);
};

beforeEach(() => { invoke.mockReset(); rpc.mockReset(); localStorage.clear(); });

function rowProps(row: ImportRow, over: Partial<React.ComponentProps<typeof ReviewRow>> = {}): React.ComponentProps<typeof ReviewRow> {
  return {
    row, index: 0, flags: [], selected: false, expanded: true, currencyLabel: 'KM', categoryListId: 'cats',
    onSelect: vi.fn(), onChange: vi.fn(), onExpand: vi.fn(), onToggleAllergen: vi.fn(), onToggleDiet: vi.fn(), onTickSuggested: vi.fn(),
    ...over,
  };
}

describe('a row of the review', () => {
  const pizza = () => buildRow({ category: 'Hrana', section: 'Pizze', name: 'Pizza sa sirom', price: '8,50' });

  it('shows the app’s guesses as dashed, unpressed suggestions, and ticks only through the owner’s tap', () => {
    const props = rowProps(pizza());
    render(<ul><ReviewRow {...props} /></ul>);
    const allergens = screen.getByRole('group', { name: 'Allergens' });
    const gluten = within(allergens).getByRole('button', { name: /Gluten/ });
    expect(gluten).toHaveAttribute('aria-pressed', 'false');
    expect(gluten).toHaveTextContent('suggested');
    expect(gluten.className).toMatch(/border-dashed/);
    // An allergen nobody suggested has no marker at all.
    expect(within(allergens).getByRole('button', { name: /Fish/ })).not.toHaveTextContent('suggested');
    expect(props.onToggleAllergen).not.toHaveBeenCalled();
    fireEvent.click(gluten);
    expect(props.onToggleAllergen).toHaveBeenCalledWith(props.row.id, 'gluten');
    expect(screen.getByText(/not saved/)).toBeInTheDocument();
  });

  it('shows a ticked allergen as pressed, and says how many suggestions are left to tick', () => {
    const row = { ...pizza(), allergens: ['gluten' as const] };
    const props = rowProps(row);
    render(<ul><ReviewRow {...props} /></ul>);
    expect(within(screen.getByRole('group', { name: 'Allergens' })).getByRole('button', { name: /Gluten/ })).toHaveAttribute('aria-pressed', 'true');
    const tickAll = screen.getByRole('button', { name: /Tick the \d+ suggested/ });
    fireEvent.click(tickAll);
    expect(props.onTickSuggested).toHaveBeenCalledWith(row.id);
  });

  it('reads a price typed with a comma, and keeps what it cannot read as typed', () => {
    const props = rowProps(pizza(), { expanded: false });
    render(<ul><ReviewRow {...props} /></ul>);
    const price = screen.getByLabelText('Price in KM');
    expect(price).toHaveValue('8.50');
    fireEvent.change(price, { target: { value: '9,5' } });
    expect(props.onChange).toHaveBeenLastCalledWith(props.row.id, { price_minor: 950, price_text: undefined });
    fireEvent.change(price, { target: { value: 'po dogovoru' } });
    expect(props.onChange).toHaveBeenLastCalledWith(props.row.id, { price_minor: null, price_text: 'po dogovoru' });
  });

  it('says what is wrong in words, marks the price field invalid, and offers to leave the dish out', () => {
    const row = buildRow({ category: 'Hrana', section: 'Pizze', name: 'Dnevni specijalitet', price: '' });
    const props = rowProps(row, { expanded: false, flags: [{ code: 'no_price', level: 'error', text: 'Needs a price.' }] });
    render(<ul><ReviewRow {...props} /></ul>);
    expect(screen.getByText('Needs a price.')).toBeInTheDocument();
    expect(screen.getByLabelText('Price in KM')).toHaveAttribute('aria-invalid', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Leave out Dnevni specijalitet' }));
    expect(props.onChange).toHaveBeenCalledWith(row.id, { include: false });
  });

  it('keeps the station as a pair of buttons that say which is chosen, and a correction is the owner’s', () => {
    const props = rowProps(buildRow({ category: 'Piće', section: 'Kafe', name: 'Espresso', price: '2,00' }), { expanded: false });
    render(<ul><ReviewRow {...props} /></ul>);
    const bar = screen.getByRole('button', { name: 'Bar' });
    expect(bar).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Kitchen' }));
    expect(props.onChange).toHaveBeenCalledWith(props.row.id, { station: 'kitchen', station_guessed: false });
  });

  it('has a name for every field a screen reader needs', () => {
    render(<ul><ReviewRow {...rowProps(pizza(), { expanded: false })} /></ul>);
    for (const name of ['Name', 'Category', 'Section', 'Price in KM']) expect(screen.getByLabelText(name)).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /is made at/ })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Select Pizza sa sirom' })).toBeInTheDocument();
  });
});

describe('the dashboard card', () => {
  const card = async () => {
    const { default: SetupCard } = await import('./SetupCard');
    wrap(<SetupCard venueId="v1" venueSlug="luna" />);
  };

  it('says where the owner is and what is next, while the restaurant is not live', async () => {
    rpc.mockResolvedValue({ data: base(), error: null });
    await card();
    expect(await screen.findByTestId('setup-card')).toBeInTheDocument();
    expect(screen.getByTestId('setup-card-next')).toHaveTextContent('Tables and areas');
    expect(screen.getByTestId('setup-card-count')).toHaveTextContent('1 of 7');
    expect(screen.getByTestId('setup-card-continue')).toHaveAttribute('href', '/admin/get-ready');
    expect(rpc).toHaveBeenCalledWith('admin_get_onboarding');
  });

  it('is not there once the restaurant is live', async () => {
    const live = base();
    live.venue.is_live = true;
    rpc.mockResolvedValue({ data: live, error: null });
    await card();
    await waitFor(() => expect(rpc).toHaveBeenCalled());
    expect(screen.queryByTestId('setup-card')).toBeNull();
  });

  it('is not there when the server has no checklist (an older database), and says nothing', async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    await card();
    await waitFor(() => expect(rpc).toHaveBeenCalled());
    expect(screen.queryByTestId('setup-card')).toBeNull();
  });

  it('can be put away for this restaurant, and stays away', async () => {
    rpc.mockResolvedValue({ data: base(), error: null });
    await card();
    fireEvent.click(await screen.findByRole('button', { name: 'Hide this card' }));
    expect(screen.queryByTestId('setup-card')).toBeNull();
    expect(localStorage.getItem('admin:setupCardHidden:luna')).toBe('1');
  });
});

describe('the photo reader, client side', () => {
  it('asks the server whether it is switched on, and says so plainly when it is not', async () => {
    const { aiStatus, NOT_CONFIGURED } = await import('./import/ai');
    invoke.mockResolvedValueOnce({ data: { ok: true, configured: false }, error: null });
    expect(await aiStatus('luna')).toEqual({ configured: false, message: NOT_CONFIGURED });
    expect(invoke).toHaveBeenCalledWith('menu-import-extract', { body: { check: true, venue: 'luna' } });
    invoke.mockResolvedValueOnce({ data: { ok: true, configured: true }, error: null });
    expect(await aiStatus('luna')).toEqual({ configured: true });
    invoke.mockRejectedValueOnce(new Error('offline'));
    expect(await aiStatus('luna')).toMatchObject({ configured: false });
  });

  it('turns what the model read into rows: a photo starts below a spreadsheet, a doubt lowers it, a price is read by the same rules', async () => {
    const { rowsFromReading } = await import('./import/ai');
    const menu = rowsFromReading({
      currency: 'KM', language: 'bs', notes: ['A part was cut off.'],
      items: [
        { category: 'Hrana', section: 'Pizze', name: 'Margherita', price: '8,50', description: 'paradajz, sir', page: 1, unsure: false, note: '' },
        { category: 'Hrana', section: 'Pizze', name: 'Capricciosa', price: '1O,00', description: '', page: 2, unsure: true, note: 'Smudged.' },
        { category: '', section: '', name: 'Espresso', price: '2,00', description: '', page: null, unsure: false, note: '' },
      ],
    })!;
    expect(menu.kind).toBe('photo');
    expect(menu.currency).toBe('KM');
    expect(menu.notes).toEqual(['A part was cut off.']);
    const [a, b, c] = menu.rows;
    expect(a).toMatchObject({ price_minor: 850, confidence: 0.8, source: { page: 1 } });
    expect(b).toMatchObject({ price_minor: null, price_text: '1O,00' });
    expect(b.confidence).toBeLessThanOrEqual(0.35);
    expect(b.note).toMatch(/Smudged/);
    // No category on the photo: guessed from the name and said so.
    expect(c).toMatchObject({ category: 'Piće', section: 'Piće', station: 'bar' });
    expect(c.note).toMatch(/guessed/);
    // A suggestion is only a suggestion even from a photo.
    expect(a.allergens).toEqual([]);
    expect(rowsFromReading({ currency: null, language: null, notes: [], items: [] })).toBeNull();
  });

  it('fits a photo within 1600 px and never enlarges one', async () => {
    const { fitWithin, MAX_EDGE } = await import('./import/ai');
    expect(MAX_EDGE).toBe(1600);
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it('reads a scanned PDF through the function and returns the server’s own words when it refuses', async () => {
    const { readPhotos } = await import('./import/ai');
    const pdf = new File([new Uint8Array(500)], 'menu.pdf', { type: 'application/pdf' });
    // jsdom's File has no arrayBuffer(); the browsers do.
    Object.defineProperty(pdf, 'arrayBuffer', { value: async () => new Uint8Array(500).buffer });
    invoke.mockResolvedValueOnce({
      data: { ok: true, currency: 'KM', language: 'bs', notes: [], items: [{ category: 'Hrana', section: 'Pizze', name: 'Margherita', price: '8,50', description: '', page: 1, unsure: false, note: '' }], model: 'claude-haiku-5-5', usage: { input_tokens: 3000, output_tokens: 400 } },
      error: null,
    });
    const ok = await readPhotos([pdf], 'luna');
    expect(ok).toMatchObject({ model: 'claude-haiku-5-5', menu: { kind: 'photo' } });
    const [name, init] = invoke.mock.calls[0] as [string, { body: { venue: string; files: { media_type: string; data: string }[] } }];
    expect(name).toBe('menu-import-extract');
    expect(init.body.venue).toBe('luna');
    expect(init.body.files).toEqual([{ media_type: 'application/pdf', data: expect.any(String) }]);

    const refusal = new Response(JSON.stringify({ code: 'ai_not_configured', error: 'Reading a photo is not switched on for this restaurant yet.' }), { status: 503 });
    invoke.mockResolvedValueOnce({ data: null, error: Object.assign(new Error('503'), { context: refusal }) });
    expect(await readPhotos([pdf], 'luna')).toEqual({ menu: null, problem: { code: 'ai_not_configured', message: 'Reading a photo is not switched on for this restaurant yet.' } });

    expect(await readPhotos([], 'luna')).toMatchObject({ menu: null, problem: { code: 'unreadable' } });
    expect(await readPhotos(Array.from({ length: 7 }, () => pdf), 'luna')).toMatchObject({ menu: null, problem: { code: 'too_large' } });
    const big = new File([new Uint8Array(11 * 1024 * 1024)], 'big.pdf', { type: 'application/pdf' });
    expect(await readPhotos([big], 'luna')).toMatchObject({ menu: null, problem: { code: 'unreadable' } });
  });
});
