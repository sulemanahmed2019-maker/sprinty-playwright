import { test, expect } from '../../utils/fixtures';
import { signIn } from '../../utils/api';
import { SidebarNav } from '../../pages/SidebarNav';
import { BoardPage } from '../../pages/BoardPage';

// Creating projects from the sidebar's "New project" dialog.
test.describe('Projects', () => {
  let sidebar: SidebarNav;

  test.beforeEach(async ({ page, api, owner }) => {
    await signIn(page, api, owner);
    await page.goto('/dashboard');
    sidebar = new SidebarNav(page);
    await expect(sidebar.nav).toBeVisible({ timeout: 60_000 });
  });

  test('create a Kanban project and land on its empty board', async ({ page }) => {
    await sidebar.createProject('Mobile App', { type: 'kanban' });
    await new BoardPage(page).expectLoaded('Mobile App');
    await expect(sidebar.projectEntry('Mobile App')).toBeVisible();
  });

  test('the key is suggested from the name', async () => {
    await sidebar.openNewProject();
    await sidebar.fillNewProject('Backend API');
    await expect(sidebar.keyField()).toHaveValue('BACKE');
  });

  test('the key is cleaned up: letters and digits only, upper case, 6 at most', async () => {
    await sidebar.openNewProject();
    await sidebar.fillNewProject('Anything');
    await sidebar.keyField().clear();
    // Typed key by key, like a person: each character is cleaned as it comes in
    await sidebar.keyField().pressSequentially('ab-c d!e1234');
    await expect(sidebar.keyField()).toHaveValue('ABCDE1');
  });

  test('Create is disabled until there is a name', async () => {
    await sidebar.openNewProject();
    await expect(sidebar.createButton()).toBeDisabled();
    await sidebar.fillNewProject('   ');
    await expect(sidebar.createButton()).toBeDisabled();
    await sidebar.fillNewProject('Real name');
    await expect(sidebar.createButton()).toBeEnabled();
  });

  test('a key that is already used is refused', async ({ page, api, owner }) => {
    await api.createProject(owner, 'Existing', 'TAKEN');
    await page.reload();
    await expect(sidebar.projectEntry('Existing')).toBeVisible({ timeout: 60_000 });
    await sidebar.openNewProject();
    await sidebar.fillNewProject('Second one', { key: 'TAKEN' });
    await expect(sidebar.newProjectDialog.getByText('This key is already taken')).toBeVisible();
    await expect(sidebar.createButton()).toBeDisabled();
  });

  test('a suggested key skips keys that are taken', async ({ page, api, owner }) => {
    await api.createProject(owner, 'Mobile', 'MOBIL');
    await page.reload();
    await expect(sidebar.projectEntry('Mobile')).toBeVisible({ timeout: 60_000 });
    await sidebar.openNewProject();
    await sidebar.fillNewProject('Mobile');
    await expect(sidebar.keyField()).toHaveValue('MOBI2');
  });

  test('tickets in a new project start at KEY-1', async ({ page }) => {
    await sidebar.createProject('Key Check', { key: 'KC', type: 'kanban' });
    const board = new BoardPage(page);
    await board.expectLoaded('Key Check');
    await board.createTicket('Key check ticket');
    await expect(board.card('Key check ticket')).toContainText('KC-1');
  });
});
