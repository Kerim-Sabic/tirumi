/** Workstream C — guest CRM: identity, consent, loyalty, codes, campaigns: its admin navigation entries (src/components/admin/nav/admin-nav.ts NavPage). */
import { HeartHandshake } from 'lucide-react';
import type { NavPage } from '@/components/admin/nav/admin-nav';

const navPages: NavPage[] = [
  {
    label: 'Guests', path: '/admin/crm', icon: HeartHandshake, area: 'service',
    about: 'Guest list, loyalty card, codes, campaigns, consent',
    keywords: [
      'guests', 'guest list', 'crm', 'customers', 'regulars', 'returning guests', 'loyalty', 'stamp card', 'stamps', 'reward',
      'discount code', 'promo code', 'codes', 'campaign', 'win-back', 'welcome message', 'review', 'consent', 'privacy', 'GDPR',
      'data request', 'delete guest', 'export guest', 'whatsapp', 'email', 'unsubscribe',
      'gosti', 'lojalnost', 'pečati', 'pecati', 'kartica', 'nagrada', 'kodovi', 'popust', 'kampanja', 'saglasnost', 'privatnost',
    ],
  },
];

export default navPages;
