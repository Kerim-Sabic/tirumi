/** The walk-in waitlist: its admin navigation entry (Admin → Service). */
import { ListOrdered } from 'lucide-react';
import type { NavPage } from '@/components/admin/nav/admin-nav';

const navPages: NavPage[] = [
  {
    label: 'Waitlist', path: '/admin/waitlist', icon: ListOrdered, area: 'service',
    about: 'Walk-in queue: settings and the door QR code',
    keywords: ['waitlist', 'wait list', 'queue', 'walk-in', 'walk in', 'door', 'host', 'waiting', 'line', 'lista čekanja', 'red čekanja', 'čekaonica'],
  },
];

export default navPages;
