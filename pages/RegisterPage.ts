import { expect, Page } from '@playwright/test';

// /register is one URL with two screens: first the email, then name + password + workspace.
export class RegisterPage {
  constructor(private page: Page) {}

  async goto() {
    await this.page.goto('/register');
  }

  // Screen 1: email, then "Start free"
  async startSignUp(email: string) {
    // On a cold dev server the form can render before React hydrates and wipe what was typed, so retry until it sticks.
    await expect(async () => {
      await this.page.getByLabel('Work email').fill(email);
      await this.page.getByRole('button', { name: 'Start free' }).click();
      await expect(this.page.getByRole('heading', { name: 'Set up your account' })).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 60_000 });
  }

  // Screen 2: the rest of the account. Workspace name is optional, hence the "?"
  async completeSignUp(name: string, password: string, workspaceName?: string) {
    await this.page.getByLabel('Your name').fill(name);
    await this.page.getByLabel('Password', { exact: true }).fill(password);
    if (workspaceName) {
      await this.page.getByLabel('Workspace name').fill(workspaceName);
    }
    await this.page.getByRole('button', { name: 'Create workspace' }).click();
  }

  async expectOnAccountScreen(email: string) {
    await expect(this.page.getByRole('heading', { name: 'Set up your account' })).toBeVisible();
    await expect(this.page.getByText(email)).toBeVisible();
  }
}
