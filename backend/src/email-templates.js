import { fileURLToPath } from "node:url";
import { escape } from "html-escaper";

// The logo travels with the message as an inline image. The local mail folder
// inlines it as a data URI so saved messages preview without a mail client.
export const logo = {
  filename: "palc-logo.png",
  path: fileURLToPath(new URL("../../frontend/public/palc-email-logo.png", import.meta.url)),
  cid: "palc-logo",
};

// Colours follow the portal theme.
const navy = "#10121b";
const card = "#161927";
const line = "#272c40";
const blue = "#4264ff";
const mint = "#59e6b2";
const ink = "#f6f7fb";
const muted = "#a5aec2";

function layout(title, lead, body, footer) {
  return `<!doctype html>
<html lang="en">
<body style="margin:0;padding:0;background:${navy};">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${navy};padding:32px 16px;">
<tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:${card};border:1px solid ${line};border-top:3px solid ${blue};border-radius:12px;font-family:'Segoe UI',Arial,Helvetica,sans-serif;">
<tr><td style="padding:28px 32px 8px 32px;">
  <img src="cid:palc-logo" alt="PalC Networks" width="150" style="display:block;width:150px;max-width:60%;height:auto;">
  <div style="font-size:11px;letter-spacing:1px;color:${muted};margin-top:6px;">Employee training portal</div>
  <h1 style="margin:20px 0 8px 0;font-size:22px;line-height:1.3;color:${ink};font-weight:600;">${title}</h1>
  <p style="margin:0 0 18px 0;font-size:14px;line-height:1.6;color:${muted};">${lead}</p>
</td></tr>
<tr><td style="padding:0 32px 28px 32px;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
  <tr><td style="border-top:1px solid ${line};padding-top:18px;font-size:14px;line-height:1.7;color:${ink};">
  ${body}
  </td></tr></table>
</td></tr>
<tr><td style="padding:16px 32px;background:#0b0d14;border-radius:0 0 12px 12px;border-top:1px solid ${line};">
  <p style="margin:0;font-size:11px;line-height:1.6;color:${muted};">${footer}</p>
</td></tr>
</table>
<p style="margin:16px 0 0 0;font-size:11px;color:#6d7387;font-family:'Segoe UI',Arial,sans-serif;">PalC Networks · Employee training portal · This is an automated message.</p>
</td></tr>
</table>
</body>
</html>`;
}

const hello = (name, id) => (name ? "Hello " + name + "," : "Hello " + id + ",");

export function registrationCodeEmail({ name, id, code }) {
  const subject = "PalC Networks training · Your registration OTP";
  const text = [
    "Dear " + (name || id) + ",",
    "",
    "To verify your email address, please use the following One Time Password (OTP): " + code,
    "",
    "Your registration code is " + code + ". It expires in 10 minutes. Do not share it.",
    "",
    "Regards,",
    "PalC Networks",
  ].join("\n");
  const digits = String(code)
    .split("")
    .map(
      (digit) =>
        `<td style="padding:0 3px;"><div style="width:34px;padding:10px 0;text-align:center;background:#0d1120;border:1px solid ${line};border-radius:8px;font-size:22px;font-weight:700;color:${ink};">${digit}</div></td>`,
    )
    .join("");
  const html = `<!doctype html>
<html lang="en">
<body style="margin:0;padding:0;background:${navy};">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${navy};padding:32px 16px;">
<tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:${card};border:1px solid ${line};border-top:3px solid ${blue};border-radius:12px;font-family:'Segoe UI',Arial,Helvetica,sans-serif;">
<tr><td style="padding:24px 32px 20px 32px;">
  <p style="margin:0 0 12px 0;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:${muted};">Code requested</p>
  <table role="presentation" cellspacing="0" cellpadding="0"><tr>${digits}</tr></table>
</td></tr>
<tr><td style="padding:0 32px;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="border-top:1px solid ${line};"></td></tr></table>
</td></tr>
<tr><td style="padding:24px 32px 8px 32px;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
  <tr>
    <td valign="middle" style="font-size:20px;font-weight:600;color:${ink};">Training OTP</td>
    <td valign="middle" align="right" style="width:130px;"><img src="cid:palc-logo" alt="PalC Networks" width="120" style="display:block;width:120px;height:auto;"></td>
  </tr>
  </table>
</td></tr>
<tr><td style="padding:0 32px 28px 32px;font-size:14px;line-height:1.7;color:${ink};">
  <p style="margin:0 0 14px 0;">Dear ${escape(name || id)},</p>
  <p style="margin:0 0 14px 0;">To verify your email address, please use the following One Time Password (OTP):</p>
  <p style="margin:0 0 6px 0;font-size:30px;font-weight:700;letter-spacing:6px;color:${ink};">${code}</p>
  <p style="margin:0 0 18px 0;color:${muted};font-size:13px;">This OTP is valid for <strong style="color:${ink};">10 minutes</strong>. Do not share it with anyone.</p>
  <p style="margin:0;">Regards,<br>PalC Networks</p>
</td></tr>
<tr><td style="padding:16px 32px;background:#0b0d14;border-radius:0 0 12px 12px;border-top:1px solid ${line};">
  <p style="margin:0;font-size:11px;line-height:1.6;color:${muted};">You are receiving this because this address was entered during first-time registration for the PalC training portal. If you did not request it, ignore this message.</p>
</td></tr>
</table>
<p style="margin:16px 0 0 0;font-size:11px;color:#6d7387;font-family:'Segoe UI',Arial,sans-serif;">PalC Networks · Employee training portal · This is an automated message.</p>
</td></tr>
</table>
</body>
</html>`;
  return { subject, text, html, attachments: [logo] };
}

export function registrationReceivedEmail({ name, id }) {
  const subject = "PalC Networks training · We received your registration";
  const text = [
    hello(name, id),
    "",
    "Your registration request for the PalC Networks training portal has been received.",
    "Employee ID: " + id,
    "",
    "An administrator will verify your identity. Once it is approved you can sign in with your employee ID and the password you chose.",
    "",
    "If you did not request this, please contact your administrator.",
  ].join("\n");
  const body = `
    <p style="margin:0 0 10px 0;">${escape(hello(name, id))}</p>
    <p style="margin:0 0 16px 0;">Your registration request for the <strong>PalC Networks training portal</strong> has been received.</p>
    <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 16px 0;">
      <tr><td style="font-size:12px;color:${muted};padding-right:16px;">Employee ID</td><td style="font-size:13px;color:${ink};font-weight:600;">${escape(id)}</td></tr>
    </table>
    <p style="margin:0 0 8px 0;">An administrator will verify your identity. Once it is <strong>approved</strong>, you can sign in with your employee ID and the password you chose.</p>
    <p style="margin:0;color:${muted};font-size:13px;">If you did not request this, please contact your administrator.</p>`;
  return {
    subject,
    text,
    html: layout("Registration received", "Your request is waiting for administrator approval.", body, "You are receiving this because your email was entered during first-time registration for the PalC training portal."),
    attachments: [logo],
  };
}

export function registrationApprovedEmail({ name, id }) {
  const subject = "PalC Networks training · Your account is approved";
  const text = [
    hello(name, id),
    "",
    "Your registration for the PalC Networks training portal has been approved.",
    "Employee ID: " + id,
    "",
    "Sign in with your employee ID and the password you chose. Your seven-day training deadline starts when you begin the course.",
    "",
    "If you did not request this, please contact your administrator.",
  ].join("\n");
  const body = `
    <p style="margin:0 0 10px 0;">${escape(hello(name, id))}</p>
    <p style="margin:0 0 16px 0;">Your registration for the <strong>PalC Networks training portal</strong> has been <strong style="color:${mint};">approved</strong>.</p>
    <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 16px 0;">
      <tr><td style="font-size:12px;color:${muted};padding-right:16px;">Employee ID</td><td style="font-size:13px;color:${ink};font-weight:600;">${escape(id)}</td></tr>
    </table>
    <p style="margin:0 0 8px 0;">Sign in with your employee ID and the password you chose. Your <strong>seven-day training deadline</strong> starts when you begin the course.</p>
    <p style="margin:0;color:${muted};font-size:13px;">If you did not request this, please contact your administrator.</p>`;
  return {
    subject,
    text,
    html: layout("You're approved", "You can now sign in and start your training.", body, "You are receiving this because your registration was approved for the PalC training portal."),
    attachments: [logo],
  };
}
