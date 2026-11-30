/**
 * Whether the "Get ready to open" guide is what guides this restaurant now: the checklist is available and the
 * restaurant is not live yet. The dashboard's older four-step card gives way while it is (one setup card, not two).
 */
import { useOnboarding } from './api';

export function useSetupGuideActive(): boolean {
  const { data } = useOnboarding();
  return !!data && data.venue.is_live === false;
}
