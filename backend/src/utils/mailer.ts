import nodemailer, { Transporter } from "nodemailer";
import { env } from "../config/env.js";
import { prisma } from "../config/prisma.js";

/**
 * Sends email through SMTP (Gmail). Email never blocks or breaks the request that triggered it:
 * failures are logged and recorded in the audit log, never thrown to the caller.
 */

let transporter: Transporter | null = null;

export function isMailConfigured(): boolean {
  return env.MAIL_MAILER === "log" || Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
}

function getTransporter(): Transporter {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE, // false on 587 = STARTTLS
      requireTLS: !env.SMTP_SECURE,
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    });
  }
  return transporter;
}

export function fromAddress(): string {
  return env.EMAIL_FROM || `Gathering Hall <${env.SMTP_USER}>`;
}

export function adminNotifyAddress(): string {
  return env.ADMIN_NOTIFY_EMAIL || env.SMTP_USER;
}

/** Checks the SMTP login once at startup so a wrong password is noticed immediately. */
export async function verifyMailer(): Promise<{ ok: boolean; message: string }> {
  if (env.MAIL_MAILER === "log") return { ok: true, message: "log mode (emails printed, not sent)" };
  if (!isMailConfigured()) return { ok: false, message: "SMTP_HOST / SMTP_USER / SMTP_PASS not set" };
  try {
    await getTransporter().verify();
    return { ok: true, message: `${env.SMTP_HOST}:${env.SMTP_PORT} as ${env.SMTP_USER}` };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Short name stored in the audit log, e.g. "TRIAL_WELCOME". */
  template: string;
  userId?: string | null;
}

export async function sendMail(msg: MailMessage): Promise<boolean> {
  if (!isMailConfigured()) {
    console.warn(`[mail] Not configured; skipped "${msg.template}" to ${msg.to}`);
    return false;
  }
  try {
    if (env.MAIL_MAILER === "log") {
      console.log(`[mail:log] ${msg.template} -> ${msg.to} | ${msg.subject}`);
    } else {
      await getTransporter().sendMail({
        from: fromAddress(),
        to: msg.to,
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
      });
    }
    await prisma.auditLog
      .create({ data: { userId: msg.userId ?? null, action: "EMAIL_SENT", details: { to: msg.to, template: msg.template } } })
      .catch(() => {});
    return true;
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    console.error(`[mail] Failed "${msg.template}" to ${msg.to}: ${reason}`);
    await prisma.auditLog
      .create({ data: { userId: msg.userId ?? null, action: "EMAIL_FAILED", details: { to: msg.to, template: msg.template, reason } } })
      .catch(() => {});
    return false;
  }
}

/** Fire-and-forget helper for request handlers. */
export function sendMailInBackground(msg: MailMessage): void {
  void sendMail(msg);
}
