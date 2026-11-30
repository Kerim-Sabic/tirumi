/**
 * Fast onboarding: its slot registrations.
 * - Admin → Menu gets an "Import menu" tab (?tab=onboarding.import).
 * - The admin home gets the "Get ready to open" card while the restaurant is not live.
 */
import { registerSlot } from '@/components/slots';
import ImportMenu from './ImportMenu';
import SetupCard from './SetupCard';

registerSlot('admin.menu.tabs', ImportMenu, { id: 'onboarding.import', label: 'Import menu', order: 90 });
registerSlot('admin.dashboard.cards', SetupCard, { id: 'onboarding.setup', label: 'Get ready to open', order: 5 });
