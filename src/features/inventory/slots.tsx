/**
 * Inventory: its slot registrations.
 *  - a card on the admin dashboard when an ingredient is low or below zero.
 */
import { registerSlot } from '@/components/slots';
import LowStockCard from './LowStockCard';

registerSlot('admin.dashboard.cards', LowStockCard, { id: 'inventory.low-stock', label: 'Low stock', order: 70 });
