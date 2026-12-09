import { expect, Page } from '@playwright/test';

const WEB = process.env.SPRINTY_WEB_URL ?? 'http://localhost:3000';
// Links in API responses use the app's frontend URL; point them at the local web app.
export const local = (url: string) => url.replace(/^https?:\/\/[^/]+/, WEB);

// A project's public board link (/share/{token}), as a visitor who is not signed in sees it.
export class PublicBoardPage {
  constructor(private page: Page) {}

  async open(url: string) {
    await this.page.goto(local(url), { timeout: 180_000 });
  }

  async expectBoard(projectName: string) {
    await expect(this.page.getByRole('heading', { name: projectName, level: 1 })).toBeVisible({ timeout: 120_000 });
    await expect(this.page.getByRole('region', { name: 'Board summary' })).toBeVisible({ timeout: 60_000 });
  }

  ticket(title: string) {
    return this.page.getByRole('main').getByRole('button', { name: title, exact: true });
  }

  async expectLocked() {
    await expect(this.page.getByText('This board is password protected.')).toBeVisible({ timeout: 120_000 });
  }

  async unlock(password: string) {
    await this.page.getByRole('textbox', { name: 'Password' }).fill(password);
    await this.page.getByRole('button', { name: 'Unlock' }).click();
  }

  async expectUnavailable(text: string | RegExp) {
    await expect(this.page.getByText(text).first()).toBeVisible({ timeout: 120_000 });
  }
}

// The client's side of a Client Room (/room/{ulid}).
export class ClientRoomPortal {
  constructor(private page: Page) {}

  async openLink(link: string) {
    await this.page.goto(local(link), { timeout: 180_000 });
  }

  async expectRoom(title: string, clientFirstName?: string) {
    await expect(this.page.getByRole('heading', { name: title, level: 1 })).toBeVisible({ timeout: 150_000 });
    if (clientFirstName) await expect(this.page.getByRole('heading', { name: `Welcome, ${clientFirstName}` })).toBeVisible();
  }

  async expectLinkRefused() {
    await expect(this.page.getByText(/This link has expired or was already used|We couldn't sign you in/).first()).toBeVisible({ timeout: 150_000 });
  }
}
