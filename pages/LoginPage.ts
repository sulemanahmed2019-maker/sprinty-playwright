import { expect, Page } from "@playwright/test"

// /login is two screens now: the email ("Continue"), then the password ("Sign in").
export class LoginPage {
  constructor(private page: Page) {}

  async goto() {
    await this.page.goto("/login");
    await expect(this.page).toHaveURL(/login/);
  }

  // Screen 1. On a cold dev server the form can render before React hydrates and lose what was typed,
  // so retry until the page reacts (either the password screen or an error shows up).
  async enterEmail(email: string) {
    await expect(async () => {
      await this.page.getByLabel("Email").fill(email);
      await this.page.getByRole("button", { name: "Continue" }).click();
      await expect(
        this.page.getByLabel("Password", { exact: true }).or(this.page.locator('#email[aria-invalid="true"]'))
      ).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 60_000 });
  }

  // Screen 2
  async enterPassword(password: string) {
    await this.page.getByLabel("Password", { exact: true }).fill(password);
    await this.page.getByRole("button", { name: "Sign in" }).click();
  }

  async login(email: string, password: string) {
    await this.enterEmail(email);
    await this.enterPassword(password);
  }

  async expectLoggedIn() {
    await expect(this.page).toHaveURL(/dashboard/, { timeout: 60_000 });
  }

  async expectError(message: string) {
    await expect(this.page.getByRole("main").getByText(message)).toBeVisible();
    await expect(this.page).not.toHaveURL(/dashboard/);
  }
}
