import { useClassicSite, useSiteT } from '@/lib/site-i18n';
import Reveal from './Reveal';
import SiteImage from './SiteImage';
import { Container, SectionHeading } from './SiteSection';

/**
 * What the restaurant promises, or what a guest should know before coming,
 * on the deep ink of the venue: the pairs its pack names
 * (restaurants/<id>/site.ts, `promises`). Without a photograph the pairs take
 * the whole width.
 */
const SitePromise = () => {
  const { st, line } = useSiteT();
  const { promises, photos, marks } = useClassicSite();
  if (promises.length === 0) return null;
  return (
    <section aria-labelledby="promise-title" className="relative isolate overflow-hidden bg-ls-forest py-20 text-ls-cream sm:py-32 lg:py-40">
      {/* The venue's ornament, very faint. */}
      {marks.ornament && (
      <img
        src={marks.ornament.src}
        alt=""
        aria-hidden
        width={marks.ornament.width}
        height={marks.ornament.height}
        loading="lazy"
        decoding="async"
        className="pointer-events-none absolute -end-24 -top-16 -z-10 w-[26rem] select-none opacity-[0.07] rtl:-scale-x-100 lg:-end-10 lg:w-[34rem]"
      />
      )}
      <Container className="grid items-center gap-14 lg:grid-cols-12 lg:gap-16">
        <div className={photos.promise ? 'lg:col-span-6' : 'lg:col-span-12'}>
          <SectionHeading id="promise-title" tone="dark" eyebrow={st('promise_eyebrow')} title={st('promise_title')} />
          <dl className={`mt-12 grid gap-x-10 gap-y-9 sm:grid-cols-2 ${photos.promise ? '' : 'lg:grid-cols-3'}`}>
            {promises.map((p, i) => (
              <Reveal key={line(p.title)} delay={i * 0.07} className="border-t border-ls-cream/15 pt-5">
                <dt className="font-serif text-[21px] font-medium leading-tight text-ls-cream rtl:font-semibold">{line(p.title)}</dt>
                <dd className="mt-2.5 text-[15.5px] leading-[1.65] text-ls-cream/70">{line(p.body)}</dd>
              </Reveal>
            ))}
          </dl>
        </div>
        {photos.promise && (
        <Reveal className="lg:col-span-6" delay={0.1}>
          <div className="relative aspect-[4/3] overflow-hidden rounded-[28px] bg-ls-forest-soft ls-arch-5x6 lg:aspect-[5/6]">
            <SiteImage fill name={photos.promise} alt={st('promise_alt')} sizes="(min-width: 1240px) 580px, (min-width: 1024px) 46vw, calc(100vw - 2.5rem)" className="object-[60%_50%]" />
          </div>
        </Reveal>
        )}
      </Container>
    </section>
  );
};

export default SitePromise;
