import { test, expect } from '../../utils/fixtures';
import { signIn, Session, Project, SprintyApi } from '../../utils/api';

const DURATION_HELP = 'Enter a duration such as 1h 30m, 90m or 1.5h (up to 24 hours).';
const ws = (o: Session) => `/workspaces/${o.workspace.id}`;
const ticketUrl = (o: Session, p: Project, key: string) => `${ws(o)}/projects/${p.id}/tickets/${key}`;
const logTime = (api: SprintyApi, o: Session, p: Project, key: string, body: object, token = o.token) =>
  api.raw('post', `${ticketUrl(o, p, key)}/time-logs`, body, token);
const today = () => new Date().toISOString().slice(0, 10);

test.describe('Time tracking', () => {
  test.beforeEach(async ({ api, owner, project }) => {
    await api.createTicket(owner, project, 'Checkout button broken');
    await api.createTicket(owner, project, 'Signup page');
  });

  test('TT-01 log time from the ticket panel; the ticket shows it', async ({ page, api, owner, project }) => {
    await signIn(page, api, owner);
    await page.goto(`/${owner.workspace.slug}/project/${project.slug}/board?ticket=QAP-1`, { timeout: 180_000 });
    const panel = page.getByRole('complementary', { name: 'Ticket QAP-1' });
    await panel.getByRole('button', { name: 'Log time' }).click({ timeout: 120_000 });
    const dialog = page.getByRole('dialog').filter({ has: page.getByRole('textbox', { name: 'Log time' }) });
    await dialog.getByRole('textbox', { name: 'Log time' }).fill('1h 30m');
    await dialog.getByRole('textbox', { name: 'Note (optional)' }).fill('Fixed the click handler');
    await dialog.getByRole('button', { name: 'Log' }).click();
    await expect(panel.getByRole('button', { name: 'Time entries and quick log' })).toHaveText(/1h 30m/, { timeout: 30_000 });
    await expect(panel.getByRole('region', { name: 'Activity' }).getByText('Olivia Owner logged 1h 30m')).toBeVisible();
    const { logs: time_logs } = await api.call('get', `${ticketUrl(owner, project, 'QAP-1')}/time-logs`, undefined, owner.token);
    expect(time_logs.map((l: any) => [l.duration_seconds ?? Math.round(l.duration_hours * 3600), l.note])).toEqual([[5400, 'Fixed the click handler']]);
  });

  test('TT-02 the Log button stays off until a duration is typed', async ({ page, api, owner, project }) => {
    await signIn(page, api, owner);
    await page.goto(`/${owner.workspace.slug}/project/${project.slug}/board?ticket=QAP-1`, { timeout: 180_000 });
    await page.getByRole('complementary', { name: 'Ticket QAP-1' }).getByRole('button', { name: 'Log time' }).click({ timeout: 120_000 });
    const dialog = page.getByRole('dialog').filter({ has: page.getByRole('textbox', { name: 'Log time' }) });
    await expect(dialog.getByRole('button', { name: 'Log' })).toBeDisabled();
    await dialog.getByRole('textbox', { name: 'Log time' }).fill('45m');
    await expect(dialog.getByRole('button', { name: 'Log' })).toBeEnabled();
  });

  test('TT-03 durations can be written as 90m, 1.5h or 2h 15m', async ({ api, owner, project }) => {
    for (const [duration, seconds] of [['90m', 5400], ['1.5h', 5400], ['2h 15m', 8100]] as const) {
      const res = await logTime(api, owner, project, 'QAP-1', { duration });
      expect(res.status(), duration).toBe(201);
      const log = (await res.json()).time_log;
      expect(log.duration_seconds ?? Math.round(log.duration_hours * 3600), duration).toBe(seconds);
    }
  });

  test('TT-04 nonsense, zero and over-24-hour durations are refused', async ({ api, owner, project }) => {
    for (const duration of ['abc', '0m', '25h']) {
      const res = await logTime(api, owner, project, 'QAP-1', { duration });
      expect(res.status(), duration).toBe(422);
      expect((await res.json()).message, duration).toBe(DURATION_HELP);
    }
  });

  test('TT-05 an end time before the start time and a note over 500 characters are refused', async ({ api, owner, project }) => {
    expect((await logTime(api, owner, project, 'QAP-1', { started_at: '2026-12-01T10:00:00Z', ended_at: '2026-12-01T09:00:00Z' })).status()).toBe(422);
    expect((await logTime(api, owner, project, 'QAP-1', { duration: '1h', note: 'n'.repeat(501) })).status()).toBe(422);
  });

  test('TT-06 start and stop a timer: stopping it saves the time', async ({ api, owner, project }) => {
    await api.call('post', `${ticketUrl(owner, project, 'QAP-1')}/timer/start`, {}, owner.token);
    const running = await api.call('get', `${ws(owner)}/timer`, undefined, owner.token);
    expect(JSON.stringify(running)).toContain('QAP-1');
    await new Promise((r) => setTimeout(r, 2_000));
    const stopped = await api.call('post', `${ws(owner)}/timer/stop`, {}, owner.token);
    expect(stopped.message).toBe('Timer stopped');
    const again = await api.call('post', `${ws(owner)}/timer/stop`, {}, owner.token);
    expect(again.message).toBe('No running timer');
  });

  test('TT-07 starting a timer on another ticket stops the first one', async ({ api, owner, project }) => {
    await api.call('post', `${ticketUrl(owner, project, 'QAP-1')}/timer/start`, {}, owner.token);
    await new Promise((r) => setTimeout(r, 1_500));
    await api.call('post', `${ticketUrl(owner, project, 'QAP-2')}/timer/start`, {}, owner.token);
    const running = JSON.stringify(await api.call('get', `${ws(owner)}/timer`, undefined, owner.token));
    expect(running).toContain('QAP-2');
    expect(running).not.toContain('QAP-1');
  });

  test('TT-08 you can edit and delete your own entry', async ({ api, owner, project }) => {
    const log = (await (await logTime(api, owner, project, 'QAP-1', { duration: '1h' })).json()).time_log;
    const edited = (await api.call('put', `${ws(owner)}/time-logs/${log.id}`, { duration: '2h', note: 'More work' }, owner.token)).time_log;
    expect(edited.note).toBe('More work');
    await api.call('delete', `${ws(owner)}/time-logs/${log.id}`, undefined, owner.token);
    const { logs: time_logs } = await api.call('get', `${ticketUrl(owner, project, 'QAP-1')}/time-logs`, undefined, owner.token);
    expect(time_logs).toHaveLength(0);
  });

  test('TT-09 a teammate cannot change your entry; an admin can', async ({ api, owner, project }) => {
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    const other = await api.addMember(owner, 'Theo Tester', 'developer', [project.id]);
    const admin = await api.addMember(owner, 'Ada Admin', 'admin', [project.id]);
    const log = (await (await logTime(api, owner, project, 'QAP-1', { duration: '1h' }, dev.token)).json()).time_log;
    const res = await api.raw('put', `${ws(owner)}/time-logs/${log.id}`, { note: 'not mine' }, other.token);
    expect(res.status()).toBe(403);
    expect((await res.json()).message).toBe('You can only change your own time entries.');
    expect((await api.raw('delete', `${ws(owner)}/time-logs/${log.id}`, undefined, other.token)).status()).toBe(403);
    expect((await api.raw('put', `${ws(owner)}/time-logs/${log.id}`, { note: 'checked' }, admin.token)).ok()).toBeTruthy();
  });

  test('TT-10 a project with time tracking off refuses time entries', async ({ api, owner, project }) => {
    await api.call('put', `${ws(owner)}/projects/${project.id}`, { time_tracking_enabled: false }, owner.token);
    const res = await logTime(api, owner, project, 'QAP-1', { duration: '1h' });
    expect(res.status()).toBe(422);
    expect((await res.json()).message).toBe('Time tracking is not enabled for this project');
  });
});

test.describe('Timesheets', () => {
  const sheet = (o: Session) => `${ws(o)}/timesheet`;
  const approvals = (api: SprintyApi, o: Session, on: boolean) => api.call('put', `${ws(o)}/time-settings`, { timesheet_approvals: on }, o.token);

  test.beforeEach(async ({ api, owner, project }) => {
    await api.createTicket(owner, project, 'Checkout button broken');
  });

  test('TS-01 time logged this week shows on My timesheet', async ({ page, api, owner, project }) => {
    await logTime(api, owner, project, 'QAP-1', { duration: '1h 30m' });
    await signIn(page, api, owner);
    await page.goto(`/workspace/${owner.workspace.id}/timesheet`, { timeout: 180_000 });
    await expect(page.getByRole('main').getByText('1h 30m logged')).toBeVisible({ timeout: 120_000 });
    const grid = page.getByRole('table', { name: 'Time logged this week' });
    await expect(grid.getByRole('row', { name: /^QAP-1Checkout button broken/ })).toBeVisible();
  });

  test('TS-02 typing a duration in a timesheet cell logs time on the ticket', async ({ api, owner, project }) => {
    await api.call('put', `${sheet(owner)}/cell`, { ticket: 'QAP-1', date: today(), duration: '2h' }, owner.token);
    const { logs: time_logs } = await api.call('get', `${ticketUrl(owner, project, 'QAP-1')}/time-logs`, undefined, owner.token);
    expect(time_logs).toHaveLength(1);
    const bad = await api.raw('put', `${sheet(owner)}/cell`, { ticket: 'QAP-1', date: today(), duration: 'lots' }, owner.token);
    expect(bad.status()).toBe(422);
    expect((await bad.json()).message).toBe(DURATION_HELP);
  });

  test('TS-03 a week cannot be submitted while approvals are off', async ({ api, owner }) => {
    const res = await api.raw('post', `${sheet(owner)}/submit`, {}, owner.token);
    expect(res.status()).toBe(422);
    expect((await res.json()).message).toBe('Timesheet approvals are not turned on for this workspace.');
  });

  test('TS-04 a submitted week is locked until it is recalled', async ({ api, owner, project }) => {
    await approvals(api, owner, true);
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    await logTime(api, owner, project, 'QAP-1', { duration: '1h' }, dev.token);
    await api.call('post', `${sheet(owner)}/submit`, {}, dev.token);
    const twice = await api.raw('post', `${sheet(owner)}/submit`, {}, dev.token);
    expect(twice.status()).toBe(422);
    expect((await twice.json()).message).toBe('This week is already submitted.');
    expect((await logTime(api, owner, project, 'QAP-1', { duration: '1h' }, dev.token)).status()).not.toBe(201);
    await api.call('post', `${sheet(owner)}/recall`, {}, dev.token);
    expect((await logTime(api, owner, project, 'QAP-1', { duration: '1h' }, dev.token)).status()).toBe(201);
  });

  test('TS-05 only a submitted week can be recalled', async ({ api, owner }) => {
    await approvals(api, owner, true);
    const res = await api.raw('post', `${sheet(owner)}/recall`, {}, owner.token);
    expect(res.status()).toBe(422);
    expect((await res.json()).message).toBe('Only a submitted week can be recalled.');
  });

  test('TS-06 an admin approves a submitted week; sending one back needs a note', async ({ api, owner, project }) => {
    await approvals(api, owner, true);
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    await logTime(api, owner, project, 'QAP-1', { duration: '1h' }, dev.token);
    await api.call('post', `${sheet(owner)}/submit`, {}, dev.token);
    const noNote = await api.raw('post', `${sheet(owner)}/review`, { user_id: dev.user.id, action: 'send_back' }, owner.token);
    expect(noNote.status()).toBe(422);
    expect((await noNote.json()).message).toBe('Say what to change when you send a week back.');
    const approved = await api.call('post', `${sheet(owner)}/review`, { user_id: dev.user.id, action: 'approve' }, owner.token);
    expect(approved.approval.status).toBe('approved');
    const again = await api.raw('post', `${sheet(owner)}/review`, { user_id: dev.user.id, action: 'approve' }, owner.token);
    expect((await again.json()).message).toBe('This week is not waiting for review.');
  });

  test('TS-07 developers cannot review timesheets or open the team view', async ({ api, owner, project }) => {
    await approvals(api, owner, true);
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    const review = await api.raw('post', `${sheet(owner)}/review`, { user_id: owner.user.id, action: 'approve' }, dev.token);
    expect(review.status()).toBe(403);
    expect((await review.json()).message).toBe('Only workspace owners and admins review timesheets.');
    const team = await api.raw('get', `${sheet(owner)}/team`, undefined, dev.token);
    expect(team.status()).toBe(403);
    expect((await team.json()).message).toBe('Team timesheets are for admins and project managers.');
  });

  test('TS-08 only an admin can turn timesheet approvals on', async ({ api, owner, project }) => {
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    expect((await api.raw('put', `${ws(owner)}/time-settings`, { timesheet_approvals: true }, dev.token)).status()).toBe(403);
  });
});

test.describe('Invoices', () => {
  const inv = (o: Session) => `${ws(o)}/invoices`;
  const enableInvoices = (api: SprintyApi, o: Session) => api.call('put', `${ws(o)}/toolkit/invoices`, { enabled: true }, o.token);
  const LINES = [
    { title: 'Website design', quantity: 2, unit_price_minor: 50_000, tax_bps: 1_000 }, // 2 x 500.00 + 10% tax
    { title: 'Hosting', quantity: 1, unit_price_minor: 2_500, tax_bps: 0 },
  ];
  const draft = async (api: SprintyApi, o: Session, extra: object = {}) =>
    (await api.call('post', inv(o), { title: 'December work', bill_to: { name: 'Acme Corp' }, items: LINES, ...extra }, o.token)).invoice;

  test('IV-01 invoices are off until turned on in the Toolkit', async ({ api, owner }) => {
    expect((await api.raw('get', inv(owner), undefined, owner.token)).status()).toBe(404);
    await enableInvoices(api, owner);
    expect((await api.raw('get', inv(owner), undefined, owner.token)).ok()).toBeTruthy();
  });

  test('IV-02 a draft adds up its lines and tax', async ({ api, owner }) => {
    await enableInvoices(api, owner);
    const invoice = await draft(api, owner);
    expect(invoice.status).toBe('draft');
    expect([invoice.subtotal_minor, invoice.tax_minor, invoice.total_minor]).toEqual([102_500, 10_000, 112_500]);
  });

  test('IV-03 the invoice list shows the draft', async ({ page, api, owner }) => {
    await enableInvoices(api, owner);
    await draft(api, owner);
    await signIn(page, api, owner);
    await page.goto(`/workspace/${owner.workspace.id}/invoices`, { timeout: 180_000 });
    await expect(page.getByRole('main').getByText('December work').first()).toBeVisible({ timeout: 120_000 });
    await page.getByRole('tab', { name: 'Paid', exact: true }).click();
    await expect(page.getByRole('main').getByText('December work')).toHaveCount(0);
  });

  test('IV-04 a draft cannot be sent without a client name or with a due date before the issue date', async ({ api, owner }) => {
    await enableInvoices(api, owner);
    const noClient = await draft(api, owner, { bill_to: { name: '' } });
    const res = await api.raw('post', `${inv(owner)}/${noClient.id}/send`, {}, owner.token);
    expect(res.status()).toBe(422);
    expect(JSON.stringify(await res.json())).toContain('Who is this invoice for? Add a client name.');
    const backwards = await draft(api, owner, { issue_date: '2026-12-10', due_date: '2026-12-01' });
    const res2 = await api.raw('post', `${inv(owner)}/${backwards.id}/send`, {}, owner.token);
    expect(JSON.stringify(await res2.json())).toContain('The due date can’t be before the issue date.');
  });

  test('IV-05 an empty invoice cannot be sent', async ({ api, owner }) => {
    await enableInvoices(api, owner);
    const empty = await draft(api, owner, { items: [] });
    const res = await api.raw('post', `${inv(owner)}/${empty.id}/send`, {}, owner.token);
    expect(res.status()).toBe(422);
    expect(JSON.stringify(await res.json())).toContain('The total must be more than zero.');
  });

  test('IV-06 send, then mark paid; a paid invoice cannot be edited or deleted', async ({ api, owner }) => {
    await enableInvoices(api, owner);
    const invoice = await draft(api, owner);
    const sent = (await api.call('post', `${inv(owner)}/${invoice.id}/send`, {}, owner.token)).invoice;
    expect(sent.status).toBe('sent');
    expect(sent.number).toMatch(/^INV-\d{4}$/);
    const paid = (await api.call('post', `${inv(owner)}/${invoice.id}/paid`, {}, owner.token)).invoice;
    expect(paid.status).toBe('paid');
    const edit = await api.raw('put', `${inv(owner)}/${invoice.id}`, { title: 'Changed' }, owner.token);
    expect(edit.status()).toBe(422);
    expect(JSON.stringify(await edit.json())).toContain('Reopen a paid invoice before editing it.');
    const del = await api.raw('delete', `${inv(owner)}/${invoice.id}`, undefined, owner.token);
    expect(JSON.stringify(await del.json())).toContain('Only drafts can be deleted.');
  });

  test('IV-07 a draft can be deleted', async ({ api, owner }) => {
    await enableInvoices(api, owner);
    const invoice = await draft(api, owner);
    expect((await api.call('delete', `${inv(owner)}/${invoice.id}`, undefined, owner.token)).message).toBe('Draft deleted');
    expect((await api.raw('get', `${inv(owner)}/${invoice.id}`, undefined, owner.token)).status()).toBe(404);
  });

  test('IV-08 a quantity of 0, a negative price and a payment date in the future are refused', async ({ api, owner }) => {
    await enableInvoices(api, owner);
    const zero = await api.raw('post', inv(owner), { bill_to: { name: 'Acme' }, items: [{ title: 'Nothing', quantity: 0, unit_price_minor: 100 }] }, owner.token);
    expect(zero.status()).toBe(422);
    expect(JSON.stringify(await zero.json())).toContain('Quantity must be more than 0');
    expect((await api.raw('post', inv(owner), { items: [{ title: 'Refund', quantity: 1, unit_price_minor: -100 }] }, owner.token)).status()).toBe(422);
    const invoice = await draft(api, owner);
    await api.call('post', `${inv(owner)}/${invoice.id}/send`, {}, owner.token);
    expect((await api.raw('post', `${inv(owner)}/${invoice.id}/paid`, { paid_at: '2030-01-01' }, owner.token)).status()).toBe(422);
  });

  test('IV-09 invoice numbers go up and are never reused', async ({ api, owner }) => {
    await enableInvoices(api, owner);
    const a = await draft(api, owner);
    const b = await draft(api, owner);
    const na = (await api.call('post', `${inv(owner)}/${a.id}/send`, {}, owner.token)).invoice.number;
    const nb = (await api.call('post', `${inv(owner)}/${b.id}/send`, {}, owner.token)).invoice.number;
    expect(Number(nb.slice(4))).toBeGreaterThan(Number(na.slice(4)));
  });

  test('IV-10 developers cannot see invoices; other workspaces cannot open them', async ({ api, owner, project }) => {
    await enableInvoices(api, owner);
    const invoice = await draft(api, owner);
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    expect([403, 404]).toContain((await api.raw('get', inv(owner), undefined, dev.token)).status());
    const stranger = await api.register('Sam Stranger');
    expect([403, 404]).toContain((await api.raw('get', `${inv(owner)}/${invoice.id}`, undefined, stranger.token)).status());
  });
});
