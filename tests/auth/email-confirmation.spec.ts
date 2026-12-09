import { test, expect } from '../../utils/fixtures';
import { signIn } from '../../utils/api';
import { mailMark, linkFromEmail, signedVerifyLink, VERIFY_LINK } from '../../utils/mail';
import { VerifyEmailPage } from '../../pages/RecoveryPages';

// Every new account gets a welcome email with a "confirm your email" link.
test.describe('Email confirmation', () => {
  test('EV-01 the sign-up confirmation link confirms the email', async ({ page, api }) => {
    const since = mailMark();
    const eve = await api.register('Eve Example');
    const link = await linkFromEmail(since, eve.user.email, VERIFY_LINK);
    const verify = new VerifyEmailPage(page);
    await verify.open(link);
    await verify.expectResult('Email confirmed');
    const me = await api.call('get', '/me', undefined, eve.token);
    expect(me.verification.verified).toBe(true);
  });

  test('EV-02 opening the link a second time says it is already confirmed', async ({ page, api }) => {
    const since = mailMark();
    const eve = await api.register('Eve Example');
    const link = await linkFromEmail(since, eve.user.email, VERIFY_LINK);
    const verify = new VerifyEmailPage(page);
    await verify.open(link);
    await verify.expectResult('Email confirmed');
    await verify.open(link);
    await verify.expectResult('Already confirmed');
  });

  test('EV-03 a tampered link is not valid, and confirms nothing', async ({ page, api }) => {
    const since = mailMark();
    const eve = await api.register('Eve Example');
    const link = await linkFromEmail(since, eve.user.email, VERIFY_LINK);
    const verify = new VerifyEmailPage(page);
    await verify.open(link.replace(/signature=([0-9a-f]{6})/, 'signature=000000'));
    await verify.expectResult(/This link isn.t valid/);
    const me = await api.call('get', '/me', undefined, eve.token);
    expect(me.verification.verified).toBe(false);
  });

  test('EV-04 a link missing its parts is not valid', async ({ page }) => {
    const verify = new VerifyEmailPage(page);
    await verify.open('/verify-email?id=1');
    await verify.expectResult(/This link isn.t valid/);
  });

  test('EV-05 an expired link offers to send a new one', async ({ page, api }) => {
    const eve = await api.register('Eve Example');
    const anHourAgo = Math.floor(Date.now() / 1000) - 3600;
    const verify = new VerifyEmailPage(page);
    await verify.open(signedVerifyLink(eve.user.id, eve.user.email, anHourAgo));
    await verify.expectResult('This link has expired');
    await page.getByRole('button', { name: 'Send a new link' }).click();
    // Either a new email goes out, or Sprinty says one was just sent (the welcome email is a minute old at most)
    await expect(page.getByText('Sent. Check spam too').or(page.getByText(/We just sent one/))).toBeVisible({ timeout: 15_000 });
  });

  test('EV-06 signed in, the link confirms and takes you into the app', async ({ page, api }) => {
    const since = mailMark();
    const eve = await api.register('Eve Example');
    const link = await linkFromEmail(since, eve.user.email, VERIFY_LINK);
    await signIn(page, api, eve);
    await new VerifyEmailPage(page).open(link);
    await expect(page).toHaveURL(/dashboard/, { timeout: 60_000 });
    await expect.poll(async () => (await api.call('get', '/me', undefined, eve.token)).verification.verified).toBe(true);
  });
});
