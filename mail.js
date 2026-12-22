import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import nodemailer from "nodemailer";

const smtp = process.env.SMTP_URL
  ? nodemailer.createTransport(process.env.SMTP_URL, { requireTLS: true })
  : null;
export const localMail = !smtp;
export async function mail(to, subject, text) {
  if (smtp)
    return smtp.sendMail({ from: process.env.MAIL_FROM, to, subject, text });
  const directory = process.env.LOCAL_MAIL_DIR || "local-mail";
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  writeFileSync(
    directory + "/" + Date.now() + "-" + randomUUID() + ".txt",
    [to, subject, text].join("\n\n"),
    { mode: 0o600 },
  );
}
export const validEmail = (email) =>
  email.length <= 254 && /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email);
