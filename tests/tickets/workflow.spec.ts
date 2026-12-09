import { test, expect } from '../../utils/fixtures';

// Moving a ticket through the workflow and assigning it, from the ticket panel.
test.describe('Ticket workflow: status', () => {
  test('a ticket walks through every status to Done', async ({ api, owner, project, openBoard, board, panel }) => {
    await api.createTicket(owner, project, 'Walk the workflow');
    await openBoard();
    await board.openTicket('Walk the workflow');

    const path = ['Todo', 'In Progress', 'In Review', 'QA', 'Done'];
    for (let i = 1; i < path.length; i++) {
      await panel.changeStatus(path[i - 1], path[i]);
      await board.expectTicketInColumn('Walk the workflow', path[i]);
      await board.expectColumnEmpty(path[i - 1]);
    }
    // The server agrees
    await expect.poll(async () => (await api.getTicket(owner, project, 'QAP-1')).status).toBe('done');
  });

  test('the status picker offers every column', async ({ api, owner, project, openBoard, board, panel }) => {
    await api.createTicket(owner, project, 'Options check');
    await openBoard();
    await board.openTicket('Options check');
    expect(await panel.statusOptions('Todo')).toEqual(['Backlog', 'Todo', 'In Progress', 'In Review', 'QA', 'Done', 'Blocked']);
  });

  test('a Done ticket can be reopened', async ({ api, owner, project, openBoard, board, panel }) => {
    await api.createTicket(owner, project, 'Reopen me', { status: 'done' });
    await openBoard();
    await board.expectTicketInColumn('Reopen me', 'Done');
    await board.openTicket('Reopen me');
    await panel.changeStatus('Done', 'Todo');
    await board.expectTicketInColumn('Reopen me', 'Todo');
  });

  test('a ticket can skip straight from Todo to Done', async ({ api, owner, project, openBoard, board, panel }) => {
    await api.createTicket(owner, project, 'Skip ahead');
    await openBoard();
    await board.openTicket('Skip ahead');
    await panel.changeStatus('Todo', 'Done');
    await board.expectTicketInColumn('Skip ahead', 'Done');
  });

  test('Blocked and back to work', async ({ api, owner, project, openBoard, board, panel }) => {
    await api.createTicket(owner, project, 'Blocked one');
    await openBoard();
    await board.openTicket('Blocked one');
    await panel.changeStatus('Todo', 'Blocked');
    await board.expectTicketInColumn('Blocked one', 'Blocked');
    await panel.changeStatus('Blocked', 'In Progress');
    await board.expectTicketInColumn('Blocked one', 'In Progress');
  });

  test('moving to Backlog takes the ticket off the board columns', async ({ api, owner, project, openBoard, board, panel, page }) => {
    await api.createTicket(owner, project, 'To the backlog');
    await openBoard();
    await board.openTicket('To the backlog');
    await panel.changeStatus('Todo', 'Backlog');
    await panel.close();
    await board.expectColumnEmpty('Todo');
    await expect(page.getByRole('button', { name: /^Backlog 1/ })).toBeVisible();
  });

  test('status survives a page reload', async ({ api, owner, project, openBoard, board, panel, page }) => {
    await api.createTicket(owner, project, 'Persisted status');
    await openBoard();
    await board.openTicket('Persisted status');
    await panel.changeStatus('Todo', 'In Review');
    await page.reload();
    await board.expectLoaded(project.name);
    await board.expectTicketInColumn('Persisted status', 'In Review');
  });
});

test.describe('Ticket workflow: assignee', () => {
  test('assign to me, reassign to a teammate, then back', async ({ api, owner, project, openBoard, board, panel }) => {
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    await api.createTicket(owner, project, 'Hand it over');
    await openBoard();
    await board.openTicket('Hand it over');

    await panel.assignToMe(owner.user.name);
    await panel.reassign(owner.user.name, dev.user.name);
    await expect.poll(async () => (await api.getTicket(owner, project, 'QAP-1')).assignee_id).toBe(dev.user.id);
    await panel.reassign(dev.user.name, owner.user.name);
    await expect.poll(async () => (await api.getTicket(owner, project, 'QAP-1')).assignee_id).toBe(owner.user.id);
  });

  test('the assignee search finds nobody outside the workspace', async ({ api, owner, project, openBoard, board, panel, page }) => {
    await api.createTicket(owner, project, 'Who can take it');
    await openBoard();
    await board.openTicket('Who can take it');
    await panel.panel.getByRole('button', { name: 'No assignee' }).click();
    await page.getByRole('textbox', { name: 'Assign to…' }).fill('Somebody Not Here');
    await expect(page.getByRole('listbox').getByRole('option', { name: /Somebody Not Here/ })).toHaveCount(0);
  });

  test('the assignee shows on the board card', async ({ api, owner, project, openBoard, board }) => {
    await api.createTicket(owner, project, 'Mine', { assignee_id: owner.user.id });
    await api.createTicket(owner, project, "Nobody's");
    await openBoard();
    // The card shows the avatar; the name is in the card's accessible name
    await expect(board.card('Mine')).toHaveAccessibleName(new RegExp(`${owner.user.name}$`));
    await expect(board.card("Nobody's")).not.toHaveAccessibleName(new RegExp(owner.user.name));
  });
});
