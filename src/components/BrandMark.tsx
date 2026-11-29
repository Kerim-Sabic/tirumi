import type { CSSProperties } from 'react';
import { initials, markImage, type MarkKind } from '@/lib/brand';
import type { Venue } from '@/lib/venues';
import { cn } from '@/lib/utils';

/**
 * A restaurant's mark, wherever the app shows one: the picture its pack
 * gives (restaurants/<id>/brand.ts), else its name set in its heading font,
 * so a restaurant with no logo files yet still has a designed one, never a
 * broken image.
 *
 *   wordmark  the name in one line
 *   emblem    a small square mark; without a picture, its initials in a ring
 *   lockup    the mark over the name, for a page of its own
 *
 * `on` is the ground it sits on: 'dark' (the coloured band) draws it light,
 * 'light' (paper) draws it dark.
 */
interface Props {
  venue: Venue;
  kind: MarkKind;
  on: 'dark' | 'light';
  /** On the picture. */
  className?: string;
  /** On the name set in type, when there is no picture. */
  textClassName?: string;
  /** Decorative where the name is said beside it already. */
  decorative?: boolean;
  priority?: boolean;
  style?: CSSProperties;
}

/** The initials in a fine ring, in the heading font: an emblem drawn from the name. */
export const InitialsEmblem = ({ name, className, style, decorative = false }: { name: string; className?: string; style?: CSSProperties; decorative?: boolean }) => {
  const letters = initials(name);
  return (
    <svg viewBox="0 0 100 100" {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': name })} className={cn('aspect-square', className)} style={style}>
      <circle cx="50" cy="50" r="47" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="50" cy="50" r="41" fill="none" stroke="currentColor" strokeWidth="0.75" opacity="0.6" />
      <text
        x="50" y="50" textAnchor="middle" dominantBaseline="central" fill="currentColor"
        style={{ fontFamily: 'var(--font-serif), Georgia, serif', fontSize: letters.length > 1 ? 38 : 48, fontWeight: 500, letterSpacing: letters.length > 1 ? '0.02em' : 0 }}
      >
        {letters}
      </text>
    </svg>
  );
};

const BrandMark = ({ venue, kind, on, className, textClassName, decorative = false, priority = false, style }: Props) => {
  const image = markImage(venue, kind, on);
  const alt = decorative ? '' : venue.name;
  if (image) {
    return (
      <img
        src={image.src}
        alt={alt}
        aria-hidden={decorative || undefined}
        width={image.width}
        height={image.height}
        {...(priority ? { fetchpriority: 'high' } : {})}
        className={className}
        style={style}
      />
    );
  }
  const tone = on === 'dark' ? 'text-white' : 'text-foreground';
  if (kind === 'emblem') {
    return <InitialsEmblem name={venue.name} decorative={decorative} className={cn(tone, textClassName ?? className)} style={style} />;
  }
  if (kind === 'lockup') {
    return (
      <span className={cn('flex flex-col items-center', tone, textClassName)} aria-label={decorative ? undefined : venue.name} role={decorative ? undefined : 'img'} style={style}>
        <InitialsEmblem name={venue.name} decorative className="h-16 w-16 opacity-90" />
        <span aria-hidden className="mt-4 font-serif text-[2.25rem] font-semibold leading-none tracking-tight text-center">{venue.name}</span>
      </span>
    );
  }
  return (
    <span
      className={cn('inline-block font-serif font-semibold leading-none tracking-tight whitespace-nowrap', tone, textClassName)}
      aria-hidden={decorative || undefined}
      style={style}
    >
      {venue.name}
    </span>
  );
};

export default BrandMark;
