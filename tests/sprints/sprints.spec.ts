import { test as base, expect } from '../../utils/fixtures';
import { signIn, Project, Ticket } from '../../utils/api';
import { PlanPage } from '../../pages/PlanPage';
import { BoardPage } from '../../pages/BoardPage';

// A scrum project with three tickets in the backlog, the owner signed in on its Plan page.
type SprintFixtures = { scrum: Project; tickets: Ticket[]; plan: PlanPage; openPlan: () => Promise<void> };

const test = base.extend<SprintFixtures>({
  scrum: async ({ api, owner }, use) => {
    await use(await api.createProject(owner, 'Scrum Team', 'SCR', 'scrum'));
  },
  tickets: async ({ api, owner, scrum }, use) => {
    const list: Ticket[] = [];
    for (const t of ['Login page', 'Signup page', 'Reset flow']) list.push(await api.createTicket(owner, scrum, t));
    await use(list);
  },
  plan: async ({ page }, use) => {
    await use(new PlanPage(page));
  },
  openPlan: async ({ page, api, owner, scrum, tickets, plan }, use) => {
    await use(async () => {
      void tickets;
      await signIn(page, api, owner);
      await plan.goto(owner.workspace.slug, scrum.slug);
    });
  },
});

test.describe('Sprints and backlog', () => {
  // Quick API helpers for the setup some cases need
  const sprintsUrl = (o: any, p: Project) => `/workspaces/${o.workspace.id}/projects/${p.id}/sprints`;
  const listSprints = async (api: any, o: any, p: Project) => (await api.call('get', sprintsUrl(o, p), undefined, o.token)).sprints as any[];
  const newSprint = async (api: any, o: any, p: Project, data: object = {}) => (await api.call('post', sprintsUrl(o, p), data, o.token)).sprint;
  const addToSprint = (api: any, o: any, p: Project, sprintId: number, ids: number[]) =>
    api.call('post', `${sprintsUrl(o, p)}/${sprintId}/tickets`, { ticket_ids: ids }, o.token);
  const startSprintApi = (api: any, o: any, p: Project, sprintId: number) =>
    api.call('post', `${sprintsUrl(o, p)}/${sprintId}/start`, { duration_weeks: 2 }, o.token);

  test('SP-20 tickets in a new scrum project start in the backlog', async ({ plan, openPlan }) => {
    await openPlan();
    await plan.expectBacklogCount(3);
    await expect(plan.ticketRow('SCR-1')).toBeVisible();
  });

  test('SP-01 New sprint adds "Sprint 1", planned, with no tickets', async ({ api, owner, scrum, plan, openPlan }) => {
    await openPlan();
    await plan.newSprint('Sprint 1');
    await plan.expectSprint('Sprint 1', 'Planned', 0);
    expect((await listSprints(api, owner, scrum)).map((s) => s.name)).toEqual(['Sprint 1']);
  });

  test('SP-02 a second new sprint is named "Sprint 2"', async ({ plan, openPlan }) => {
    await openPlan();
    await plan.newSprint('Sprint 1');
    await plan.newSprint('Sprint 2');
    await plan.expectSprint('Sprint 2', 'Planned', 0);
  });

  test('SP-03 move a ticket from the backlog into a sprint; both counts update', async ({ api, owner, scrum, plan, openPlan }) => {
    await newSprint(api, owner, scrum);
    await openPlan();
    await plan.moveTicket('SCR-1', 'Sprint 1');
    await plan.expectSprint('Sprint 1', 'Planned', 1);
    await plan.expectBacklogCount(2);
    await expect.poll(async () => (await api.getTicket(owner, scrum, 'SCR-1')).sprint_id).not.toBeNull();
  });

  test('SP-04 move a ticket from a sprint back to the backlog', async ({ api, owner, scrum, tickets, plan, openPlan }) => {
    const s = await newSprint(api, owner, scrum);
    await addToSprint(api, owner, scrum, s.id, [tickets[0].id]);
    await openPlan();
    await plan.expandSprint('Sprint 1');
    await plan.moveTicket('SCR-1', 'Backlog');
    await plan.expectBacklogCount(3);
    await expect.poll(async () => (await api.getTicket(owner, scrum, 'SCR-1')).sprint_id).toBeNull();
  });

  test('SP-05 start a sprint: it becomes active and its tickets show on the board', async ({ page, api, owner, scrum, tickets, plan, openPlan }) => {
    const s = await newSprint(api, owner, scrum);
    await addToSprint(api, owner, scrum, s.id, [tickets[0].id, tickets[1].id]);
    await openPlan();
    await plan.sprintMenu('Sprint 1', 'Start sprint');
    const d = plan.startDialog();
    await expect(d.getByRole('radio', { name: '2 weeks' })).toHaveAttribute('aria-checked', 'true');
    await d.getByRole('button', { name: 'Start sprint' }).click();
    await expect(d).toBeHidden({ timeout: 30_000 });
    await expect.poll(async () => (await listSprints(api, owner, scrum))[0].status).toBe('active');

    const board = new BoardPage(page);
    await board.goto(`/${owner.workspace.slug}/project/${scrum.slug}/board`, scrum.name);
    await expect(board.card('Login page')).toBeVisible();
    await expect(board.card('Signup page')).toBeVisible();
    await board.expectNoTicket('Reset flow'); // still in the backlog
  });

  test('SP-06 Cancel in the Start dialog leaves the sprint planned', async ({ api, owner, scrum, plan, openPlan }) => {
    await newSprint(api, owner, scrum);
    await openPlan();
    await plan.sprintMenu('Sprint 1', 'Start sprint');
    await plan.startDialog().getByRole('button', { name: 'Cancel' }).click();
    await expect(plan.startDialog()).toBeHidden();
    expect((await listSprints(api, owner, scrum))[0].status).toBe('planned');
  });

  test('SP-07 Start is refused when the name is already used by another sprint', async ({ api, owner, scrum, plan, openPlan }) => {
    await newSprint(api, owner, scrum);
    await newSprint(api, owner, scrum);
    await openPlan();
    await plan.sprintMenu('Sprint 1', 'Start sprint');
    const d = plan.startDialog();
    await d.getByLabel('Name').fill('Sprint 2');
    await expect(d.getByRole('alert').filter({ hasText: 'A sprint with this name already exists' })).toBeVisible();
    await expect(d.getByRole('button', { name: 'Start sprint' })).toBeDisabled();
  });

  test('SP-08 Start is disabled when the custom end date is not after the start date', async ({ api, owner, scrum, plan, openPlan }) => {
    await newSprint(api, owner, scrum);
    await openPlan();
    await plan.sprintMenu('Sprint 1', 'Start sprint');
    const d = plan.startDialog();
    await d.getByRole('radio', { name: 'Custom' }).click();
    const start = await d.getByLabel('Start').inputValue();
    await d.getByLabel('End').fill(start);
    await expect(d.getByRole('button', { name: 'Start sprint' })).toBeDisabled();
    await expect(d.getByText('Pick a start date and an end date after it.')).toBeVisible();
  });

  test('SP-09 only one sprint can be active at a time', async ({ page, api, owner, scrum, plan, openPlan }) => {
    const first = await newSprint(api, owner, scrum);
    const second = await newSprint(api, owner, scrum);
    await startSprintApi(api, owner, scrum, first.id);
    const res = await api.raw('post', `${sprintsUrl(owner, scrum)}/${second.id}/start`, { duration_weeks: 2 }, owner.token);
    expect(res.status()).toBe(422);
    expect((await res.json()).message).toBe('A sprint is already active. Complete it first.');
    await openPlan();
    await plan.expectSprint('Sprint 2', 'Planned');
    // In the UI, "Start sprint" on Sprint 2 is not offered while Sprint 1 runs
    await plan.grid.getByRole('button', { name: 'Sprint 2 actions' }).click();
    const menu = page.getByRole('menu', { name: 'Sprint 2 actions' });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: 'Start sprint', disabled: false })).toHaveCount(0);
  });

  test('SP-10 complete a sprint whose tickets are all done', async ({ api, owner, scrum, tickets, plan, openPlan }) => {
    const s = await newSprint(api, owner, scrum);
    await addToSprint(api, owner, scrum, s.id, [tickets[0].id]);
    await startSprintApi(api, owner, scrum, s.id);
    await api.call('put', `/workspaces/${owner.workspace.id}/projects/${scrum.id}/tickets/SCR-1`, { status: 'done' }, owner.token);
    await openPlan();
    const d = await plan.openComplete('Sprint 1');
    await expect(d.getByText('Everything in this sprint is finished.')).toBeVisible();
    await d.getByRole('button', { name: 'Complete sprint' }).click();
    await expect(d).toBeHidden({ timeout: 30_000 });
    await expect.poll(async () => (await listSprints(api, owner, scrum)).find((x) => x.id === s.id)?.status).toBe('completed');
  });

  test('SP-11 complete with unfinished tickets, moving them to the backlog', async ({ api, owner, scrum, tickets, plan, openPlan }) => {
    const s = await newSprint(api, owner, scrum);
    await addToSprint(api, owner, scrum, s.id, [tickets[0].id, tickets[1].id]);
    await startSprintApi(api, owner, scrum, s.id);
    await openPlan();
    const d = await plan.openComplete('Sprint 1');
    await d.getByText('Move to the backlog').click();
    await d.getByRole('button', { name: /^Complete/ }).click();
    await expect(d).toBeHidden({ timeout: 30_000 });
    await plan.expectBacklogCount(3);
    await expect.poll(async () => (await api.getTicket(owner, scrum, 'SCR-2')).sprint_id).toBeNull();
  });

  test('SP-12 complete with unfinished tickets, moving them to a new sprint', async ({ api, owner, scrum, tickets, plan, openPlan }) => {
    const s = await newSprint(api, owner, scrum);
    await addToSprint(api, owner, scrum, s.id, [tickets[0].id, tickets[1].id]);
    await startSprintApi(api, owner, scrum, s.id);
    await openPlan();
    const d = await plan.openComplete('Sprint 1');
    await d.getByText('Move to a new sprint').click();
    await d.getByLabel('New sprint name').fill('Carry over');
    await d.getByRole('button', { name: /^Complete/ }).click();
    await expect(d).toBeHidden({ timeout: 30_000 });
    await plan.expectSprint('Carry over', 'Planned', 2);
    await plan.expectBacklogCount(1);
  });

  test('SP-13 unticking a ticket when completing sends just that one to the backlog', async ({ api, owner, scrum, tickets, plan, openPlan }) => {
    const s = await newSprint(api, owner, scrum);
    await addToSprint(api, owner, scrum, s.id, [tickets[0].id, tickets[1].id]);
    await startSprintApi(api, owner, scrum, s.id);
    await openPlan();
    const d = await plan.openComplete('Sprint 1');
    await d.getByText('Move to a new sprint').click();
    await d.getByRole('checkbox', { name: 'Carry over SCR-2' }).uncheck();
    await d.getByRole('button', { name: /^Complete/ }).click();
    await expect(d).toBeHidden({ timeout: 30_000 });
    await expect.poll(async () => (await api.getTicket(owner, scrum, 'SCR-2')).sprint_id).toBeNull();
    await expect.poll(async () => (await api.getTicket(owner, scrum, 'SCR-1')).sprint_id).not.toBe(s.id);
    expect((await api.getTicket(owner, scrum, 'SCR-1')).sprint_id).not.toBeNull();
  });

  test('SP-14 rename a sprint', async ({ api, owner, scrum, plan, openPlan }) => {
    await newSprint(api, owner, scrum);
    await openPlan();
    await plan.sprintMenu('Sprint 1', 'Rename');
    const d = plan.dialog('Rename sprint');
    await d.getByLabel('Sprint name').fill('Launch week');
    await d.getByRole('button', { name: 'Rename' }).click();
    await plan.expectSprint('Launch week', 'Planned');
    await expect.poll(async () => (await listSprints(api, owner, scrum))[0].name).toBe('Launch week');
  });

  test('SP-15 delete a planned sprint; its tickets go back to the backlog', async ({ page, api, owner, scrum, tickets, plan, openPlan }) => {
    const s = await newSprint(api, owner, scrum);
    await addToSprint(api, owner, scrum, s.id, [tickets[0].id]);
    await openPlan();
    await plan.expectBacklogCount(2);
    await plan.sprintMenu('Sprint 1', 'Delete');
    const confirm = page.getByRole('dialog', { name: 'Delete Sprint 1?' }).or(page.getByRole('alertdialog', { name: 'Delete Sprint 1?' }));
    await expect(confirm).toContainText('Its 1 ticket moves to the backlog.');
    await confirm.getByRole('button', { name: 'Delete sprint' }).click();
    await expect(plan.sprintRow('Sprint 1')).toHaveCount(0, { timeout: 30_000 });
    await plan.expectBacklogCount(3);
    expect(await listSprints(api, owner, scrum)).toHaveLength(0);
  });

  test('SP-16 the API refuses completing a sprint that is not active', async ({ api, owner, scrum }) => {
    const s = await newSprint(api, owner, scrum);
    const res = await api.raw('post', `${sprintsUrl(owner, scrum)}/${s.id}/complete`, { destination: 'backlog' }, owner.token);
    expect(res.status()).toBe(422);
    expect((await res.json()).message).toBe('Only an active sprint can be completed.');
  });

  test('SP-17 the API refuses an end date before the start date', async ({ api, owner, scrum }) => {
    const res = await api.raw('post', sprintsUrl(owner, scrum), { name: 'Backwards', start_date: '2027-01-10', end_date: '2027-01-01' }, owner.token);
    expect(res.status()).toBe(422);
    expect((await res.json()).errors.end_date).toBeTruthy();
  });

  test('SP-18 the API refuses a sprint name over 100 characters', async ({ api, owner, scrum }) => {
    const res = await api.raw('post', sprintsUrl(owner, scrum), { name: 'S'.repeat(101) }, owner.token);
    expect(res.status()).toBe(422);
    const ok = await api.raw('post', sprintsUrl(owner, scrum), { name: 'S'.repeat(100) }, owner.token);
    expect(ok.status()).toBe(201);
  });

  test('SP-19 a developer cannot create sprints (API 403; clicking New sprint creates nothing)', async ({ page, api, owner, scrum, plan }) => {
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [scrum.id]);
    expect((await api.raw('post', sprintsUrl(owner, scrum), {}, dev.token)).status()).toBe(403);
    await signIn(page, api, dev);
    await plan.goto(owner.workspace.slug, scrum.slug);
    // The Plan page still shows New sprint to a developer (only the server says no): clicking it must not create one
    await expect(plan.backlogRow()).toBeVisible();
    if (await plan.newSprintButton().count()) {
      await plan.newSprintButton().click();
      await page.waitForTimeout(3_000);
      await expect(plan.sprintRow('Sprint 1')).toHaveCount(0);
    }
    expect(await listSprints(api, owner, scrum)).toHaveLength(0);
  });
});
