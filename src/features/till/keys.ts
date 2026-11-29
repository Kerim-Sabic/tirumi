/** React Query keys of the till; ['till'] invalidates them all. */
export const TILL_KEYS = {
  checks: ['till', 'open-checks'] as const,
  check: (id: string) => ['till', 'check', id] as const,
  shift: ['till', 'shift'] as const,
  settings: ['till', 'settings'] as const,
};
