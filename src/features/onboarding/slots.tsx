/**
 * Fast onboarding: its slot registrations.
 * - Admin → Menu gets an "Import menu" tab (?tab=onboarding.import).
 * (The "Get ready to open" card on the admin home is rendered by AdminDashboard itself, at the top, where the older setup card was.)
 */
import { registerSlot } from '@/components/slots';
import ImportMenu from './ImportMenu';

registerSlot('admin.menu.tabs', ImportMenu, { id: 'onboarding.import', label: 'Import menu', order: 90 });
