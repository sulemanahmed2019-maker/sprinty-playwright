import { expect, Page } from '@playwright/test';

// /forgot-password: one email field and "Send reset link".
export class ForgotPasswordPage {
  constructor(private page: Page) {}

  async goto() {
    await this.page.goto('/forgot-password');
    await expect(this.page.getByRole('heading', { name: 'Reset your password' })).toBeVisible({ timeout: 60_000 });
  }

  emailField() {
    return this.page.getByLabel('Email');
  }

  sendButton() {
    return this.page.getByRole('button', { name: /Send reset link/ });
  }

  async request(email: string) {
    // On a cold dev server the form can render before React hydrates; retry until the page answers
    await expect(async () => {
      await this.emailField().fill(email);
      await this.sendButton().click();
      await expect(this.page.getByText('Check your email for a link.')).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 60_000 });
  }
}

// /reset-password?token=…&email=…: "Choose a new password", one field, "Save and sign in".
export class ResetPasswordPage {
  constructor(private page: Page) {}

  async open(link: string) {
    await this.page.goto(link.replace(/^https?:\/\/[^/]+/, ''));
    await expect(this.page.getByRole('heading', { name: 'Choose a new password' })).toBeVisible({ timeout: 60_000 });
  }

  passwordField() {
    return this.page.getByLabel('New password');
  }

  async save(password: string) {
    await this.passwordField().fill(password);
    await this.page.getByRole('button', { name: /Save and sign in/ }).click();
  }

  async expectError(message: string | RegExp) {
    await expect(this.page.getByText(message)).toBeVisible({ timeout: 15_000 });
    await expect(this.page).toHaveURL(/reset-password/);
  }
}

// /verify-email?id=…&expires=…&signature=…: confirms on open, then shows the result.
export class VerifyEmailPage {
  constructor(private page: Page) {}

  async open(link: string) {
    await this.page.goto(link.replace(/^https?:\/\/[^/]+/, ''));
  }

  async expectResult(title: string | RegExp) {
    await expect(this.page.getByRole('heading', { name: title })).toBeVisible({ timeout: 60_000 });
  }
}
