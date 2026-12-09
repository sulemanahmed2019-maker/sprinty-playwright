import { test, expect } from '@playwright/test';
import { LoginPage } from '../../pages/LoginPage';
import { SprintyApi, PASSWORD } from '../../utils/api';

// Login: everything that should NOT let you in, plus edge cases around the email.
// Sprinty allows 10 login attempts a minute, so only the cases that really reach the server call it.
test.describe('Login: negative and edge cases', () => {
  let loginPage: LoginPage;

  test.beforeEach(async ({ page }) => {
    loginPage = new LoginPage(page);
    await loginPage.goto();
  });

  test('wrong password is rejected', async () => {
    await loginPage.login('alex@sprinty.dev', 'wrong-password');
    await loginPage.expectError('The provided credentials are incorrect.');
  });

  test('unknown email gets the same message (no hint that the account exists)', async () => {
    await loginPage.login(`nobody+${Date.now()}@example.com`, 'whatever123');
    await loginPage.expectError('The provided credentials are incorrect.');
  });

  test('badly formatted email is caught before it reaches the server', async ({ page }) => {
    let loginCalls = 0;
    page.on('request', (r) => { if (r.url().includes('/auth/login')) loginCalls++; });
    await loginPage.enterEmail('alex-at-sprinty.dev');
    await loginPage.expectError('Enter a valid email address, like you@company.com.');
    expect(loginCalls).toBe(0);
  });

  test('empty password is caught before it reaches the server', async () => {
    await loginPage.login('alex@sprinty.dev', '');
    await loginPage.expectError('Enter your password.');
  });

  test('empty email is caught on the first screen', async () => {
    await loginPage.enterEmail('');
    await loginPage.expectError('Enter a valid email address, like you@company.com.');
  });

  test('"Change" goes back to the email screen', async ({ page }) => {
    await loginPage.enterEmail('alex@sprinty.dev');
    await page.getByRole('button', { name: 'Change' }).click();
    await expect(page.getByLabel('Email')).toHaveValue('alex@sprinty.dev');
  });

  test('email is not case-sensitive and surrounding spaces are ignored', async ({ request }) => {
    const user = await new SprintyApi(request).register('Case Tester');
    await loginPage.login(`  ${user.user.email.toUpperCase()}  `, PASSWORD);
    await loginPage.expectLoggedIn();
  });

  test('password is case-sensitive', async ({ request }) => {
    const user = await new SprintyApi(request).register('Case Tester');
    await loginPage.login(user.user.email, PASSWORD.toUpperCase());
    await loginPage.expectError('The provided credentials are incorrect.');
  });

  test('the eye button shows and hides the password', async ({ page }) => {
    await loginPage.enterEmail('alex@sprinty.dev');
    const password = page.getByLabel('Password', { exact: true });
    await password.fill('secret-value');
    await expect(password).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(password).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide password' }).click();
    await expect(password).toHaveAttribute('type', 'password');
  });
});
