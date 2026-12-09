import { test, expect } from '../../utils/fixtures';

// Creating tickets from the board's "New ticket" dialog.
test.describe('Create ticket', () => {
  test.beforeEach(async ({ openBoard }) => {
    await openBoard();
  });

  test('a new ticket lands in Todo with the next key', async ({ board, page }) => {
    await board.createTicket('First ticket');
    await board.expectTicketInColumn('First ticket', 'Todo');
    await expect(board.card('First ticket')).toContainText('QAP-1');
    await board.createTicket('Second ticket');
    await expect(board.card('Second ticket')).toContainText('QAP-2');
    await board.expectColumnCount('Todo', 2);
  });

  test('empty title is refused with a message', async ({ board }) => {
    await board.openNewTicket();
    await board.submitNewTicket();
    await board.expectTitleError('Add a title to create the ticket');
  });

  test('a title of only spaces is refused', async ({ board }) => {
    await board.openNewTicket();
    await board.titleField().fill('     ');
    await board.submitNewTicket();
    await board.expectTitleError('Add a title to create the ticket');
  });

  test('Cancel discards the ticket', async ({ board }) => {
    await board.openNewTicket();
    await board.titleField().fill('Never saved');
    await board.cancelNewTicket();
    await board.expectNoTicket('Never saved');
  });

  test('Escape closes the dialog without creating anything', async ({ board, page }) => {
    await board.openNewTicket();
    await board.titleField().fill('Escaped');
    await page.keyboard.press('Escape');
    await expect(board.newTicketDialog).toBeHidden();
    await board.expectNoTicket('Escaped');
  });

  test('"Add another" keeps the dialog open for the next ticket', async ({ board }) => {
    await board.openNewTicket();
    await board.toggleAddAnother();
    await expect(board.newTicketDialog.getByRole('switch', { name: /Add another/ })).toBeChecked();
    await board.titleField().fill('Batch one');
    await board.submitNewTicket();
    await expect(board.titleField()).toHaveValue('', { timeout: 30_000 });
    await board.titleField().fill('Batch two');
    await board.submitNewTicket();
    await expect(board.titleField()).toHaveValue('', { timeout: 30_000 });
    await board.cancelNewTicket();
    await expect(board.card('Batch one')).toBeVisible();
    await expect(board.card('Batch two')).toBeVisible();
  });

  test('special characters and HTML are shown as plain text', async ({ board, page }) => {
    const title = `<b>bold</b> & "quotes" 'single' — ümlaut 日本語 🚀`;
    let dialogOpened = false;
    page.on('dialog', async (d) => { dialogOpened = true; await d.dismiss(); });
    await board.createTicket(title);
    await expect(board.card('bold')).toContainText(title);
    // A script in the title must never run
    await board.createTicket('<img src=x onerror=alert(1)>');
    await expect(board.card('onerror')).toBeVisible();
    expect(dialogOpened).toBe(false);
  });

  test('a very long title (500 characters, the maximum) is accepted', async ({ board, api, owner, project }) => {
    const title = 'L'.repeat(490) + Date.now().toString().slice(-10);
    await board.createTicket(title);
    const saved = await api.getTicket(owner, project, 'QAP-1');
    expect(saved.title).toBe(title);
  });

  test('a title over 500 characters is not saved', async ({ board, api, owner, project }) => {
    await board.openNewTicket();
    await board.titleField().fill('X'.repeat(501));
    await board.submitNewTicket();
    // Either the dialog refuses it, or the server does: in both cases no ticket exists
    const res = await api.raw('get', `/workspaces/${owner.workspace.id}/projects/${project.id}/tickets/QAP-1`, undefined, owner.token);
    expect(res.status()).toBe(404);
  });
});
