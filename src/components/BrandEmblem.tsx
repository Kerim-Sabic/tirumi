import { useVenue } from '@/hooks/useVenue';
import { DEMO_MODE } from '@/lib/demo-mode';
import { DemoMonogram } from '@/demo/ui/Brand';
import BrandMark from '@/components/BrandMark';

/** The restaurant's small mark, dark, for light screens: its pack's emblem, else its initials in a ring. */
const BrandEmblem = ({ className }: { className?: string }) => {
  const venue = useVenue();
  // The offline demo's restaurant has a drawn mark, not a logo file (docs/demo-mode.md).
  if (DEMO_MODE) return <DemoMonogram className={className} />;
  return <BrandMark venue={venue} kind="emblem" on="light" className={`object-contain ${className ?? ''}`} textClassName={className} />;
};

export default BrandEmblem;
