/**
 * Workstream A — menu modifiers and options: its slot registrations.
 * Imported once by src/features/slots.ts (so by App.tsx, on every page).
 *
 * - The guest's dish sheet gets the option picker (OptionPicker).
 * - Admin → Menu gets an "Options" tab: the restaurant's option groups (ModifierLibrary).
 * - The dish editor gets an "Options" panel: which groups the dish offers (ItemModifierGroups).
 *
 * The components load on first use (slot-entries.tsx).
 */
import { registerSlot } from '@/components/slots';
import OptionPicker from './OptionPicker';
import { ItemPanel, LibraryTab } from './slot-entries';

registerSlot('guest.dish.options', OptionPicker, { id: 'modifiers.option-picker' });
registerSlot('admin.menu.tabs', LibraryTab, { id: 'modifiers.library', label: 'Options' });
registerSlot('admin.menu-item.panel', ItemPanel, { id: 'modifiers.item-groups' });
