/**
 * Admin -> Connections: the pure helpers, the page with a fake overview, and a
 * type-level proof that the edge runtime's fiscal types (supabase/functions/
 * _shared/fiscal/types.ts) stay the pinned contract (src/contracts/fiscal.ts).
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, Outlet } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as Contract from '@/contracts/fiscal';
import type * as Shared from '../../../supabase/functions/_shared/fiscal/types.ts';
import { ADAPTERS_FOR as SHARED_ADAPTERS_FOR } from '../../../supabase/functions/_shared/fiscal/registry.ts';
import type { ConnectorsOverview, ConnectorSummary } from './api';
import { attentionCount, BLOCKED_TITLE, blockedDevices, connectorHealth, fiscalExplainer, relativeTime, webhookUrlProblem } from './model';

const overview: ConnectorsOverview = {
  jurisdiction: 'ba-fbih',
  pos_api_enabled: true,
  connectors: [
    { id: 'c1', kind: 'webhook', adapter: 'webhook', name: 'Bar till', enabled: true, config: { url: 'https://till.example/hooks' },
      agent_id: null, event_types: [], has_secret: true, has_token: true, last_seen_at: null, created_at: '2026-12-01T10:00:00Z',
      flag_enabled: null, deliveries: { pending: 2, delivered: 140, dead: 1, last_delivered_at: '2026-12-04T18:00:00Z' } },
    { id: 'f1', kind: 'fiscal', adapter: 'manual', name: 'Certified device', enabled: true, config: {}, agent_id: null, event_types: [],
      has_secret: false, has_token: false, last_seen_at: null, created_at: '2026-12-01T10:00:00Z', flag_enabled: null,
      deliveries: { pending: 0, delivered: 0, dead: 0, last_delivered_at: null } },
  ],
  dead_letters: [{ id: 'd1', connector_id: 'c1', event_type: 'payment.recorded', attempts: 12, last_error: 'HTTP 503', last_http_status: 503, created_at: '2026-12-04T10:00:00Z' }],
  fiscal_attention: [],
};

let current: ConnectorsOverview = overview;
const readDeviceStatus = vi.fn(async () => undefined);

vi.mock('./api', async (orig) => ({
  ...(await orig<typeof import('./api')>()),
  useConnectorsOverview: () => ({ data: current, isLoading: false, error: null }),
  useConnectorActions: () => ({ save: vi.fn(), retryDelivery: vi.fn(), resolveFiscal: vi.fn(), setPosApi: vi.fn(), readDeviceStatus }),
}));

describe('the edge runtime keeps the pinned fiscal contract', () => {
  it('types are assignable both ways (checked by tsc) and the adapter tables match', () => {
    const toContract = (x: Shared.FiscalReceiptRequest): Contract.FiscalReceiptRequest => x;
    const toShared = (x: Contract.FiscalReceiptRequest): Shared.FiscalReceiptRequest => x;
    const r1 = (x: Shared.FiscalResult): Contract.FiscalResult => x;
    const r2 = (x: Contract.FiscalResult): Shared.FiscalResult => x;
    const a1 = (x: Shared.FiscalAdapter): Contract.FiscalAdapter => x;
    const a2 = (x: Contract.FiscalAdapter): Shared.FiscalAdapter => x;
    expect([toContract, toShared, r1, r2, a1, a2]).toHaveLength(6);
    expect(SHARED_ADAPTERS_FOR).toEqual(Contract.ADAPTERS_FOR);
  });
});

describe('model', () => {
  const now = new Date('2026-12-04T19:00:00Z');
  const agent = (seen: string | null, enabled = true): ConnectorSummary => ({ ...overview.connectors[0], kind: 'agent', adapter: 'agent',
    enabled, last_seen_at: seen, deliveries: { pending: 0, delivered: 0, dead: 0, last_delivered_at: null } });

  it('health: off when switched off, attention for dead letters, a silent agent or a locked adapter', () => {
    expect(connectorHealth(overview.connectors[0], now)).toBe('attention');
    expect(connectorHealth(agent('2026-12-04T18:58:00Z'), now)).toBe('ok');
    expect(connectorHealth(agent('2026-12-04T18:00:00Z'), now)).toBe('attention');
    expect(connectorHealth(agent(null, false), now)).toBe('off');
    expect(connectorHealth({ ...overview.connectors[1], adapter: 'hr-cis', flag_enabled: false }, now)).toBe('attention');
    expect(connectorHealth(overview.connectors[1], now)).toBe('ok');
  });

  it('never says tirumi issues receipts in FBiH or Brčko', () => {
    for (const j of ['ba-fbih', 'ba-brcko'] as const) {
      expect(fiscalExplainer(j)).toContain('does not issue fiscal receipts');
    }
    expect(fiscalExplainer('hr')).toContain('test service only');
  });

  it('webhook addresses: https or a developer machine', () => {
    expect(webhookUrlProblem('https://till.example/x')).toBeNull();
    expect(webhookUrlProblem('http://localhost:8787/hook')).toMatch(/https/);
    expect(webhookUrlProblem('https://10.0.0.5/hook')).toBeNull(); // the dispatcher refuses it at delivery
    expect(webhookUrlProblem('http://till.example/x')).toMatch(/https/);
    expect(webhookUrlProblem('')).toMatch(/address/);
  });

  it('a blocked fiscal device needs a person too: it is counted, listed and makes its connection "attention"', () => {
    const blocked: ConnectorsOverview = { ...overview, connectors: [overview.connectors[0], { ...overview.connectors[1], adapter: 'ba-fbih-tring', flag_enabled: true,
      fiscal_state: { blocked: true, category: 'paper', reason: 'Tring error Nema_papira (503)', since: '2026-12-04T18:50:00Z' } }] };
    expect(blockedDevices(blocked).map((c) => c.id)).toEqual(['f1']);
    expect(attentionCount(blocked)).toBe(2);
    expect(connectorHealth(blocked.connectors[1], now)).toBe('attention');
    // A device that is switched off, or one that is not blocked, is not.
    expect(blockedDevices({ ...blocked, connectors: [{ ...blocked.connectors[1], enabled: false }] })).toEqual([]);
    expect(blockedDevices({ ...blocked, connectors: [{ ...blocked.connectors[1], fiscal_state: { blocked: false } }] })).toEqual([]);
    expect(BLOCKED_TITLE.paper).toContain('out of paper');
  });

  it('counts what needs a person; relative times', () => {
    expect(attentionCount(overview)).toBe(1);
    expect(attentionCount(null)).toBe(0);
    expect(relativeTime(null, now)).toBe('never');
    expect(relativeTime('2026-12-04T18:58:00Z', now)).toBe('2 min ago');
  });
});

describe('ConnectionsPage', () => {
  it('shows the till, its dead letter with a resend button, and the FBiH fiscal line', async () => {
    const { default: ConnectionsPage } = await import('./ConnectionsPage');
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={['/admin/connections']}>
          <Routes>
            <Route path="/admin" element={<Outlet context={{ venueName: 'Zelena Bašta', venueSlug: 'zelena-basta', owner: false }} />}>
              <Route path="connections" element={<ConnectionsPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByRole('heading', { name: 'Connections' })).toBeInTheDocument();
    expect(screen.getByText('Bar till')).toBeInTheDocument();
    expect(screen.getByText(/did not accept payment.recorded/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send again' })).toBeInTheDocument();
    expect(screen.getByText(/does not issue fiscal receipts/)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: /Open POS API/ })).toBeChecked();
  });
});

describe('ConnectionsPage with a blocked fiscal device', () => {
  it('says why in a line staff can act on, and the button asks the agent to read the device (it never prints)', async () => {
    current = { ...overview, connectors: [overview.connectors[0], { ...overview.connectors[1], adapter: 'ba-fbih-tring', flag_enabled: true,
      fiscal_state: { blocked: true, category: 'paper', reason: 'Tring error Nema_papira (503). The fiscal printer is out of paper', since: '2026-12-04T18:50:00Z' } }] };
    try {
      const { default: ConnectionsPage } = await import('./ConnectionsPage');
      render(
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter initialEntries={['/admin/connections']}>
            <Routes>
              <Route path="/admin" element={<Outlet context={{ venueName: 'Zelena Bašta', venueSlug: 'zelena-basta', owner: false }} />}>
                <Route path="connections" element={<ConnectionsPage />} />
              </Route>
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );
      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent('The fiscal printer is out of paper or cannot print');
      expect(alert).toHaveTextContent('Nema_papira (503)');
      expect(alert).toHaveTextContent(/not asked of the device until it passes a status check/);
      fireEvent.click(screen.getByRole('button', { name: 'Read the device status' }));
      await waitFor(() => expect(readDeviceStatus).toHaveBeenCalledTimes(1));
    } finally {
      current = overview;
    }
  });
});
