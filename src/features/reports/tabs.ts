/** The tabs of Admin → Reports → Detailed reports: one screen each. ?tab=<id> opens one, so a link can point straight at it. */
export const REPORT_TABS = [
  { id: 'heat', label: 'Busy hours' },
  { id: 'sales', label: 'Sales' },
  { id: 'exceptions', label: 'Voids & discounts' },
  { id: 'tips', label: 'Tips' },
  { id: 'tables', label: 'Tables' },
  { id: 'channels', label: 'Take-away vs table' },
  { id: 'export', label: 'Accountant' },
] as const;

export type ReportTab = (typeof REPORT_TABS)[number]['id'];

export const isReportTab = (value: string | null): value is ReportTab => REPORT_TABS.some((t) => t.id === value);

/** Tabs that read the chosen period (the busy hours always look at the last whole weeks). */
export const TAB_USES_PERIOD = (tab: ReportTab): boolean => tab !== 'heat';
