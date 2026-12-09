import { test, expect } from '../../utils/fixtures';
import { signIn, boardUrl } from '../../utils/api';
import { MembersPage } from '../../pages/MembersPage';
import { SidebarNav } from '../../pages/SidebarNav';
import { BoardPage } from '../../pages/BoardPage';

// Settings › People: inviting people to the workspace and changing their role.
test.describe('Workspace members', () => {
  let members: MembersPage;

  test.beforeEach(async ({ page, api, owner }) => {
    await signIn(page, api, owner);
    members = new MembersPage(page);
    await members.goto(owner.workspace.slug);
  });

  test('invite someone new by email: an invitation is created with the chosen role', async ({ page, api, owner }) => {
    const email = `new-qa+${Date.now()}@example.com`;
    await members.invite(email, 'QA');
    await expect(page.getByText(`Invited ${email}`)).toBeVisible();
    await expect(members.inviteDialog).toBeHidden();
    const { invitations } = await api.call('get', `/workspaces/${owner.workspace.id}/invitations`, undefined, owner.token);
    expect(invitations).toEqual(expect.arrayContaining([expect.objectContaining({ email, role: 'qa' })]));
  });

  test('someone who already has an account is added at once', async ({ page, api }) => {
    const existing = await api.register('Ellie Existing');
    await members.invite(existing.user.email);
    await expect(members.member('Ellie Existing')).toBeVisible({ timeout: 30_000 });
  });

  test('inviting an existing member again is refused', async ({ api, owner }) => {
    const dev = await api.addMember(owner, 'Dana Dev', 'developer');
    await members.invite(dev.user.email);
    await members.expectInviteError('User is already a member of this workspace.');
  });

  test('a badly formatted email is not sent: the dialog stays open', async ({ page, api, owner }) => {
    await members.invite('not-an-email');
    await page.waitForTimeout(1_000);
    await expect(members.inviteDialog).toBeVisible();
    await expect(members.emailField()).toHaveValue('not-an-email');
    const { invitations } = await api.call('get', `/workspaces/${owner.workspace.id}/invitations`, undefined, owner.token);
    expect(invitations).toHaveLength(0);
  });

  test('Invite is disabled while the email is empty', async () => {
    await members.openInvite();
    await expect(members.submitButton()).toBeDisabled();
    await members.emailField().fill('   ');
    await expect(members.submitButton()).toBeDisabled();
  });

  test('the owner can change a member\'s role', async ({ page, api, owner }) => {
    await api.addMember(owner, 'Dana Dev', 'developer');
    await page.reload();
    await members.changeRole('Dana Dev', 'QA');
    await expect.poll(async () => {
      const { members: list } = await api.call('get', `/workspaces/${owner.workspace.id}/members`, undefined, owner.token);
      return list.find((m: any) => m.user?.name === 'Dana Dev')?.role;
    }).toBe('qa');
  });

  test('the owner\'s own role cannot be changed here', async ({ owner }) => {
    await expect(members.member(`${owner.user.name} \\(you\\)`)).toBeVisible();
    await expect(members.roleButton(owner.user.name)).toHaveCount(0);
  });
});

test.describe('Invited member', () => {
  test('sees the shared project after switching to the inviting workspace', async ({ page, api, owner, project }) => {
    await api.createTicket(owner, project, 'Shared work');
    // Dana signs up on her own first (her own workspace), then the owner adds her by email
    const dana = await api.register('Dana Dev');
    await api.invite(owner, dana.user.email, 'developer', [project.id]);
    const ownWs = dana.workspace;
    await signIn(page, api, dana);
    await page.goto('/dashboard');
    const sidebar = new SidebarNav(page);
    await sidebar.expectWorkspace(ownWs.name);
    await sidebar.switchWorkspace(owner.workspace.name);
    await page.goto(boardUrl(owner, project));
    await new BoardPage(page).expectTicketInColumn('Shared work', 'Todo');
  });

  test('a developer cannot invite people', async ({ page, api, owner }) => {
    const dev = await api.addMember(owner, 'Dana Dev', 'developer');
    await signIn(page, api, dev);
    const members = new MembersPage(page);
    await page.goto(`/${owner.workspace.slug}/settings/members`);
    await page.waitForLoadState('networkidle');
    await expect(members.inviteButton()).toHaveCount(0);
  });
});
