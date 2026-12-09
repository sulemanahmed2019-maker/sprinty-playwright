import { expect, Page } from '@playwright/test';

// /register is one URL with two screens: first the email ("Step 1 of 4"), then name + password + workspace ("Step 2 of 4").
export class RegisterPage {
  constructor(private page: Page) {}

  async goto() {
    await this.page.goto('/register');
  }

  private accountHeading() {
    return this.page.getByRole('heading', { name: 'Tell us about you' });
  }

  // Screen 1: email, then "Get started"
  async startSignUp(email: string) {
    // On a cold dev server the form can render before React hydrates and wipe what was typed, so retry until it sticks.
    await expect(async () => {
      await this.page.getByLabel('Work email').fill(email);
      await this.page.getByRole('button', { name: 'Get started' }).click();
      await expect(this.accountHeading()).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 60_000 });
  }

  // Screen 1 with an email that should be refused. Same hydration retry.
  async submitEmail(email: string) {
    await expect(async () => {
      await this.page.getByLabel('Work email').fill(email);
      await this.page.getByRole('button', { name: 'Get started' }).click();
      await expect(this.page.getByLabel('Work email')).toHaveAttribute('aria-invalid', 'true', { timeout: 5_000 });
    }).toPass({ timeout: 60_000 });
  }

  async expectEmailError(message: string) {
    await expect(this.page.getByRole('main').getByText(message)).toBeVisible();
    await expect(this.accountHeading()).toBeHidden();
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
    await expect(this.accountHeading()).toBeVisible();
    await expect(this.page.getByText(email)).toBeVisible();
  }

  // The browser's own validation (required, minLength) keeps the form from being sent.
  async expectStillOnAccountScreen() {
    await expect(this.accountHeading()).toBeVisible();
    await expect(this.page).toHaveURL(/\/register/);
  }
}
