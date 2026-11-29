/**
 * @vitest-environment node
 *
 * Parking, terrace, Wi-Fi, children, takeaway and delivery: answered only as
 * the owner confirmed them in the pack (restaurants/fixture/pack.ts), "no" included.
 */
import { describe, expect, it } from 'vitest';
import { VENUES } from '../venues';
import { amenityFaq } from './amenity-faq';
import { faqEntries, homeGraph, LOCALES } from './structured-data';

const zelenaBasta = VENUES['zelena-basta'];

describe('the amenities, answered', () => {
  it('say yes to what the owner confirmed and no to delivery, in all three languages', () => {
    expect(amenityFaq(zelenaBasta, 'en')).toEqual([
      { q: 'Is there parking at Zelena Bašta?', a: 'Yes, there is parking.' },
      { q: 'Does Zelena Bašta have a terrace?', a: 'Yes, there is a terrace.' },
      { q: 'Is there Wi-Fi at Zelena Bašta?', a: 'Yes, there is Wi-Fi for guests.' },
      { q: 'Are children welcome at Zelena Bašta?', a: 'Yes, children are welcome.' },
      { q: 'Does Zelena Bašta do takeaway or delivery?', a: 'Takeaway, yes; there is no delivery.' },
    ]);
    expect(amenityFaq(zelenaBasta, 'bs')[3].q).toBe('Jesu li djeca dobrodošla u Zelenoj Bašti?');
    expect(amenityFaq(zelenaBasta, 'bs')[4].a).toBe('Hrana za ponijeti, da; dostave nema.');
    expect(amenityFaq(zelenaBasta, 'ar')[4].a).toBe('نعم للطلبات الخارجية؛ ولا يوجد توصيل.');
  });

  it('ask nothing of a restaurant whose amenities nobody confirmed', () => {
    expect(amenityFaq({ ...zelenaBasta, amenities: null }, 'en')).toEqual([]);
  });

  it('are on both restaurants’ FAQ, and in Zelena Bašta’s FAQPage data word for word', () => {
    for (const l of LOCALES) {
      const asked = amenityFaq(zelenaBasta, l);
      expect(faqEntries(zelenaBasta, l, true, false, null)).toEqual(expect.arrayContaining(asked));
      const data = (homeGraph(zelenaBasta, l, true, false, null)['@graph'].find((n) => (n as { '@type': string })['@type'] === 'FAQPage') as
        { mainEntity: { name: string; acceptedAnswer: { text: string } }[] }).mainEntity.map((q) => ({ q: q.name, a: q.acceptedAnswer.text }));
      expect(data).toEqual(expect.arrayContaining(asked));
      const second = VENUES['stari-mlin'];
      expect(faqEntries(second, l, true, false, null)).toEqual(expect.arrayContaining(amenityFaq(second, l)));
    }
  });
});
