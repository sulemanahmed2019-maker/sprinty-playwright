import { expect, Locator, Page } from '@playwright/test';

// The planning fields of the ticket side panel: labels, estimate, epic, due date, subtasks, relations, attachments.
// Each field is a label ("Estimate") followed by a button that opens a picker.
export class TicketDetails {
  readonly panel: Locator;

  constructor(private page: Page) {
    this.panel = page.getByRole('complementary', { name: /^Ticket / });
  }

  field(label: 'Labels' | 'Estimate' | 'Epic' | 'Due date' | 'Type') {
    return this.panel.getByText(label, { exact: true }).locator('xpath=following::button[1]');
  }

  picker() {
    return this.page.getByRole('dialog').filter({ has: this.page.getByRole('listbox').or(this.page.getByRole('group', { name: 'Calendar' })) }).last();
  }

  async addLabel(name: string) {
    await this.field('Labels').click();
    const box = this.page.getByRole('textbox', { name: 'Add labels…' });
    await box.fill(name);
    await box.press('Enter');
    await this.page.keyboard.press('Escape');
    await expect(this.field('Labels')).toContainText(name);
  }

  async setEstimate(points: number) {
    await this.field('Estimate').click();
    await this.picker().getByRole('option', { name: String(points), exact: true }).click();
    await expect(this.field('Estimate')).toHaveText(`${points} pts`);
  }

  async setEpic(epicTitle: string) {
    await this.field('Epic').click();
    await this.picker().getByRole('option', { name: new RegExp(`^${epicTitle}`) }).click();
    await expect(this.field('Epic')).toHaveText(epicTitle);
  }

  async setDueDate(choice: RegExp) {
    await this.field('Due date').click();
    await this.picker().getByRole('button', { name: choice }).click();
  }

  // ---- subtasks ----
  subtasks() {
    return this.panel.getByRole('region', { name: 'Subtasks' });
  }

  async addSubtask(title: string) {
    await this.subtasks().getByRole('button', { name: 'Add subtask' }).first().click();
    const box = this.subtasks().getByRole('textbox', { name: 'New subtask title' });
    await box.fill(title);
    await box.press('Enter');
    await expect(this.subtasks().getByRole('textbox', { name: /^Title of / })).toHaveValue(title, { timeout: 15_000 });
    await box.press('Escape');
  }

  // ---- relations ----
  relations() {
    return this.panel.getByRole('region', { name: 'Relations' });
  }

  async addRelation(type: 'Blocked by' | 'Blocks' | 'Related to' | 'Duplicate of' | 'Duplicated by', search: string, key: string) {
    await this.relations().getByRole('button', { name: 'Add relation' }).click();
    const d = this.page.getByRole('dialog').filter({ has: this.page.getByRole('radiogroup', { name: 'Relation type' }) });
    await d.getByRole('radio', { name: type }).click();
    await d.getByRole('textbox', { name: 'Search tickets' }).fill(search);
    await d.getByRole('option', { name: new RegExp(key) }).click();
    await expect(this.relations().getByRole('listitem').filter({ hasText: key })).toBeVisible({ timeout: 15_000 });
  }

  // ---- attachments ----
  attachments() {
    return this.panel.getByRole('region', { name: 'Attachments' });
  }

  async attach(file: { name: string; mimeType: string; buffer: Buffer }) {
    const chooser = this.page.waitForEvent('filechooser');
    // "Attach files" while the ticket has none, "Add" once it has some
    await this.attachments().getByRole('button', { name: /^(Add|Attach files)$/ }).click();
    await (await chooser).setFiles(file);
  }
}
