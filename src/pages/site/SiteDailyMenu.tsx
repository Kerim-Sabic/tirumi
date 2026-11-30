/**
 * Today's published daily menu ("Dnevni meni") on the restaurant's website,
 * in the 'classic' template's own parts (SiteSection, the ruled list the
 * Visit section uses, its outline button): the title, the restaurant's note,
 * each dish with its price, and a way into the whole menu.
 *
 * Nothing at all, not even a heading, while no daily menu is published for
 * today or the read fails. Prices are what the guest is charged
 * (public_get_daily_menu(): the dish's price for the day when it has one),
 * with the menu price struck through after it when that is higher, as the
 * guest menu shows a sale (src/features/menu-time/model.ts). Phase 1,
 * workstream D; the price for the day, integration i2.
 */
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { formatPrice, getLocalizedDescription, getLocalizedName, translate } from '@/lib/i18n';
import { useSiteT } from '@/lib/site-i18n';
import { menuPath, type Venue } from '@/lib/venues';
import { Container, SectionHeading } from '@/components/site/SiteSection';
import Reveal from '@/components/site/Reveal';
import { usePublicDailyMenu } from '@/features/menu-time/api';
import { dailyMenuNote, dailyMenuTitle } from '@/features/menu-time/guest';
import { mt } from '@/features/menu-time/strings';

const SiteDailyMenu = ({ venue }: { venue: Venue }) => {
  const { locale } = useSiteT();
  const { data: menu } = usePublicDailyMenu(venue.slug);
  const entries = [...(menu?.entries ?? [])].sort((a, b) => a.sort_order - b.sort_order);
  if (!menu || entries.length === 0) return null;
  const note = dailyMenuNote(menu, locale);

  return (
    <section id="daily-menu" aria-labelledby="daily-menu-title" data-daily-menu className="scroll-mt-20 py-20 sm:py-28 lg:py-32">
      <Container className="max-w-[52rem]">
        <SectionHeading
          id="daily-menu-title"
          eyebrow={mt('today', locale)}
          title={dailyMenuTitle(menu, locale)}
          align="center"
          className="max-w-[40rem]"
        />
        {/* The restaurant's note, in whatever language it was written in: its own direction (SectionHeading's lead has none). */}
        {note && (
          <p dir="auto" className="mx-auto mt-4 max-w-[36rem] text-center text-[16px] leading-[1.7] text-ls-grey sm:text-[17px]">{note}</p>
        )}
        <Reveal delay={0.08}>
          <ul className="mt-12 divide-y divide-ls-forest/10 border-y border-ls-forest/10">
            {entries.map((e) => {
              const name = getLocalizedName({ name: e.name ?? '', name_bs: e.name_bs, name_ar: e.name_ar }, locale);
              const description = getLocalizedDescription(e, locale);
              const price = e.price_minor / 100;
              // The menu price, struck through, only when it is more than what is charged today.
              const regular = e.regular_price_minor != null && e.regular_price_minor > e.price_minor ? e.regular_price_minor / 100 : null;
              return (
                <li key={e.menu_item_id} className="flex items-baseline justify-between gap-6 py-5 sm:py-6">
                  <span className="min-w-0">
                    <span className="block font-serif text-[20px] font-medium leading-snug text-ls-forest break-words sm:text-[22px] rtl:font-semibold">{name}</span>
                    {description && <span className="mt-1 block text-[15px] leading-[1.6] text-ls-grey">{description}</span>}
                  </span>
                  {regular === null ? (
                    <span dir="ltr" className="shrink-0 text-[17px] font-medium tabular-nums text-ls-forest">{formatPrice(price, locale)}</span>
                  ) : (
                    <span dir="ltr" className="flex shrink-0 flex-col items-end tabular-nums sm:flex-row sm:items-baseline sm:gap-2.5">
                      <span className="sr-only">{translate('price_was_now', locale, { was: formatPrice(regular, locale), now: formatPrice(price, locale) })}</span>
                      <span aria-hidden className="text-[17px] font-medium text-ls-forest">{formatPrice(price, locale)}</span>
                      <s aria-hidden className="text-[15px] text-ls-grey">{formatPrice(regular, locale)}</s>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-6 text-center text-[15px] text-ls-grey">{mt('served_today', locale)}</p>
          <div className="mt-8 flex justify-center">
            <Link
              to={menuPath(venue.slug)}
              className="group inline-flex h-[52px] items-center gap-2.5 rounded-full border border-ls-forest/20 px-6 text-[15px] font-semibold text-ls-forest transition-colors hover:border-ls-forest/40 hover:bg-ls-forest/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ls-sage-deep focus-visible:ring-offset-2 focus-visible:ring-offset-ls-cream"
            >
              {mt('open_menu', locale)}
              <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5" aria-hidden />
            </Link>
          </div>
        </Reveal>
      </Container>
    </section>
  );
};

export default SiteDailyMenu;
