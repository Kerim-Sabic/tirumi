/** Fast onboarding: its admin navigation entry (src/components/admin/nav/admin-nav.ts NavPage). */
import { Rocket } from 'lucide-react';
import type { NavPage } from '@/components/admin/nav/admin-nav';

const navPages: NavPage[] = [
  {
    label: 'Get ready to open', path: '/admin/get-ready', icon: Rocket, area: 'setup',
    about: 'The steps from an empty restaurant to your first order',
    keywords: ['get ready', 'setup', 'set up', 'checklist', 'onboarding', 'getting started', 'start', 'first order', 'test order', 'go live',
      'open', 'launch', 'import menu', 'import', 'upload menu', 'excel', 'csv', 'pdf', 'photo of menu', 'menu from till', 'rss', 'jelovnik', 'cjenovnik'],
  },
];

export default navPages;
