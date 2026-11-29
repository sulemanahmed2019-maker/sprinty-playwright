import { expect, Page } from '@playwright/test';

// /onboarding: Step 1 of 2 invites the team, Step 2 of 2 creates the first project and lands on its Board.
// Small building blocks; the test decides the path through them.
export class OnboardingPage {
  constructor(private page: Page) {}

  async expectStep(step: number, of = 2) {
    await expect(this.page.getByText(`Step ${step} of ${of}`)).toBeVisible();
  }

  async skip() {
    await this.page.getByRole('button', { name: 'Skip', exact: true }).click();
  }

  // Up to 3 emails, one per field
  async inviteTeammates(emails: string[]) {
    const fields = this.page.getByRole('textbox', { name: /Email address/ });
    for (let i = 0; i < emails.length; i++) {
      await fields.nth(i).fill(emails[i]);
    }
  }

  // Creating the project is slow locally; it then lands on the new project's Board.
  async createProject(name: string) {
    await this.page.getByLabel('Project name').fill(name);
    await this.page.getByRole('button', { name: 'Create project & finish' }).click();
    await this.page.waitForURL(/\/project\/[^/]+\/board/, { timeout: 120_000 });
  }
}
