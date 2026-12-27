import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import nodemailer from "nodemailer";

const smtp = process.env.SMTP_URL
  ? nodemailer.createTransport({
      // Keep everything in this one object. A second argument sets message defaults, so
      // connection settings there are ignored.
      url: process.env.SMTP_URL,
      // Refuse to send if the mail server does not offer encryption.
      requireTLS: true,
      // Without limits, one unreachable server holds up every other message for minutes.
      connectionTimeout: 20000,
      greetingTimeout: 20000,
      socketTimeout: 60000,
    })
  : null;
export const localMail = !smtp;
export async function mail(to, subject, text, html, attachments) {
  if (smtp) {
    // People should see the company name, not just a mailbox address.
    const from = process.env.MAIL_FROM?.includes("<")
      ? process.env.MAIL_FROM
      : "PalC Networks <" + process.env.MAIL_FROM + ">";
    return smtp.sendMail({
      from,
      to,
      subject,
      text,
      ...(html ? { html } : {}),
      ...(attachments ? { attachments } : {}),
    });
  }
  const directory = process.env.LOCAL_MAIL_DIR || "local-mail";
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  // Saved messages should preview in a browser, so attached images are inlined.
  let preview = html || "";
  for (const a of attachments || [])
    if (a.cid)
      preview = preview.replaceAll(
        "cid:" + a.cid,
        "data:image/png;base64," + readFileSync(a.path).toString("base64"),
      );
  writeFileSync(
    directory + "/" + Date.now() + "-" + randomUUID() + ".txt",
    [to, subject, text, preview].filter(Boolean).join("\n\n"),
    { mode: 0o600 },
  );
}
export const validEmail = (email) =>
  email.length <= 254 && /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email);
