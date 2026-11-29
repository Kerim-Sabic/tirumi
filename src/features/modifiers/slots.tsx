/**
 * Workstream A — menu modifiers and options: its slot registrations.
 * Imported once by src/features/slots.ts (so by App.tsx, on every page).
 *
 * - Admin → Menu gets an "Options" tab: the restaurant's option groups (ModifierLibrary).
 * - The dish editor gets an "Options" panel: which groups the dish offers (ItemModifierGroups).
 *
 * The components load on first use (slot-entries.tsx).
 */
import { registerSlot } from '@/components/slots';
import { ItemPanel, LibraryTab } from './slot-entries';

registerSlot('admin.menu.tabs', LibraryTab, { id: 'modifiers.library', label: 'Options' });
registerSlot('admin.menu-item.panel', ItemPanel, { id: 'modifiers.item-groups' });
