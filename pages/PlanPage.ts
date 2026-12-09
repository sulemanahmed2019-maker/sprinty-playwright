import { expect, Locator, Page } from '@playwright/test';

// The project's Plan page (scrum projects): sprints and the backlog in one grid.
// Each sprint is a header row ("Sprint 1 Planned 3 tickets") with a "<name> actions" menu;
// each ticket is a row with an "Actions for KEY-1" menu offering "Move to <sprint>" / "Move to Backlog".
export class PlanPage {
  readonly grid: Locator;

  constructor(private page: Page) {
    this.grid = page.getByRole('main').getByRole('grid', { name: 'Plan' });
  }

  async goto(workspaceSlug: string, projectSlug: string) {
    await this.page.goto(`/${workspaceSlug}/project/${projectSlug}/plan`, { timeout: 120_000 });
    await expect(this.grid).toBeVisible({ timeout: 120_000 });
  }

  newSprintButton() {
    return this.page.getByRole('banner').getByRole('button', { name: 'New sprint' });
  }

  async newSprint(expectedName: string) {
    await this.newSprintButton().click();
    await expect(this.sprintRow(expectedName)).toBeVisible({ timeout: 30_000 });
  }

  // The header row of a sprint (or of the Backlog), e.g. "Sprint 1 Planned 0 tickets"
  sprintRow(name: string) {
    return this.grid.getByRole('row', { name: new RegExp(`^(Expand|Collapse|Open) ${name} ${name} `) });
  }

  backlogRow() {
    return this.grid.getByRole('row', { name: /^(Expand|Collapse) Backlog Backlog / });
  }

  async expectSprint(name: string, state: 'Planned' | 'Active' | RegExp, tickets?: number) {
    const row = this.sprintRow(name);
    await expect(row).toBeVisible({ timeout: 30_000 });
    await expect(row).toHaveAccessibleName(typeof state === 'string' ? new RegExp(` ${state}\\b`, 'i') : state);
    if (tickets !== undefined) await expect(row).toHaveAccessibleName(new RegExp(` ${tickets} tickets?\\b`));
  }

  async expectBacklogCount(n: number) {
    await expect(this.backlogRow()).toHaveAccessibleName(new RegExp(`Backlog ${n} tickets?\\b`), { timeout: 30_000 });
  }

  async expandSprint(name: string) {
    const expand = this.grid.getByRole('button', { name: `Expand ${name}` });
    if (await expand.isVisible()) await expand.click();
  }

  ticketRow(key: string) {
    return this.grid.getByRole('row', { name: new RegExp(`^Select ${key} `) });
  }

  async sprintMenu(name: string, item: string) {
    await this.grid.getByRole('button', { name: `${name} actions` }).click();
    await this.page.getByRole('menu', { name: `${name} actions` }).getByRole('menuitem', { name: item }).click();
  }

  async moveTicket(key: string, to: string) {
    await this.grid.getByRole('button', { name: `Actions for ${key}` }).click();
    await this.page.getByRole('menu', { name: `Actions for ${key}` }).getByRole('menuitem', { name: `Move to ${to}` }).click();
  }

  // ---- dialogs ----
  dialog(name: string | RegExp) {
    return this.page.getByRole('dialog', { name });
  }

  startDialog() {
    return this.dialog('Start sprint');
  }

  async startSprint(name: string, opts: { rename?: string } = {}) {
    await this.sprintMenu(name, 'Start sprint');
    const d = this.startDialog();
    await expect(d).toBeVisible();
    if (opts.rename !== undefined) await d.getByLabel('Name').fill(opts.rename);
    await d.getByRole('button', { name: 'Start sprint' }).click();
    await expect(d).toBeHidden({ timeout: 30_000 });
  }

  completeDialog(name: string) {
    return this.dialog(`Complete ${name}`);
  }

  async openComplete(name: string) {
    await this.sprintMenu(name, 'Complete sprint');
    await expect(this.completeDialog(name)).toBeVisible();
    return this.completeDialog(name);
  }
}
