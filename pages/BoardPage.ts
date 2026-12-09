import { expect, Locator, Page } from '@playwright/test';

// A project's ticket board, plus the "New ticket" dialog that opens from it.
export class BoardPage {
  readonly newTicketDialog: Locator;

  constructor(private page: Page) {
    this.newTicketDialog = page.getByRole('dialog', { name: 'New ticket' });
  }

  async goto(url: string, projectName: string) {
    await this.page.goto(url);
    await this.expectLoaded(projectName);
  }

  async expectLoaded(projectName: string) {
    // The board is the heaviest page; the local dev server can take a while to build it the first time.
    await expect(this.page.getByRole('heading', { name: `${projectName} board` })).toBeVisible({ timeout: 120_000 });
  }

  // From the sidebar: expand the project if needed, then open its Board.
  async openFromSidebar(projectName: string) {
    const nav = this.page.getByRole('navigation', { name: 'Main' });
    const project = nav.getByRole('button', { name: projectName, exact: true });
    if ((await project.getAttribute('aria-expanded')) !== 'true') await project.click();
    await nav.getByRole('link', { name: 'Board', exact: true }).click();
    await expect(this.page).toHaveURL(/\/project\/.+\/board/);
    await this.expectLoaded(projectName);
  }

  // ---- New ticket dialog ----
  async openNewTicket() {
    await this.page.getByRole('banner').getByRole('button', { name: 'New ticket' }).click();
    await expect(this.newTicketDialog).toBeVisible();
  }

  titleField() {
    return this.newTicketDialog.getByRole('textbox', { name: 'Ticket title' });
  }

  async submitNewTicket() {
    await this.newTicketDialog.getByRole('button', { name: 'Create ticket' }).click();
  }

  async createTicket(title: string) {
    await this.openNewTicket();
    await this.titleField().fill(title);
    await this.submitNewTicket();
    await expect(this.newTicketDialog).toBeHidden({ timeout: 30_000 });
  }

  async expectTitleError(message: string) {
    await expect(this.newTicketDialog.getByRole('alert')).toHaveText(message);
    await expect(this.titleField()).toHaveAttribute('aria-invalid', 'true');
    await expect(this.newTicketDialog).toBeVisible();
  }

  async toggleAddAnother() {
    // The switch's styled track sits on top of it, so click the label like a person would
    await this.newTicketDialog.getByText('Add another', { exact: true }).click();
  }

  async cancelNewTicket() {
    await this.newTicketDialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(this.newTicketDialog).toBeHidden();
  }

  // ---- Cards and columns ----
  // A card's accessible name is "<KEY> Priority: ... <title>", so match on the title.
  card(title: string) {
    return this.page.getByRole('main').getByRole('button', { name: new RegExp(escapeRegExp(title)) });
  }

  async openTicket(title: string) {
    await this.card(title).click();
  }

  // A column with tickets is a region named after the status, e.g. "Todo" or "Done".
  column(name: string) {
    return this.page.getByRole('region', { name, exact: true });
  }

  async expectTicketInColumn(title: string, column: string) {
    await expect(this.column(column).getByRole('button', { name: new RegExp(escapeRegExp(title)) })).toBeVisible();
  }

  async expectNoTicket(title: string) {
    await expect(this.card(title)).toHaveCount(0);
  }

  // An empty column is folded into a button like "Done, 0 tickets. Expand".
  async expectColumnEmpty(column: string) {
    await expect(this.page.getByRole('button', { name: `${column}, 0 tickets. Expand` })).toBeVisible();
  }

  async expectColumnCount(column: string, count: number) {
    if (count === 0) return this.expectColumnEmpty(column);
    await expect(this.column(column).getByRole('button', { name: /^[A-Z0-9]+-\d+ / })).toHaveCount(count);
  }
}

export function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
