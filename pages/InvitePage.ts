import { expect, Page } from '@playwright/test';

// Joining a workspace: /accept-invite?token=… (an emailed invitation for one address)
// and /invite/<token> (a shared link anyone can use).
export class InvitePage {
  constructor(private page: Page) {}

  async openInvitation(token?: string) {
    await this.page.goto(token === undefined ? '/accept-invite' : `/accept-invite?token=${token}`);
  }

  async openLink(token: string) {
    await this.page.goto(`/invite/${token}`);
  }

  heading(name: string | RegExp) {
    return this.page.getByRole('heading', { name });
  }

  async expectJoinScreen(workspace: string) {
    await expect(this.heading(`Join ${workspace} on Sprinty`)).toBeVisible({ timeout: 60_000 });
  }

  async expectJoined(workspace: string) {
    await expect(this.heading('You’re in')).toBeVisible({ timeout: 60_000 });
    await expect(this.page.getByText(`You joined ${workspace}.`)).toBeVisible();
  }

  async expectUnavailable(heading: 'Invitation unavailable' | 'Invite link unavailable', message?: string) {
    await expect(this.heading(heading)).toBeVisible({ timeout: 60_000 });
    if (message) await expect(this.page.getByRole('alert').filter({ hasText: message })).toBeVisible();
  }

  signInLink() {
    return this.page.getByRole('link', { name: 'Sign in' });
  }

  createAccountLink() {
    return this.page.getByRole('link', { name: /Create account with email/ });
  }

  async join(workspace: string) {
    await this.page.getByRole('button', { name: `Join ${workspace}` }).click();
  }
}
