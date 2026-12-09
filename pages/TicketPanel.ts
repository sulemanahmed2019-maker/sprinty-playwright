import { expect, Locator, Page } from '@playwright/test';

// The side panel that opens when you click a ticket on the board (?ticket=KEY in the URL).
export class TicketPanel {
  readonly panel: Locator;
  readonly activity: Locator;

  constructor(private page: Page) {
    this.panel = page.getByRole('complementary', { name: /^Ticket / });
    this.activity = this.panel.getByRole('region', { name: 'Activity' });
  }

  async expectOpen(title: string) {
    await expect(this.page).toHaveURL(/\?ticket=/);
    await expect(this.titleBox()).toHaveValue(title, { timeout: 30_000 });
  }

  // The panel's own "More actions" (each comment has one too, further down, so take the first).
  private moreActions() {
    return this.panel.getByRole('button', { name: 'More actions' }).first();
  }

  // ---- Title ----
  titleBox() {
    return this.panel.getByRole('textbox', { name: 'Title' });
  }

  async rename(newTitle: string) {
    await this.titleBox().fill(newTitle);
    await this.titleBox().press('Enter');
  }

  // ---- Assignee ----
  // The button shows the person's initials, then their name: "O O Olivia Owner"
  assigneeButton(name: string) {
    return this.panel.getByRole('button', { name: new RegExp(`${name}$`) }).first();
  }

  async assignTo(userName: string) {
    await this.panel.getByRole('button', { name: 'No assignee' }).click();
    await this.page.getByRole('option', { name: new RegExp(`${userName}$`) }).click();
    await expect(this.assigneeButton(userName)).toBeVisible();
  }

  async reassign(fromName: string, toName: string) {
    await this.assigneeButton(fromName).click();
    await this.page.getByRole('option', { name: new RegExp(`${toName}$`) }).click();
    await expect(this.assigneeButton(toName)).toBeVisible();
  }

  async assignToMe(myName: string) {
    await this.panel.getByRole('button', { name: 'No assignee' }).click();
    await this.page.getByRole('option', { name: /Assign to me$/ }).click();
    await expect(this.assigneeButton(myName)).toBeVisible();
  }

  // ---- Status ----
  // currentStatus is what the button shows now (e.g. "Todo"), newStatus is the option to pick.
  async changeStatus(currentStatus: string, newStatus: string) {
    await this.panel.getByRole('button', { name: currentStatus, exact: true }).click();
    await this.page.getByRole('listbox').getByRole('option', { name: newStatus, exact: true }).click();
    await expect(this.panel.getByRole('button', { name: newStatus, exact: true })).toBeVisible();
  }

  async statusOptions(currentStatus: string): Promise<string[]> {
    await this.panel.getByRole('button', { name: currentStatus, exact: true }).click();
    const options = await this.page.getByRole('listbox').getByRole('option').allInnerTexts();
    await this.page.keyboard.press('Escape');
    return options.map((o) => o.trim());
  }

  // ---- Priority ----
  async setPriority(current: string, next: string) {
    await this.panel.getByRole('button', { name: `Priority: ${current}` }).click();
    await this.page.getByRole('listbox').getByRole('option', { name: `Priority: ${next}` }).click();
    await expect(this.panel.getByRole('button', { name: `Priority: ${next}` })).toBeVisible();
  }

  // ---- Comments ----
  comments() {
    return this.activity.getByRole('article', { name: 'Comment' });
  }

  comment(text: string) {
    return this.comments().filter({ hasText: text });
  }

  async openCommentBox() {
    await this.activity.getByRole('button', { name: 'Leave a comment…' }).click();
    // The comment box is a rich-text editor (contenteditable), not a plain <textarea>.
    return this.activity.locator('[contenteditable="true"]');
  }

  commentButton() {
    return this.activity.getByRole('button', { name: 'Comment', exact: true });
  }

  async addComment(text: string) {
    const box = await this.openCommentBox();
    await box.fill(text);
    await this.commentButton().click();
    await expect(this.comment(text)).toBeVisible();
    // "Sending…" turns into a time once the server has saved it
    await expect(this.comment(text).getByText('Sending…')).toHaveCount(0, { timeout: 30_000 });
  }

  private async commentMenu(text: string, item: 'Edit' | 'Delete') {
    const c = this.comment(text);
    await c.hover();
    await c.getByRole('button', { name: 'More actions' }).click();
    await this.page.getByRole('menuitem', { name: item }).click();
  }

  async editComment(oldText: string, newText: string) {
    await this.commentMenu(oldText, 'Edit');
    // The edit box is a rich-text editor that puts the cursor at the end once it is ready: select all, then type
    const editor = this.comment(oldText).getByRole('textbox', { name: 'Comment' });
    await expect(editor).toBeFocused();
    await editor.press('ControlOrMeta+a');
    await editor.pressSequentially(newText);
    await this.activity.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(this.comment(newText)).toBeVisible();
  }

  async deleteComment(text: string) {
    await this.commentMenu(text, 'Delete');
    await this.confirmIfAsked();
    await expect(this.comment(text)).toHaveCount(0);
  }

  async showActivityTab(tab: 'All' | 'Comments' | 'History') {
    await this.activity.getByRole('tab', { name: new RegExp(`^${tab}`) }).click();
  }

  // ---- Delete the ticket ----
  // The "Delete QAP-1?" dialog: "Cancel" or "Delete QAP-1"
  deleteDialog() {
    return this.page.getByRole('dialog', { name: /^Delete / }).or(this.page.getByRole('alertdialog'));
  }

  async askToDeleteTicket() {
    await this.moreActions().click();
    await this.page.getByRole('menuitem', { name: 'Delete' }).click();
    await expect(this.deleteDialog()).toBeVisible();
  }

  async deleteTicket() {
    await this.askToDeleteTicket();
    await this.deleteDialog().getByRole('button', { name: /^Delete/ }).click();
  }

  // Comment deletes may ask "are you sure?" too; confirm it when it shows up.
  private async confirmIfAsked() {
    const confirm = this.deleteDialog();
    if (await confirm.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await confirm.getByRole('button', { name: /^Delete/ }).click();
    }
  }

  async close() {
    await this.panel.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(this.panel).toBeHidden();
  }
}
