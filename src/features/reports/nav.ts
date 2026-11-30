/** Detailed reports (i3/reports): its admin navigation entry (Admin → Reports). */
import { FileSpreadsheet } from 'lucide-react';
import type { NavPage } from '@/components/admin/nav/admin-nav';

const navPages: NavPage[] = [
  {
    label: 'Detailed reports', path: '/admin/detailed-reports', icon: FileSpreadsheet, area: 'reports',
    about: 'Busy hours, sales, voids, tips, export',
    keywords: ['busy hours', 'heat map', 'heatmap', 'rush hour', 'sales by dish', 'best sellers', 'category', 'station', 'options', 'refunds', 'voids', 'storno',
      'discounts', 'popusti', 'who voided', 'tips', 'napojnice', 'gratuity', 'table turn', 'turn time', 'spend per guest', 'average check', 'take-away vs table',
      'pickup vs table', 'export', 'accountant', 'knjigovođa', 'knjigovodja', 'csv', 'excel', 'xlsx', 'izvoz', 'izvještaj', 'report'],
  },
];

export default navPages;
