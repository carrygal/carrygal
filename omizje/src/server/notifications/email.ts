import "server-only";
import nodemailer, { type Transporter } from "nodemailer";

export type EmailMessage = { to: string; subject: string; text: string; html: string; replyTo?: string | null };

let transporter: Transporter | null = null;

export function emailConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);
}

function getTransporter() {
  if (!emailConfigured()) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: (process.env.SMTP_SECURE ?? "false") === "true",
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD ?? "" } : undefined,
    });
  }
  return transporter;
}

/** Sends one e-mail. Throws if no provider is configured or the provider rejects the message. */
export async function sendEmail(message: EmailMessage) {
  const t = getTransporter();
  if (!t) throw new Error("E-pošta ni nastavljena.");
  await t.sendMail({
    from: process.env.SMTP_FROM,
    to: message.to,
    subject: message.subject,
    text: message.text,
    html: message.html,
    replyTo: message.replyTo ?? undefined,
  });
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Minimal, client-safe HTML e-mail layout. */
export function renderEmail({ heading, eyebrow, paragraphs, cta, footer }: { heading: string; eyebrow?: string; paragraphs: string[]; cta?: { label: string; url: string }; footer?: string }) {
  const body = paragraphs.map((p) => `<p style="margin:0 0 14px;line-height:1.6;color:#3d3832">${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
  const button = cta
    ? `<p style="margin:22px 0"><a href="${esc(cta.url)}" style="display:inline-block;background:#264637;color:#fbf9f5;text-decoration:none;padding:11px 18px;border-radius:8px;font-weight:600">${esc(cta.label)}</a></p>`
    : "";
  const html = `<!doctype html><html lang="sl"><body style="margin:0;background:#f7f4ef;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;font-size:15px">
<div style="max-width:560px;margin:0 auto;padding:32px 20px">
<div style="font-family:Georgia,serif;font-size:20px;color:#1d1a16;margin-bottom:18px">Omizje</div>
<div style="background:#fff;border:1px solid #e7e1d8;border-radius:12px;padding:26px">
${eyebrow ? `<div style="font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#8f877c;margin-bottom:6px">${esc(eyebrow)}</div>` : ""}<h1 style="font-family:Georgia,serif;font-weight:500;font-size:22px;margin:0 0 16px;color:#1d1a16">${esc(heading)}</h1>
${body}${button}
</div>
${footer ? `<p style="color:#8f877c;font-size:12px;margin-top:16px;line-height:1.5">${esc(footer)}</p>` : ""}
</div></body></html>`;
  const text = [heading, "", ...paragraphs, cta ? `\n${cta.label}: ${cta.url}` : "", footer ? `\n—\n${footer}` : ""].join("\n");
  return { html, text };
}
