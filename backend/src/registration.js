import { randomInt, randomUUID, randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";
import { mail, validEmail } from "./mail.js";
import {
  registrationCodeEmail,
  registrationReceivedEmail,
  registrationApprovedEmail,
} from "./email-templates.js";

const derive = promisify(scrypt);
const normalizePhone = (phone) =>
  String(phone)
    .trim()
    .replace(/[\s().-]/g, "")
    .replace(/(?!^)\+/g, "");
const validPhone = (phone) => /^\+?[0-9]{10,15}$/.test(normalizePhone(phone));
export function registrations(db, ops, read, save) {
  const challenges = new Map();
  db.exec(`CREATE TABLE IF NOT EXISTS registration_requests
    (ticket TEXT PRIMARY KEY, id TEXT, email TEXT, password TEXT, original TEXT, at INTEGER, phone TEXT, UNIQUE(id,email));
    CREATE TABLE IF NOT EXISTS portal_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TRIGGER IF NOT EXISTS registration_removed AFTER DELETE ON learners BEGIN
    DELETE FROM registration_requests WHERE id=OLD.id; END;
    CREATE TRIGGER IF NOT EXISTS move_registration AFTER UPDATE OF id ON learners WHEN OLD.id!=NEW.id BEGIN
    UPDATE registration_requests SET id=NEW.id WHERE id=OLD.id; END;`);
  if (
    !db
      .prepare("SELECT name FROM pragma_table_info('registration_requests')")
      .all()
      .some((c) => c.name === "phone")
  )
    db.exec("ALTER TABLE registration_requests ADD COLUMN phone TEXT");
  const login = db.prepare("SELECT digest FROM trainee_login WHERE id=?");
  // Approvals are capped so a batch cannot grow without the owner noticing.
  // 0 means unlimited. The owner raises the limit from the requests dialog.
  const setting = (name, fallback) => {
    const row = db.prepare("SELECT value FROM portal_settings WHERE key=?").get(name);
    return row ? Number(row.value) : fallback;
  };
  const writeSetting = (name, value) =>
    db.prepare("INSERT OR REPLACE INTO portal_settings VALUES (?,?)").run(name, String(value));
  function original(id) {
    const u = read(id);
    const digest = login.get(id)?.digest;
    if (u && !u.deadline && !u.blockedAt && digest && !digest.startsWith("scrypt:") &&
        !db.prepare("SELECT 1 FROM contacts WHERE id=?").get(id)) return digest;
  }
  // Branded emails never block the action they describe.
  async function notify(row, template) {
    const { subject, text, html, attachments } = template({
      name: read(row.id)?.name,
      id: row.id,
    });
    await mail(row.email, subject, text, html, attachments).catch(() =>
      ops.log("System", "Registration email failed", row.id),
    );
  }
  return async function handle(req,res,actor,fail) {
    const b = req.body || {};
    if (req.path === "/registration-admin") {
      if (actor !== "ADMIN") return fail("Owner administrator access required.",403);
      if (req.method === "GET") return res.json({items:db.prepare("SELECT ticket,id,email,phone,at FROM registration_requests ORDER BY at").all().map(r=>({...r,name:read(r.id)?.name})),limit:setting("approval_limit",10),used:setting("approvals_used",0)});
      if (req.method !== "POST") return res.sendStatus(405);
      if (b.action === "limit") {
        const limit = Number(b.limit);
        if (!Number.isInteger(limit) || limit < 0 || limit > 10000) return fail("Choose a limit between 0 and 10,000. 0 means unlimited.");
        writeSetting("approval_limit", limit);
        ops.log(actor, "Changed approval limit", String(limit));
        return res.json({ ok: true, limit });
      }
      const row = db.prepare("SELECT * FROM registration_requests WHERE ticket=?").get(String(b.ticket));
      if (!row) return fail("This request is no longer pending.");
      if (b.action === "reject") {
        db.prepare("DELETE FROM registration_requests WHERE ticket=?").run(row.ticket);
      } else if (b.action === "approve") {
        const limit = setting("approval_limit", 10), used = setting("approvals_used", 0);
        if (limit > 0 && used >= limit) return fail("Approval limit of " + limit + " reached. Raise the limit to approve more.");
        if (original(row.id) !== row.original) return fail("Account changed. Reject this stale request.");
        if (db.prepare("SELECT 1 FROM contacts WHERE lower(email)=? AND id<>?").get(row.email,row.id)) return fail("Email already linked to another account.");
        db.exec("BEGIN IMMEDIATE");
        try {
          db.prepare("UPDATE trainee_login SET digest=? WHERE id=?").run(row.password,row.id);
          db.prepare("INSERT OR REPLACE INTO contacts(id,email) VALUES(?,?)").run(row.id,row.email);
          ops.invites.cancel(row.id);
          db.prepare("DELETE FROM registration_requests WHERE id=?").run(row.id);
          writeSetting("approvals_used", used + 1);
          db.exec("COMMIT");
        } catch(e) { db.exec("ROLLBACK"); throw e; }
        const u = read(row.id);
        if (u && row.phone) { u.phone = row.phone; save(u); }
        await notify(row, registrationApprovedEmail);
      } else return fail("Choose approve or reject.");
      ops.log(actor,"Registration " + b.action,row.id);
      return res.json({ok:true});
    }
    if (req.method !== "POST") return res.sendStatus(405);
    const id = String(b.id || "").trim().toUpperCase(),
      email = String(b.email || "").trim().toLowerCase(),
      phone = normalizePhone(b.phone || "");
    if (req.path === "/register-code") {
      if (!validEmail(email) || email.length>254 || !id || id.length>64) return fail("Enter your employee ID and email.");
      if (!validPhone(phone)) return fail("Enter a valid phone number with 10 to 15 digits.");
      // An office often shares one address, so each employee ID has its own smaller limit.
      if (ops.limit("reg-ip:"+req.ip,300,600000) || ops.limit("reg-mail:"+email,1,60000) || ops.limit("reg-id:"+id,5,600000)) return fail("Please wait before requesting another code.",429);
      const ticket = randomUUID(), initial = original(id);
      for (const [key,c] of challenges) if (c.until <= Date.now() || (c.id===id && c.email===email)) challenges.delete(key);
      // Reply first, and the same way for everyone. Waiting for the email, or reporting that it
      // failed, would show which IDs can register.
      res.json({ticket});
      if (initial) {
        const code = String(randomInt(100000,1000000));
        challenges.set(ticket,{code,id,email,phone,initial,until:Date.now()+600000,tries:0});
        const { subject, text, html, attachments } = registrationCodeEmail({ name: read(id)?.name, id, code });
        mail(email,subject,text,html,attachments).catch(() => {
          challenges.delete(ticket);
          ops.log("System", "Code delivery failed", id);
        });
      }
      return;
    }
    const c=challenges.get(b.ticket);
    if (!c || c.until<=Date.now() || ++c.tries>5 || c.code!==String(b.code)) return fail("Invalid or expired code.");
    if(typeof b.password!=="string" || b.password.trim().length<8 || b.password.length>128) return fail("Choose a password of 8 to 128 characters.");
    challenges.delete(b.ticket);
    const salt=randomBytes(16).toString("hex");
    const hash=await derive(b.password,salt,64);
    if(original(c.id)!==c.initial) return fail("The registration status has changed.");
    db.prepare("INSERT OR REPLACE INTO registration_requests (ticket,id,email,password,original,at,phone) VALUES(?,?,?,?,?,?,?)").run(randomUUID(),c.id,c.email,"scrypt:"+salt+":"+hash.toString("hex"),c.initial,Date.now(),c.phone);
    await notify({ id:c.id, email:c.email }, registrationReceivedEmail);
    return res.json({pending:true});
  };
}
