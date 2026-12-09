import { expect, Locator, Page } from '@playwright/test';

// The left sidebar: workspace switcher, projects, the "New project" dialog and the account menu.
export class SidebarNav {
  readonly nav: Locator;
  readonly newProjectDialog: Locator;

  constructor(private page: Page) {
    this.nav = page.getByRole('navigation', { name: 'Main' });
    // The dialog is a panel with a "New project" heading and the form fields
    this.newProjectDialog = page.locator('form').filter({ has: page.getByRole('textbox', { name: 'Project name' }) });
  }

  // ---- Projects ----
  async openNewProject() {
    await this.nav.getByRole('button', { name: 'New project', exact: true }).click();
    await expect(this.newProjectDialog).toBeVisible();
  }

  nameField() {
    return this.newProjectDialog.getByRole('textbox', { name: 'Project name' });
  }

  keyField() {
    return this.newProjectDialog.getByRole('textbox', { name: 'Project key' });
  }

  createButton() {
    return this.newProjectDialog.getByRole('button', { name: 'Create project' });
  }

  async fillNewProject(name: string, opts: { key?: string; type?: 'scrum' | 'kanban' } = {}) {
    await this.nameField().fill(name);
    if (opts.key !== undefined) await this.keyField().fill(opts.key);
    if (opts.type) await this.newProjectDialog.getByRole('button', { name: opts.type, exact: true }).click();
  }

  // Creating a project lands on its board
  async createProject(name: string, opts: { key?: string; type?: 'scrum' | 'kanban' } = {}) {
    await this.openNewProject();
    await this.fillNewProject(name, opts);
    await this.createButton().click();
    await this.page.waitForURL(/\/project\/[^/]+\/board/, { timeout: 60_000 });
  }

  projectEntry(name: string) {
    return this.nav.getByRole('button', { name, exact: true });
  }

  // ---- Workspaces ----
  switcher() {
    return this.page.getByRole('button', { name: /^Workspace: .*Switch workspace/ });
  }

  async expectWorkspace(name: string) {
    await expect(this.switcher()).toHaveAccessibleName(`Workspace: ${name}. Switch workspace`, { timeout: 90_000 });
  }

  async switchWorkspace(name: string) {
    await this.switcher().click();
    await this.page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
    await this.expectWorkspace(name);
  }

  // ---- Account ----
  async signOut() {
    await this.page.getByRole('button', { name: /^Account:/ }).click();
    await this.page.getByRole('menuitem', { name: 'Sign out' }).click();
    // Sign-out first tells the server, then the app sends you to /login
    await expect(this.page).toHaveURL(/\/login/, { timeout: 60_000 });
  }
}
