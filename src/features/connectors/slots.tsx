/**
 * Workstream F — open POS API, fiscal adapters, venue agent: its slot registrations.
 * - a card on the admin dashboard when events were not accepted or a fiscal receipt needs checking.
 */
import { registerSlot } from '@/components/slots';
import ConnectionsAttentionCard from './AttentionCard';

registerSlot('admin.dashboard.cards', ConnectionsAttentionCard, { id: 'connectors.attention', label: 'Connections', order: 90 });
