import { test, expect } from '../../utils/fixtures';
import { signIn, Session, SprintyApi } from '../../utils/api';
import { uniqueEmail } from '../../utils/testData';
import { InvitePage } from '../../pages/InvitePage';
import { LoginPage } from '../../pages/LoginPage';
import { PASSWORD } from '../../utils/api';

const workspacesOf = async (api: SprintyApi, s: Session) =>
  ((await api.call('get', '/workspaces', undefined, s.token)).workspaces as any[]).map((w) => w.id);

test.describe('Email invitations', () => {
  test('IN-01 signed out, the invite shows the workspace, who invited you and the role', async ({ page, api, owner }) => {
    const email = uniqueEmail('newbie');
    const token = await api.invite(owner, email, 'developer');
    const invite = new InvitePage(page);
    await invite.openInvitation(token);
    await invite.expectJoinScreen(owner.workspace.name);
    await expect(page.getByText(/Olivia Owner\s*invited you as\s*developer/i)).toBeVisible();
    await expect(page.getByText(`Your account will be linked to ${email}.`)).toBeVisible();
    await expect(invite.createAccountLink()).toBeVisible();
    await expect(invite.signInLink()).toBeVisible();
  });

  test('IN-02 someone with an account signs in from the invite and joins', async ({ page, api, owner }) => {
    // Invited first, then she makes an account on her own: the invitation is still waiting for her
    const email = uniqueEmail('dana');
    const token = await api.invite(owner, email, 'qa');
    const dana = await api.register('Dana Dev', email);
    expect(await workspacesOf(api, dana)).not.toContain(owner.workspace.id);
    const invite = new InvitePage(page);
    await invite.openInvitation(token);
    await invite.expectJoinScreen(owner.workspace.name);
    await invite.signInLink().click();
    const login = new LoginPage(page);
    await login.login(dana.user.email, PASSWORD);
    await invite.expectJoined(owner.workspace.name);
    expect(await workspacesOf(api, dana)).toContain(owner.workspace.id);
  });

  test('IN-03 signed in with a different email, the invite is refused', async ({ page, api, owner }) => {
    const email = uniqueEmail('someone');
    const token = await api.invite(owner, email, 'developer');
    const mallory = await api.register('Mallory Other');
    await signIn(page, api, mallory);
    await new InvitePage(page).openInvitation(token);
    await new InvitePage(page).expectUnavailable('Invitation unavailable', `This invitation was sent to ${email}, but you're signed in as ${mallory.user.email}.`);
    await expect(page.getByRole('button', { name: `Sign in as ${email}` })).toBeVisible();
    expect(await workspacesOf(api, mallory)).not.toContain(owner.workspace.id);
  });

  test('IN-04 an invitation can be used only once', async ({ page, api, owner }) => {
    const email = uniqueEmail('dana');
    const token = await api.invite(owner, email, 'developer');
    const dana = await api.register('Dana Dev', email);
    await api.call('get', `/auth/invitations/${token}/accept`, undefined, dana.token);
    await new InvitePage(page).openInvitation(token);
    await new InvitePage(page).expectUnavailable('Invitation unavailable');
  });

  test('IN-05 a cancelled invitation stops working', async ({ page, api, owner }) => {
    const email = uniqueEmail('cancelled');
    const token = await api.invite(owner, email, 'developer');
    const { invitations } = await api.call('get', `/workspaces/${owner.workspace.id}/invitations`, undefined, owner.token);
    const invitation = invitations.find((i: any) => i.email === email);
    await api.call('delete', `/workspaces/${owner.workspace.id}/invitations/${invitation.id}`, undefined, owner.token);
    await new InvitePage(page).openInvitation(token);
    await new InvitePage(page).expectUnavailable('Invitation unavailable');
  });

  test('IN-06 a made-up or missing token shows that the invitation is unavailable', async ({ page }) => {
    const invite = new InvitePage(page);
    await invite.openInvitation('not-a-real-token');
    await invite.expectUnavailable('Invitation unavailable');
    await invite.openInvitation();
    await invite.expectUnavailable('Invitation unavailable', 'This invitation link is invalid or missing a token.');
  });
});

test.describe('Shared invite links', () => {
  const makeLink = async (api: SprintyApi, owner: Session, rotate = false) =>
    (await api.call('post', `/workspaces/${owner.workspace.id}/invite-link`, { rotate }, owner.token)).link.token as string;

  test('IL-01 a signed-in person opens the link, joins and gets the workspace', async ({ page, api, owner }) => {
    const token = await makeLink(api, owner);
    const ivan = await api.register('Ivan Joiner');
    await signIn(page, api, ivan);
    const invite = new InvitePage(page);
    await invite.openLink(token);
    await invite.expectJoinScreen(owner.workspace.name);
    await invite.join(owner.workspace.name);
    await invite.expectJoined(owner.workspace.name);
    expect(await workspacesOf(api, ivan)).toContain(owner.workspace.id);
  });

  test('IL-02 signed out, the link offers sign-up and sign-in and names who invited you', async ({ page, api, owner }) => {
    const token = await makeLink(api, owner);
    const invite = new InvitePage(page);
    await invite.openLink(token);
    await invite.expectJoinScreen(owner.workspace.name);
    await expect(page.getByText(/Olivia Owner\s*invited you\./)).toBeVisible();
    await expect(invite.createAccountLink()).toHaveAttribute('href', new RegExp(`redirect=${encodeURIComponent(`/invite/${token}`)}`));
    await expect(invite.signInLink()).toBeVisible();
  });

  test('IL-03 a turned-off link stops working', async ({ page, api, owner }) => {
    const token = await makeLink(api, owner);
    await api.call('delete', `/workspaces/${owner.workspace.id}/invite-link`, undefined, owner.token);
    const invite = new InvitePage(page);
    await invite.openLink(token);
    await invite.expectUnavailable('Invite link unavailable', 'This invite link was turned off. Ask for a new one.');
  });

  test('IL-04 making a new link stops the old one', async ({ page, api, owner }) => {
    const oldToken = await makeLink(api, owner);
    const newToken = await makeLink(api, owner, true);
    expect(newToken).not.toBe(oldToken);
    const invite = new InvitePage(page);
    await invite.openLink(oldToken);
    await invite.expectUnavailable('Invite link unavailable');
    await invite.openLink(newToken);
    await invite.expectJoinScreen(owner.workspace.name);
  });

  test('IL-05 a made-up link is unavailable, and a developer cannot make links', async ({ page, api, owner }) => {
    const invite = new InvitePage(page);
    await invite.openLink('madeUpToken123');
    await invite.expectUnavailable('Invite link unavailable', 'This invite link is not valid. Ask for a new one.');
    const dev = await api.addMember(owner, 'Dana Dev', 'developer');
    expect((await api.raw('post', `/workspaces/${owner.workspace.id}/invite-link`, {}, dev.token)).status()).toBe(403);
  });
});
