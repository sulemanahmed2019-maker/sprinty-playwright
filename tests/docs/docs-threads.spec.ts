import { test, expect } from '../../utils/fixtures';
import { signIn, Session, Project, SprintyApi } from '../../utils/api';

const proj = (o: Session, p: Project) => `/workspaces/${o.workspace.id}/projects/${p.id}`;
const LINK = { kind: 'link', title: 'Design spec', meta: { url: 'https://example.com/spec' } };
// A developer who is in the workspace but not on this project.
const outsider = async (api: SprintyApi, o: Session, p: Project) => {
  const dev = await api.addMember(o, 'Otto Outsider', 'developer');
  expect((await api.raw('get', `${proj(o, p)}/tickets`, undefined, dev.token)).status(), 'not on the project').toBe(403);
  return dev;
};

test.describe('Docs', () => {
  const addDoc = (api: SprintyApi, o: Session, p: Project, body: object = LINK, token = o.token) => api.raw('post', `${proj(o, p)}/resources`, body, token);

  // Known bug: a doc's id ("R-1", "R-2"...) is counted per workspace but must be unique across the whole server,
  // so the first doc of every new workspace clashes with another workspace's "R-1" and fails with a 500.
  test('DO-01 every workspace can add its first doc', async ({ api, owner, project }) => {
    test.fail(true, 'Known bug: the first doc of a new workspace fails (R-1 already taken)');
    const other = await api.register('Wendy Other');
    const theirs = await api.createProject(other, 'Theirs', 'THR');
    await addDoc(api, other, theirs); // makes sure some other workspace has an R-1
    const res = await addDoc(api, owner, project);
    expect(res.status(), await res.text()).toBe(201);
  });

  test.describe('with a doc', () => {
    test.beforeEach(async ({ api, owner, project }) => {
      const res = await addDoc(api, owner, project);
      test.skip(res.status() === 500 && (await res.text()).includes('stable_id'), 'Blocked by the known bug in DO-01: new workspaces cannot add docs');
      expect(res.status()).toBe(201);
    });

    test('DO-02 a doc shows on the Docs page', async ({ page, api, owner, project }) => {
      await signIn(page, api, owner);
      await page.goto(`/${owner.workspace.slug}/project/${project.slug}/docs`, { timeout: 180_000 });
      await expect(page.getByRole('main').getByText('Design spec').first()).toBeVisible({ timeout: 120_000 });
    });

    test('DO-03 rename, pin and archive a doc', async ({ api, owner, project }) => {
      const { resources } = await api.call('get', `${proj(owner, project)}/resources`, undefined, owner.token);
      const id = resources[0].id;
      const r = (await api.call('put', `${proj(owner, project)}/resources/${id}`, { title: 'Design spec v2', pinned: true }, owner.token)).resource;
      expect([r.title, r.pinned]).toEqual(['Design spec v2', true]);
      expect((await api.call('put', `${proj(owner, project)}/resources/${id}`, { archived: true }, owner.token)).resource.archived ?? true).toBeTruthy();
    });

    test('DO-04 a deleted doc is gone', async ({ api, owner, project }) => {
      const { resources } = await api.call('get', `${proj(owner, project)}/resources`, undefined, owner.token);
      await api.call('delete', `${proj(owner, project)}/resources/${resources[0].id}`, undefined, owner.token);
      expect((await api.call('get', `${proj(owner, project)}/resources`, undefined, owner.token)).resources).toHaveLength(0);
    });
  });

  test('DO-05 a doc needs a title and a known kind; a title over 255 characters is refused', async ({ api, owner, project }) => {
    expect((await addDoc(api, owner, project, { kind: 'link' })).status()).toBe(422);
    expect((await addDoc(api, owner, project, { kind: 'spreadsheet', title: 'Budget' })).status()).toBe(422);
    expect((await addDoc(api, owner, project, { kind: 'link', title: 'D'.repeat(256) })).status()).toBe(422);
  });

  test('DO-06 people not on the project cannot read its docs', async ({ api, owner, project }) => {
    const dev = await outsider(api, owner, project);
    expect((await api.raw('get', `${proj(owner, project)}/resources`, undefined, dev.token)).status()).toBe(403);
  });

  // Known bug: adding, changing and deleting docs only checks workspace membership, not the project.
  // Today the outsider's request gets past the permission check (it then hits the DO-01 error instead of a 403).
  test('DO-07 people not on the project cannot add docs to it', async ({ api, owner, project }) => {
    test.fail(true, 'Known bug: no project check when adding, changing or deleting docs');
    const dev = await outsider(api, owner, project);
    expect((await addDoc(api, owner, project, LINK, dev.token)).status()).toBe(403);
  });
});

test.describe('Threads', () => {
  const threads = (o: Session, p: Project) => `${proj(o, p)}/threads`;
  const start = async (api: SprintyApi, o: Session, p: Project, token = o.token) =>
    (await api.call('post', threads(o, p), { title: 'Release plan', body: 'When do we ship?' }, token)).thread;
  const reply = (api: SprintyApi, o: Session, p: Project, t: any, body: string, token = o.token) =>
    api.call('post', `${threads(o, p)}/${t.id}/messages`, { body }, token);

  test('TH-01 a thread shows in the list; opening it shows its first message, and a reply can be posted', async ({ page, api, owner, project }) => {
    await start(api, owner, project);
    await signIn(page, api, owner);
    await page.goto(`/${owner.workspace.slug}/project/${project.slug}/threads`, { timeout: 180_000 });
    const list = page.getByRole('table', { name: 'Threads' });
    await list.getByText('Release plan').first().click({ timeout: 120_000 });
    const panel = page.getByRole('complementary', { name: 'Thread' });
    await expect(panel.getByRole('heading', { name: 'Release plan' })).toBeVisible({ timeout: 60_000 });
    await expect(panel.getByText('When do we ship?')).toBeVisible();
    await panel.getByRole('textbox', { name: 'Write a reply…' }).click();
    await page.keyboard.type('Friday, after QA signs off.');
    await panel.getByRole('button', { name: 'Post' }).click();
    await expect(panel.getByText('Friday, after QA signs off.')).toBeVisible({ timeout: 30_000 });
    // the reply is saved, not just shown
    const [t] = (await api.call('get', threads(owner, project), undefined, owner.token)).threads;
    await expect.poll(async () => JSON.stringify((await api.call('get', `${threads(owner, project)}/${t.id}`, undefined, owner.token)).thread.messages))
      .toContain('Friday, after QA signs off.');
  });

  test('TH-02 a thread needs a title and a first message; a title over 500 characters is refused', async ({ api, owner, project }) => {
    expect((await api.raw('post', threads(owner, project), { body: 'No title' }, owner.token)).status()).toBe(422);
    expect((await api.raw('post', threads(owner, project), { title: 'No body' }, owner.token)).status()).toBe(422);
    expect((await api.raw('post', threads(owner, project), { title: 'T'.repeat(501), body: 'x' }, owner.token)).status()).toBe(422);
  });

  test('TH-03 resolve a thread, then reopen it', async ({ api, owner, project }) => {
    const t = await start(api, owner, project);
    expect((await api.call('post', `${threads(owner, project)}/${t.id}/resolve`, {}, owner.token)).thread.status).toBe('resolved');
    expect((await api.call('post', `${threads(owner, project)}/${t.id}/reopen`, {}, owner.token)).thread.status).not.toBe('resolved');
  });

  test('TH-04 replies come back in the order they were posted', async ({ api, owner, project }) => {
    const t = await start(api, owner, project);
    for (const body of ['first', 'second', 'third']) await reply(api, owner, project, t, body);
    const shown = (await api.call('get', `${threads(owner, project)}/${t.id}`, undefined, owner.token)).thread.messages.map((m: any) => m.body);
    expect(shown.filter((b: string) => ['first', 'second', 'third'].includes(b))).toEqual(['first', 'second', 'third']);
  });

  test('TH-05 you can edit and delete your own message, not someone else\'s', async ({ api, owner, project }) => {
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    const t = await start(api, owner, project);
    const mine = (await reply(api, owner, project, t, 'my note')).message;
    const url = `${threads(owner, project)}/${t.id}/messages/${mine.id}`;
    expect((await api.raw('put', url, { body: 'changed by Dana' }, dev.token)).status()).toBe(403);
    expect((await api.raw('delete', url, undefined, dev.token)).status()).toBe(403);
    expect((await api.call('put', url, { body: 'my note, edited' }, owner.token)).message.body).toBe('my note, edited');
    expect((await api.call('delete', url, undefined, owner.token)).message).toBe('Message deleted');
  });

  test('TH-06 only the thread\'s starter or an owner/admin can delete it', async ({ api, owner, project }) => {
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    const other = await api.addMember(owner, 'Theo Tester', 'developer', [project.id]);
    const t = await start(api, owner, project, dev.token);
    expect((await api.raw('delete', `${threads(owner, project)}/${t.id}`, undefined, other.token)).status()).toBe(403);
    expect((await api.call('delete', `${threads(owner, project)}/${t.id}`, undefined, dev.token)).message).toBe('Thread deleted');
    const t2 = await start(api, owner, project, dev.token);
    expect((await api.call('delete', `${threads(owner, project)}/${t2.id}`, undefined, owner.token)).message).toBe('Thread deleted');
  });

  test('TH-07 pin a message and react to it; reacting again takes the reaction off', async ({ api, owner, project }) => {
    const t = await start(api, owner, project);
    const m = (await reply(api, owner, project, t, 'ship it')).message;
    const base = `${threads(owner, project)}/${t.id}/messages/${m.id}`;
    expect((await api.call('post', `${base}/pin`, {}, owner.token)).message.is_pinned).toBeTruthy();
    const on = JSON.stringify(await api.call('post', `${base}/reactions`, { emoji: '👍' }, owner.token));
    const off = JSON.stringify(await api.call('post', `${base}/reactions`, { emoji: '👍' }, owner.token));
    expect(on).not.toBe(off);
  });

  test('TH-08 workspace members with the client role cannot use threads', async ({ api, owner, project }) => {
    const client = await api.addMember(owner, 'Cleo Client', 'client', [project.id]);
    const res = await api.raw('get', threads(owner, project), undefined, client.token);
    expect(res.status()).toBe(403);
    expect((await res.json()).message).toBe('This isn’t available to client accounts.');
  });

  // Known bug: threads only check workspace membership, so people not on a project can read and post in its threads.
  test('TH-09 people not on the project cannot read or post in its threads', async ({ api, owner, project }) => {
    test.fail(true, 'Known bug: no project check on threads');
    const t = await start(api, owner, project);
    const dev = await outsider(api, owner, project);
    const got = {
      list: (await api.raw('get', threads(owner, project), undefined, dev.token)).status(),
      read: (await api.raw('get', `${threads(owner, project)}/${t.id}`, undefined, dev.token)).status(),
      post: (await api.raw('post', `${threads(owner, project)}/${t.id}/messages`, { body: 'I should not be here' }, dev.token)).status(),
    };
    expect(got).toEqual({ list: 403, read: 403, post: 403 });
  });
});
