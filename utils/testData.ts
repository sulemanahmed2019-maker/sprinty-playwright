// Every run signs up a brand-new user, so the email must be unique.
// Date.now() is the current time in milliseconds, so it is different on every run.
export function uniqueEmail(prefix = 'qa'): string {
  return `${prefix}+${Date.now()}@example.com`;
}
