/** Delivery orders (i6/delivery): its admin navigation entry (Admin → Service). */
import { Bike } from 'lucide-react';
import type { NavPage } from '@/components/admin/nav/admin-nav';

const navPages: NavPage[] = [
  {
    label: 'Delivery orders', path: '/admin/delivery', icon: Bike, area: 'service',
    about: 'Wolt, Glovo, Korpa and phone orders',
    keywords: ['delivery', 'wolt', 'glovo', 'korpa', 'zapp', 'courier', 'platform', 'phone order', 'dostava', 'kurir', 'narudžbe za dostavu',
      'delivery platform', 'owed by platform', 'handover', 'needs attention'],
  },
];

export default navPages;
