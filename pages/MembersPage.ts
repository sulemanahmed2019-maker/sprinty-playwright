import { expect, Locator, Page } from '@playwright/test';

// Settings › People (/<workspace>/settings/members): the member list and the "Invite by email" dialog.
export class MembersPage {
  readonly main: Locator;
  readonly inviteDialog: Locator;

  constructor(private page: Page) {
    this.main = page.getByRole('main');
    this.inviteDialog = page.getByRole('dialog', { name: 'Invite by email' });
  }

  async goto(workspaceSlug: string) {
    await this.page.goto(`/${workspaceSlug}/settings/members`);
    await expect(this.main.getByRole('heading', { name: 'People', level: 1 })).toBeVisible({ timeout: 60_000 });
  }

  inviteButton() {
    return this.main.getByRole('button', { name: 'Invite by email…' });
  }

  async openInvite() {
    await this.inviteButton().click();
    await expect(this.inviteDialog).toBeVisible();
  }

  emailField() {
    return this.inviteDialog.getByRole('textbox', { name: 'Email address' });
  }

  submitButton() {
    return this.inviteDialog.getByRole('button', { name: 'Invite', exact: true });
  }

  // Role names on screen: "Developer", "QA", "Viewer" (= client) ...
  async invite(email: string, roleLabel?: string) {
    await this.openInvite();
    await this.emailField().fill(email);
    if (roleLabel) {
      await this.inviteDialog.getByRole('button', { name: /^Role: / }).click();
      await this.page.getByRole('option', { name: new RegExp(`^${roleLabel}`) }).click();
    }
    await this.submitButton().click();
  }

  async expectInviteError(message: string | RegExp) {
    await expect(this.inviteDialog).toContainText(message);
    await expect(this.inviteDialog).toBeVisible();
  }

  member(name: string) {
    return this.main.getByRole('link', { name: new RegExp(`^${name}`) });
  }

  roleButton(name: string) {
    return this.main.getByRole('button', { name: new RegExp(`^Role of ${name}: `) });
  }

  async changeRole(name: string, roleLabel: string) {
    await this.roleButton(name).click();
    await this.page.getByRole('option', { name: new RegExp(`^${roleLabel}`) }).click();
    await expect(this.roleButton(name)).toHaveAccessibleName(new RegExp(`^Role of ${name}: ${roleLabel}`));
  }
}
