import * as fs from 'fs';
import * as crypto from 'crypto';
import { expect } from '@playwright/test';

// Locally Sprinty "sends" email by writing it to its log (MAIL_MAILER=log). The tests read the real
// emails from there and open the real links in them, the way a person would from their inbox.
const BACKEND = process.env.SPRINTY_BACKEND || 'C:/Users/sulem/Projects/sprinty/backend';
export const MAIL_LOG = process.env.SPRINTY_MAIL_LOG || `${BACKEND}/storage/logs/laravel.log`;

// Where the log ends right now: only emails written after this point are looked at.
export function mailMark(): number {
  return fs.existsSync(MAIL_LOG) ? fs.statSync(MAIL_LOG).size : 0;
}

function readSince(offset: number): string {
  const size = fs.statSync(MAIL_LOG).size;
  if (size <= offset) return '';
  const buf = Buffer.alloc(size - offset);
  const fd = fs.openSync(MAIL_LOG, 'r');
  try { fs.readSync(fd, buf, 0, buf.length, offset); } finally { fs.closeSync(fd); }
  return buf.toString('utf8');
}

// Each logged email starts with a "From:" header line. Undo the quoted-printable line wrapping and HTML escaping.
function emailsSince(offset: number): { to: string; subject: string; body: string }[] {
  return readSince(offset)
    .split(/local\.DEBUG: (?=From: )/)
    .slice(1)
    .map((raw) => {
      const body = raw.replace(/=\r?\n/g, '').replace(/=3D/g, '=').replace(/&amp;/g, '&');
      return {
        to: (body.match(/^To: (.*)$/m)?.[1] ?? '').trim().toLowerCase(),
        subject: (body.match(/^Subject: (.*)$/m)?.[1] ?? '').trim(),
        body,
      };
    });
}

// Waits for an email to this address and returns the first link in it that matches.
export async function linkFromEmail(since: number, to: string, link: RegExp, timeout = 30_000): Promise<string> {
  let found = '';
  await expect.poll(() => {
    const mails = emailsSince(since).filter((m) => m.to.includes(to.toLowerCase()));
    for (const m of mails.reverse()) {
      const hit = m.body.match(link);
      if (hit) { found = hit[0]; return true; }
    }
    return false;
  }, { message: `an email to ${to} with a link like ${link}`, timeout }).toBe(true);
  return found;
}

export function emailsTo(since: number, to: string) {
  return emailsSince(since).filter((m) => m.to.includes(to.toLowerCase()));
}

export const RESET_LINK = /https?:\/\/[^\s"'<>]*\/reset-password\?token=[^\s"'<>]+/;
export const VERIFY_LINK = /https?:\/\/[^\s"'<>]*\/verify-email\?id=[^\s"'<>]+/;

// Only for the "expired link" case: a confirmation link signed the same way Sprinty signs it, with a past expiry.
export function signedVerifyLink(userId: number, email: string, expires: number): string {
  const env = fs.readFileSync(`${BACKEND}/.env`, 'utf8');
  const key = env.match(/^APP_KEY=(.*)$/m)?.[1]?.trim().replace(/^"|"$/g, '') ?? '';
  const signature = crypto.createHmac('sha256', key).update(`verify-email|${userId}|${email.toLowerCase()}|${expires}`).digest('hex');
  return `/verify-email?id=${userId}&expires=${expires}&signature=${signature}`;
}
