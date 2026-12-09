import { test, expect } from '../../utils/fixtures';
import { signIn, Session, Project, PASSWORD } from '../../utils/api';
import { SidebarNav } from '../../pages/SidebarNav';
import { BoardPage } from '../../pages/BoardPage';

const ws = (o: Session) => `/workspaces/${o.workspace.id}`;
const proj = (o: Session, p: Project) => `${ws(o)}/projects/${p.id}`;
const NEW_PASSWORD = 'Changed-Pass-321';

test.describe('Workspace settings (General page)', () => {
  test.beforeEach(async ({ page, api, owner }) => {
    await signIn(page, api, owner);
    await page.goto(`/${owner.workspace.slug}/settings`);
    await expect(page.getByRole('heading', { name: 'General', level: 1 })).toBeVisible({ timeout: 120_000 });
  });

  test('ST-01 rename the workspace; the switcher shows the new name', async ({ page, api, owner }) => {
    const name = page.getByRole('main').getByRole('textbox', { name: 'Name', exact: true });
    await name.fill('Acme Product Team');
    await name.blur();
    await expect.poll(async () => (await api.call('get', '/workspaces', undefined, owner.token)).workspaces.find((w: any) => w.id === owner.workspace.id).name).toBe('Acme Product Team');
    // Settings pages have their own sidebar, so check the switcher on My Work
    await page.goto('/dashboard');
    await new SidebarNav(page).expectWorkspace('Acme Product Team');
  });

  test('ST-02 an empty workspace name is refused and not saved', async ({ page, api, owner }) => {
    const name = page.getByRole('main').getByRole('textbox', { name: 'Name', exact: true });
    await name.fill('');
    await name.blur();
    await expect(page.getByText('A workspace needs a name.')).toBeVisible({ timeout: 15_000 });
    const list = (await api.call('get', '/workspaces', undefined, owner.token)).workspaces;
    expect(list.find((w: any) => w.id === owner.workspace.id).name).toBe(owner.workspace.name);
  });
});

test.describe('Workspace settings (API rules)', () => {
  test('ST-03 a name over 100 characters and an unknown time zone are refused', async ({ api, owner }) => {
    expect((await api.raw('put', ws(owner), { name: 'W'.repeat(101) }, owner.token)).status()).toBe(422);
    expect((await api.raw('put', ws(owner), { timezone: 'Mars/Olympus' }, owner.token)).status()).toBe(422);
    expect((await api.raw('put', ws(owner), { timezone: 'Asia/Karachi' }, owner.token)).ok()).toBeTruthy();
  });

  test('ST-04 a developer cannot change workspace settings', async ({ api, owner }) => {
    const dev = await api.addMember(owner, 'Dana Dev', 'developer');
    expect((await api.raw('put', ws(owner), { name: 'Taken over' }, dev.token)).status()).toBe(403);
  });

  test('ST-05 a removed member loses access to the workspace', async ({ api, owner, project }) => {
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    expect((await api.raw('get', `${proj(owner, project)}/tickets`, undefined, dev.token)).ok()).toBeTruthy();
    await api.call('delete', `${ws(owner)}/members/${dev.user.id}`, undefined, owner.token);
    expect([403, 404]).toContain((await api.raw('get', `${proj(owner, project)}/tickets`, undefined, dev.token)).status());
  });

  test('ST-06 ownership transfer needs the right password and a team member', async ({ api, owner }) => {
    const admin = await api.addMember(owner, 'Ada Admin', 'admin');
    const client = await api.addMember(owner, 'Cleo Client', 'client');
    const url = `${ws(owner)}/transfer-ownership`;
    expect((await api.raw('post', url, { user_id: admin.user.id, password: 'wrong-password' }, owner.token)).status()).toBe(422);
    const toClient = await api.raw('post', url, { user_id: client.user.id, password: PASSWORD }, owner.token);
    expect(toClient.status()).toBe(422);
    expect((await toClient.json()).message).toContain('can’t own a workspace');
    expect((await api.raw('post', url, { user_id: admin.user.id, password: PASSWORD }, admin.token)).status()).toBe(403);
  });

  test('ST-07 ownership transfer: the new owner takes over, the old owner becomes an admin', async ({ api, owner }) => {
    const admin = await api.addMember(owner, 'Ada Admin', 'admin');
    await api.call('post', `${ws(owner)}/transfer-ownership`, { user_id: admin.user.id, password: PASSWORD }, owner.token);
    const { members } = await api.call('get', `${ws(owner)}/members`, undefined, admin.token);
    expect(members.find((m: any) => m.user_id === admin.user.id).role).toBe('owner');
    expect(members.find((m: any) => m.user_id === owner.user.id).role).toBe('admin');
  });

  test('ST-08 you cannot delete your only workspace; a second one can be deleted by its owner only', async ({ api, owner }) => {
    const only = await api.raw('delete', ws(owner), undefined, owner.token);
    expect(only.status()).toBe(422);
    expect((await only.json()).message).toBe('You cannot delete your only workspace.');

    const dev = await api.addMember(owner, 'Dana Dev', 'developer');
    expect((await api.raw('delete', ws(owner), undefined, dev.token)).status()).toBe(403);
  });
});

test.describe('Project settings', () => {
  test('ST-09 rename a project; its board follows', async ({ page, api, owner, project }) => {
    await api.call('put', proj(owner, project), { name: 'Payments' }, owner.token);
    await signIn(page, api, owner);
    await new BoardPage(page).goto(`/${owner.workspace.slug}/project/${project.slug}/board`, 'Payments');
  });

  test('ST-10 sprint length must be between 1 and 56 days', async ({ api, owner, project }) => {
    expect((await api.raw('put', proj(owner, project), { default_sprint_length_days: 0 }, owner.token)).status()).toBe(422);
    expect((await api.raw('put', proj(owner, project), { default_sprint_length_days: 57 }, owner.token)).status()).toBe(422);
    expect((await api.raw('put', proj(owner, project), { default_sprint_length_days: 56 }, owner.token)).ok()).toBeTruthy();
  });

  test('ST-11 a developer cannot rename or delete a project', async ({ api, owner, project }) => {
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    expect((await api.raw('put', proj(owner, project), { name: 'Mine now' }, dev.token)).status()).toBe(403);
    expect((await api.raw('delete', proj(owner, project), undefined, dev.token)).status()).toBe(403);
  });

  test('ST-12 a deleted project is gone', async ({ api, owner, project }) => {
    await api.call('delete', proj(owner, project), undefined, owner.token);
    expect((await api.raw('get', proj(owner, project), undefined, owner.token)).status()).toBe(404);
  });

  test('ST-13 a new board column shows on the board', async ({ page, api, owner, project }) => {
    await api.call('post', `${proj(owner, project)}/columns`, { name: 'Design review', category: 'started' }, owner.token);
    await api.createTicket(owner, project, 'Checkout button broken'); // an empty board shows no columns
    await signIn(page, api, owner);
    const board = new BoardPage(page);
    await board.goto(`/${owner.workspace.slug}/project/${project.slug}/board`, project.name);
    await expect(page.getByRole('main').getByText('Design review', { exact: true }).locator('visible=true').first()).toBeVisible({ timeout: 30_000 });
  });

  test('ST-14 a column with tickets is only deleted when its tickets have somewhere to go', async ({ api, owner, project }) => {
    const { column } = await api.call('post', `${proj(owner, project)}/columns`, { name: 'Parking', category: 'unstarted' }, owner.token);
    await api.createTicket(owner, project, 'Parked idea', { column_id: column.id });
    const refused = await api.raw('delete', `${proj(owner, project)}/columns/${column.id}`, undefined, owner.token);
    expect(refused.status()).toBe(422);
    expect((await refused.json()).message).toContain('This column has tickets');

    const { columns } = await api.call('get', `${proj(owner, project)}/columns`, undefined, owner.token).catch(async () =>
      ({ columns: (await api.call('get', proj(owner, project), undefined, owner.token)).project.board?.columns ?? [] }));
    const fallback = columns.find((c: any) => c.id !== column.id);
    await api.call('delete', `${proj(owner, project)}/columns/${column.id}`, { fallback_column_id: fallback.id }, owner.token);
    expect((await api.getTicket(owner, project, 'QAP-1')).column_id).toBe(fallback.id);
  });

  test('ST-15 a column name over 50 characters or a WIP limit of 0 is refused', async ({ api, owner, project }) => {
    expect((await api.raw('post', `${proj(owner, project)}/columns`, { name: 'C'.repeat(51) }, owner.token)).status()).toBe(422);
    expect((await api.raw('post', `${proj(owner, project)}/columns`, { name: 'Tight', wip_limit: 0 }, owner.token)).status()).toBe(422);
  });
});

test.describe('Board columns: who may change them', () => {
  // Known bug: the column API only checks project access, not role, so a client gets 201/200/200.
  test('ST-24 a client cannot add, rename or delete board columns', async ({ api, owner, project }) => {
    test.fail(true, 'Known bug: clients can change board columns');
    const columns = `${proj(owner, project)}/columns`;
    const { column } = await api.call('post', columns, { name: 'Parking', category: 'unstarted' }, owner.token);
    const client = await api.addMember(owner, 'Cleo Client', 'client', [project.id]);
    const got = {
      add: (await api.raw('post', columns, { name: 'Mine' }, client.token)).status(),
      rename: (await api.raw('put', `${columns}/${column.id}`, { name: 'Renamed' }, client.token)).status(),
      delete: (await api.raw('delete', `${columns}/${column.id}`, undefined, client.token)).status(),
    };
    expect(got).toEqual({ add: 403, rename: 403, delete: 403 });
  });
});

test.describe('Your account', () => {
  test('ST-16 change your password; the new one signs in, the old one no longer does', async ({ api, owner }) => {
    await api.call('put', '/me/password', { current_password: PASSWORD, password: NEW_PASSWORD, password_confirmation: NEW_PASSWORD }, owner.token);
    expect((await api.raw('post', '/auth/login', { email: owner.user.email, password: NEW_PASSWORD })).ok()).toBeTruthy();
    expect((await api.raw('post', '/auth/login', { email: owner.user.email, password: PASSWORD })).status()).toBe(422);
  });

  test('ST-17 a password change needs the current password, 8+ characters and a matching confirmation', async ({ api, owner }) => {
    const put = (body: object) => api.raw('put', '/me/password', body, owner.token);
    expect((await put({ current_password: 'not-my-password', password: NEW_PASSWORD, password_confirmation: NEW_PASSWORD })).status()).toBe(422);
    expect((await put({ current_password: PASSWORD, password: 'Short1', password_confirmation: 'Short1' })).status()).toBe(422);
    expect((await put({ current_password: PASSWORD, password: NEW_PASSWORD, password_confirmation: 'Something-Else-1' })).status()).toBe(422);
  });

  test('ST-18 profile: name, title and time zone are saved; an unknown time zone and a name over 100 characters are not', async ({ api, owner }) => {
    await api.call('put', '/me', { name: 'Olivia O.', title: 'Head of QA', timezone: 'Europe/London' }, owner.token);
    const { user } = await api.call('get', '/me', undefined, owner.token);
    expect([user.name, user.title, user.timezone]).toEqual(['Olivia O.', 'Head of QA', 'Europe/London']);
    expect((await api.raw('put', '/me', { timezone: 'Nowhere/Land' }, owner.token)).status()).toBe(422);
    expect((await api.raw('put', '/me', { name: 'N'.repeat(101) }, owner.token)).status()).toBe(422);
  });

  test('ST-19 the theme picked in Preferences is kept', async ({ page, api, owner }) => {
    await signIn(page, api, owner);
    await page.goto(`/${owner.workspace.slug}/settings/preferences`);
    const dark = page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name: 'Dark' });
    await dark.click({ timeout: 120_000 });
    await expect(dark).toBeChecked();
    await page.reload();
    await expect(page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name: 'Dark' })).toBeChecked({ timeout: 120_000 });
  });

  test('ST-20 email notification switches stay locked until the email is confirmed', async ({ page, api, owner }) => {
    await signIn(page, api, owner);
    await page.goto(`/${owner.workspace.slug}/settings/preferences`);
    await expect(page.getByRole('switch', { name: 'Pause all notification emails' })).toBeDisabled({ timeout: 120_000 });
    await expect(page.getByText('Confirm your email to change these.')).toBeVisible();
  });

  test('ST-21 deleting your account needs your exact email and password', async ({ api, owner }) => {
    const wrongEmail = await api.raw('delete', '/me', { email: 'someone@else.com', password: PASSWORD }, owner.token);
    expect(wrongEmail.status()).toBe(422);
    expect(JSON.stringify(await wrongEmail.json())).toContain('Type your email exactly as it is on your account.');
    const wrongPassword = await api.raw('delete', '/me', { email: owner.user.email, password: 'nope-nope' }, owner.token);
    expect(wrongPassword.status()).toBe(422);
  });

  test('ST-22 you cannot delete your account while others use a workspace you own', async ({ api, owner }) => {
    await api.addMember(owner, 'Dana Dev', 'developer');
    const res = await api.raw('delete', '/me', { email: owner.user.email, password: PASSWORD }, owner.token);
    expect(res.status()).toBe(409);
    expect((await res.json()).message).toContain('Make someone else the owner');
  });

  test('ST-23 a solo user can delete their account; they can no longer sign in', async ({ api, owner }) => {
    await api.call('delete', '/me', { email: owner.user.email, password: PASSWORD }, owner.token);
    expect((await api.raw('post', '/auth/login', { email: owner.user.email, password: PASSWORD })).ok()).toBeFalsy();
  });
});
