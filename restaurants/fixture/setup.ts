/**
 * How the two made-up restaurants' database starts: a small floor and a short
 * menu each, enough for a guest to sit down and order. It is what the tests set
 * a new database up with (supabase/tests/provisioning.test.ts) to prove that
 * nothing of another restaurant is left in one.
 */
import { defineSetup } from '../types-data';
import menu from './menu/zelena-basta.json';
import stariMlinMenu from './menu/stari-mlin.json';

export default defineSetup({
  venues: {
    'zelena-basta': {
      mode: 'ordering',
      printFooter: 'Hvala na posjeti / Thank you',
      reservations: { open: '12:00', close: '21:00', maxParty: 8, note: 'Tables are held for 15 minutes.' },
      floor: [
        { name: 'Bašta', color: '#5E7F5A', tables: [1, 2, 3, 4, 5, 6] },
        { name: 'Sala', color: '#B4532A', tables: [7, 8, 9, 10] },
      ],
      menu,
      translation: { about: 'Zelena Bašta, a garden grill restaurant in Mostar', keepNames: ['Zelena Bašta', 'Ćevapi', 'Pljeskavica', 'Tufahija', 'Hurmašica'] },
    },
    'stari-mlin': {
      mode: 'ordering',
      printFooter: 'Grazie / Hvala / Thank you',
      reservations: { open: '12:00', close: '22:00', maxParty: 10, note: 'Please call for parties larger than ten.' },
      floor: [
        { name: 'Sala', color: '#2B5C55', tables: [1, 2, 3, 4, 5, 6, 7, 8] },
        { name: 'Terasa', color: '#8A6A2E', tables: [9, 10, 11, 12] },
      ],
      menu: stariMlinMenu,
      translation: { about: 'Stari Mlin, an Italian restaurant by the river in Travnik', keepNames: ['Stari Mlin', 'Bruschetta', 'Carpaccio', 'Tagliatelle', 'Risotto', 'Panna Cotta', 'Espresso'] },
    },
  },
});
