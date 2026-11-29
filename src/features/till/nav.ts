/** Workstream E — till core: its admin navigation entries (src/components/admin/nav/admin-nav.ts NavPage). */
import { Calculator } from 'lucide-react';
import type { NavPage } from '@/components/admin/nav/admin-nav';

const navPages: NavPage[] = [
  {
    label: 'Till', path: '/admin/till', icon: Calculator, area: 'service',
    about: 'Payments, splits, voids, the cash drawer',
    keywords: ['till', 'kasa', 'pay', 'payment', 'split', 'split bill', 'void', 'storno', 'discount', 'popust', 'refund',
      'shift', 'smjena', 'cash drawer', 'float', 'x report', 'change', 'card terminal', 'move table', 'merge tables'],
  },
];

export default navPages;
