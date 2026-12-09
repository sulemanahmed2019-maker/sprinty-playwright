import { test, expect } from '../../utils/fixtures';
import { signIn, Session, Project } from '../../utils/api';
import { SearchPalette, NotificationsBell } from '../../pages/HeaderTools';

const base = (o: Session, p: Project) => `/workspaces/${o.workspace.id}/projects/${p.id}`;
const mention = (s: Session) => `<span data-type="mention" data-id="${s.user.id}">@${s.user.name}</span>`;

test.describe('Search', () => {
  test.beforeEach(async ({ page, api, owner, project }) => {
    await api.createTicket(owner, project, 'Checkout button broken');
    await api.createTicket(owner, project, 'Profile avatar upload');
    await signIn(page, api, owner);
    await page.goto('/dashboard');
    await expect(page.getByRole('banner').getByRole('button', { name: /^Search/ })).toBeVisible({ timeout: 120_000 });
  });

  test('SR-01 Ctrl+K finds a ticket by title, and picking it opens the ticket', async ({ page, owner }) => {
    // Opened from a project board (see SR-08 for My Work)
    await page.goto(`/${owner.workspace.slug}/project/project-1/board`);
    await expect(page.getByRole('banner').getByRole('button', { name: /^Search/ })).toBeVisible({ timeout: 120_000 });
    const search = new SearchPalette(page);
    await search.openWithKeyboard();
    await search.search('Checkout button');
    await expect(search.result(/Checkout button broken/).first()).toBeVisible({ timeout: 15_000 });
    await expect(search.result(/Profile avatar/)).toHaveCount(0);
    await search.dialog().getByRole('option', { name: /^Checkout button broken QAP-1/ }).first().click();
    await expect(page.getByRole('complementary', { name: 'Ticket QAP-1' })).toBeVisible({ timeout: 90_000 });
  });

  // Known bug: on My Work the URL gets ?ticket=QAP-1 but no ticket panel opens.
  test('SR-08 picking a search result on My Work opens the ticket', async ({ page }) => {
    test.fail(true, 'Known bug: no panel opens on My Work');
    const search = new SearchPalette(page);
    await search.open();
    await search.search('Checkout button');
    await search.dialog().getByRole('option', { name: /^Checkout button broken QAP-1/ }).first().click();
    await expect(page).toHaveURL(/ticket=QAP-1/, { timeout: 30_000 });
    await expect(page.getByRole('complementary', { name: 'Ticket QAP-1' })).toBeVisible({ timeout: 45_000 });
  });

  test('SR-02 a ticket can be found by its key', async ({ page }) => {
    const search = new SearchPalette(page);
    await search.open();
    await search.search('QAP-2');
    await expect(search.result(/Profile avatar upload/).first()).toBeVisible({ timeout: 15_000 });
  });

  test('SR-03 a search with no match lists no tickets', async ({ page }) => {
    const search = new SearchPalette(page);
    await search.open();
    await search.search('zzqx-nothing-like-this');
    await page.waitForTimeout(2_000);
    await expect(search.result(/QAP-/)).toHaveCount(0);
  });

  test('SR-04 search never shows tickets from another workspace', async ({ page, api }) => {
    const stranger = await api.register('Sam Stranger');
    const theirs = await api.createProject(stranger, 'Secret', 'SEC');
    await api.createTicket(stranger, theirs, 'Checkout secret roadmap');
    const search = new SearchPalette(page);
    await search.open();
    await search.search('Checkout');
    await expect(search.result(/Checkout button broken/).first()).toBeVisible({ timeout: 15_000 });
    await expect(search.result(/secret roadmap/)).toHaveCount(0);
  });

  test('SR-05 the full search page lists the matches', async ({ page, owner }) => {
    await page.goto(`/workspace/${owner.workspace.id}/search?q=Checkout`);
    await expect(page.getByRole('main').getByText('1 result')).toBeVisible({ timeout: 90_000 });
    await expect(page.getByRole('main').getByRole('button', { name: /Checkout button broken/ })).toBeVisible();
  });

  test('SR-06 the API asks for at least 2 characters', async ({ api, owner }) => {
    const res = await api.raw('get', `/workspaces/${owner.workspace.id}/search?q=C`, undefined, owner.token);
    expect(res.status()).toBe(422);
    expect((await api.raw('get', `/workspaces/${owner.workspace.id}/search?q=Ch`, undefined, owner.token)).ok()).toBeTruthy();
  });

  // Known bug: the search puts what you type straight into a SQL LIKE, so %% matches every ticket.
  // Marked as an expected failure so the suite stays green; it will flag once the bug is fixed.
  test('SR-07 % and _ are searched as text, not as wildcards', async ({ api, owner }) => {
    test.fail(true, 'Known bug: %% matches every ticket');
    const res = await api.call('get', `/workspaces/${owner.workspace.id}/search?q=${encodeURIComponent('%%')}`, undefined, owner.token);
    expect(JSON.stringify(res)).not.toContain('Checkout button broken');
  });
});

test.describe('Notifications', () => {
  const unread = async (api: any, s: Session) => (await api.call('get', `/workspaces/${s.workspace.id}/notifications/unread-count`, undefined, s.token)).count;
  const list = async (api: any, s: Session, q = '') => (await api.call('get', `/workspaces/${s.workspace.id}/notifications${q}`, undefined, s.token)).data as any[];

  test('NT-01 being assigned by a teammate shows in the bell, unread', async ({ page, api, owner, project }) => {
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    const t = await api.createTicket(owner, project, 'Checkout button broken');
    await api.call('put', `${base(owner, project)}/tickets/${t.ticket_id}`, { assignee_id: owner.user.id }, dev.token);
    await signIn(page, api, owner);
    await page.goto('/dashboard');
    const bell = new NotificationsBell(page);
    await expect(page.getByRole('banner').getByRole('button', { name: 'Notifications' })).toBeVisible({ timeout: 120_000 });
    await bell.open();
    await expect(bell.item(/Dana Dev assigned QAP-1 to you .* Unread$/)).toBeVisible({ timeout: 30_000 });
  });

  test('NT-02 an @mention in a comment notifies the person mentioned', async ({ page, api, owner, project }) => {
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    const t = await api.createTicket(owner, project, 'Checkout button broken');
    await api.call('post', `${base(owner, project)}/tickets/${t.ticket_id}/comments`, { body: `<p>${mention(owner)} can you check?</p>` }, dev.token);
    await signIn(page, api, owner);
    await page.goto('/dashboard');
    const bell = new NotificationsBell(page);
    await expect(page.getByRole('banner').getByRole('button', { name: 'Notifications' })).toBeVisible({ timeout: 120_000 });
    await bell.open();
    await expect(bell.item(/Dana Dev mentioned you in QAP-1/)).toBeVisible({ timeout: 30_000 });
    expect((await list(api, owner, '?filter=mentions')).map((n) => n.type)).toEqual(['comment.mentioned']);
  });

  test('NT-03 your own actions do not notify you', async ({ api, owner, project }) => {
    const t = await api.createTicket(owner, project, 'Checkout button broken');
    await api.call('put', `${base(owner, project)}/tickets/${t.ticket_id}`, { assignee_id: owner.user.id }, owner.token);
    await api.call('post', `${base(owner, project)}/tickets/${t.ticket_id}/comments`, { body: `<p>${mention(owner)} note to self</p>` }, owner.token);
    await new Promise((r) => setTimeout(r, 3_000));
    expect(await list(api, owner)).toHaveLength(0);
  });

  test('NT-04 opening a notification takes you to the ticket and marks it read', async ({ page, api, owner, project }) => {
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    const t = await api.createTicket(owner, project, 'Checkout button broken');
    await api.call('put', `${base(owner, project)}/tickets/${t.ticket_id}`, { assignee_id: owner.user.id }, dev.token);
    await signIn(page, api, owner);
    await page.goto('/dashboard');
    const bell = new NotificationsBell(page);
    await expect(page.getByRole('banner').getByRole('button', { name: 'Notifications' })).toBeVisible({ timeout: 120_000 });
    await bell.open();
    await bell.item(/assigned QAP-1 to you/).click();
    await expect(page).toHaveURL(/ticket=QAP-1|ticket\/QAP-1/, { timeout: 60_000 });
    await expect.poll(() => unread(api, owner)).toBe(0);
  });

  test('NT-05 Mark all read clears the unread count', async ({ page, api, owner, project }) => {
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    const t = await api.createTicket(owner, project, 'Checkout button broken');
    await api.call('put', `${base(owner, project)}/tickets/${t.ticket_id}`, { assignee_id: owner.user.id }, dev.token);
    await api.call('post', `${base(owner, project)}/tickets/${t.ticket_id}/comments`, { body: `<p>${mention(owner)} ping</p>` }, dev.token);
    await expect.poll(() => unread(api, owner)).toBe(2);
    await signIn(page, api, owner);
    await page.goto('/dashboard');
    const bell = new NotificationsBell(page);
    await expect(page.getByRole('banner').getByRole('button', { name: 'Notifications' })).toBeVisible({ timeout: 120_000 });
    await bell.open();
    await bell.list().getByRole('button', { name: 'Mark all read' }).click();
    await expect.poll(() => unread(api, owner)).toBe(0);
    await expect(bell.item(/Unread$/)).toHaveCount(0);
  });

  test('NT-06 the assigned filter returns only assignments', async ({ api, owner, project }) => {
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    const t = await api.createTicket(owner, project, 'Checkout button broken');
    await api.call('put', `${base(owner, project)}/tickets/${t.ticket_id}`, { assignee_id: owner.user.id }, dev.token);
    await api.call('post', `${base(owner, project)}/tickets/${t.ticket_id}/comments`, { body: `<p>${mention(owner)} ping</p>` }, dev.token);
    await expect.poll(async () => (await list(api, owner)).length).toBe(2);
    expect((await list(api, owner, '?filter=assigned')).map((n) => n.type)).toEqual(['ticket.assigned']);
  });

  test('NT-07 an archived notification leaves the list', async ({ api, owner, project }) => {
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    const t = await api.createTicket(owner, project, 'Checkout button broken');
    await api.call('put', `${base(owner, project)}/tickets/${t.ticket_id}`, { assignee_id: owner.user.id }, dev.token);
    const [n] = await list(api, owner);
    await api.call('post', `/workspaces/${owner.workspace.id}/notifications/archive`, { ids: [n.id] }, owner.token);
    expect(await list(api, owner)).toHaveLength(0);
  });

  test('NT-08 nobody can mark someone else\'s notification as read', async ({ api, owner, project }) => {
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    const t = await api.createTicket(owner, project, 'Checkout button broken');
    await api.call('put', `${base(owner, project)}/tickets/${t.ticket_id}`, { assignee_id: owner.user.id }, dev.token);
    const [n] = await list(api, owner);
    const res = await api.raw('post', `/workspaces/${owner.workspace.id}/notifications/${n.id}/read`, undefined, dev.token);
    expect(res.status()).toBe(403);
    expect(await unread(api, owner)).toBe(1);
  });

  test('NT-09 email notification settings can be paused and changed per category', async ({ api, owner }) => {
    const before = await api.call('get', '/me/notification-preferences', undefined, owner.token);
    const category = before.categories[0].key;
    await api.call('put', '/me/notification-preferences', { paused: true, categories: { [category]: false } }, owner.token);
    const after = await api.call('get', '/me/notification-preferences', undefined, owner.token);
    expect(after.paused).toBe(true);
    expect(after.categories.find((c: any) => c.key === category).enabled).toBe(false);
    expect((await api.raw('put', '/me/notification-preferences', { preset: 'not-a-preset' }, owner.token)).status()).toBe(422);
  });
});
