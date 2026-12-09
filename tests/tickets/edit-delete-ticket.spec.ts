import { test, expect } from '../../utils/fixtures';

// Changing a ticket's details and deleting it, from the ticket panel.
test.describe('Edit and delete a ticket', () => {
  test.beforeEach(async ({ api, owner, project, openBoard, board }) => {
    await api.createTicket(owner, project, 'Original title');
    await openBoard();
    await board.openTicket('Original title');
  });

  test('rename a ticket; the card and the server follow', async ({ panel, board, api, owner, project }) => {
    await panel.rename('Renamed title');
    await expect(board.card('Renamed title')).toBeVisible();
    await expect.poll(async () => (await api.getTicket(owner, project, 'QAP-1')).title).toBe('Renamed title');
  });

  test('clearing the title does not save an empty title', async ({ panel, page, api, owner, project }) => {
    await panel.titleBox().fill('');
    await panel.titleBox().press('Enter');
    await page.waitForTimeout(1_000);
    expect((await api.getTicket(owner, project, 'QAP-1')).title).toBe('Original title');
  });

  test('change the priority', async ({ panel, board, api, owner, project }) => {
    await panel.setPriority('Medium', 'Critical');
    await expect(board.card('Original title').getByRole('img', { name: 'Priority: Critical' })).toBeVisible();
    await expect.poll(async () => (await api.getTicket(owner, project, 'QAP-1')).priority).toBe('critical');
  });

  test('the panel can be opened straight from a link (?ticket=KEY)', async ({ page, panel, owner, project }) => {
    await panel.close();
    await page.goto(`/${owner.workspace.slug}/project/${project.slug}/board?ticket=QAP-1`);
    await panel.expectOpen('Original title');
  });

  test('a link to a ticket that does not exist does not open a panel', async ({ page, panel, owner, project, board }) => {
    await panel.close();
    await page.goto(`/${owner.workspace.slug}/project/${project.slug}/board?ticket=QAP-999`);
    await board.expectLoaded(project.name);
    await expect(panel.titleBox()).toBeHidden();
  });

  test('Cancel in the delete dialog keeps the ticket', async ({ panel, board }) => {
    await panel.askToDeleteTicket();
    await panel.deleteDialog().getByRole('button', { name: 'Cancel' }).click();
    await expect(panel.deleteDialog()).toBeHidden();
    await expect(board.card('Original title')).toBeVisible();
  });

  test('delete a ticket: it leaves the board and goes to Trash', async ({ panel, board, api, owner, project }) => {
    await panel.askToDeleteTicket();
    await expect(panel.deleteDialog()).toContainText('“Original title”');
    await panel.deleteDialog().getByRole('button', { name: 'Delete QAP-1' }).click();
    await board.expectNoTicket('Original title');
    await expect.poll(async () => (await api.raw('get', `/workspaces/${owner.workspace.id}/projects/${project.id}/tickets/QAP-1`, undefined, owner.token)).status()).toBe(404);
  });
});
