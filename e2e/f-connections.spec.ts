import type { Route } from '@playwright/test';
import { test, expect } from './staff-fixtures';

/**
 * Workstream F: Admin -> Connections (docs/architecture/phase1.md 3F).
 *
 * A manager sees a till that did not accept an event after every retry and
 * sends it again, adds a till and copies its token and signing secret (shown
 * once), and resolves a fiscal receipt whose outcome is unknown by saying what
 * the device's journal shows. The database is stubbed: the RPCs answer from
 * the state below, and the calls they receive are checked.
 */
const overview = (over: Record<string, unknown> = {}) => ({
  jurisdiction: 'hr',
  pos_api_enabled: true,
  connectors: [
    { id: 'c1', kind: 'webhook', adapter: 'webhook', name: 'Bar till', enabled: true, config: { url: 'https://till.example/hooks' },
      agent_id: null, event_types: [], has_secret: true, has_token: true, last_seen_at: null, created_at: '2026-12-01T10:00:00Z',
      flag_enabled: null, deliveries: { pending: 0, delivered: 140, dead: 1, last_delivered_at: '2026-12-04T18:00:00Z' } },
    { id: 'f1', kind: 'fiscal', adapter: 'hr-cis', name: 'CIS test', enabled: true, config: { environment: 'test' }, agent_id: null,
      event_types: [], has_secret: true, has_token: false, last_seen_at: null, created_at: '2026-12-01T10:00:00Z', flag_enabled: true,
      deliveries: { pending: 0, delivered: 0, dead: 0, last_delivered_at: null } },
  ],
  dead_letters: [{ id: 'd1', connector_id: 'c1', event_type: 'payment.recorded', attempts: 12, last_error: 'HTTP 503',
    last_http_status: 503, created_at: '2026-12-04T10:00:00Z' }],
  fiscal_attention: [{ id: 'doc1', payment_id: 'p1', adapter: 'hr-cis', kind: 'receipt', status: 'unknown',
    error: 'No answer from the fiscal adapter', requested_at: '2026-12-04T19:00:00Z', environment: 'test' }],
  ...over,
});

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });

test.describe('Admin -> Connections', () => {
  test('resend a dead letter, add a till, resolve an unknown fiscal receipt', async ({ page }) => {
    let state = overview();
    const calls: { fn: string; body: Record<string, unknown> }[] = [];
    await page.route('**/rest/v1/rpc/admin_connectors_overview', (route) => json(route, state));
    for (const fn of ['admin_retry_delivery', 'admin_save_connector', 'admin_resolve_fiscal_document']) {
      await page.route(`**/rest/v1/rpc/${fn}`, (route) => {
        const body = route.request().postDataJSON() ?? {};
        calls.push({ fn, body });
        if (fn === 'admin_retry_delivery') state = { ...state, dead_letters: [] };
        if (fn === 'admin_resolve_fiscal_document') state = { ...state, fiscal_attention: [] };
        if (fn === 'admin_save_connector') {
          return json(route, {
            connector: { id: 'c2', kind: 'webhook', adapter: 'webhook', name: body._connector.name, enabled: false, config: body._connector.config },
            token: 'a'.repeat(64), signing_secret: 'b'.repeat(64), vault_available: true,
          });
        }
        return json(route, { ok: true });
      });
    }

    await page.goto('/admin/connections');
    await expect(page.getByRole('heading', { name: 'Connections', level: 1 })).toBeVisible();
    await expect(page.getByText('Bar till did not accept payment.recorded')).toBeVisible();
    await expect(page.getByText(/test service only/)).toBeVisible();

    // A dead letter goes out again.
    await page.getByRole('button', { name: 'Send again' }).click();
    await expect(page.getByText('Bar till did not accept payment.recorded')).toBeHidden();
    expect(calls.find((c) => c.fn === 'admin_retry_delivery')?.body).toMatchObject({ _delivery_id: 'd1' });

    // An unknown fiscal outcome is resolved by a person, with a reason.
    await page.getByRole('button', { name: 'Check the device' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('radio', { name: 'It was not issued' }).click();
    await expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled();
    await dialog.getByLabel('How you checked').fill('Device journal has no receipt for 19:00');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
    expect(calls.find((c) => c.fn === 'admin_resolve_fiscal_document')?.body).toMatchObject({
      _document_id: 'doc1', _outcome: 'not_issued', _receipt_number: null, _reason: 'Device journal has no receipt for 19:00',
    });
    await expect(page.getByText('Fiscal receipt: outcome unknown')).toBeHidden();

    // A new till: https only; the token and signing secret are shown once.
    await page.getByRole('button', { name: 'Add a till' }).click();
    await page.getByLabel('Name').fill('Terrace till');
    await page.getByLabel('Webhook address').fill('http://till.example/hook');
    await expect(page.getByText('The address must start with https://')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create' })).toBeDisabled();
    await page.getByLabel('Webhook address').fill('https://till.example/hook');
    await page.getByRole('button', { name: 'Create' }).click();
    const secrets = page.getByRole('dialog');
    await expect(secrets.getByRole('heading', { name: 'Copy these now' })).toBeVisible();
    await expect(secrets.getByLabel(/Connection token/)).toHaveValue('a'.repeat(64));
    await expect(secrets.getByLabel(/signing secret/)).toHaveValue('b'.repeat(64));
    await secrets.getByRole('button', { name: 'I have copied them' }).click();
    await expect(secrets).toBeHidden();
    const save = calls.find((c) => c.fn === 'admin_save_connector')?.body as { _connector: Record<string, unknown>; _idempotency_key: string };
    expect(save._connector).toEqual({ kind: 'webhook', name: 'Terrace till', config: { url: 'https://till.example/hook' } });
    expect(save._idempotency_key).toMatch(/^[0-9a-f-]{36}$/);
  });

  test('the dashboard warns the owner while a till has not accepted events', async ({ page }) => {
    await page.route('**/rest/v1/rpc/admin_connectors_overview', (route) => json(route, overview({ fiscal_attention: [] })));
    await page.goto('/admin');
    const card = page.getByRole('heading', { name: 'Connections need you' });
    await expect(card).toBeVisible();
    await expect(page.getByText('1 event a till did not accept')).toBeVisible();
    await page.getByRole('link', { name: 'Open connections' }).click();
    await expect(page).toHaveURL(/\/admin\/connections$/);
  });

  test('a blocked fiscal device is explained, and "Read the device status" asks the agent (nothing is printed)', async ({ page }) => {
    const calls: { fn: string; body: Record<string, unknown> }[] = [];
    const blocked = overview({
      jurisdiction: 'ba-fbih', fiscal_attention: [], dead_letters: [],
      connectors: [{ id: 'f9', kind: 'fiscal', adapter: 'ba-fbih-tring', name: 'Tring rehearsal', enabled: true, config: { emulator: true }, agent_id: 'a1',
        event_types: [], has_secret: false, has_token: false, last_seen_at: null, created_at: '2026-12-01T10:00:00Z', flag_enabled: true,
        fiscal_state: { blocked: true, category: 'paper', reason: 'Tring error Nema_papira (503). The fiscal printer is out of paper', since: '2026-12-04T18:50:00Z' },
        deliveries: { pending: 0, delivered: 0, dead: 0, last_delivered_at: null } }],
    });
    await page.route('**/rest/v1/rpc/admin_connectors_overview', (route) => json(route, blocked));
    await page.route('**/rest/v1/rpc/fiscal_command_request', (route) => {
      calls.push({ fn: 'fiscal_command_request', body: route.request().postDataJSON() ?? {} });
      return json(route, { command_id: 'k1', status: 'requested' });
    });
    await page.goto('/admin/connections');
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('The fiscal printer is out of paper or cannot print');
    await expect(alert).toContainText('Nema_papira (503)');
    await alert.getByRole('button', { name: 'Read the device status' }).click();
    await expect.poll(() => calls.length).toBe(1);
    expect(calls[0].body).toMatchObject({ _command: { kind: 'device_info' } });
    expect(String(calls[0].body._idempotency_key)).toMatch(/^[0-9a-f-]{36}$/);
  });
});
