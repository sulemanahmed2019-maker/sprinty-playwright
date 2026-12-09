import { test, expect } from '@playwright/test';
import { SprintyApi, signIn } from '../../utils/api';
import { SidebarNav } from '../../pages/SidebarNav';
import { LoginPage } from '../../pages/LoginPage';

// Being signed in, signing out, and what happens to pages that need a sign-in.
test.describe('Session', () => {
  test('sign out ends the session: protected pages send you to login', async ({ page, request }) => {
    const api = new SprintyApi(request);
    const user = await api.register('Sign Out Tester');
    await signIn(page, api, user);
    await page.goto('/dashboard');
    const sidebar = new SidebarNav(page);
    await expect(sidebar.nav).toBeVisible({ timeout: 60_000 });

    await sidebar.signOut();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('auth_token'))).toBeNull();
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/, { timeout: 60_000 });
  });

  test('the old token stops working after sign out', async ({ page, request }) => {
    const api = new SprintyApi(request);
    const user = await api.register('Token Tester');
    await signIn(page, api, user);
    await page.goto('/dashboard');
    const sidebar = new SidebarNav(page);
    await expect(sidebar.nav).toBeVisible({ timeout: 60_000 });
    await sidebar.signOut();
    await expect.poll(async () => (await api.raw('get', '/me', undefined, user.token)).status(), { timeout: 15_000 }).toBe(401);
  });

  test('dashboard without a session goes to login', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/, { timeout: 60_000 });
  });

  test('a made-up token is not accepted', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('auth_token', '999|not-a-real-token'));
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/, { timeout: 60_000 });
  });

  test('after login you land where you were going (redirect back)', async ({ page, request }) => {
    const api = new SprintyApi(request);
    const user = await api.register('Redirect Tester');
    await page.goto('/notifications');
    await expect(page).toHaveURL(/\/login/, { timeout: 60_000 });
    await new LoginPage(page).login(user.user.email, 'Sprinty-Test-123');
    await expect(page).toHaveURL(/\/notifications/, { timeout: 60_000 });
  });
});
