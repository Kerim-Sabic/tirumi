/**
 * The fictional restaurant's marks (demo mode only), drawn rather than
 * photographed: a monogram and its name set in the app's serif. Used wherever
 * the real restaurants show their logo files.
 */
import { useId } from 'react';
import { PRODUCT, RESTAURANT } from '../brand';

/**
 * The product's mark, as on its website (website/site,
 * site/src/components/Logo.astro): a soft tomato tile with two dots, "ti" (you,
 * the guest) and "mi" (we, the venue), and the lowercase wordmark beside it.
 */
export const TirumiLogo = ({ size = 28, withWord = true, className, wordClassName }: {
  size?: number;
  withWord?: boolean;
  className?: string;
  wordClassName?: string;
}) => {
  const gradient = `tm-tile-${useId().replace(/:/g, '')}`;
  return (
    <span className={`inline-flex items-center gap-2.5 ${className ?? ''}`}>
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false" className="shrink-0 drop-shadow-[0_4px_6px_rgba(194,62,28,0.3)]">
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#FF8A63" /><stop offset="1" stopColor="#E4522B" />
          </linearGradient>
        </defs>
        <rect x="1" y="1" width="30" height="30" rx="9" fill={`url(#${gradient})`} />
        <rect x="1" y="1" width="30" height="30" rx="9" fill="none" stroke="rgba(0,0,0,.12)" strokeWidth="1" />
        <circle cx="11.5" cy="17" r="4.2" fill="#FFF7EE" />
        <circle cx="20.5" cy="17" r="4.2" fill="#FFD36E" />
      </svg>
      {withWord && <span className={`tm-word ${wordClassName ?? 'text-[1.45rem]'}`}>{PRODUCT.name}</span>}
    </span>
  );
};

/** The monogram: a "C" with a terracotta dot. `tone` is the colour it sits on. */
export const DemoMonogram = ({ className, tone = 'light' }: { className?: string; tone?: 'light' | 'dark' }) => (
  <svg viewBox="0 0 64 64" className={className} role="img" aria-label={RESTAURANT.name}>
    <rect width="64" height="64" rx="15" fill={tone === 'light' ? '#33473B' : '#F4ECDD'} />
    <path d="M42 21.5a14 14 0 1 0 0 21" fill="none" stroke={tone === 'light' ? '#F4ECDD' : '#33473B'} strokeWidth="6" strokeLinecap="round" />
    <circle cx="45" cy="32" r="3.4" fill="#D98A5F" />
  </svg>
);

/** The name as a wordmark, for coloured bands (the menu's header, the TV board). */
export const DemoWordmark = ({ className }: { className?: string }) => (
  <span dir="ltr" className={`font-serif font-semibold tracking-[0.02em] text-white leading-none ${className ?? ''}`}>
    {RESTAURANT.name}
  </span>
);

/** Monogram over name and tagline, for the dark sign-in and table-entry screens. */
export const DemoLockup = ({ className }: { className?: string }) => (
  <div className={`flex flex-col items-center text-center ${className ?? ''}`}>
    <DemoMonogram tone="dark" className="h-20 w-20" />
    <span className="mt-5 font-serif text-4xl font-semibold text-white leading-none">{RESTAURANT.name}</span>
    <span className="mt-3 font-sans text-[11px] font-semibold uppercase tracking-[0.3em] text-white/80">{RESTAURANT.tagline}</span>
  </div>
);
