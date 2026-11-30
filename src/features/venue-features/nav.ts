/** Feature switches: its admin navigation entry (src/components/admin/nav/admin-nav.ts NavPage). */
import { Puzzle } from 'lucide-react';
import type { NavPage } from '@/components/admin/nav/admin-nav';

const navPages: NavPage[] = [
  {
    label: 'Features', path: '/admin/features', icon: Puzzle, area: 'setup',
    about: 'Switch parts of tirumi on or off',
    keywords: ['features', 'switch on', 'switch off', 'turn on', 'turn off', 'enable', 'disable', 'waiter ordering',
      'shared cart', 'menu times', 'stock', 'counting', 'shift', 'guest list', 'stamp card', 'loyalty', 'discount codes',
      'whatsapp', 'email', 'card tips', 'fiscal', 'pos api', 'uključi', 'isključi', 'funkcije'],
  },
];

export default navPages;
