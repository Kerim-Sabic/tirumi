import type { Page } from '@playwright/test';
import { test, expect, seedSession } from './fixtures';
import { REWARD, TEXTS, TOKEN, installCrmStubs, type CrmStub } from './c-crm-fixtures';

/**
 * The guest card (phase 1, workstream C), end to end on the guest's phone.
 *
 * After the order is sent the guest is offered the card (never before); the
 * marketing boxes start unticked, one per channel, each with its own wording;
 * joining with none ticked records no consent; the number is confirmed by the
 * guest's own WhatsApp message; then the stamp card, a reward code and a
 * discount code work on the tab, and the guest page turns offers off and
 * deletes the card. Every Supabase call is intercepted, as in the other specs.
 */

const calls = (s: CrmStub, fn: string) => s.calls.filter((c) => c.fn === fn);

async function orderSomething(page: Page) {
  await page.goto('/menu/food');
  await page.getByRole('button', { name: /Add Garden Burger to order|Dodaj Garden Burger/i }).first().click();
  await page.goto('/cart');
  await page.getByRole('button', { name: /Send order|Pošalji narudžbu/i }).click();
  await expect(page.getByRole('heading', { name: /Order sent to the kitchen|Narudžba je poslana/i })).toBeVisible();
}

const joinButton = (page: Page) => page.getByRole('button', { name: /^(Join|Pridruži se)$/ });

test.describe('guest card on the guest phone', () => {
  let s: CrmStub;
  test.beforeEach(async ({ page }) => {
    s = { member: null, joinOffered: false, calls: [] };
    await seedSession(page);
    await installCrmStubs(page, s);
  });

  test('offered only after the order; unticked boxes; the WhatsApp tick records its own wording; confirm then stamps', async ({ page }) => {
    await page.goto('/tab');
    await expect(page.locator('[data-crm-join]')).toHaveCount(0);

    s.joinOffered = true;
    await orderSomething(page);
    const card = page.locator('[data-crm-join]');
    await expect(card).toBeVisible();
    // One line under the order ("Collect stamps …"); a tap opens the card.
    await card.locator('[data-crm-join-open]').click();
    const boxes = card.getByRole('checkbox');
    await expect(boxes).toHaveCount(2);
    for (const b of await boxes.all()) await expect(b).toHaveAttribute('aria-checked', 'false');
    // This run's guest reads English: the wording, and the reward's name, are the English ones.
    await expect(card.getByText(/on WhatsApp\. I am 16 or older/)).toBeVisible();
    await expect(card).toContainText('A free coffee after 5 visits.');
    await expect(card).not.toContainText(/Želim|Besplatna/);

    await card.getByRole('textbox').first().fill('061 000 020');
    await card.locator('[data-consent-channel="whatsapp"]').click();
    await joinButton(page).click();

    await expect(page.locator('[data-crm-confirm]')).toBeVisible();
    await expect(page.locator('[data-crm-code]')).toHaveText('K7Q2XA');
    await expect(page.getByRole('link', { name: /Confirm on WhatsApp|Potvrdi na WhatsAppu/ })).toHaveAttribute('href', /^https:\/\/wa\.me\/38761000999\?text=/);
    expect(calls(s, 'crm_join')[0].body).toMatchObject({ _phone: '061 000 020', _session_id: 'session-1', _token: 'sess-token-7' });
    const grants = calls(s, 'crm_grant_consent');
    expect(grants).toHaveLength(1);
    expect(grants[0].body).toMatchObject({ _channel: 'whatsapp', _purpose: 'marketing', _text_id: TEXTS.en.whatsapp.id, _guest_token: TOKEN, _age_confirmed: true });

    // The guest's WhatsApp message arrives (the webhook): the card appears on its own.
    s.member = { verified: true, stamps: 2, rewards: [], marketing: true };
    await expect(page.locator('[data-crm-card]')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('[data-crm-card]')).toContainText(/2 (of|od) 6/);
  });

  for (const [lang, wording, reward, join] of [
    ['bs', /putem WhatsAppa\. Imam najmanje 16 godina/, 'Besplatna kafa nakon 5 posjeta.', 'Pridruži se'],
    ['ar', /عبر واتساب\. عمري 16 عامًا أو أكثر/, 'قهوة مجانية بعد 5 زيارات.', 'انضم'],
  ] as const) {
    test(`in ${lang} the consent wording follows the guest's language, and the tick records that wording`, async ({ page }) => {
      await page.addInitScript((l) => localStorage.setItem('zb-lang', l), lang);
      s.joinOffered = true;
      await page.goto('/menu/food');
      await page.getByRole('button', { name: /^(Dodaj Garden Burger u narudžbu|أضف برغر الحديقة إلى الطلب)$/ }).first().click();
      await page.goto('/cart');
      await page.getByRole('button', { name: /Pošalji narudžbu|أرسل الطلب/ }).click();
      const card = page.locator('[data-crm-join]');
      await expect(card).toBeVisible();
      // One line under the order ("Collect stamps …"); a tap opens the card.
      await card.locator('[data-crm-join-open]').click();
      await expect(page.locator('html')).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
      await expect(card.getByText(wording)).toBeVisible();
      // The reward's name is the one the restaurant wrote for this language, inside a sentence in the same language.
      await expect(card).toContainText(reward);
      await expect(card).not.toContainText(/I want to receive/);

      await card.getByRole('textbox').first().fill('061 000 020');
      await card.locator('[data-consent-channel="whatsapp"]').click();
      await card.getByRole('button', { name: join, exact: true }).click();
      await expect(page.locator('[data-crm-confirm]')).toBeVisible();
      expect(calls(s, 'crm_join')[0].body).toMatchObject({ _language: lang });
      expect(calls(s, 'crm_grant_consent')[0].body).toMatchObject({ _channel: 'whatsapp', _purpose: 'marketing', _text_id: TEXTS[lang].whatsapp.id });
    });
  }

  test('joining with every box unticked records no consent at all', async ({ page }) => {
    s.joinOffered = true;
    await orderSomething(page);
    await page.locator('[data-crm-join-open]').click();
    await page.locator('[data-crm-join]').getByRole('textbox').first().fill('061 000 020');
    await joinButton(page).click();
    await expect(page.locator('[data-crm-confirm]')).toBeVisible();
    expect(calls(s, 'crm_join')).toHaveLength(1);
    expect(calls(s, 'crm_grant_consent')).toHaveLength(0);
  });

  test('on the tab: the reward shows a one-time code, and the guest applies a discount code', async ({ page, state }) => {
    state.tabOrders = [{
      id: 'order-1', status: 'served', held: false, total: 23.5, notes: null, guest_name: 'Amina',
      payment_method: 'cash', payment_status: 'unpaid', created_at: new Date().toISOString(),
      order_items: [{ id: 'oi-1', quantity: 1, unit_price: 23.5, notes: null, status: 'served', menu_items: { name: 'Garden Burger', name_bs: 'Garden Burger', name_ar: null } }],
    }];
    await page.addInitScript((t) => localStorage.setItem('tirumi.crm.guest', JSON.stringify({ 'a5000000-0000-4000-8000-000000000001': t })), TOKEN);
    s.member = { verified: true, stamps: 0, rewards: [{ id: 'reward-1', expires_at: '2027-02-01T00:00:00Z', code: null, code_expires_at: null }], marketing: true };
    await page.goto('/tab');
    const reward = page.locator('[data-crm-reward]');
    await expect(reward).toBeVisible();
    await reward.getByRole('button', { name: /Use it now|Iskoristi sada/ }).click();
    await expect(page.locator('[data-crm-reward-code]')).toHaveText('481516');
    expect(calls(s, 'crm_reward_code')[0].body).toMatchObject({ _guest_token: TOKEN, _reward_id: 'reward-1' });

    const entry = page.locator('[data-crm-code-entry]');
    await entry.getByRole('textbox').fill('jesen10');
    await entry.getByRole('button', { name: /Apply|Primijeni/ }).click();
    await expect(page.getByText(/JESEN10: 2[.,]35 KM/)).toBeVisible();
    expect(calls(s, 'crm_guest_redeem_code')[0].body).toMatchObject({ _session_id: 'session-1', _code: 'jesen10' });
  });

  test('the guest page: the message link turns WhatsApp offers off in one tap, and the card can be deleted', async ({ page }) => {
    s.member = { verified: true, stamps: 3, rewards: [], marketing: true };
    await page.goto(`/guest/me?t=${TOKEN}&u=whatsapp`);
    await expect(page.getByRole('heading', { name: /Your guest card|Vaša kartica gosta/ })).toBeVisible();
    const offers = page.locator('[data-consent-switch="whatsapp"]');
    await expect(offers).toHaveAttribute('aria-checked', 'true');
    await offers.click();
    await expect(offers).toHaveAttribute('aria-checked', 'false');
    expect(calls(s, 'crm_withdraw')[0].body).toMatchObject({ _guest_token: TOKEN, _channel: 'whatsapp', _purpose: 'marketing', _via: 'unsubscribe_link' });
    await expect(page.getByRole('status')).toContainText(/no more offers on WhatsApp|više nećete primati ponude na WhatsApp/);

    await page.getByRole('button', { name: /Delete my guest card|Izbriši moju karticu gosta/ }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: /^(Delete|Izbriši)$/ }).click();
    await expect(page.getByText(/Your guest card is deleted|Vaša kartica gosta je izbrisana/).first()).toBeVisible();
    expect(calls(s, 'crm_guest_delete')).toHaveLength(1);
  });

  for (const lang of ['en', 'bs', 'ar'] as const) {
    test(`the guest page of a Bosnian card opened in ${lang} words the switched-off channel and the reward in ${lang}`, async ({ page }) => {
      if (lang !== 'en') await page.addInitScript((l) => localStorage.setItem('zb-lang', l), lang);
      s.member = { verified: true, stamps: 3, rewards: [], marketing: false };
      await page.goto(`/guest/me?t=${TOKEN}`);
      await expect(page.locator('html')).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
      const choices = page.locator('section[aria-labelledby="crm-choices"]');
      await expect(choices.getByText(TEXTS[lang].whatsapp.body)).toBeVisible();
      await expect(choices.getByText(TEXTS[lang].email.body)).toBeVisible();
      for (const other of (['en', 'bs', 'ar'] as const).filter((l) => l !== lang)) {
        await expect(choices).not.toContainText(TEXTS[other].whatsapp.body);
      }
      await expect(page.locator('[data-crm-page-reward]')).toContainText(REWARD[lang]);
      expect(calls(s, 'crm_guest_page').at(-1)?.body).toMatchObject({ _guest_token: TOKEN, _language: lang });

      // Ticking records the wording that was on the screen: this language's own text row.
      await page.locator('[data-consent-switch="whatsapp"]').click();
      await expect.poll(() => calls(s, 'crm_guest_grant').length).toBe(1);
      expect(calls(s, 'crm_guest_grant')[0].body).toMatchObject({ _channel: 'whatsapp', _purpose: 'marketing', _text_id: TEXTS[lang].whatsapp.id });
    });
  }
});
