import { test, expect } from '../../utils/fixtures';
import { signIn, Session, Project, SprintyApi, API_URL, PASSWORD } from '../../utils/api';

const WEB = process.env.BASE_URL || 'http://localhost:3000';
const API_ROOT = API_URL.replace(/\/v1$/, '');
const ws = (o: Session) => `/workspaces/${o.workspace.id}`;
const proj = (o: Session, p: Project) => `${ws(o)}/projects/${p.id}`;

test.describe('Billing', () => {
  test('BL-01 a new workspace starts a 14-day Business trial, shown on the Billing page', async ({ page, api, owner }) => {
    const { entitlements } = await api.call('get', `${ws(owner)}/billing`, undefined, owner.token);
    expect([entitlements.plan, entitlements.source, entitlements.trial_days_left]).toEqual(['business', 'trial', 14]);
    await signIn(page, api, owner);
    await page.goto(`/${owner.workspace.slug}/settings/billing`, { timeout: 180_000 });
    await expect(page.getByRole('heading', { name: 'Business trial', level: 2 })).toBeVisible({ timeout: 120_000 });
    await expect(page.getByText(/then read-only unless you choose a plan/)).toBeVisible();
    const plans = page.getByRole('table', { name: 'Plans' });
    await expect(plans.getByRole('row', { name: /^Team .*\$19\/mo/ })).toBeVisible();
    await expect(plans.getByRole('link', { name: 'Keep Business' })).toBeVisible();
  });

  test('BL-02 the trial can be extended once', async ({ api, owner }) => {
    const before = (await api.call('get', `${ws(owner)}/billing`, undefined, owner.token)).entitlements.trial_ends_at;
    const { trial_ends_at } = await api.call('post', `${ws(owner)}/billing/extend-trial`, {}, owner.token);
    expect(new Date(trial_ends_at).getTime()).toBeGreaterThan(new Date(before).getTime());
    const again = await api.raw('post', `${ws(owner)}/billing/extend-trial`, {}, owner.token);
    expect(again.status()).toBe(409);
    expect((await again.json()).message).toBe('This workspace has already used its extension.');
  });

  test('BL-03 checkout refuses an unknown plan or billing period', async ({ api, owner }) => {
    const res = await api.raw('post', `${ws(owner)}/billing/checkout`, { plan: 'gold', interval: 'week' }, owner.token);
    expect(res.status()).toBe(422);
    expect(Object.keys((await res.json()).errors).sort()).toEqual(['interval', 'plan']);
  });

  test('BL-04 developers cannot start checkout or extend the trial', async ({ api, owner, project }) => {
    const dev = await api.addMember(owner, 'Dana Dev', 'developer', [project.id]);
    expect((await api.raw('post', `${ws(owner)}/billing/checkout`, { plan: 'team', interval: 'month' }, dev.token)).status()).toBe(403);
    expect((await api.raw('post', `${ws(owner)}/billing/extend-trial`, {}, dev.token)).status()).toBe(403);
  });

  test('BL-05 client accounts cannot see billing', async ({ api, owner, project }) => {
    const client = await api.addMember(owner, 'Cleo Client', 'client', [project.id]);
    const res = await api.raw('get', `${ws(owner)}/billing`, undefined, client.token);
    expect(res.status()).toBe(403);
    expect((await res.json()).message).toBe('Billing is not available to client accounts.');
  });
});

test.describe('Analytics', () => {
  const moveTo = async (api: SprintyApi, o: Session, p: Project, key: string, category: string) => {
    const { board } = await api.call('get', `${proj(o, p)}/board`, undefined, o.token);
    const col = board.columns.find((c: any) => c.status_category === category);
    await api.call('put', `${proj(o, p)}/tickets/${key}`, { column_id: col.id }, o.token);
  };

  test.beforeEach(async ({ api, owner, project }) => {
    await api.createTicket(owner, project, 'Checkout button broken', { type: 'bug' });
    await api.createTicket(owner, project, 'Signup page');
    await api.createTicket(owner, project, 'Reset flow');
    await moveTo(api, owner, project, 'QAP-2', 'in_progress');
    await moveTo(api, owner, project, 'QAP-3', 'done');
  });

  test('AN-01 the overview counts created, in-progress and done tickets', async ({ api, owner, project }) => {
    const { total, stats } = await api.call('get', `${proj(owner, project)}/analytics`, undefined, owner.token);
    expect(total).toBe(3);
    expect(stats).toMatchObject({ created: 3, in_progress: 1, completed: 1 });
  });

  test('AN-02 the Analytics page shows the counts', async ({ page, api, owner, project }) => {
    await signIn(page, api, owner);
    await page.goto(`/${owner.workspace.slug}/project/${project.slug}/analytics`, { timeout: 180_000 });
    const period = page.getByRole('list', { name: 'This period' });
    await expect(period.getByRole('listitem')).toHaveText([/3\s*created/, /1\s*completed/, /1\s*in progress/], { timeout: 120_000 });
    await expect(page.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
  });

  test('AN-03 the ticket type filter narrows the counts', async ({ api, owner, project }) => {
    const { total } = await api.call('get', `${proj(owner, project)}/analytics?type=bug`, undefined, owner.token);
    expect(total).toBe(1);
  });

  test('AN-04 team analytics shows the hours each person logged', async ({ api, owner, project }) => {
    await api.call('post', `${proj(owner, project)}/tickets/QAP-1/time-logs`, { duration: '1h' }, owner.token);
    const { members } = await api.call('get', `${proj(owner, project)}/analytics/team`, undefined, owner.token);
    expect(members.find((m: any) => m.user.id === owner.user.id).hours_seconds).toBe(3600);
  });

  test('AN-05 people not on the project cannot see its analytics', async ({ api, owner, project }) => {
    const dev = await api.addMember(owner, 'Otto Outsider', 'developer');
    expect((await api.raw('get', `${proj(owner, project)}/analytics`, undefined, dev.token)).status()).toBe(403);
  });
});

test.describe('Admin console', () => {
  test('AD-01 the platform admin API refuses normal users', async ({ api, owner }) => {
    const res = await api.raw('get', '/admin/stats', undefined, owner.token);
    expect(res.status()).toBe(403);
    expect((await api.raw('get', '/admin/workspaces', undefined, owner.token)).status()).toBe(403);
  });

  test('AD-02 the control console API is hidden from anyone not signed in to it', async ({ request, owner }) => {
    expect(await (await request.get(`${API_ROOT}/control/session`)).json()).toEqual({ stage: 'signed_out' });
    for (const path of ['overview', 'workspaces', 'users', 'audit-log']) {
      expect((await request.get(`${API_ROOT}/control/${path}`)).status(), path).toBe(404);
      expect((await request.get(`${API_ROOT}/control/${path}`, { headers: { Authorization: `Bearer ${owner.token}` } })).status(), `${path} with a user token`).toBe(404);
    }
  });

  test('AD-03 a normal account cannot sign in to the control console', async ({ browser, owner }) => {
    const page = await (await browser.newContext()).newPage();
    await page.goto(`${WEB}/control/login`, { timeout: 180_000 });
    const go = page.getByRole('button', { name: 'Continue' });
    await expect(go).toBeDisabled({ timeout: 120_000 });
    await page.getByRole('textbox', { name: 'Email' }).fill(owner.user.email);
    await page.getByRole('textbox', { name: 'Password' }).fill(PASSWORD);
    await go.click();
    await expect(page.getByText('That email or password is wrong.')).toBeVisible({ timeout: 30_000 });
    await expect(page).toHaveURL(/\/control\/login/);
  });
});

test.describe('Public site', () => {
  test('PS-01 the home page loads, and Sign in leads to the login page', async ({ browser }) => {
    const page = await (await browser.newContext()).newPage();
    await page.goto(`${WEB}/`, { timeout: 180_000 });
    await expect(page.getByRole('heading', { name: 'See where the time went', level: 1 })).toBeVisible({ timeout: 120_000 });
    await page.getByRole('banner').getByRole('link', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/login/, { timeout: 120_000 });
  });

  test('PS-02 Pricing shows the same plans and prices the app bills', async ({ browser, api, owner }) => {
    const { plans } = await api.call('get', `${ws(owner)}/billing`, undefined, owner.token);
    const page = await (await browser.newContext()).newPage();
    await page.goto(`${WEB}/pricing`, { timeout: 180_000 });
    const list = page.getByRole('region', { name: 'Plans' });
    for (const plan of plans) {
      const card = list.getByRole('listitem').filter({ has: page.getByRole('heading', { name: plan.name, level: 2 }) });
      await expect(card, plan.name).toContainText(new RegExp(`\\$${plan.price.month}\\s*/\\s*month`), { timeout: 120_000 });
    }
  });

  test('PS-03 the main public pages all load with a heading', async ({ browser }) => {
    test.setTimeout(600_000);
    const page = await (await browser.newContext()).newPage();
    for (const path of ['/pricing', '/blog', '/help', '/about', '/security', '/changelog', '/contact', '/legal/terms', '/legal/privacy', '/legal/refunds']) {
      const res = await page.goto(`${WEB}${path}`, { timeout: 180_000 });
      expect(res?.status(), path).toBe(200);
      await expect(page.getByRole('heading', { level: 1 }).first(), path).toBeVisible({ timeout: 60_000 });
    }
  });

  test('PS-04 an unknown page says so, with a 404', async ({ browser }) => {
    const page = await (await browser.newContext()).newPage();
    const res = await page.goto(`${WEB}/no-such-page-xyz`, { timeout: 180_000 });
    expect(res?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: 'This page doesn’t exist.' })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole('link', { name: 'Go to the homepage' })).toBeVisible();
  });

  test('PS-05 the blog lists posts, and a post opens', async ({ browser }) => {
    const page = await (await browser.newContext()).newPage();
    await page.goto(`${WEB}/blog`, { timeout: 180_000 });
    const post = page.getByRole('main').locator('a[href^="/blog/"]:not([href^="/blog/tag/"])').first();
    await expect(post).toBeVisible({ timeout: 120_000 });
    const href = await post.getAttribute('href');
    const res = await page.goto(`${WEB}${href}`, { timeout: 180_000 });
    expect(res?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 60_000 });
  });

  test('PS-06 robots.txt and the sitemap are served, and the sitemap lists Pricing', async ({ request }) => {
    expect((await request.get(`${WEB}/robots.txt`)).ok()).toBeTruthy();
    const sitemap = await request.get(`${WEB}/sitemap.xml`, { timeout: 180_000 });
    expect(sitemap.ok()).toBeTruthy();
    expect(await sitemap.text()).toContain('/pricing');
  });
});
