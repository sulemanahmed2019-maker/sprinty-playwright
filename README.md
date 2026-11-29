# Sprinty Playwright tests

End-to-end tests for [Sprinty](http://localhost:3000), a project management app, written with **Playwright + TypeScript** using the **Page Object Model**.

## What is covered

| Spec | What it checks |
|---|---|
| `tests/core-flow.spec.ts` | A new user signs up → creates a workspace → goes through onboarding → creates a project → creates a ticket → assigns it → moves it to In Progress → comments → closes it (Done). |
| `tests/login.spec.ts` | An existing user can log in and lands on the dashboard. |

The core flow is split into `test.step`s, so the HTML report shows exactly which stage failed.

## Project structure

```
pages/            Page objects: one class per page, holding locators and actions
  LoginPage.ts
  RegisterPage.ts      /register (email screen + account screen)
  OnboardingPage.ts    /onboarding steps 1–5
  BoardPage.ts         project board + "New ticket" dialog
  TicketPanel.ts       ticket side panel: assign, status, comment, close
tests/            Test scenarios that combine page-object methods
utils/testData.ts Unique test data (a new email per run)
.github/workflows/playwright.yml   CI pipeline
```

## Design decisions

- **Page Object Model.** Tests describe *what* the user does; page classes know *how* (locators). When the UI changes, only one class changes.
- **User-facing locators.** `getByRole` and `getByLabel` instead of CSS classes, so tests survive restyling and also check accessibility.
- **Unique data per run.** Signup uses `qa+<timestamp>@example.com`, so tests never collide with earlier runs.
- **Configurable environment.** `baseURL` comes from the `BASE_URL` env variable (default `http://localhost:3000`), so the same tests run locally and in CI against a hosted environment.
- **Timeouts tuned to the environment.** The local dev server is slow on first page loads, so the `expect` timeout is 10s and navigation is 60s. Tests run one at a time (`workers: 1`) because the local API serves one request at a time.

## Run locally

Start Sprinty first (http://localhost:3000), then:

```bash
npm ci
npx playwright install
npx playwright test --project=chromium       # all tests, Chromium
npx playwright test tests/core-flow.spec.ts  # just the core flow
npx playwright show-report                   # open the HTML report
```

Against another environment:

```bash
BASE_URL=https://staging.example.com npx playwright test       # bash
$env:BASE_URL="https://staging.example.com"; npx playwright test   # PowerShell
```

## CI (GitHub Actions)

`.github/workflows/playwright.yml` runs on every push to `main`, and on demand from the Actions tab.

There's no shared staging environment yet, so the job runs on a **self-hosted GitHub Actions runner** on the tester's machine, where Sprinty runs locally. It:

1. Checks that Sprinty answers at `BASE_URL` (default `http://localhost:3000`) and fails with a clear message if it doesn't.
2. Installs dependencies (`npm ci`) and Chromium.
3. Runs the suite.
4. Uploads the HTML report (with screenshots and traces of failures) as a build artifact.

There's deliberately no `pull_request` trigger, so code from outside PRs never runs on the self-hosted machine. Once a staging URL exists, moving to GitHub-hosted runners means `runs-on: ubuntu-latest` plus a `BASE_URL` repository variable.

In CI, failed tests retry up to 2 times, and `test.only` fails the build (`forbidOnly`).
