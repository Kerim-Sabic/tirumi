/** Take-away and pickup (i3/pickup): its admin navigation entry (Admin → Service). */
import { ShoppingBag } from 'lucide-react';
import type { NavPage } from '@/components/admin/nav/admin-nav';

const navPages: NavPage[] = [
  {
    label: 'Take-away', path: '/admin/pickup', icon: ShoppingBag, area: 'service',
    about: 'Pickup orders, times and capacity',
    keywords: ['take-away', 'takeaway', 'take away', 'pickup', 'pick up', 'collect', 'order ahead', 'to go', 'coffee to go',
      'slots', 'pickup times', 'pause', 'za ponijeti', 'preuzimanje'],
  },
];

export default navPages;
