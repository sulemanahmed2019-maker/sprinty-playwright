import { test, expect } from '@playwright/test';
import { RegisterPage } from '../../pages/RegisterPage';
import { SprintyApi } from '../../utils/api';
import { uniqueEmail } from '../../utils/testData';

// Sign-up: screen 1 (email) and screen 2 (name, password, workspace). Positive path is in core-flow.spec.ts.
test.describe('Sign-up: negative and edge cases', () => {
  let register: RegisterPage;

  test.beforeEach(async ({ page }) => {
    register = new RegisterPage(page);
    await register.goto();
  });

  test('badly formatted email stays on screen 1 with a message', async () => {
    for (const bad of ['plainaddress', 'missing-at.com', 'user@', 'user@domain', 'two@@example.com', 'spa ce@example.com']) {
      await register.submitEmail(bad);
      await register.expectEmailError('Enter a work email like you@company.com.');
    }
  });

  test('empty email stays on screen 1', async () => {
    await register.submitEmail('');
    await register.expectEmailError('Enter a work email like you@company.com.');
  });

  test('an email that already has an account is refused, in any casing', async ({ request }) => {
    const existing = await new SprintyApi(request).register('Existing User');
    await register.submitEmail(existing.user.email);
    await register.expectEmailError('This email already has an account. Sign in instead.');
    await register.submitEmail(existing.user.email.toUpperCase());
    await register.expectEmailError('This email already has an account. Sign in instead.');
  });

  test('the error clears as soon as the email is changed', async ({ page }) => {
    await register.submitEmail('not-an-email');
    await register.expectEmailError('Enter a work email like you@company.com.');
    await page.getByLabel('Work email').fill('fixed@example.com');
    await expect(page.getByRole('main').getByText('Enter a work email like you@company.com.')).toBeHidden();
  });

  test('"Change" goes back to screen 1 with the email kept', async ({ page }) => {
    const email = uniqueEmail();
    await register.startSignUp(email);
    await page.getByRole('button', { name: 'Change' }).click();
    await expect(page.getByLabel('Work email')).toHaveValue(email);
  });

  test('a password shorter than 8 characters is not accepted', async ({ page }) => {
    await register.startSignUp(uniqueEmail());
    await register.completeSignUp('Short Pw', '1234567');
    await expect(page.getByText('Too short: 8 characters or more.')).toBeVisible();
    // Still on the account screen: nothing was created
    await register.expectStillOnAccountScreen();
  });

  test('name is required', async () => {
    await register.startSignUp(uniqueEmail());
    await register.completeSignUp('', 'Sprinty-Test-123');
    await register.expectStillOnAccountScreen();
  });

  test('password strength hint reacts to what is typed', async ({ page }) => {
    await register.startSignUp(uniqueEmail());
    const password = page.getByLabel('Password', { exact: true });
    const hint = page.locator('#pw-hint');
    await expect(hint).toHaveText('Use at least 8 characters.');
    await password.fill('abc');
    await expect(hint).toHaveText('Too short: 8 characters or more.');
    await password.fill('abcdefgh');
    await expect(hint).toHaveText('Okay. Add length or mixed characters to strengthen it.');
    await password.fill('Abcdefgh-1234');
    await expect(hint).toHaveText('Strong.');
  });

  test('exactly 8 characters is enough (boundary)', async ({ page }) => {
    await register.startSignUp(uniqueEmail());
    await register.completeSignUp('Boundary User', 'abcd1234');
    await expect(page).toHaveURL(/\/onboarding/, { timeout: 60_000 });
  });

  test('without a workspace name the workspace is named after the person', async ({ page }) => {
    await register.startSignUp(uniqueEmail());
    await register.completeSignUp('Nora Nameless', 'Sprinty-Test-123');
    await expect(page).toHaveURL(/\/onboarding/, { timeout: 60_000 });
    await page.goto('/dashboard');
    await expect(page.getByRole('button', { name: /^Workspace: Nora's Workspace/ })).toBeVisible({ timeout: 60_000 });
  });
});
