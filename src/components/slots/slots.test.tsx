import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { Slot, registerSlot, slotEntries, SLOT_NAMES } from '@/components/slots';
import { clearSlots } from '@/components/slots/registry';

afterEach(() => clearSlots());

const props = { sessionId: 's', sessionToken: 't', lang: 'en' as const };

describe('slots (phase1.md 2.12)', () => {
  it('renders nothing until a feature registers', () => {
    const { container } = render(<Slot name="guest.tab.footer" props={props} />);
    expect(container.innerHTML).toBe('');
  });

  it('renders registered components in order with the slot props, and updates live', () => {
    registerSlot('guest.tab.footer', ({ sessionId }) => <p>second {sessionId}</p>, { id: 'b.second', order: 20 });
    render(<Slot name="guest.tab.footer" props={props} />);
    expect(screen.getByText('second s')).toBeTruthy();
    act(() => {
      registerSlot('guest.tab.footer', () => <p>first</p>, { id: 'a.first', order: 10 });
    });
    expect(screen.getAllByText(/first|second/).map((n) => n.textContent)).toEqual(['first', 'second s']);
  });

  it('replaces an entry registered again under the same id, and unregisters', () => {
    registerSlot('admin.dashboard.cards', () => <p>old</p>, { id: 'crm.card', label: 'CRM' });
    const off = registerSlot('admin.dashboard.cards', () => <p>new</p>, { id: 'crm.card', label: 'CRM' });
    expect(slotEntries('admin.dashboard.cards')).toHaveLength(1);
    expect(slotEntries('admin.dashboard.cards')[0].label).toBe('CRM');
    off();
    expect(slotEntries('admin.dashboard.cards')).toHaveLength(0);
  });

  it('drops a component that throws instead of taking the page down', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    registerSlot('guest.tab.footer', () => { throw new Error('boom'); }, { id: 'x.broken' });
    registerSlot('guest.tab.footer', () => <p>still here</p>, { id: 'y.fine' });
    render(<Slot name="guest.tab.footer" props={props} />);
    expect(screen.getByText('still here')).toBeTruthy();
    err.mockRestore();
  });

  it('needs an id', () => {
    expect(() => registerSlot('guest.tab.footer', () => null, { id: '' })).toThrow(/needs an id/);
  });

  it('lists the ten slots of the plan, the print alert and the staff quick links', () => {
    expect(SLOT_NAMES).toHaveLength(12);
    expect(SLOT_NAMES).toContain('staff.print-alert');
  });
});
