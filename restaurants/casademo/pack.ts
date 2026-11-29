/**
 * Casa Demo: the made-up restaurant of the offline demo (docs/demo-mode.md),
 * a modern Mediterranean kitchen and bar. It is what the demo shows restaurant
 * owners, and it is the only pack the demo is ever built with: vite.config.ts
 * switches it on for demo mode whatever pack the checkout has on, so no real
 * restaurant's name, photographs or files can reach the demo.
 *
 * Nothing here belongs to a real venue. The address, phone and city are
 * invented for the story the demo tells; the second venue row the schema ships
 * with stays in the database, switched off (src/demo/brand.ts, SPARE_VENUE).
 *
 * What the demo shows beyond these facts lives with the demo itself:
 * src/demo/brand.ts (the product's name, its icon, the contact, the staff accounts) and
 * src/demo/seed (the menu, the floor, ten weeks of trading). Its dish
 * photographs are this pack's own (./photos.ts, public/menu/).
 */
import { EVERY_DAY, definePack } from '../types';

export default definePack({
  id: 'casademo',
  defaultVenue: 'casademo',
  storagePrefix: 'casademo',
  // No website: the demo's own hub is at "/", and its address is wherever the demo is open (src/lib/seo/site-url.ts).
  sites: {},
  venues: {
    casademo: {
      slug: 'casademo',
      // The first venue's row in a new database (the schema ships it with this id).
      dbId: 'a5000000-0000-4000-8000-000000000001',
      name: 'Casa Demo',
      alternateNames: [],
      tagline: 'Mediterranean Kitchen & Bar',
      phone: '+387 33 555 010',
      phoneHref: '+38733555010',
      address: 'Obala Kulina bana 12',
      city: 'Sarajevo',
      country: 'BA',
      geo: null,
      mapsUrl: '',
      hours: [{ days: EVERY_DAY, opens: '08:00', closes: '23:00' }],
      instagram: null,
      facebook: null,
      reviewUrl: null,
      live: true,
      look: 'classic',
      // The build's usual icon and manifest addresses (made from the theme colour, scripts/pack/brand-assets.mjs).
      // The demo itself shows its drawn monogram instead (src/demo/brand.ts, DEMO_ICON).
      brand: {
        themeColor: '#7e9b79', manifest: '/manifest.webmanifest', waiterManifest: '/manifest-waiter.webmanifest',
        managerManifest: '/manifest-manager.webmanifest', managerTouchIcon: '/icons/manager-apple-touch-icon.png',
        icon: '/icons/icon-192.png', appleTouchIcon: '/icons/apple-touch-icon.png', headingFont: '/fonts/lora.woff2',
      },
    },
  },
});
