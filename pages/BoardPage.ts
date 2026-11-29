import { expect, Page } from '@playwright/test';

// A project's ticket board, plus the "New ticket" dialog that opens from it.
export class BoardPage {
  constructor(private page: Page) {}

  async expectLoaded(projectName: string) {
    await expect(this.page.getByRole('heading', { name: `${projectName} board` })).toBeVisible({ timeout: 60_000 });
  }

  // From the sidebar: expand the project, then open its Tickets board.
  async openFromSidebar(projectName: string) {
    await this.page.getByRole('button', { name: projectName, exact: true }).click();
    await this.page.getByRole('link', { name: 'Tickets' }).click();
    await expect(this.page).toHaveURL(/\/project\/.+\/board/);
    // The board is the heaviest page; the local dev server can take a while to build it the first time.
    await expect(this.page.getByRole('heading', { name: `${projectName} board` })).toBeVisible({ timeout: 60_000 });
  }

  async createTicket(title: string) {
    await this.page.getByRole('button', { name: 'New ticket' }).click();
    const dialog = this.page.getByRole('dialog', { name: 'New ticket' });
    await dialog.getByRole('textbox', { name: 'Ticket title' }).fill(title);
    await dialog.getByRole('button', { name: 'Create ticket' }).click();
    await expect(dialog).toBeHidden({ timeout: 30_000 });
  }

  // A card's accessible name is "<KEY> Priority: ... <title>", so match on the title.
  card(title: string) {
    return this.page.getByRole('button', { name: new RegExp(title) });
  }

  async openTicket(title: string) {
    await this.card(title).click();
  }

  // The column is a region named after the status, e.g. "Todo" or "Done".
  async expectTicketInColumn(title: string, column: string) {
    await expect(this.page.getByRole('region', { name: column, exact: true }).getByRole('button', { name: new RegExp(title) })).toBeVisible();
  }
}
