import nodemailer from 'nodemailer';
import { readFileSync } from 'node:fs';
import { config } from './config.js';
import { db, now } from './db.js';

const transport = config.smtp.host
  ? nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    })
  : null;

export const emailConfigured = () => Boolean(transport);

/**
 * Send an email. Every message is also written to the `outbox` table so the
 * owner can see what was sent (or what failed). Without SMTP settings the
 * message is printed to the server console instead — useful in development.
 */
export async function sendMail({ to, subject, text, replyTo }) {
  const row = db
    .prepare('INSERT INTO outbox (at, to_addr, subject, body) VALUES (?,?,?,?)')
    .run(now(), to, subject, text);
  const id = row.lastInsertRowid;

  if (!transport) {
    console.log(`\n[mail:console] To: ${to}\nSubject: ${subject}\n${text}\n`);
    db.prepare('UPDATE outbox SET error = ? WHERE id = ?').run('SMTP not configured — printed to server console', id);
    return { delivered: false };
  }
  try {
    await transport.sendMail({ from: config.smtp.from, to, subject, text, ...(replyTo ? { replyTo } : {}) });
    db.prepare('UPDATE outbox SET delivered = 1 WHERE id = ?').run(id);
    return { delivered: true };
  } catch (err) {
    console.error('[mail] delivery failed:', err.message);
    db.prepare('UPDATE outbox SET error = ? WHERE id = ?').run(String(err.message).slice(0, 500), id);
    return { delivered: false };
  }
}

const BRAND = JSON.parse(readFileSync(new URL('../shared/brand.json', import.meta.url), 'utf8'));
const NAME = BRAND.fullName;
const SIGNATURE = `\n—\n${NAME} · ${BRAND.slogan}\nSupporting biodiversity and native plants in ${BRAND.region}.`;

export const templates = {
  contactToOwner: (c) => ({
    subject: `[${BRAND.appName}] Contact form — ${c.subject}`,
    text: [
      `A new message was sent through the ${NAME} Contact Us form.`,
      '',
      `Name:     ${c.name}`,
      `Email:    ${c.email}`,
      `Topic:    ${c.subject}`,
      `Sent:     ${new Date(c.created_at).toLocaleString('en-US', { timeZone: 'America/Chicago' })} (Central)`,
      '',
      c.message,
      '',
      'Reply directly to this email to answer the sender.',
      SIGNATURE,
    ].join('\n'),
  }),
  contactReceived: (c) => ({
    subject: `${NAME} — we received your message`,
    text: `Hi ${c.name},\n\nThanks for contacting the ${NAME} team. We have your message about "${c.subject}" and will reply to this address.\n${SIGNATURE}`,
  }),
  /** New account: the link sets the password and signs the person in. */
  accountSetup: (name, link, hours) => ({
    subject: `${NAME} — set your password`,
    text: `Hi ${name},\n\nWelcome to ${NAME}. Set your password to activate your account (link valid for ${hours} hours):\n\n${link}\n\nIf you did not create this account, you can ignore this email.\n${SIGNATURE}`,
  }),
  /** Someone asked for a new account with an email that already has one. Sent instead of revealing that fact on the web. */
  accountExists: (name) => ({
    subject: `${NAME} — you already have an account`,
    text: `Hi ${name},\n\nSomeone tried to create a ${NAME} account with this email address, but one already exists. Sign in instead. If you have forgotten your password, use “Forgot password?” on the sign-in page.\n${SIGNATURE}`,
  }),
  passwordReset: (name, link, hours) => ({
    subject: `${NAME} — reset your password`,
    text: `Hi ${name},\n\nUse this link to choose a new password (valid for ${hours} hours):\n\n${link}\n\nIf you did not ask for this, you can ignore this email. Your password stays the same until you use the link.\n${SIGNATURE}`,
  }),
  ownerSetup: (link, hours) => ({
    subject: `${NAME} — set up your owner account`,
    text: `Your owner account for ${NAME} is ready. Set your password here (valid for ${hours} hours):\n\n${link}\n\nThe owner account manages the Pl@ntNet API keys, the invasive plant list and the activity log.\n${SIGNATURE}`,
  }),
};
