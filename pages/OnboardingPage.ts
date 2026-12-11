import { expect, Page } from '@playwright/test';

// /onboarding, right after sign-up. The progress bar carries on from sign-up's two screens:
// "Step 3 of 4" invites the team, "Step 4 of 4" names the first project (made at sign-up) and opens its board.
export class OnboardingPage {
  constructor(private page: Page) {}

  async expectStep(step: number, of = 4) {
    await expect(this.page.getByRole('progressbar', { name: `Step ${step} of ${of}` })).toBeVisible({ timeout: 60_000 });
  }

  // ---- Step 3: invite ----
  emailField() {
    return this.page.getByLabel('Teammate email');
  }

  async addTeammate(email: string, role?: 'Developer' | 'Admin' | 'Guest (free)') {
    if (role) await this.page.getByRole('radiogroup', { name: 'Email invites join as' }).getByRole('radio', { name: role }).click();
    await this.emailField().fill(email);
    await this.page.getByRole('button', { name: 'Add', exact: true }).click();
  }

  inviteList() {
    return this.page.getByRole('list', { name: 'People you’re inviting' });
  }

  async removeTeammate(email: string) {
    await this.page.getByRole('button', { name: `Remove ${email}` }).click();
  }

  inviteError() {
    return this.page.locator('#inv-error');
  }

  // "Send 2 invites" (or "Continue" when nobody was added)
  async sendInvites(count: number) {
    const label = count === 0 ? 'Continue' : `Send ${count} ${count === 1 ? 'invite' : 'invites'}`;
    await this.page.getByRole('button', { name: label, exact: true }).click();
  }

  async skip() {
    await this.page.getByRole('button', { name: 'Skip for now' }).click();
  }

  async back() {
    await this.page.getByTestId('onboarding-back').click();
  }

  // ---- Step 4: project ----
  projectName() {
    return this.page.getByLabel('Project name');
  }

  saveProjectButton() {
    return this.page.getByRole('button', { name: 'Save and open the board' });
  }

  // Saving is slow locally; it then lands on the project's Board.
  async createProject(name: string) {
    await this.projectName().fill(name);
    await this.saveProjectButton().click();
    await this.page.waitForURL(/\/project\/[^/]+\/board/, { timeout: 120_000 });
  }
}
