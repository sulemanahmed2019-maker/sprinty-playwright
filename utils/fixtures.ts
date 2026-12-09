import { test as base } from '@playwright/test';
import { SprintyApi, Session, Project, signIn, boardUrl } from './api';
import { BoardPage } from '../pages/BoardPage';
import { TicketPanel } from '../pages/TicketPanel';

// Shared setup for the ticket tests: a fresh owner with a fresh project, signed in.
// Every test gets its own workspace, so tests never see each other's tickets.
// Tickets a test needs are made through the API first, then the test calls openBoard().
type Fixtures = {
  api: SprintyApi;
  owner: Session;
  project: Project;
  board: BoardPage;
  panel: TicketPanel;
  openBoard: () => Promise<void>;
};

export const test = base.extend<Fixtures>({
  api: async ({ request }, use) => {
    await use(new SprintyApi(request));
  },
  owner: async ({ api }, use) => {
    await use(await api.register('Olivia Owner'));
  },
  project: async ({ api, owner }, use) => {
    await use(await api.createProject(owner, 'QA Project', 'QAP'));
  },
  board: async ({ page }, use) => {
    await use(new BoardPage(page));
  },
  panel: async ({ page }, use) => {
    await use(new TicketPanel(page));
  },
  // Signs the owner in and opens the project's board
  openBoard: async ({ page, api, owner, project, board }, use) => {
    await use(async () => {
      await signIn(page, api, owner);
      await board.goto(boardUrl(owner, project), project.name);
    });
  },
});

export { expect } from '@playwright/test';
