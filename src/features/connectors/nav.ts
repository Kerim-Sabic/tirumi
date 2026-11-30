/** Workstream F — open POS API, fiscal adapters, venue agent: its admin navigation entries (src/components/admin/nav/admin-nav.ts NavPage). */
import { Plug } from 'lucide-react';
import type { NavPage } from '@/components/admin/nav/admin-nav';

const navPages: NavPage[] = [
  {
    label: 'Connections', path: '/admin/connections', icon: Plug, area: 'setup',
    about: 'Tills, the venue PC and the fiscal device',
    keywords: ['connections', 'integration', 'till', 'pos', 'kasa', 'webhook', 'api', 'agent', 'fiscal', 'fiskalni',
      'fiskalizacija', 'receipt', 'račun', 'printer', 'ofs', 'cis', 'esir', 'token'],
  },
];

export default navPages;
