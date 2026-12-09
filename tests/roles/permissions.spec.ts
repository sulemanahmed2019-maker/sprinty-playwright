import { test, expect } from '../../utils/fixtures';
import { signIn, boardUrl, API_URL } from '../../utils/api';
import { TicketPanel } from '../../pages/TicketPanel';

// Who can do what. Sprinty's defaults (Workspace::DEFAULT_PERMISSIONS):
// - owner: everything
// - developer: create and edit tickets, delete only their own; no projects, no inviting
// - client ("Viewer"): read only
test.describe('Roles: developer', () => {
  test('can create a ticket and move it', async ({ api, owner, project, page, board, panel }) => {
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    await signIn(page, api, dev);
    await board.goto(boardUrl(owner, project), project.name);
    await board.createTicket('Made by a developer');
    await board.openTicket('Made by a developer');
    await panel.changeStatus('Todo', 'In Progress');
    await board.expectTicketInColumn('Made by a developer', 'In Progress');
  });

  test('cannot create projects: the button is disabled and says why', async ({ api, owner, project, page, board }) => {
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    await signIn(page, api, dev);
    await board.goto(boardUrl(owner, project), project.name);
    await expect(page.getByRole('button', { name: /New project \(unavailable\)\. You don’t have permission to create projects/ })).toBeDisabled();
  });

  test('cannot delete a ticket someone else created', async ({ api, owner, project, page, board }) => {
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    await api.createTicket(owner, project, 'Owner made this');
    await signIn(page, api, dev);
    await board.goto(boardUrl(owner, project), project.name);
    await board.openTicket('Owner made this');
    const panel = new TicketPanel(page);
    await panel.askToDeleteTicket();
    await panel.deleteDialog().getByRole('button', { name: /^Delete/ }).click();
    await expect(page.getByText('You can delete tickets you created. Deleting someone else’s ticket needs an owner, admin or project manager.')).toBeVisible();
    // Still there
    expect((await api.getTicket(owner, project, 'QAP-1')).title).toBe('Owner made this');
  });

  test('can delete a ticket they created themselves', async ({ api, owner, project, page, board }) => {
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    await api.createTicket(dev, project, 'Dev made this');
    await signIn(page, api, dev);
    await board.goto(boardUrl(owner, project), project.name);
    await board.openTicket('Dev made this');
    const panel = new TicketPanel(page);
    await panel.deleteTicket();
    await board.expectNoTicket('Dev made this');
  });

  test('does not see project Settings or Analytics in the sidebar', async ({ api, owner, project, page, board }) => {
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    await signIn(page, api, dev);
    await board.goto(boardUrl(owner, project), project.name);
    const nav = page.getByRole('navigation', { name: 'Main' });
    await expect(nav.getByRole('link', { name: 'Board' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Settings' })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Analytics' })).toHaveCount(0);
  });

  test('API refuses what the UI hides: create project, invite people', async ({ api, owner, project }) => {
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    const createProject = await api.raw('post', `/workspaces/${owner.workspace.id}/projects`, { name: 'Sneaky', key: 'SNK' }, dev.token);
    expect(createProject.status()).toBe(403);
    const invite = await api.raw('post', `/workspaces/${owner.workspace.id}/members`, { email: 'x@example.com', role: 'admin' }, dev.token);
    expect(invite.status()).toBe(403);
  });
});

test.describe('Roles: client (Viewer)', () => {
  test('cannot create tickets, through the API either', async ({ api, owner, project }) => {
    const client = await api.addMember(owner, 'Cleo Client', 'client', [project.id]);
    const res = await api.raw('post', `/workspaces/${owner.workspace.id}/projects/${project.id}/tickets`, { title: 'From a client' }, client.token);
    expect(res.status()).toBe(403);
  });

  test('does not see internal tickets on the board', async ({ api, owner, project, page }) => {
    const client = await api.addMember(owner, 'Cleo Client', 'client', [project.id]);
    await api.createTicket(owner, project, 'Internal only work');
    await signIn(page, api, client);
    await page.goto(boardUrl(owner, project));
    await expect(page.getByRole('heading', { name: /QA Project/ })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText('Internal only work')).toHaveCount(0);
  });
});

test.describe('Not signed in', () => {
  test('the API refuses requests without a token', async ({ request, owner }) => {
    const res = await request.get(`${API_URL}/workspaces/${owner.workspace.id}/projects`, { headers: { Accept: 'application/json' } });
    expect(res.status()).toBe(401);
  });

  test('a stranger\'s token cannot read another workspace', async ({ api, owner, project }) => {
    const stranger = await api.register('Sam Stranger');
    const res = await api.raw('get', `/workspaces/${owner.workspace.id}/projects/${project.id}/tickets`, undefined, stranger.token);
    expect([403, 404]).toContain(res.status());
  });

  test('opening the board without signing in sends you to login', async ({ page, owner, project }) => {
    await page.goto(boardUrl(owner, project));
    await expect(page).toHaveURL(/\/login/, { timeout: 60_000 });
  });
});
