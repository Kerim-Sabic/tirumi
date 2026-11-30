/** Workstream D — dayparts, daily menu, stock-based 86ing: its admin navigation entries (src/components/admin/nav/admin-nav.ts NavPage). */
import { CalendarDays, Clock3, Package } from 'lucide-react';
import type { NavPage } from '@/components/admin/nav/admin-nav';

const navPages: NavPage[] = [
  {
    label: 'Menu times', path: '/admin/menu-times', icon: Clock3, area: 'menu',
    about: 'When breakfast, lunch and dinner are served',
    keywords: ['menu times', 'daypart', 'dayparts', 'breakfast', 'brunch', 'lunch', 'dinner', 'late night', 'hours', 'time of day',
      'only in the morning', 'available from', 'doručak', 'ručak', 'večera'],
  },
  {
    label: 'Daily menu', path: '/admin/daily-menu', icon: CalendarDays, area: 'menu',
    about: 'The dnevni meni, on the menu and website',
    keywords: ['daily menu', 'dnevni meni', 'menu of the day', 'today’s menu', 'lunch menu', 'set menu', 'special', 'specials', 'publish', 'unpublish'],
  },
  {
    label: 'Stock', path: '/admin/stock', icon: Package, area: 'menu',
    about: 'Portions left, sold out until later',
    keywords: ['stock', 'count', 'portions', 'how many left', 'low stock', 'sold out', 'sold out until', 'end of service', '86', 'eighty-six',
      'out of stock', 'back on', 'zalihe', 'rasprodano'],
  },
];

export default navPages;
