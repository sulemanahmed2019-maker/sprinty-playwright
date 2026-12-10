# Sprinty Playwright tests

[![Checks](https://github.com/sulemanahmed2019-maker/sprinty-playwright/actions/workflows/checks.yml/badge.svg)](https://github.com/sulemanahmed2019-maker/sprinty-playwright/actions/workflows/checks.yml)

End-to-end tests for [Sprinty](http://localhost:3000), a project management app, written with **Playwright + TypeScript** using the **Page Object Model**.

## What is covered

| Spec | What it checks |
|---|---|
| `tests/core-flow.spec.ts` | A new user signs up → creates a workspace → goes through onboarding → creates a project → creates a ticket → assigns it → moves it to In Progress → comments → closes it (Done). |
| `tests/login.spec.ts` | An existing user can log in and lands on the dashboard. |
| `tests/auth/login-negative.spec.ts` | Wrong password, unknown email, bad or empty email, empty password, Change link, case and spaces in the email, password case, show/hide password. |
| `tests/auth/signup.spec.ts` | Bad, empty and already-used emails, the error clearing, short password, 8-character boundary, required name, strength hint, default workspace name. |
| `tests/auth/session.spec.ts` | Sign-out ends the session, the old token stops working, protected pages need a session, fake tokens are refused, redirect back after login. |
| `tests/workspace/onboarding.spec.ts` | Inviting teammates (one, several, invalid, empty, duplicates, own email, remove, Admin role), Skip and Back, naming the first project. |
| `tests/workspace/projects.spec.ts` | Creating a project, key suggestion and cleanup, Create disabled without a name, taken keys, the first ticket is KEY-1. |
| `tests/workspace/members.spec.ts` | Inviting new and existing people, refusing members and bad emails, changing roles, an invited member seeing the shared project. |
| `tests/tickets/create-ticket.spec.ts` | Ticket keys, empty titles, Cancel and Escape, Add another, special characters and HTML, the 500-character title limit. |
| `tests/tickets/workflow.spec.ts` | Every status change (forward, back, reopen, Blocked, Backlog) and assigning, reassigning and searching people. |
| `tests/tickets/comments.spec.ts` | Adding, ordering, filtering, empty and long comments, HTML not run, editing and deleting your own comment. |
| `tests/tickets/edit-delete-ticket.spec.ts` | Rename, empty title, priority, deep links, cancelling and confirming a delete. |
| `tests/roles/permissions.spec.ts` | What a developer and a client (viewer) can and can't do, in the UI and the API, and what an outsider or a signed-out visitor gets. |
| `tests/sprints/sprints.spec.ts` | Creating, starting, completing (all three carry-over choices), renaming and deleting sprints, moving tickets between sprints and the backlog, API limits, developer access. |
| `tests/auth/password-reset.spec.ts` | Reset links from the real email, unknown and differently-cased emails, short passwords, one-time, tampered and replaced links. |
| `tests/auth/email-confirmation.spec.ts` | Confirming the sign-up email signed in and out, already-confirmed, tampered, incomplete and expired links. |
| `tests/workspace/invitations.spec.ts` | Accepting email invitations (wrong account, used, cancelled, made-up) and shared invite links (join, turned off, replaced, who may make them). |
| `tests/planning/planning.spec.ts` | Ticket fields used for planning: labels, estimates, epics, due dates, subtasks, relations, attachments, bulk edit, trash and restore, and the limits on each. |
| `tests/workspace/search-notifications.spec.ts` | Ctrl+K search (by title and key, no match, other workspaces, the search page, short and wildcard queries) and notifications (assignments, mentions, read, mark all read, filters, archive, someone else's, email settings). |
| `tests/settings/settings.spec.ts` | Workspace settings, ownership transfer, deleting workspaces and projects, board columns, password change, profile, preferences and deleting your account, with who may do each. |
| `tests/sharing/sharing.spec.ts` | Public board links (view only, turned off, replaced, password, expiry, hidden tickets, who may share) and Client Rooms (Toolkit switch, creating rooms, client invite links that work once, removed clients, who may see rooms). |
| `tests/time/time-invoices.spec.ts` | Logging time (ticket panel, duration formats, timer, editing, who may change entries, projects with tracking off), weekly timesheets (cells, submit, recall, approve, send back, who may review) and invoices (Toolkit switch, totals and tax, send checks, paid, drafts, numbering, access). |
| `tests/docs/docs-threads.spec.ts` | Project Docs (adding, renaming, pinning, deleting, limits, who may read or add) and Threads (list, open, reply, resolve, order, editing and deleting messages, deleting threads, pins and reactions, client accounts, people not on the project). |
| `tests/platform/platform.spec.ts` | Billing (trial, extension, checkout checks, who may manage it), project analytics (counts, filters, team hours, access), the admin console staying closed to normal accounts, and the public site (home, pricing, main pages, 404, blog, sitemap). |

Tests named "Known bug" use `test.fail`: they describe the right behaviour, are expected to fail until the bug is fixed, and keep the run green meanwhile. Tests that cannot run until a known bug is fixed are skipped and say why.

The core flow is split into `test.step`s, so the HTML report shows exactly which stage failed.

## Project structure

```
pages/            Page objects: one class per page, holding locators and actions
  LoginPage.ts
  RegisterPage.ts      /register (email screen + account screen)
  OnboardingPage.ts    /onboarding steps 1–5
  BoardPage.ts         project board + "New ticket" dialog
  TicketPanel.ts       ticket side panel: assign, status, priority, comment, delete
  SidebarNav.ts        sidebar: new project dialog, workspace switcher, sign out
  MembersPage.ts       Settings > People: invite, roles
  PlanPage.ts          Plan page: sprints, backlog, start/complete/rename/delete dialogs
  RecoveryPages.ts     forgot password, reset password, confirm email
  InvitePage.ts        accepting an emailed invitation or a shared invite link
  TicketDetails.ts     ticket panel fields: labels, estimate, epic, due date, subtasks, relations, attachments
  HeaderTools.ts       the top bar: Ctrl+K search palette and the notifications bell
  SharingPages.ts      a public board link and a client's Client Room, as visitors see them
tests/            Test scenarios that combine page-object methods
utils/testData.ts Unique test data (a new email per run)
utils/api.ts      Sets up users, members, projects and tickets through the API; signs in without the UI
utils/fixtures.ts Fixtures: a fresh owner, project and opened board for each test
utils/mail.ts     Reads the emails the local app writes to its log (MAIL_MAILER=log), to open real reset, confirm and invite links
.github/workflows/checks.yml      CI on GitHub-hosted runners: type check + load every spec
.github/workflows/e2e-local.yml   Full E2E run on a self-hosted runner, started by hand
```

## Design decisions

- **Page Object Model.** Tests describe *what* the user does; page classes know *how* (locators). When the UI changes, only one class changes.
- **User-facing locators.** `getByRole` and `getByLabel` instead of CSS classes, so tests survive restyling and also check accessibility.
- **Unique data per run.** Signup uses `qa+<timestamp>@example.com`, so tests never collide with earlier runs.
- **Configurable environment.** `baseURL` comes from the `BASE_URL` env variable (default `http://localhost:3000`), so the same tests run locally and in CI against a hosted environment.
- **Setup through the API.** Each test creates its own owner, project and tickets through the API, so it only clicks through the part it is testing and never depends on another test.
- **Timeouts tuned to the environment.** The local dev server is slow on first page loads, so the `expect` timeout is 10s, navigation is 60s and a test may take 3 minutes. Tests run one at a time (`workers: 1`) because the local API serves one request at a time.

## Run locally

Start Sprinty first (http://localhost:3000), then:

```bash
npm ci
npx playwright install
npm test                                     # all tests, Chromium
npm run typecheck                            # TypeScript check, no browser needed
npx playwright test tests/core-flow.spec.ts  # just the core flow
npx playwright show-report                   # open the HTML report
```

Against another environment:

```bash
BASE_URL=https://staging.example.com npx playwright test       # bash
$env:BASE_URL="https://staging.example.com"; npx playwright test   # PowerShell
```

## CI (GitHub Actions)

There are two workflows, because Sprinty has no shared staging environment that GitHub-hosted runners could reach.

**`checks.yml`** runs on every push and pull request on `ubuntu-latest`. It installs dependencies, type-checks the project (`tsc --noEmit`), and has Playwright load every spec and list the tests. Broken imports, type errors and specs that fail to load are caught before anyone runs the suite.

**`e2e-local.yml`** runs the full browser suite. It runs on a **self-hosted runner** on the tester's machine, where Sprinty runs locally, and is started by hand from the Actions tab. It:

1. Checks that Sprinty answers at `BASE_URL` (default `http://localhost:3000`) and fails with a clear message if it doesn't.
2. Installs dependencies (`npm ci`) and Chromium.
3. Runs the suite.
4. Uploads the HTML report (with screenshots and traces of failures) as a build artifact.

It has no `push` or `pull_request` trigger, so it never sits waiting for a machine that's switched off, and code from outside PRs never runs on the self-hosted machine. Once a staging URL exists, it becomes `runs-on: ubuntu-latest` plus a `BASE_URL` repository variable, and can run on every push.

In CI, failed tests retry up to 2 times, and `test.only` fails the build (`forbidOnly`).
