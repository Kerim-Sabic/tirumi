import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import OptionPicker from './OptionPicker';
import { modifierKeys } from './api';
import { defaultSelection, groupsForItem, type ModifierMenu, type ModifierSelection } from './model';
import { MODIFIER_STRINGS } from './strings';
import { isOptionError, noteOptionError, useGuestModifierState } from './guest-state';

afterEach(() => { cleanup(); useGuestModifierState.setState({ attemptedFor: null, staleDishes: [] }); });

const opt = (id: string, name: string, delta = 0, more: Record<string, unknown> = {}) => ({
  id, name, name_bs: `${name} bs`, name_ar: null, price_delta_minor: delta, is_default: false, max_quantity: 1, is_removal: false, ...more,
});

const MENU: ModifierMenu = {
  items: { latte: ['milk', 'extras'] },
  groups: [
    { id: 'milk', name: 'Milk', name_bs: 'Mlijeko', name_ar: null, min_select: 1, max_select: 1, sort_order: 1,
      options: [opt('cow', 'Cow milk', 0, { is_default: true }), opt('oat', 'Oat milk', 50)] },
    { id: 'extras', name: 'Coffee extras', name_bs: null, name_ar: null, min_select: 0, max_select: 2, sort_order: 2,
      options: [opt('shot', 'Extra shot', 100, { max_quantity: 3 }), opt('syrup', 'Vanilla syrup', 50), opt('cream', 'Whipped cream', -20)] },
  ],
};

function Harness({ initial, onValue }: { initial?: ModifierSelection[]; onValue?: (v: ModifierSelection[]) => void }) {
  const [value, setValue] = useState<ModifierSelection[]>(initial ?? defaultSelection(groupsForItem(MENU, 'latte')));
  return (
    <OptionPicker
      item={{ id: 'latte', price: 4 }}
      value={value}
      onChange={(v) => { setValue(v); onValue?.(v); }}
      lang="en"
    />
  );
}

function renderPicker(props: Parameters<typeof Harness>[0] = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(modifierKeys.item('latte'), MENU);
  return render(<QueryClientProvider client={client}><Harness {...props} /></QueryClientProvider>);
}

describe('OptionPicker', () => {
  it('draws each group in the dish order, labelled by its name, with its hints', () => {
    renderPicker();
    const milk = screen.getByRole('radiogroup', { name: 'Milk' });
    const extras = screen.getByRole('group', { name: 'Coffee extras' });
    expect(milk.compareDocumentPosition(extras) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('Required')).toBeTruthy();
    expect(screen.getByText('Optional')).toBeTruthy();
    expect(screen.getByText('Choose 1')).toBeTruthy();
    expect(screen.getByText('Choose up to 2')).toBeTruthy();
  });

  it('single choice: radios, default ticked, one tab stop, arrows move and choose', () => {
    let last: ModifierSelection[] = [];
    renderPicker({ onValue: (v) => { last = v; } });
    const cow = screen.getByRole('radio', { name: /Cow milk/ });
    const oat = screen.getByRole('radio', { name: /Oat milk/ });
    expect(cow.getAttribute('aria-checked')).toBe('true');
    expect(cow.tabIndex).toBe(0);
    expect(oat.tabIndex).toBe(-1);
    fireEvent.keyDown(cow, { key: 'ArrowDown' });
    expect(oat.getAttribute('aria-checked')).toBe('true');
    expect(cow.getAttribute('aria-checked')).toBe('false');
    expect(document.activeElement).toBe(oat);
    expect(last.map((s) => s.option_id)).toEqual(['oat']);
  });

  it('shows price changes with the app formatter, nothing when free, a minus when negative', () => {
    renderPicker();
    expect(within(screen.getByRole('radio', { name: /Oat milk/ })).getByText('+0.50 KM')).toBeTruthy();
    expect(within(screen.getByRole('radio', { name: /Cow milk/ })).queryByText(/KM/)).toBeNull();
    expect(within(screen.getByRole('checkbox', { name: /Whipped cream/ })).getByText('−0.20 KM')).toBeTruthy();
  });

  it('multi choice stops at max_select: the rest are greyed but readable', () => {
    renderPicker();
    fireEvent.click(screen.getByRole('checkbox', { name: /Extra shot/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Vanilla syrup/ }));
    const cream = screen.getByRole('checkbox', { name: /Whipped cream/ });
    expect(cream.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(cream);
    expect(cream.getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText(/Maximum reached/)).toBeTruthy();
  });

  it('an option taken more than once gets a stepper once ticked, capped at its max', () => {
    let last: ModifierSelection[] = [];
    renderPicker({ onValue: (v) => { last = v; } });
    expect(screen.queryByRole('button', { name: 'More: Extra shot' })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: /Extra shot/ }));
    const more = screen.getByRole('button', { name: 'More: Extra shot' });
    fireEvent.click(more);
    expect(last.find((s) => s.option_id === 'shot')?.quantity).toBe(2);
    expect(screen.getByText('+2.00 KM')).toBeTruthy();
    fireEvent.click(more);
    expect((more as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Fewer: Extra shot' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fewer: Extra shot' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fewer: Extra shot' }));
    expect(last.some((s) => s.option_id === 'shot')).toBe(false);
  });

  it('marks a missing required group once the sheet tried to add', () => {
    const { container } = renderPicker({ initial: [] });
    const milk = container.querySelector('[data-modifier-group="milk"]')!;
    expect(milk.className).not.toContain('ring-destructive');
    act(() => useGuestModifierState.getState().setAttempted('latte'));
    expect(milk.className).toContain('ring-destructive');
    fireEvent.click(screen.getByRole('radio', { name: /Oat milk/ }));
    expect(milk.className).not.toContain('ring-destructive');
  });

  it('renders nothing for a dish without groups', () => {
    const client = new QueryClient();
    client.setQueryData(modifierKeys.item('soup'), MENU);
    const { container } = render(
      <QueryClientProvider client={client}>
        <OptionPicker item={{ id: 'soup', price: 3 }} value={[]} onChange={() => {}} lang="en" />
      </QueryClientProvider>,
    );
    expect(container.innerHTML).toBe('');
  });
});

describe('option refusals from the server', () => {
  const err = (message: string) => ({ code: 'P0002', message, details: '["latte"]' });

  it('tells an option refusal from a sold-out dish', () => {
    expect(isOptionError(err('Unavailable: Caffè Latte (Oat milk)'))).toBe(true);
    expect(isOptionError(err('Invalid options: Caffè Latte (Milk)'))).toBe(true);
    expect(isOptionError(err('Unavailable: Caffè Latte'))).toBe(false);
    expect(isOptionError({ code: 'P0001', message: 'Invalid options: x (y)' })).toBe(false);
    expect(isOptionError(null)).toBe(false);
  });

  it('remembers the dishes and gives the guest a message in their language', () => {
    expect(noteOptionError(err('Unavailable: Caffè Latte (Oat milk)'), 'bs')).toBe(MODIFIER_STRINGS.options_changed_toast.bs);
    expect(useGuestModifierState.getState().staleDishes).toEqual(['latte']);
    expect(noteOptionError(err('Unavailable: Caffè Latte'), 'en')).toBeNull();
  });

  it('every string exists in English, Bosnian and Arabic', () => {
    for (const entry of Object.values(MODIFIER_STRINGS)) {
      expect(entry.en.trim()).not.toBe('');
      expect(entry.bs.trim()).not.toBe('');
      expect(entry.ar.trim()).not.toBe('');
    }
  });
});
