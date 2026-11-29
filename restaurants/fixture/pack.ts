/**
 * The test pack: two made-up restaurants with one owner and one database,
 * and nothing but their facts, a theme, a short menu each and a setup. No
 * website copy and no photographs of its own, so everything else it shows
 * comes from restaurants/_base.
 *
 * The unit and end-to-end tests run with it switched on (RESTAURANT=fixture,
 * vitest.config.ts), so they see a pack with two venues in two looks: Zelena
 * Bašta in the 'classic' look and Stari Mlin in the 'ristorante' look.
 * `npm run leaks` builds it and checks that nothing of another pack turns up
 * in its site. It is not a customer and is never deployed: every name,
 * address and phone number here is invented.
 */
import { definePack } from '../types';

export default definePack({
  id: 'fixture',
  defaultVenue: 'zelena-basta',
  storagePrefix: 'zb',
  sites: {
    'zelena-basta': { url: 'https://zelenabasta.example', live: true },
    'stari-mlin': { url: 'https://starimlin.example', live: true },
  },
  venues: {
    'zelena-basta': {
      slug: 'zelena-basta',
      // The first venue's row in a new database (the schema ships it with this id).
      dbId: 'a5000000-0000-4000-8000-000000000001',
      name: 'Zelena Bašta',
      alternateNames: ['Restoran Zelena Bašta'],
      tagline: 'Garden Grill & Wine',
      phone: '+387 36 555 010',
      phoneHref: '+38736555010',
      address: 'Ulica Lipa 7',
      city: 'Mostar',
      country: 'BA',
      geo: null,
      mapsUrl: '',
      hours: [
        { days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday'], opens: '10:00', closes: '22:00' },
        { days: ['Friday', 'Saturday', 'Sunday'], opens: '10:00', closes: '24:00' },
      ],
      instagram: null,
      facebook: null,
      reviewUrl: null,
      live: true,
      postalCode: '88000',
      municipality: null,
      mapsListingUrl: null,
      amenities: { parking: true, terrace: true, wifi: true, childFriendly: true, takeaway: true, delivery: false },
      look: 'classic',
      // No files of its own: a pack that names none here is given the shared defaults.
      brand: {
        themeColor: '#b4532a', manifest: '/manifest.webmanifest', waiterManifest: '/manifest-waiter.webmanifest',
        managerManifest: '/manifest-manager.webmanifest', managerTouchIcon: '/icons/manager-apple-touch-icon.png',
        icon: '/icons/icon-192.png', appleTouchIcon: '/icons/apple-touch-icon.png', headingFont: '/fonts/lora.woff2',
      },
    },
    'stari-mlin': {
      slug: 'stari-mlin',
      // The second venue's row in a new database (the schema ships it with this id).
      dbId: 'a5000000-0000-4000-8000-000000000002',
      name: 'Stari Mlin',
      alternateNames: ['Ristorante Stari Mlin'],
      tagline: 'Cucina di Fiume',
      phone: '+387 30 555 020',
      phoneHref: '+38730555020',
      address: 'Obala Mlinara 3',
      city: 'Travnik',
      country: 'BA',
      geo: null,
      mapsUrl: '',
      hours: [
        { days: ['Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], opens: '12:00', closes: '23:00' },
        { days: ['Sunday'], opens: '12:00', closes: '18:00' },
      ],
      instagram: null,
      facebook: null,
      reviewUrl: null,
      live: true,
      postalCode: '72270',
      municipality: null,
      mapsListingUrl: null,
      amenities: { parking: false, terrace: true, wifi: true, childFriendly: true, takeaway: false, delivery: false },
      look: 'ristorante',
      // Its own icons and manifests beside the first venue's, so a phone installs it as an app of its own.
      brand: {
        themeColor: '#f4efe6', manifest: '/manifest-stari-mlin.webmanifest', waiterManifest: '/manifest-waiter-stari-mlin.webmanifest',
        managerManifest: '/manifest-manager-stari-mlin.webmanifest', managerTouchIcon: '/brand/stari-mlin/manager-apple-touch-icon.png',
        icon: '/brand/stari-mlin/icon-192.png', appleTouchIcon: '/brand/stari-mlin/apple-touch-icon.png', headingFont: '/fonts/cormorant-italic.woff2',
      },
    },
  },
});
