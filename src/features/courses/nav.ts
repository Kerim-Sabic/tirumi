/** Courses, hold and fire (i7/courses): its admin navigation entry (Admin → Menu). */
import { Layers } from 'lucide-react';
import type { NavPage } from '@/components/admin/nav/admin-nav';

const navPages: NavPage[] = [
  {
    label: 'Courses', path: '/admin/courses', icon: Layers, area: 'menu',
    about: 'Starters, mains, desserts: hold and fire',
    keywords: ['courses', 'course', 'hold', 'fire', 'fire mains', 'starters', 'mains', 'desserts', 'coursing',
      'slijed', 'sljedovi', 'predjelo', 'glavno jelo', 'desert'],
  },
];

export default navPages;
