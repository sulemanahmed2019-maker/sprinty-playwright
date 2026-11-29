import { expect, Page } from '@playwright/test';

export type Theme = 'Light' | 'Dark' | 'System';

// /onboarding?step=1..5. Small building blocks; the test decides the path through them.
export class OnboardingPage {
  constructor(private page: Page) {}

  async expectStep(step: number) {
    await expect(this.page).toHaveURL(new RegExp(`onboarding\\?step=${step}`));
    if (step <= 4) {
      await expect(this.page.getByText(`Step ${step} of 4`)).toBeVisible();
    }
  }

  // Shared buttons
  async clickContinue() {
    await this.page.getByRole('button', { name: 'Continue' }).click();
  }

  async skip() {
    await this.page.getByRole('button', { name: 'Skip', exact: true }).click();
  }

  async back() {
    await this.page.getByRole('button', { name: 'Back' }).click();
  }

  // Step 1
  async selectTheme(theme: Theme) {
    await this.page.getByText(theme, { exact: true }).click();
  }

  // Step 2
  async nameWorkspace(name: string, description?: string) {
    await this.page.getByLabel('Workspace name').fill(name);
    if (description) {
      await this.page.getByLabel('Description (optional)').fill(description);
    }
  }

  // Step 3: up to 3 emails, one per field
  async inviteTeammates(emails: string[]) {
    const fields = this.page.getByRole('textbox', { name: /Email address/ });
    for (let i = 0; i < emails.length; i++) {
      await fields.nth(i).fill(emails[i]);
    }
  }

  // Step 4. Creating the project is slow locally, so this waits for step 5.
  async createProject(name: string) {
    await this.page.getByLabel('Project name').fill(name);
    await this.page.getByRole('button', { name: 'Create project & finish' }).click();
    await expect(this.page.getByRole('button', { name: 'Go to My Work' })).toBeVisible({ timeout: 60_000 });
  }

  // Step 5
  async goToMyWork() {
    await this.page.getByRole('button', { name: 'Go to My Work' }).click();
    await expect(this.page).toHaveURL(/\/dashboard/);
  }
}
