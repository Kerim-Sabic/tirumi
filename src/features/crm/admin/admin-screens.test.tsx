import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  Campaign, CampaignReport, ConsentTextRow, CrmOverview, CrmSettings, DataRequest, DiscountCode, FeedbackAlert, GuestDetail, GuestList,
  LoyaltyProgram, MisuseReport,
} from '../api';

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

const overview: CrmOverview = {
  currency: 'BAM', members: 240, verified: 200, joined_last_30: 31, checks_last_30: 400, member_checks_last_30: 100,
  consent: { whatsapp: 120, email: 30 }, holdout: 24, visits_per_member_30: 1.43, rewards_issued: 40, rewards_redeemed: 25, codes_redeemed: 12,
  sends_30: { sent: 300, blocked: 12, holdout: 30, cost_minor: 1500 }, open_data_requests: 2, overdue_data_requests: 1, unseen_alerts: 1,
  loyalty_active: true, features: { crm: true, loyalty: true, discount_codes: false, whatsapp: true, email: true },
};

const guests: GuestList = {
  total: 2, can_export: false, rows: [
    {
      guest_id: 'g1', first_name: 'Amra', phone_masked: '+387 6• ••• •20', email_masked: null, language: 'bs', visits: 5, last_visit_at: ago(3),
      total_minor: 12550, stamps: 4, verified: true, consents: { whatsapp: true, email: false }, holdout: false, status: 'active', created_at: ago(90),
    },
    {
      guest_id: 'g2', first_name: null, phone_masked: '+387 6• ••• •45', email_masked: null, language: 'en', visits: 1, last_visit_at: ago(40),
      total_minor: 900, stamps: 1, verified: true, consents: {}, holdout: true, status: 'active', created_at: ago(40),
    },
  ],
};

const detail: GuestDetail = {
  can_export: true,
  guest: { ...guests.rows[0], birthday_md: '03-14', phone: null, email: null, first_seen_source: 'join_card' },
  visits: [{ check_id: 'k1', at: ago(3), total_minor: 2550, stamp_status: 'earned' }],
  stamps: [{ kind: 'earned', stamps: 1, at: ago(3), reason: null, by: null }, { kind: 'manual', stamps: 1, at: ago(10), reason: 'Paid cash', by: 'Edin' }],
  rewards: [{ id: 'r1', issued_at: ago(20), expires_at: ago(-10), redeemed_at: null }],
  consent_history: [{ channel: 'whatsapp', purpose: 'marketing', action: 'granted', method: 'checkbox', source_screen: 'order_sent', occurred_at: ago(30), text_version: 2 }],
  sends: [{ id: 's1', channel: 'whatsapp', template: 'winback', status: 'blocked', blocked_reason: 'frequency_cap', created_at: ago(5), sent_at: null }],
  data_requests: [],
};

const campaign = (p: Partial<Campaign>): Campaign => ({
  id: 'c', type: 'one_off', name: 'December lunch', segment: { preset: 'regular' }, channel: 'whatsapp', status: 'done', holdout_pct: 10,
  template: { id: 't', body_bs: 'Zdravo {first_name}', body_en: null, body_ar: null }, created_at: ago(10), queued_at: ago(9),
  counts: { queued: 0, sent: 90, delivered: 80, failed: 0, blocked: 3, holdout: 10 }, cost_minor: 450, ...p,
});

const report: CampaignReport = {
  campaign_id: 'c1', window_days: 30, treated: { guests: 90, returned: 27, rate: 0.3 }, holdout: { guests: 10, returned: 2, rate: 0.2 },
  lift_pts: 10, small_sample: true, cost_minor: 450,
};

const loyalty: LoyaltyProgram = {
  stamps_required: 6, head_start: 1, min_order_minor: 300, reward_kind: 'item', reward_item_id: 'm-coffee', reward_amount_minor: 0,
  reward_label: null, reward_label_bs: null, reward_label_ar: null, daily_cap: 2, reward_valid_days: 30, is_active: true,
};

const misuse: MisuseReport = {
  days: 30,
  staff: [{ user_id: 'u1', name: 'Edin', manual_stamps: 4, rewards_confirmed: 2, codes_confirmed: 1, stamps_from_payments: 50 }],
  alerts: [{ guest_id: 'g9', guest_label: 'Mirza (•• 77)', stamp_events_24h: 4, last_at: ago(0) }],
};

const code: DiscountCode = {
  id: 'k1', code: 'SUMMER10', kind: 'percent', value: 1000, starts_at: null, ends_at: null, max_uses: 50, per_guest_limit: 1,
  min_order_minor: 0, note: null, is_active: true, uses: 3, discount_minor: 900, created_at: ago(5),
};

const settings: CrmSettings = {
  whatsapp_number: '+38761234567', phone_country_code: '387', holdout_pct: 10, quiet_from: '21:00:00', quiet_to: '09:00:00',
  marketing_cap_days: 28, winback_min_days: 30, privacy_contact: null, public_url: null, low_rating_alert_at: 2,
};

const text = (p: Partial<ConsentTextRow>): ConsentTextRow => ({
  id: 't', venue_id: 'v', channel: 'whatsapp', purpose: 'marketing', language: 'bs', version: 1, body: 'Šaljite mi ponude.',
  legal_review_pending: true, published_at: ago(60), current: false, ...p,
});

const requests: DataRequest[] = [
  { id: 'd1', guest_id: 'g1', guest_label: 'Amra (•• 20)', type: 'erasure', channel: 'guest_page', note: null, received_at: ago(35), due_at: ago(5), done_at: null },
  { id: 'd2', guest_id: 'g2', guest_label: 'Guest (•• 45)', type: 'access', channel: 'staff', note: 'Asked at the bar', received_at: ago(2), due_at: ago(-28), done_at: null },
];

const alerts: FeedbackAlert[] = [{ id: 'a1', rating: 1, created_at: ago(1), table_number: 7, seen_at: null }];

const ok = <T,>(data: T) => ({ data, isLoading: false, isFetching: false, error: null, refetch: vi.fn() });

const api = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  useGuests: vi.fn(),
  markAlertSeen: vi.fn(),
  eraseGuest: vi.fn(),
  manualStamp: vi.fn(),
  exportGuest: vi.fn(),
  logDataRequest: vi.fn(),
  saveCampaign: vi.fn(),
  queueCampaign: vi.fn(),
  setCampaignStatus: vi.fn(),
  segmentPreview: vi.fn(),
  saveLoyalty: vi.fn(),
  saveCode: vi.fn(),
  saveSettings: vi.fn(),
  publishConsentText: vi.fn(),
  closeDataRequest: vi.fn(),
  keys: 0,
}));

vi.mock('../api', () => {
  const hook = (name: string) => () => ({ data: api.data[name], isLoading: false, isFetching: false, error: null, refetch: vi.fn() });
  return {
    newIdempotencyKey: () => `key-${(api.keys += 1)}`,
    useInvalidateCrm: () => () => Promise.resolve(),
    useCrmOverview: hook('overview'),
    useAlerts: hook('alerts'),
    useGuests: (q: unknown) => api.useGuests(q),
    useGuestDetail: (id: string | null) => (id ? { data: api.data.detail, isLoading: false, error: null, refetch: vi.fn() } : { data: undefined, isLoading: false, error: null, refetch: vi.fn() }),
    useCampaigns: hook('campaigns'),
    useCampaignReport: (id: string | null) => ({ data: id ? api.data.report : undefined, isLoading: false, error: null, refetch: vi.fn() }),
    useLoyalty: hook('loyalty'),
    useMisuse: hook('misuse'),
    useCodes: hook('codes'),
    useCrmSettings: hook('settings'),
    useConsentTexts: hook('texts'),
    useDataRequests: hook('requests'),
    markAlertSeen: api.markAlertSeen,
    eraseGuest: api.eraseGuest,
    manualStamp: api.manualStamp,
    exportGuest: api.exportGuest,
    logDataRequest: api.logDataRequest,
    saveCampaign: api.saveCampaign,
    queueCampaign: api.queueCampaign,
    setCampaignStatus: api.setCampaignStatus,
    segmentPreview: api.segmentPreview,
    saveLoyalty: api.saveLoyalty,
    saveCode: api.saveCode,
    saveSettings: api.saveSettings,
    publishConsentText: api.publishConsentText,
    closeDataRequest: api.closeDataRequest,
  };
});
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: () => ({ select: () => ({ order: () => Promise.resolve({ data: [{ id: 'm-coffee', name: 'Espresso' }, { id: 'm-tea', name: 'Tea' }], error: null }) }) }) },
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { toast } from 'sonner';
import CrmAdminPage from './CrmAdminPage';

function open(tab: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/admin/crm${tab === 'overview' ? '' : `?tab=${tab}`}`]}>
        <CrmAdminPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function setData() {
  api.data = {
    overview, alerts, campaigns: [], loyalty, misuse, codes: [code], settings, requests, detail, report,
    texts: [text({ id: 't1', version: 1 }), text({ id: 't2', version: 2, current: true, body: 'Želim ponude na WhatsApp.' })],
  };
  api.useGuests.mockImplementation(() => ok(guests));
}

afterEach(() => {
  vi.clearAllMocks();
  setData();
});
setData();

describe('Overview', () => {
  it('shows the 30-day figures, what is switched off, a low rating to mark seen, and overdue requests', async () => {
    api.markAlertSeen.mockResolvedValue({ seen: true });
    open('overview');
    expect(screen.getByRole('tab', { name: /Overview/ })).toHaveAttribute('data-state', 'active');
    expect(screen.getByText('Checks with a member')).toBeInTheDocument();
    expect(screen.getByText('25%')).toBeInTheDocument();
    expect(screen.getByText('100 of 400 checks')).toBeInTheDocument();
    expect(screen.getByText(/12 blocked · 30 held out · 15.00 KM/)).toBeInTheDocument();
    expect(screen.getByText(/Discount codes are switched off/)).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument(); // WhatsApp: 120 of 240 members
    expect(screen.getByText('Sandbox: nothing is sent yet.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Seen' }));
    await waitFor(() => expect(api.markAlertSeen).toHaveBeenCalledWith('a1'));
    expect(screen.getAllByText('1 overdue').length).toBeGreaterThan(0);
  });

  it('is honest for a restaurant with nobody on the list yet', () => {
    api.data.overview = { ...overview, members: 0, verified: 0, consent: {}, open_data_requests: 0, overdue_data_requests: 0, unseen_alerts: 0 };
    api.data.alerts = [];
    open('overview');
    expect(screen.getByText('No guests on the list yet')).toBeInTheDocument();
    expect(screen.getByText('Nothing new.')).toBeInTheDocument();
  });
});

describe('Guests', () => {
  it('lists guests with the masked number as sent, filters by preset, and opens a guest', async () => {
    open('guests');
    const list = screen.getByRole('list', { name: 'Guests' });
    expect(within(list).getByText('+387 6• ••• •20')).toBeInTheDocument();
    expect(within(list).getByText('Guest')).toBeInTheDocument();
    expect(within(list).getByText('Holdout')).toBeInTheDocument();
    expect(within(list).getByText('125.50 KM')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: /Regular/ }));
    await waitFor(() => expect(api.useGuests).toHaveBeenLastCalledWith(expect.objectContaining({ segment: { preset: 'regular' } })));

    fireEvent.click(within(list).getByRole('button', { name: /Open Amra/ }));
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByText('v2')).toBeInTheDocument();
    expect(within(sheet).getByText(/Already had a message in the last 28 days/)).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: /Export/ })).toBeInTheDocument();
    expect(within(sheet).getByText(/Draft — pending lawyer review/)).toBeInTheDocument();
  });

  it('erases only with a typed reason, and says what is kept', async () => {
    api.eraseGuest.mockResolvedValue({ erased: true });
    open('guests');
    fireEvent.click(screen.getByRole('button', { name: /Open Amra/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Erase/ }));
    const confirm = await screen.findByRole('alertdialog');
    expect(within(confirm).getByText(/hashed/)).toBeInTheDocument();
    const go = within(confirm).getByRole('button', { name: 'Erase for good' });
    expect(go).toBeDisabled();
    fireEvent.change(within(confirm).getByLabelText('Reason'), { target: { value: 'Asked by e-mail' } });
    fireEvent.click(go);
    await waitFor(() => expect(api.eraseGuest).toHaveBeenCalledWith('g1', 'Asked by e-mail', expect.stringMatching(/^key-/)));
  });

  it('shows the server refusing a stamp by hand as a sentence', async () => {
    api.manualStamp.mockRejectedValue(new Error('Only an admin can add stamps by hand'));
    open('guests');
    fireEvent.click(screen.getByRole('button', { name: /Open Amra/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Stamps/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add 1 stamp' }));
    expect(await screen.findByText(/Say why/)).toBeInTheDocument();
    expect(api.manualStamp).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Paid in cash' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add 1 stamp' }));
    expect(await screen.findByText('Only an admin of this restaurant can do this.')).toBeInTheDocument();
    expect(api.manualStamp).toHaveBeenCalledWith('g1', 1, 'Paid in cash', expect.any(String));
  });

  it('has an empty state for a new restaurant', () => {
    api.useGuests.mockImplementation(() => ok({ total: 0, can_export: false, rows: [] }));
    open('guests');
    expect(screen.getByText('No guests yet')).toBeInTheDocument();
  });
});

describe('Campaigns', () => {
  it('shows the automations per channel, the review-ask promise, and pauses one', async () => {
    api.data.campaigns = [campaign({ id: 'w1', type: 'welcome', name: 'Welcome · WhatsApp', status: 'active' })];
    api.setCampaignStatus.mockResolvedValue({ status: 'paused' });
    open('campaigns');
    expect(screen.getAllByText(/never filtered by the rating/).length).toBeGreaterThan(0);
    expect(screen.getByText(/the guest had no other marketing message in the last 28 days/)).toBeInTheDocument();
    expect(screen.getAllByText('Sandbox: nothing is sent yet.').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('switch', { name: 'Welcome on WhatsApp' }));
    await waitFor(() => expect(api.setCampaignStatus).toHaveBeenCalledWith('w1', 'paused', expect.any(String)));
  });

  it('writes the words before an automation is switched on the first time', async () => {
    api.saveCampaign.mockResolvedValue({ campaign_id: 'new' });
    open('campaigns');
    fireEvent.click(screen.getByRole('switch', { name: 'Win-back on E-mail' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save and switch on' }));
    await waitFor(() => expect(api.saveCampaign).toHaveBeenCalled());
    expect(api.saveCampaign.mock.calls[0][0]).toMatchObject({ type: 'winback', channel: 'email', status: 'active', template: { body_bs: expect.stringContaining('{venue}') } });
  });

  it('composes a one-off with a live count, then queues it after a confirm', async () => {
    api.segmentPreview.mockResolvedValue({ total: 80, reachable: 50, holdout: 8, no_consent: 22 });
    api.saveCampaign.mockResolvedValue({ campaign_id: 'c-new' });
    api.queueCampaign.mockResolvedValue({ queued: 50, blocked: 0, holdout: 8 });
    open('campaigns');
    fireEvent.click(screen.getByRole('button', { name: /New campaign/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Lunch' } });
    fireEvent.click(within(dialog).getByRole('radio', { name: /Lapsed/ }));
    fireEvent.change(within(dialog).getByLabelText(/Bosnian/), { target: { value: 'Zdravo {first_name}' } });
    await waitFor(() => expect(api.segmentPreview).toHaveBeenLastCalledWith({ preset: 'lapsed' }, 'whatsapp'), { timeout: 2000 });
    expect(await within(dialog).findByText('50')).toBeInTheDocument();
    expect(within(dialog).getByText('Lapsed guests')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: /Queue now/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Queue it' }));
    await waitFor(() => expect(api.queueCampaign).toHaveBeenCalledWith('c-new', expect.any(String)));
    expect(api.saveCampaign.mock.calls[0][0]).toMatchObject({ type: 'one_off', name: 'Lunch', status: 'draft', segment: { preset: 'lapsed' } });
  });

  it('reports a campaign against its holdout, with the small-sample caveat', async () => {
    api.data.campaigns = [campaign({ id: 'c1' })];
    open('campaigns');
    fireEvent.click(screen.getByRole('button', { name: /December lunch/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('30.0%')).toBeInTheDocument();
    expect(within(dialog).getByText('20.0%')).toBeInTheDocument();
    expect(within(dialog).getByText('+10.0 pts')).toBeInTheDocument();
    expect(within(dialog).getByText(/one restaurant with a few hundred guests can only tell a large effect from chance/)).toBeInTheDocument();
  });
});

describe('Loyalty', () => {
  it('previews the card, saves the rules in minor units, and shows the staff report', async () => {
    api.saveLoyalty.mockImplementation(async (p: LoyaltyProgram) => p);
    open('loyalty');
    expect(await screen.findByText('A free Espresso')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '1 of 6 stamps filled' })).toBeInTheDocument();
    expect(screen.getByText('Mirza (•• 77)')).toBeInTheDocument();
    expect(screen.getByText('Edin')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Minimum order (KM)'), { target: { value: '4,50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Head start: one more' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save the card' }));
    await waitFor(() => expect(api.saveLoyalty).toHaveBeenCalled());
    expect(api.saveLoyalty.mock.calls[0][0]).toMatchObject({ min_order_minor: 450, head_start: 2, reward_item_id: 'm-coffee', reward_amount_minor: 0 });
  });
});

describe('Codes', () => {
  it('lists codes with uses and total discount, and adds one', async () => {
    api.saveCode.mockResolvedValue({ code_id: 'k2' });
    open('codes');
    expect(screen.getByText('SUMMER10')).toBeInTheDocument();
    expect(screen.getByText(/3 uses of 50 · 9.00 KM taken off/)).toBeInTheDocument();
    expect(screen.getAllByText(/lowest price of the last 30 days/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /New code/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Code'), { target: { value: 'welcome5' } });
    fireEvent.click(within(dialog).getByRole('radio', { name: 'An amount' }));
    fireEvent.change(within(dialog).getByLabelText('Amount off (KM)'), { target: { value: '5' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add code' }));
    await waitFor(() => expect(api.saveCode).toHaveBeenCalled());
    expect(api.saveCode.mock.calls[0][0]).toMatchObject({ code: 'WELCOME5', kind: 'amount', value: 500, per_guest_limit: 1 });
  });
});

describe('Privacy', () => {
  it('shows the current wording as a draft, its history, overdue requests, and closes one', async () => {
    api.closeDataRequest.mockResolvedValue({ done: true });
    api.saveSettings.mockImplementation(async (s: CrmSettings) => s);
    open('privacy');
    expect(screen.getByText('Želim ponude na WhatsApp.')).toBeInTheDocument();
    expect(screen.getAllByText(/Draft — pending lawyer review/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /1 earlier version/ }));
    expect(await screen.findByText('Šaljite mi ponude.')).toBeInTheDocument();

    expect(screen.getByText('Overdue')).toBeInTheDocument();
    expect(screen.getByText('5 days overdue', { exact: false })).toBeInTheDocument();
    const rows = within(screen.getByRole('list', { name: 'Data requests' })).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('Delete their data');
    fireEvent.click(within(rows[0]).getByRole('button', { name: /Mark answered/ }));
    await waitFor(() => expect(api.closeDataRequest).toHaveBeenCalledWith('d1', expect.any(String)));

    fireEvent.change(screen.getByLabelText('Holdout (%)'), { target: { value: '15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    await waitFor(() => expect(api.saveSettings).toHaveBeenCalled());
    expect(api.saveSettings.mock.calls[0][0]).toMatchObject({ holdout_pct: 15, quiet_from: '21:00', marketing_cap_days: 28 });
    expect(toast.success).toHaveBeenCalledWith('Settings saved.');
  });
});
