import { test, expect } from '../../utils/fixtures';
import { signIn } from '../../utils/api';
import { OnboardingPage } from '../../pages/OnboardingPage';
import { BoardPage } from '../../pages/BoardPage';

// /onboarding after sign-up: "Step 3 of 4" invites the team, "Step 4 of 4" names the first project.
// The user is made through the API; the full UI sign-up is covered by core-flow.spec.ts.
test.describe('Onboarding', () => {
  let onboarding: OnboardingPage;

  const invitedEmails = async (api: any, owner: any): Promise<string[]> => {
    const { invitations } = await api.call('get', `/workspaces/${owner.workspace.id}/invitations`, undefined, owner.token);
    return invitations.map((i: { email: string }) => i.email);
  };

  test.beforeEach(async ({ page, api, owner }) => {
    await signIn(page, api, owner);
    await page.goto('/onboarding');
    onboarding = new OnboardingPage(page);
    await onboarding.expectStep(3);
  });

  test('invite one teammate: the invitation is created and onboarding moves on', async ({ api, owner }) => {
    const email = `teammate+${Date.now()}@example.com`;
    await onboarding.addTeammate(email);
    await expect(onboarding.inviteList()).toContainText(email);
    await onboarding.sendInvites(1);
    await onboarding.expectStep(4);
    expect(await invitedEmails(api, owner)).toContain(email);
  });

  test('several teammates pasted at once, separated by commas', async ({ api, owner }) => {
    const stamp = Date.now();
    const emails = [`a+${stamp}@example.com`, `b+${stamp}@example.com`, `c+${stamp}@example.com`];
    await onboarding.addTeammate(emails.join(', '));
    await expect(onboarding.inviteList().getByRole('listitem')).toHaveCount(3);
    await onboarding.sendInvites(3);
    await onboarding.expectStep(4);
    expect((await invitedEmails(api, owner)).sort()).toEqual(emails.sort());
  });

  test('an invalid email is refused and not added', async () => {
    await onboarding.addTeammate('not-an-email');
    await expect(onboarding.inviteError()).toHaveText('not-an-email isn’t a valid email.');
    await expect(onboarding.inviteList()).toHaveCount(0);
  });

  test('Add with an empty field asks for an email', async () => {
    await onboarding.addTeammate('');
    await expect(onboarding.inviteError()).toHaveText('Add an email address first.');
  });

  test('the same email twice, or your own email, is only listed once / not at all', async ({ owner }) => {
    const email = `dup+${Date.now()}@example.com`;
    await onboarding.addTeammate(email);
    await onboarding.addTeammate(email.toUpperCase());
    await onboarding.addTeammate(owner.user.email);
    await expect(onboarding.inviteList().getByRole('listitem')).toHaveCount(1);
  });

  test('a teammate can be removed from the list before sending', async ({ api, owner }) => {
    const email = `removed+${Date.now()}@example.com`;
    await onboarding.addTeammate(email);
    await onboarding.removeTeammate(email);
    await expect(onboarding.inviteList()).toHaveCount(0);
    await onboarding.sendInvites(0);
    await onboarding.expectStep(4);
    expect(await invitedEmails(api, owner)).toHaveLength(0);
  });

  test('the role picked is the role invited with', async ({ api, owner }) => {
    const email = `admin+${Date.now()}@example.com`;
    await onboarding.addTeammate(email, 'Admin');
    await expect(onboarding.inviteList()).toContainText('Admin');
    await onboarding.sendInvites(1);
    await onboarding.expectStep(4);
    const { invitations } = await api.call('get', `/workspaces/${owner.workspace.id}/invitations`, undefined, owner.token);
    expect(invitations.find((i: any) => i.email === email)?.role).toBe('admin');
  });

  test('Skip for now on the invite step goes to the project step', async ({ api, owner }) => {
    await onboarding.skip();
    await onboarding.expectStep(4);
    expect(await invitedEmails(api, owner)).toHaveLength(0);
  });

  test('Back from the project step returns to the invite step', async () => {
    await onboarding.skip();
    await onboarding.expectStep(4);
    await onboarding.back();
    await onboarding.expectStep(3);
  });

  test('"Save and open the board" is disabled until a name is typed', async () => {
    await onboarding.skip();
    await onboarding.projectName().fill('');
    await expect(onboarding.saveProjectButton()).toBeDisabled();
    await onboarding.projectName().fill('   ');
    await expect(onboarding.saveProjectButton()).toBeDisabled();
    await onboarding.projectName().fill('Starter');
    await expect(onboarding.saveProjectButton()).toBeEnabled();
  });

  test('naming the first project opens its board', async ({ page }) => {
    await onboarding.skip();
    await onboarding.createProject('First Project');
    await new BoardPage(page).expectLoaded('First Project');
  });

  test('Skip for now on the project step still lands on a board', async ({ page }) => {
    await onboarding.skip();
    await onboarding.expectStep(4);
    await onboarding.skip();
    await expect(page).toHaveURL(/\/project\/[^/]+\/board|\/dashboard/, { timeout: 60_000 });
  });
});
