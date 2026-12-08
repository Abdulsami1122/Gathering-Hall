import { env } from "../config/env.js";

/** Brand-styled, email-client-safe HTML (tables + inline styles). */

export interface SupportContacts {
  supportEmail?: string;
  supportPhone?: string;
  supportWhatsApp?: string;
}

const esc = (s: string) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function formatPkDate(d: Date): string {
  return d.toLocaleString("en-GB", {
    timeZone: "Asia/Karachi",
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const loginUrl = () => `${env.FRONTEND_URL.replace(/\/$/, "")}/login`;

function waLink(raw?: string): string | null {
  if (!raw) return null;
  let d = raw.replace(/[^0-9]/g, "");
  if (!d) return null;
  if (d.startsWith("00")) d = d.slice(2);
  else if (d.startsWith("0")) d = `92${d.slice(1)}`;
  return `https://wa.me/${d}`;
}

function layout(opts: { preheader: string; heading: string; body: string; cta?: { label: string; url: string }; support?: SupportContacts }): string {
  const s = opts.support || {};
  const wa = waLink(s.supportWhatsApp);
  const supportLine = [
    s.supportEmail ? `Email: <a href="mailto:${esc(s.supportEmail)}" style="color:#1e382b">${esc(s.supportEmail)}</a>` : "",
    wa ? `WhatsApp: <a href="${wa}" style="color:#1e382b">${esc(s.supportWhatsApp!)}</a>` : "",
    s.supportPhone && s.supportPhone !== s.supportWhatsApp ? `Phone: ${esc(s.supportPhone)}` : "",
  ]
    .filter(Boolean)
    .join(" &nbsp;·&nbsp; ");

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(opts.heading)}</title></head>
<body style="margin:0;padding:0;background:#f5f0e8;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#1f2421">
<span style="display:none;max-height:0;overflow:hidden">${esc(opts.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f0e8;padding:24px 12px">
<tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e5ded4;border-radius:16px;overflow:hidden">
    <tr><td style="background:#1e382b;padding:20px 28px">
      <span style="color:#fbbf24;font-size:12px;font-weight:700;letter-spacing:4px">CHAMKANI</span>
      <span style="color:#fde68a;font-size:12px;letter-spacing:3px">&nbsp;•&nbsp;GATHERING HALL</span>
    </td></tr>
    <tr><td style="padding:28px">
      <h1 style="margin:0 0 14px;font-size:22px;line-height:1.3;color:#1f2421">${esc(opts.heading)}</h1>
      <div style="font-size:15px;line-height:1.6;color:#4b5563">${opts.body}</div>
      ${
        opts.cta
          ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 4px"><tr><td style="background:#1e382b;border-radius:999px">
              <a href="${opts.cta.url}" style="display:inline-block;padding:12px 26px;color:#ffffff;font-weight:700;font-size:14px;text-decoration:none">${esc(opts.cta.label)}</a>
            </td></tr></table>`
          : ""
      }
    </td></tr>
    <tr><td style="padding:16px 28px;border-top:1px solid #efe9e0;font-size:12px;color:#7a6f60;line-height:1.6">
      ${supportLine ? `Need help? ${supportLine}<br>` : ""}
      You are receiving this email because an account was created with this address on Chamkani Gathering Hall.
    </td></tr>
  </table>
</td></tr>
</table>
</body></html>`;
}

const p = (t: string) => `<p style="margin:0 0 12px">${t}</p>`;

export function trialWelcomeEmail(name: string, trialEndsAt: Date, support?: SupportContacts) {
  const ends = formatPkDate(trialEndsAt);
  return {
    subject: "Welcome to Chamkani Gathering Hall: your 7-day free trial has started",
    html: layout({
      preheader: `Your free trial is active until ${ends}.`,
      heading: `Welcome, ${name}!`,
      body:
        p("Your hall management account is ready and your <strong>7-day free trial</strong> has started.") +
        p(`You can use every feature, including bookings, the availability calendar, customer ledgers, receipts and income reports, until <strong>${esc(ends)}</strong> (Pakistan time).`) +
        p("Sign in with the email and password you just created to set up your hall."),
      cta: { label: "Sign in to your dashboard", url: loginUrl() },
      support,
    }),
    text: `Welcome, ${name}!\n\nYour 7-day free trial has started and is active until ${ends} (Pakistan time).\nSign in: ${loginUrl()}\n`,
  };
}

export function trialEndingEmail(name: string, trialEndsAt: Date, support?: SupportContacts) {
  const ends = formatPkDate(trialEndsAt);
  return {
    subject: "Your free trial ends tomorrow",
    html: layout({
      preheader: `Your trial ends on ${ends}.`,
      heading: `${name}, your free trial ends soon`,
      body:
        p(`Your 7-day free trial ends on <strong>${esc(ends)}</strong> (Pakistan time).`) +
        p("To keep managing your bookings, payments and reports without interruption, pick a plan or contact us on WhatsApp. Open <em>View plans</em> on the sign-in page or the trial badge in your dashboard."),
      cta: { label: "View plans", url: loginUrl() },
      support,
    }),
    text: `${name}, your free trial ends on ${ends} (Pakistan time). View plans: ${loginUrl()}\n`,
  };
}

export function trialExpiredEmail(name: string, support?: SupportContacts) {
  return {
    subject: "Your free trial has ended",
    html: layout({
      preheader: "Choose a plan to continue.",
      heading: `${name}, your free trial has ended`,
      body:
        p("Thank you for trying Chamkani Gathering Hall. Your 7-day free trial has now ended.") +
        p("Your data is safe. Choose a plan or message us on WhatsApp and we'll help you continue right away."),
      cta: { label: "Choose a plan", url: loginUrl() },
      support,
    }),
    text: `${name}, your 7-day free trial has ended. Your data is safe. Choose a plan: ${loginUrl()}\n`,
  };
}

export function adminNewSignupEmail(owner: { name: string; email: string; phone: string | null; createdAt: Date; trialEndsAt: Date | null }) {
  const rows = [
    ["Name", owner.name],
    ["Email", owner.email],
    ["Phone", owner.phone || "—"],
    ["Signed up", formatPkDate(owner.createdAt)],
    ["Free trial ends", owner.trialEndsAt ? formatPkDate(owner.trialEndsAt) : "No trial"],
  ]
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 0;color:#7a6f60;width:130px">${esc(k)}</td><td style="padding:6px 0;color:#1f2421;font-weight:600">${esc(v)}</td></tr>`
    )
    .join("");
  const adminUrl = `${env.FRONTEND_URL.replace(/\/$/, "")}/super-admin/access`;
  return {
    subject: `New owner signed up: ${owner.name}`,
    html: layout({
      preheader: `${owner.name} (${owner.email}) just created an account.`,
      heading: "New owner signed up",
      body:
        p(`<strong>${esc(owner.name)}</strong> just created an account${owner.trialEndsAt ? " and started the 7-day free trial" : ""}.`) +
        `<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:14px;margin:6px 0 4px">${rows}</table>`,
      cta: { label: "Open Owner Access", url: adminUrl },
    }),
    text: `New owner signed up: ${owner.name} <${owner.email}>, phone ${owner.phone || "-"}. Trial ends: ${
      owner.trialEndsAt ? formatPkDate(owner.trialEndsAt) : "no trial"
    }. ${adminUrl}\n`,
  };
}
