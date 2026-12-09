import { test, expect } from '../../utils/fixtures';
import { API_URL, Session, Project } from '../../utils/api';
import { PublicBoardPage, ClientRoomPortal } from '../../pages/SharingPages';
import { SprintyApi } from '../../utils/api';
import { signIn } from '../../utils/api';

const PUBLIC = API_URL.replace(/\/v1$/, '/public');
const sharing = (o: Session, p: Project) => `/workspaces/${o.workspace.id}/projects/${p.id}/sharing`;
const tokenOf = (url: string) => url.split('/share/')[1];

test.describe('Public board link', () => {
  const turnOn = async (api: SprintyApi, o: Session, p: Project, extra: object = {}) =>
    (await api.call('put', sharing(o, p), { enabled: true, ...extra }, o.token)).share;

  test.beforeEach(async ({ api, owner, project }) => {
    await api.createTicket(owner, project, 'Checkout button broken');
    await api.createTicket(owner, project, 'Secret internal task');
  });

  test('PB-01 anyone with the link sees the board and its tickets without signing in', async ({ browser, api, owner, project }) => {
    const share = await turnOn(api, owner, project);
    const visitor = await (await browser.newContext()).newPage();
    const board = new PublicBoardPage(visitor);
    await board.open(share.url);
    await board.expectBoard(project.name);
    await expect(board.ticket('Checkout button broken')).toBeVisible();
    await expect(board.ticket('Secret internal task')).toBeVisible();
  });

  test('PB-02 the public board is view only: no New ticket, and a Log in link', async ({ browser, api, owner, project }) => {
    const share = await turnOn(api, owner, project);
    const visitor = await (await browser.newContext()).newPage();
    const board = new PublicBoardPage(visitor);
    await board.open(share.url);
    await board.expectBoard(project.name);
    await expect(visitor.getByRole('button', { name: 'View only' })).toBeVisible();
    await expect(visitor.getByRole('button', { name: /New ticket/ })).toHaveCount(0);
    await expect(visitor.getByRole('link', { name: 'Log in' })).toBeVisible();
  });

  test('PB-03 a link that was turned off shows that it is not available', async ({ browser, request, api, owner, project }) => {
    const share = await turnOn(api, owner, project);
    await api.call('put', sharing(owner, project), { enabled: false }, owner.token);
    expect((await request.get(`${PUBLIC}/boards/${tokenOf(share.url)}`)).status()).toBe(404);
    const visitor = await (await browser.newContext()).newPage();
    const board = new PublicBoardPage(visitor);
    await board.open(share.url);
    await board.expectUnavailable(/This link isn.t available/);
    await expect(board.ticket('Checkout button broken')).toHaveCount(0);
  });

  test('PB-04 a new link replaces the old one: the old link stops working', async ({ request, api, owner, project }) => {
    const old = await turnOn(api, owner, project);
    const fresh = (await api.call('post', `${sharing(owner, project)}/regenerate`, {}, owner.token)).share;
    expect(fresh.url).not.toBe(old.url);
    expect((await request.get(`${PUBLIC}/boards/${tokenOf(old.url)}`)).status()).toBe(404);
    expect((await request.get(`${PUBLIC}/boards/${tokenOf(fresh.url)}`)).ok()).toBeTruthy();
  });

  test('PB-05 a password-protected board needs the right password', async ({ browser, api, owner, project }) => {
    const share = await turnOn(api, owner, project, { password: 'open-sesame' });
    const visitor = await (await browser.newContext()).newPage();
    const board = new PublicBoardPage(visitor);
    await board.open(share.url);
    await board.expectLocked();
    await expect(board.ticket('Checkout button broken')).toHaveCount(0);
    await board.unlock('wrong-guess');
    await expect(visitor.getByText('Incorrect password')).toBeVisible({ timeout: 30_000 });
    await board.unlock('open-sesame');
    await board.expectBoard(project.name);
    await expect(board.ticket('Checkout button broken')).toBeVisible();
  });

  test('PB-06 a locked board gives out no board data through the API', async ({ request, api, owner, project }) => {
    const share = await turnOn(api, owner, project, { password: 'open-sesame' });
    const res = await request.get(`${PUBLIC}/boards/${tokenOf(share.url)}`);
    expect(res.status()).toBe(401);
    const body = await res.text();
    expect(body).not.toContain('Checkout button broken');
    expect((await request.post(`${PUBLIC}/boards/${tokenOf(share.url)}/unlock`, { data: { password: 'nope' } })).status()).toBe(403);
  });

  test('PB-07 a password under 4 characters and an expiry date in the past are refused', async ({ api, owner, project }) => {
    expect((await api.raw('put', sharing(owner, project), { enabled: true, password: 'abc' }, owner.token)).status()).toBe(422);
    expect((await api.raw('put', sharing(owner, project), { enabled: true, expires_at: '2020-01-01T00:00:00Z' }, owner.token)).status()).toBe(422);
  });

  test('PB-08 an expired link stops working', async ({ request, api, owner, project }) => {
    const share = await turnOn(api, owner, project, { expires_at: new Date(Date.now() + 5_000).toISOString() });
    expect((await request.get(`${PUBLIC}/boards/${tokenOf(share.url)}`)).ok()).toBeTruthy();
    await new Promise((r) => setTimeout(r, 7_000));
    const res = await request.get(`${PUBLIC}/boards/${tokenOf(share.url)}`);
    expect(res.status()).toBe(410);
    expect((await res.json()).message).toBe('This link has expired');
  });

  test('PB-09 tickets left out of the share are not on the public board, even by their key', async ({ browser, request, api, owner, project }) => {
    const secret = await api.getTicket(owner, project, 'QAP-2');
    const share = await turnOn(api, owner, project, { settings: { excluded_ticket_ids: [secret.id] } });
    const token = tokenOf(share.url);
    const board = await (await request.get(`${PUBLIC}/boards/${token}`)).text();
    expect(board).toContain('Checkout button broken');
    expect(board).not.toContain('Secret internal task');
    expect((await request.get(`${PUBLIC}/boards/${token}/tickets/QAP-2`)).status()).toBe(404);

    const visitor = await (await browser.newContext()).newPage();
    const page = new PublicBoardPage(visitor);
    await page.open(share.url);
    await page.expectBoard(project.name);
    await expect(page.ticket('Secret internal task')).toHaveCount(0);
  });

  test('PB-10 only owners and admins manage the public link (not project managers or developers)', async ({ api, owner, project }) => {
    for (const role of ['project_manager', 'developer']) {
      const who = await api.addMember(owner, `${role} person`, role, [project.id]);
      expect((await api.raw('put', sharing(owner, project), { enabled: true }, who.token)).status(), role).toBe(403);
    }
    const admin = await api.addMember(owner, 'Ada Admin', 'admin', [project.id]);
    expect((await api.raw('put', sharing(owner, project), { enabled: true }, admin.token)).ok()).toBeTruthy();
  });
});

test.describe('Client rooms', () => {
  const rooms = (o: Session) => `/workspaces/${o.workspace.id}/client-rooms`;
  const enableRooms = (api: SprintyApi, o: Session) => api.call('put', `/workspaces/${o.workspace.id}/toolkit/client_rooms`, { enabled: true }, o.token);
  const makeRoom = async (api: SprintyApi, o: Session, p: Project) =>
    (await api.call('post', rooms(o), { title: 'Acme launch', client_name: 'Acme Corp', project_id: p.id }, o.token)).room;
  const inviteClient = async (api: SprintyApi, o: Session, room: any, name = 'Carl Client') =>
    api.call('post', `${rooms(o)}/${room.id}/contacts`, { name, email: `carl+${Date.now()}@example.com` }, o.token);

  test('CR-01 client rooms are off until turned on in the Toolkit', async ({ api, owner, project }) => {
    expect((await api.raw('post', rooms(owner), { title: 'Acme launch', client_name: 'Acme Corp', project_id: project.id }, owner.token)).status()).toBe(404);
    await enableRooms(api, owner);
    expect((await api.raw('post', rooms(owner), { title: 'Acme launch', client_name: 'Acme Corp', project_id: project.id }, owner.token)).status()).toBe(201);
  });

  test('CR-02 a new room shows in the Client rooms list with its client and project', async ({ page, api, owner, project }) => {
    await enableRooms(api, owner);
    await makeRoom(api, owner, project);
    await signIn(page, api, owner);
    await page.goto(`/workspace/${owner.workspace.id}/client-rooms`, { timeout: 180_000 });
    const room = page.getByRole('main').getByRole('listitem').filter({ hasText: 'Acme launch' });
    await expect(room).toBeVisible({ timeout: 120_000 });
    await expect(room).toContainText('Acme Corp · QA Project');
  });

  test('CR-03 a room needs a title, a client name and a project from this workspace', async ({ api, owner, project }) => {
    await enableRooms(api, owner);
    expect((await api.raw('post', rooms(owner), { client_name: 'Acme Corp', project_id: project.id }, owner.token)).status()).toBe(422);
    expect((await api.raw('post', rooms(owner), { title: 'Acme launch', project_id: project.id }, owner.token)).status()).toBe(422);
    const stranger = await api.register('Sam Stranger');
    const theirs = await api.createProject(stranger, 'Theirs', 'THR');
    expect((await api.raw('post', rooms(owner), { title: 'Acme launch', client_name: 'Acme Corp', project_id: theirs.id }, owner.token)).status()).toBe(422);
    expect((await api.raw('post', rooms(owner), { title: 'T'.repeat(121), client_name: 'Acme Corp', project_id: project.id }, owner.token)).status()).toBe(422);
  });

  test('CR-04 an invited client opens their link and lands in the room', async ({ browser, api, owner, project }) => {
    await enableRooms(api, owner);
    const room = await makeRoom(api, owner, project);
    const invite = await inviteClient(api, owner, room);
    expect(invite.invite_link).toMatch(/\/room\/\w+\/open#.+/);
    const client = new ClientRoomPortal(await (await browser.newContext()).newPage());
    await client.openLink(invite.invite_link);
    await client.expectRoom('Acme launch', 'Carl');
  });

  test('CR-05 an invite link works once', async ({ browser, api, owner, project }) => {
    await enableRooms(api, owner);
    const room = await makeRoom(api, owner, project);
    const invite = await inviteClient(api, owner, room);
    const first = new ClientRoomPortal(await (await browser.newContext()).newPage());
    await first.openLink(invite.invite_link);
    await first.expectRoom('Acme launch');
    const second = new ClientRoomPortal(await (await browser.newContext()).newPage());
    await second.openLink(invite.invite_link);
    await second.expectLinkRefused();
  });

  test('CR-06 a made-up link does not get anyone in', async ({ browser, api, owner, project }) => {
    await enableRooms(api, owner);
    const room = await makeRoom(api, owner, project);
    const invite = await inviteClient(api, owner, room);
    const client = new ClientRoomPortal(await (await browser.newContext()).newPage());
    await client.openLink(invite.invite_link.replace(/#.*/, '#not-a-real-token-1234567890'));
    await client.expectLinkRefused();
  });

  test('CR-07 the same email cannot be invited to a room twice', async ({ api, owner, project }) => {
    await enableRooms(api, owner);
    const room = await makeRoom(api, owner, project);
    const email = `carl+${Date.now()}@example.com`;
    await api.call('post', `${rooms(owner)}/${room.id}/contacts`, { name: 'Carl Client', email }, owner.token);
    const again = await api.raw('post', `${rooms(owner)}/${room.id}/contacts`, { name: 'Carl Again', email: email.toUpperCase() }, owner.token);
    expect(again.status()).toBe(422);
    expect((await again.json()).message).toContain('already has access to this room');
  });

  test('CR-08 a removed contact\'s unused link no longer works', async ({ browser, api, owner, project }) => {
    await enableRooms(api, owner);
    const room = await makeRoom(api, owner, project);
    const invite = await inviteClient(api, owner, room);
    await api.call('delete', `${rooms(owner)}/${room.id}/contacts/${invite.contact.id}`, undefined, owner.token);
    const client = new ClientRoomPortal(await (await browser.newContext()).newPage());
    await client.openLink(invite.invite_link);
    await client.expectLinkRefused();
  });

  test('CR-11 a client who was removed is signed out of the room', async ({ browser, api, owner, project }) => {
    await enableRooms(api, owner);
    const room = await makeRoom(api, owner, project);
    const invite = await inviteClient(api, owner, room);
    const ctx = await browser.newContext();
    const client = new ClientRoomPortal(await ctx.newPage());
    await client.openLink(invite.invite_link);
    await client.expectRoom('Acme launch');
    const ulid = invite.invite_link.match(/\/room\/(\w+)\//)[1];
    const me = () => ctx.request.get(`http://localhost:3000/api/public/rooms/${ulid}/me`).then((r) => r.status());
    expect(await me()).toBe(200);
    await api.call('delete', `${rooms(owner)}/${room.id}/contacts/${invite.contact.id}`, undefined, owner.token);
    expect([401, 403, 404]).toContain(await me());
  });

  test('CR-09 developers cannot create rooms; workspace members with the client role cannot see them', async ({ api, owner, project }) => {
    await enableRooms(api, owner);
    await makeRoom(api, owner, project);
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    expect((await api.raw('post', rooms(owner), { title: 'Mine', client_name: 'X', project_id: project.id }, dev.token)).status()).toBe(403);
    const client = await api.addMember(owner, 'Cleo Client', 'client', [project.id]);
    expect([403, 404]).toContain((await api.raw('get', rooms(owner), undefined, client.token)).status());
  });

  test('CR-10 people outside the workspace cannot open its rooms', async ({ api, owner, project }) => {
    await enableRooms(api, owner);
    const room = await makeRoom(api, owner, project);
    const stranger = await api.register('Sam Stranger');
    expect([403, 404]).toContain((await api.raw('get', `${rooms(owner)}/${room.id}`, undefined, stranger.token)).status());
  });
});
