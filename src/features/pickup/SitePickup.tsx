/**
 * The restaurant website's take-away band: one heading, one sentence, one
 * button into /pickup, in the 'classic' template's own parts (SiteSection's
 * heading, the outline button of the daily menu block). Nothing at all unless
 * the restaurant has switched take-away on.
 */
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useSiteT } from '@/lib/site-i18n';
import { Container, SectionHeading } from '@/components/site/SiteSection';
import { useGuestPickup } from './api';
import { PICKUP_PATH } from './model';
import { pt } from './strings';

export default function SitePickup() {
  const { locale } = useSiteT();
  const { data } = useGuestPickup();
  if (!data?.enabled) return null;
  return (
    <section id="take-away" aria-labelledby="take-away-title" data-site-pickup className="scroll-mt-20 py-16 sm:py-24">
      <Container className="max-w-[52rem]">
        <SectionHeading id="take-away-title" eyebrow={pt('title', locale)} title={pt('entry', locale)} align="center" className="max-w-[40rem]" />
        <p className="mx-auto mt-4 max-w-[36rem] text-center text-[16px] leading-[1.7] text-ls-grey sm:text-[17px]">{pt('intro', locale)}</p>
        <div className="mt-8 flex justify-center">
          <Link
            to={PICKUP_PATH}
            className="group inline-flex h-[52px] items-center gap-2.5 rounded-full border border-ls-forest/20 px-6 text-[15px] font-semibold text-ls-forest transition-colors hover:border-ls-forest/40 hover:bg-ls-forest/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ls-sage-deep focus-visible:ring-offset-2 focus-visible:ring-offset-ls-cream"
          >
            {pt('entry', locale)}
            <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5" aria-hidden />
          </Link>
        </div>
      </Container>
    </section>
  );
}
