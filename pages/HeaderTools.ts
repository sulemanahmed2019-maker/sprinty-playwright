import { expect, Page } from '@playwright/test';

// The two tools in the top bar of every app page: search (the Ctrl+K command palette) and the notifications bell.
export class SearchPalette {
  constructor(private page: Page) {}

  dialog() {
    return this.page.getByRole('dialog', { name: 'Command palette' });
  }

  async open() {
    await this.page.getByRole('banner').getByRole('button', { name: /^Search/ }).click();
    await expect(this.dialog()).toBeVisible();
  }

  async openWithKeyboard() {
    await this.page.keyboard.press('ControlOrMeta+k');
    await expect(this.dialog()).toBeVisible();
  }

  async search(text: string) {
    await this.dialog().getByRole('textbox', { name: 'Search' }).fill(text);
  }

  results() {
    return this.dialog().getByRole('listbox', { name: 'Results' }).getByRole('option');
  }

  result(text: string | RegExp) {
    return this.results().filter({ hasText: text });
  }
}

export class NotificationsBell {
  constructor(private page: Page) {}

  list() {
    return this.page.getByRole('region', { name: 'Notifications' });
  }

  async open() {
    await this.page.getByRole('banner').getByRole('button', { name: 'Notifications' }).click();
    await expect(this.list()).toBeVisible();
  }

  item(text: string | RegExp) {
    return this.list().getByRole('listitem').getByRole('button', { name: text });
  }
}
