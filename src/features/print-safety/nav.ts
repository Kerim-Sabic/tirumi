/** Print safety: its admin navigation entry (src/components/admin/nav/admin-nav.ts NavPage). */
import { ShieldCheck } from 'lucide-react';
import type { NavPage } from '@/components/admin/nav/admin-nav';

const navPages: NavPage[] = [
  {
    label: 'Print safety', path: '/admin/print-safety', icon: ShieldCheck, area: 'setup',
    about: 'Printer health, tickets that did not print, fallback printers and batching',
    keywords: ['print', 'printer', 'printers', 'not printing', 'did not print', 'failed ticket', 'lost ticket', 'offline', 'fallback',
      'backup printer', 'batching', 'batch', 'reprint', 'test page', 'paper', 'kitchen printer', 'bar printer', 'alert',
      'štampač', 'tiket', 'štampa', 'rezervni', 'طابعة', 'تذكرة'],
  },
];

export default navPages;
