import { expect, Locator, Page } from '@playwright/test';

// The side panel that opens when you click a ticket on the board (?ticket=KEY in the URL).
export class TicketPanel {
  private panel: Locator;

  constructor(private page: Page) {
    this.panel = page.getByRole('complementary', { name: /^Ticket / });
  }

  async expectOpen(title: string) {
    await expect(this.page).toHaveURL(/\?ticket=/);
    await expect(this.panel.getByRole('textbox', { name: 'Title' })).toHaveValue(title);
  }

  // Pickers open a small dialog with a listbox of options.
  private async pick(option: string) {
    await this.page.getByRole('listbox').getByRole('option', { name: option, exact: true }).click();
  }

  async assignTo(userName: string) {
    await this.panel.getByRole('button', { name: 'No assignee' }).click();
    await this.page.getByRole('option', { name: new RegExp(`${userName}$`) }).click();
    await expect(this.panel.getByRole('button', { name: userName })).toBeVisible();
  }

  // currentStatus is what the button shows now (e.g. "Todo"), newStatus is the option to pick.
  async changeStatus(currentStatus: string, newStatus: string) {
    await this.panel.getByRole('button', { name: currentStatus, exact: true }).click();
    await this.pick(newStatus);
    await expect(this.panel.getByRole('button', { name: newStatus, exact: true })).toBeVisible();
  }

  async addComment(text: string) {
    const activity = this.panel.getByRole('region', { name: 'Activity' });
    await activity.getByRole('button', { name: 'Leave a comment…' }).click();
    // The comment box is a rich-text editor (contenteditable), not a plain <textarea>.
    await activity.locator('[contenteditable="true"]').fill(text);
    await activity.getByRole('button', { name: 'Comment', exact: true }).click();
    await expect(activity.getByText(text)).toBeVisible();
  }

  async close() {
    await this.panel.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(this.panel).toBeHidden();
  }
}
