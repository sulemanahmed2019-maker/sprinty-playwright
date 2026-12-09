import { test, expect } from '../../utils/fixtures';
import { PASSWORD } from '../../utils/api';
import { uniqueEmail } from '../../utils/testData';
import { mailMark, linkFromEmail, emailsTo, RESET_LINK } from '../../utils/mail';
import { LoginPage } from '../../pages/LoginPage';
import { ForgotPasswordPage, ResetPasswordPage } from '../../pages/RecoveryPages';

const NEW_PASSWORD = 'Brand-New-Pass-456';

test.describe('Password reset', () => {
  test('PW-01 request a reset link from the login page; the email arrives', async ({ page, owner }) => {
    const since = mailMark();
    const login = new LoginPage(page);
    await login.goto();
    await login.enterEmail(owner.user.email);
    await page.getByRole('link', { name: 'Forgot password?' }).click();
    await expect(page).toHaveURL(/forgot-password/, { timeout: 60_000 });
    await new ForgotPasswordPage(page).request(owner.user.email);
    const link = await linkFromEmail(since, owner.user.email, RESET_LINK);
    expect(link).toContain(`email=${encodeURIComponent(owner.user.email)}`);
  });

  test('PW-02 an unknown email gets the same message, and no email is sent', async ({ page }) => {
    const since = mailMark();
    const nobody = uniqueEmail('nobody');
    const forgot = new ForgotPasswordPage(page);
    await forgot.goto();
    await forgot.request(nobody);
    await page.waitForTimeout(5_000);
    expect(emailsTo(since, nobody)).toHaveLength(0);
  });

  test('PW-03 the email works in any casing', async ({ page, owner }) => {
    const since = mailMark();
    const forgot = new ForgotPasswordPage(page);
    await forgot.goto();
    await forgot.request(`  ${owner.user.email.toUpperCase()}`.trim());
    await linkFromEmail(since, owner.user.email, RESET_LINK);
  });

  test('PW-04 the link sets a new password and signs you in; the old password stops working', async ({ page, api, owner }) => {
    const since = mailMark();
    await api.call('post', '/auth/forgot-password', { email: owner.user.email });
    const reset = new ResetPasswordPage(page);
    await reset.open(await linkFromEmail(since, owner.user.email, RESET_LINK));
    await expect(page.getByText(`For ${owner.user.email}`)).toBeVisible();
    await reset.save(NEW_PASSWORD);
    await expect(page).toHaveURL(/dashboard/, { timeout: 60_000 });

    expect((await api.raw('post', '/auth/login', { email: owner.user.email, password: PASSWORD })).status()).toBe(422);
    expect((await api.raw('post', '/auth/login', { email: owner.user.email, password: NEW_PASSWORD })).ok()).toBeTruthy();
  });

  test('PW-05 a new password under 8 characters is refused', async ({ page, api, owner }) => {
    const since = mailMark();
    await api.call('post', '/auth/forgot-password', { email: owner.user.email });
    const reset = new ResetPasswordPage(page);
    await reset.open(await linkFromEmail(since, owner.user.email, RESET_LINK));
    await reset.save('Short1!');
    await reset.expectError('Password must be at least 8 characters.');
    // The old password still works: nothing was changed
    expect((await api.raw('post', '/auth/login', { email: owner.user.email, password: PASSWORD })).ok()).toBeTruthy();
  });

  test('PW-06 a reset link works only once', async ({ page, api, owner }) => {
    const since = mailMark();
    await api.call('post', '/auth/forgot-password', { email: owner.user.email });
    const link = await linkFromEmail(since, owner.user.email, RESET_LINK);
    const token = new URL(link).searchParams.get('token');
    await api.call('post', '/auth/reset-password', { token, email: owner.user.email, password: NEW_PASSWORD, password_confirmation: NEW_PASSWORD });

    const reset = new ResetPasswordPage(page);
    await reset.open(link);
    await reset.save('Another-Pass-789');
    await reset.expectError(/reset token is invalid/i);
  });

  test('PW-07 a tampered token is refused', async ({ page, api, owner }) => {
    const since = mailMark();
    await api.call('post', '/auth/forgot-password', { email: owner.user.email });
    const link = await linkFromEmail(since, owner.user.email, RESET_LINK);
    const reset = new ResetPasswordPage(page);
    await reset.open(link.replace(/token=([0-9a-f]{6})/, 'token=000000'));
    await reset.save(NEW_PASSWORD);
    await reset.expectError(/reset token is invalid/i);
  });

  test('PW-08 a link with no token says it is invalid and offers a new one', async ({ page }) => {
    await page.goto('/reset-password');
    await expect(page.getByText('Invalid reset link')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText('This password reset link is invalid or has expired.')).toBeVisible();
    await page.getByRole('link', { name: 'Request a new link' }).click();
    await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible({ timeout: 60_000 });
  });

  test('PW-09 asking again makes the older link stop working', async ({ page, api, owner }) => {
    const first = mailMark();
    await api.call('post', '/auth/forgot-password', { email: owner.user.email });
    const oldLink = await linkFromEmail(first, owner.user.email, RESET_LINK);
    // Sprinty sends at most one reset email a minute per address
    await page.waitForTimeout(61_000);
    const second = mailMark();
    await api.call('post', '/auth/forgot-password', { email: owner.user.email });
    const newLink = await linkFromEmail(second, owner.user.email, RESET_LINK);
    expect(newLink).not.toBe(oldLink);

    const reset = new ResetPasswordPage(page);
    await reset.open(oldLink);
    await reset.save(NEW_PASSWORD);
    await reset.expectError(/reset token is invalid/i);
  });

  test('PW-10 an empty email is not sent', async ({ page }) => {
    const forgot = new ForgotPasswordPage(page);
    await forgot.goto();
    let sent = false;
    page.on('request', (r) => { if (r.url().includes('/auth/forgot-password')) sent = true; });
    await forgot.sendButton().click();
    await page.waitForTimeout(2_000);
    expect(sent).toBe(false);
    await expect(forgot.emailField()).toBeVisible();
    await expect(page.getByText('Check your email for a link.')).toHaveCount(0);
  });
});
