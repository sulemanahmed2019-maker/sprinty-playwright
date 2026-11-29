import { test } from '@playwright/test';
import { RegisterPage } from '../pages/RegisterPage';
import { OnboardingPage } from '../pages/OnboardingPage';
import { BoardPage } from '../pages/BoardPage';
import { TicketPanel } from '../pages/TicketPanel';
import { uniqueEmail } from '../utils/testData';

// End-to-end: a new user signs up and takes one ticket from creation to Done.
// Each test.step shows up as its own line in the HTML report.
test('core flow: signup → workspace → project → ticket → assign → status → comment → close', async ({ page }) => {
  test.setTimeout(240_000); // a long journey on a local dev server

  const user = { name: 'QA Bot', email: uniqueEmail(), password: 'Sprinty-Test-123' };
  const workspace = 'QA Workspace';
  const project = 'QA Project';
  const ticket = `Login button misaligned ${Date.now()}`;
  const comment = 'Reproduced on Chrome, attaching steps.';

  const register = new RegisterPage(page);
  const onboarding = new OnboardingPage(page);
  const board = new BoardPage(page);
  const ticketPanel = new TicketPanel(page);

  await test.step('sign up', async () => {
    await register.goto();
    await register.startSignUp(user.email);
    await register.expectOnAccountScreen(user.email);
    await register.completeSignUp(user.name, user.password, workspace);
  });

  await test.step('onboarding: theme, workspace, skip invites, create project', async () => {
    await onboarding.expectStep(1);
    await onboarding.selectTheme('Dark');
    await onboarding.clickContinue();

    await onboarding.expectStep(2);
    await onboarding.nameWorkspace(workspace, 'Created by Playwright');
    await onboarding.clickContinue();

    await onboarding.expectStep(3);
    await onboarding.skip();

    await onboarding.expectStep(4);
    await onboarding.createProject(project);
    await onboarding.goToMyWork();
  });

  await test.step('open the project board and create a ticket', async () => {
    await board.openFromSidebar(project);
    await board.createTicket(ticket);
    await board.expectTicketInColumn(ticket, 'Todo');
  });

  await test.step('assign the ticket and move it to In Progress', async () => {
    await board.openTicket(ticket);
    await ticketPanel.expectOpen(ticket);
    await ticketPanel.assignTo(user.name);
    await ticketPanel.changeStatus('Todo', 'In Progress');
  });

  await test.step('comment, then close the ticket (Done)', async () => {
    await ticketPanel.addComment(comment);
    await ticketPanel.changeStatus('In Progress', 'Done');
    await ticketPanel.close();
    await board.expectTicketInColumn(ticket, 'Done');
  });
});
