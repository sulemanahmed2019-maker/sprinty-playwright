import { test, expect } from '../../utils/fixtures';
import { API_URL, Session, Project, SprintyApi, signIn } from '../../utils/api';
import { BoardPage } from '../../pages/BoardPage';
import { Page } from '@playwright/test';
import { TicketDetails } from '../../pages/TicketDetails';

const base = (o: Session, p: Project) => `/workspaces/${o.workspace.id}/projects/${p.id}`;
const ymd = (d: Date) => d.toISOString().slice(0, 10);

test.describe('Planning fields in the ticket panel', () => {
  let details: TicketDetails;
  test.beforeEach(async ({ page }) => { details = new TicketDetails(page); });

  // Signs the owner in and opens the board with this ticket's panel open
  const openTicket = async (page: Page, api: SprintyApi, owner: Session, project: Project, board: BoardPage, key: string) => {
    await signIn(page, api, owner);
    await board.goto(`/${owner.workspace.slug}/project/${project.slug}/board?ticket=${key}`, project.name);
    await expect(details.panel).toBeVisible({ timeout: 60_000 });
  };

  test('PL-01 add a subtask from the panel', async ({ page, api, owner, project, board }) => {
    const t = await api.createTicket(owner, project, 'Pay by card');
    await openTicket(page, api, owner, project, board, t.ticket_id);
    await details.addSubtask('Validate CVV');
    await expect(details.subtasks()).toContainText('0 / 1');
    await expect.poll(async () => (await api.getTicket(owner, project, 'QAP-2')).parent_id).toBe(t.id);
  });

  test('PL-02 finishing a subtask moves the progress to 1 / 1', async ({ page, api, owner, project, board }) => {
    const t = await api.createTicket(owner, project, 'Pay by card');
    const sub = await api.createTicket(owner, project, 'Validate CVV', { type: 'subtask', parent_id: t.id });
    await api.call('put', `${base(owner, project)}/tickets/${sub.ticket_id}`, { status: 'done' }, owner.token);
    await openTicket(page, api, owner, project, board, t.ticket_id);
    await expect(details.subtasks()).toContainText('1 / 1');
  });

  test('PL-03 add a new label by typing its name', async ({ page, api, owner, project, board }) => {
    const t = await api.createTicket(owner, project, 'Pay by card');
    await openTicket(page, api, owner, project, board, t.ticket_id);
    await details.addLabel('frontend');
    await expect.poll(async () => (await api.getTicket(owner, project, t.ticket_id)).labels?.map((l: any) => l.name)).toEqual(['frontend']);
  });

  test('PL-04 set an estimate in points', async ({ page, api, owner, project, board }) => {
    const t = await api.createTicket(owner, project, 'Pay by card');
    await openTicket(page, api, owner, project, board, t.ticket_id);
    await details.setEstimate(5);
    await expect.poll(async () => (await api.getTicket(owner, project, t.ticket_id)).story_points).toBe(5);
  });

  test('PL-05 set the due date to tomorrow', async ({ page, api, owner, project, board }) => {
    const t = await api.createTicket(owner, project, 'Pay by card');
    await openTicket(page, api, owner, project, board, t.ticket_id);
    await details.setDueDate(/^Tomorrow/);
    const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
    await expect.poll(async () => String((await api.getTicket(owner, project, t.ticket_id)).due_date ?? '').slice(0, 10)).toBe(ymd(tomorrow));
  });

  test('PL-06 put a ticket in an epic; the epic page lists it', async ({ page, api, owner, project, board }) => {
    const epic = await api.createTicket(owner, project, 'Billing epic', { type: 'epic' });
    const t = await api.createTicket(owner, project, 'Pay by card');
    await openTicket(page, api, owner, project, board, t.ticket_id);
    await details.setEpic('Billing epic');
    await expect.poll(async () => (await api.getTicket(owner, project, t.ticket_id)).parent_id).toBe(epic.id);
    await page.goto(`/${owner.workspace.slug}/project/${project.slug}/epics/${epic.ticket_id}`);
    await expect(page.getByRole('main').getByRole('link', { name: /Pay by card/ })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole('main')).toContainText('0 of 1 ticket done');
  });

  test('PL-07 add a "Blocks" relation; the other ticket shows "Blocked by"', async ({ page, api, owner, project, board }) => {
    const a = await api.createTicket(owner, project, 'Pay by card');
    const b = await api.createTicket(owner, project, 'Card form');
    await openTicket(page, api, owner, project, board, a.ticket_id);
    await details.addRelation('Blocks', 'Card', b.ticket_id);
    await expect(details.relations()).toContainText('Blocks');
    await page.goto(`/${owner.workspace.slug}/project/${project.slug}/board?ticket=${b.ticket_id}`);
    await expect(details.relations()).toContainText('Blocked by', { timeout: 60_000 });
    await expect(details.relations()).toContainText(a.ticket_id);
  });

  test('PL-08 remove a relation', async ({ page, api, owner, project, board }) => {
    const a = await api.createTicket(owner, project, 'Pay by card');
    const b = await api.createTicket(owner, project, 'Card form');
    await api.call('post', `${base(owner, project)}/tickets/${a.ticket_id}/relations`, { type: 'relates_to', ticket_id: b.ticket_id }, owner.token);
    await openTicket(page, api, owner, project, board, a.ticket_id);
    await details.relations().getByRole('button', { name: `Remove relation with ${b.ticket_id}` }).click();
    await expect(details.relations().getByRole('listitem').filter({ hasText: b.ticket_id })).toHaveCount(0, { timeout: 15_000 });
  });

  test('PL-09 the Epics page shows each epic with its progress', async ({ page, api, owner, project }) => {
    const epic = await api.createTicket(owner, project, 'Checkout epic', { type: 'epic' });
    await api.createTicket(owner, project, 'Pay by card', { parent_id: epic.id, story_points: 5 });
    await signIn(page, api, owner);
    await page.goto(`/${owner.workspace.slug}/project/${project.slug}/epics`);
    const row = page.getByRole('grid', { name: 'Epics' }).getByRole('row', { name: /Checkout epic/ });
    await expect(row).toBeVisible({ timeout: 90_000 });
    await expect(row).toContainText('0 of 1');
    await expect(row).toContainText('0 of 5');
  });

  test('PL-10 attach a file from the panel', async ({ page, api, owner, project, board }) => {
    const t = await api.createTicket(owner, project, 'Pay by card');
    await openTicket(page, api, owner, project, board, t.ticket_id);
    await details.attach({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Card brands we accept') });
    await expect(details.attachments().getByRole('link', { name: 'Open notes.txt' })).toBeVisible({ timeout: 30_000 });
    await expect(details.attachments()).toContainText('1 of 50');
  });
});

test.describe('Planning rules (API)', () => {
  const upload = (page: any, o: Session, p: Project, key: string, name: string) =>
    page.request.post(`${API_URL}${base(o, p)}/tickets/${key}/attachments`, {
      headers: { Authorization: `Bearer ${o.token}`, Accept: 'application/json' },
      multipart: { file: { name, mimeType: 'application/octet-stream', buffer: Buffer.from('x') } },
    });

  test('PL-11 an unsupported file type is refused', async ({ page, api, owner, project }) => {
    const t = await api.createTicket(owner, project, 'Pay by card');
    const res = await upload(page, owner, project, t.ticket_id, 'setup.exe');
    expect(res.status()).toBe(422);
    expect(JSON.stringify(await res.json())).toContain('Unsupported file format (.exe)');
  });

  test('PL-12 an attachment can be deleted', async ({ page, api, owner, project }) => {
    const t = await api.createTicket(owner, project, 'Pay by card');
    const { attachment } = await (await upload(page, owner, project, t.ticket_id, 'notes.txt')).json();
    await api.call('delete', `${base(owner, project)}/tickets/${t.ticket_id}/attachments/${attachment.id}`, undefined, owner.token);
    const ticket = await api.getTicket(owner, project, t.ticket_id);
    expect(ticket.attachments ?? []).toHaveLength(0);
  });

  test('PL-13 a ticket cannot relate to itself', async ({ api, owner, project }) => {
    const t = await api.createTicket(owner, project, 'Pay by card');
    const res = await api.raw('post', `${base(owner, project)}/tickets/${t.ticket_id}/relations`, { type: 'blocks', ticket_id: t.ticket_id }, owner.token);
    expect(res.status()).toBe(422);
    expect((await res.json()).message).toBe('A ticket cannot relate to itself.');
  });

  test('PL-14 a relation to a ticket that does not exist is refused', async ({ api, owner, project }) => {
    const t = await api.createTicket(owner, project, 'Pay by card');
    const res = await api.raw('post', `${base(owner, project)}/tickets/${t.ticket_id}/relations`, { type: 'blocks', ticket_id: 'QAP-999' }, owner.token);
    expect(res.status()).toBe(422);
    expect((await res.json()).message).toBe('Ticket not found.');
  });

  test('PL-15 story points must be between 1 and 999', async ({ api, owner, project }) => {
    const t = await api.createTicket(owner, project, 'Pay by card');
    const put = (v: number) => api.raw('put', `${base(owner, project)}/tickets/${t.ticket_id}`, { story_points: v }, owner.token);
    expect((await put(0)).status()).toBe(422);
    expect((await put(1000)).status()).toBe(422);
    expect((await put(999)).ok()).toBeTruthy();
    expect((await put(1)).ok()).toBeTruthy();
  });

  test('PL-16 a label needs a name of 50 characters at most and a #RRGGBB colour', async ({ api, owner, project }) => {
    const url = `${base(owner, project)}/labels`;
    expect((await api.raw('post', url, { name: 'x'.repeat(51), color: '#112233' }, owner.token)).status()).toBe(422);
    expect((await api.raw('post', url, { name: 'ok', color: 'red' }, owner.token)).status()).toBe(422);
    expect((await api.raw('post', url, { name: 'x'.repeat(50), color: '#112233' }, owner.token)).status()).toBe(201);
  });

  test('PL-17 deleting a label takes it off its tickets', async ({ api, owner, project }) => {
    const t = await api.createTicket(owner, project, 'Pay by card');
    const { label } = await api.call('post', `${base(owner, project)}/labels`, { name: 'frontend', color: '#3366ff' }, owner.token);
    await api.call('put', `${base(owner, project)}/tickets/${t.ticket_id}`, { label_ids: [label.id] }, owner.token);
    await api.call('delete', `${base(owner, project)}/labels/${label.id}`, undefined, owner.token);
    expect((await api.getTicket(owner, project, t.ticket_id)).labels ?? []).toHaveLength(0);
  });

  test('PL-18 an impossible due date is refused', async ({ api, owner, project }) => {
    const t = await api.createTicket(owner, project, 'Pay by card');
    expect((await api.raw('put', `${base(owner, project)}/tickets/${t.ticket_id}`, { due_date: '2027-02-30' }, owner.token)).status()).toBe(422);
    expect((await api.raw('put', `${base(owner, project)}/tickets/${t.ticket_id}`, { due_date: 'soon' }, owner.token)).status()).toBe(422);
  });

  test('PL-19 a deleted ticket is in the Trash and can be restored', async ({ api, owner, project }) => {
    const t = await api.createTicket(owner, project, 'Pay by card');
    await api.call('delete', `${base(owner, project)}/tickets/${t.ticket_id}`, undefined, owner.token);
    const trash = await api.call('get', `${base(owner, project)}/trash`, undefined, owner.token);
    expect(JSON.stringify(trash)).toContain('Pay by card');
    await api.call('post', `${base(owner, project)}/trash/tickets/${t.ticket_id}/restore`, undefined, owner.token);
    expect((await api.getTicket(owner, project, t.ticket_id)).title).toBe('Pay by card');
  });

  test('PL-20 bulk edit sets the priority of several tickets at once', async ({ api, owner, project }) => {
    const ids = [];
    for (const title of ['One', 'Two', 'Three']) ids.push((await api.createTicket(owner, project, title)).id);
    await api.call('patch', `${base(owner, project)}/tickets/bulk`, { ids, patch: { priority: 'high' } }, owner.token);
    for (const key of ['QAP-1', 'QAP-2', 'QAP-3']) expect((await api.getTicket(owner, project, key)).priority).toBe('high');
  });

  test('PL-21 subscribing and unsubscribing from a ticket', async ({ api, owner, project }) => {
    const t = await api.createTicket(owner, project, 'Pay by card');
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    const watchers = async () => JSON.stringify(await api.call('get', `${base(owner, project)}/tickets/${t.ticket_id}/watchers`, undefined, owner.token));
    await api.call('post', `${base(owner, project)}/tickets/${t.ticket_id}/watch`, undefined, dev.token);
    expect(await watchers()).toContain('Dana Dev');
    await api.call('delete', `${base(owner, project)}/tickets/${t.ticket_id}/watch`, undefined, dev.token);
    expect(await watchers()).not.toContain('Dana Dev');
  });
});
