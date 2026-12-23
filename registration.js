import { randomInt, randomUUID, randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";
import { mail, validEmail } from "./mail.js";

const derive = promisify(scrypt);
export function registrations(db, ops, read) {
  const challenges = new Map();
  db.exec(`CREATE TABLE IF NOT EXISTS registration_requests
    (ticket TEXT PRIMARY KEY, id TEXT, email TEXT, password TEXT, original TEXT, at INTEGER, UNIQUE(id,email));
    CREATE TRIGGER IF NOT EXISTS registration_removed AFTER DELETE ON learners BEGIN
    DELETE FROM registration_requests WHERE id=OLD.id; END;`);
  const login = db.prepare("SELECT digest FROM trainee_login WHERE id=?");
  function original(id) {
    const u = read(id);
    const digest = login.get(id)?.digest;
    if (u && !u.deadline && !u.blockedAt && digest && !digest.startsWith("scrypt:") &&
        !db.prepare("SELECT 1 FROM contacts WHERE id=?").get(id)) return digest;
  }
  return async function handle(req,res,actor,fail) {
    const b = req.body || {};
    if (req.path === "/registration-admin") {
      if (actor !== "ADMIN") return fail("Owner administrator access required.",403);
      if (req.method === "GET") return res.json({items:db.prepare("SELECT ticket,id,email,at FROM registration_requests ORDER BY at").all().map(r=>({...r,name:read(r.id)?.name}))});
      if (req.method !== "POST") return res.sendStatus(405);
      const row = db.prepare("SELECT * FROM registration_requests WHERE ticket=?").get(String(b.ticket));
      if (!row) return fail("This request is no longer pending.");
      if (b.action === "reject") {
        db.prepare("DELETE FROM registration_requests WHERE ticket=?").run(row.ticket);
      } else if (b.action === "approve") {
        if (original(row.id) !== row.original) return fail("Account changed. Reject this stale request.");
        if (db.prepare("SELECT 1 FROM contacts WHERE lower(email)=? AND id<>?").get(row.email,row.id)) return fail("Email already linked to another account.");
        db.exec("BEGIN IMMEDIATE");
        try {
          db.prepare("UPDATE trainee_login SET digest=? WHERE id=?").run(row.password,row.id);
          db.prepare("INSERT OR REPLACE INTO contacts(id,email) VALUES(?,?)").run(row.id,row.email);
          ops.invites.cancel(row.id);
          db.prepare("DELETE FROM registration_requests WHERE id=?").run(row.id);
          db.exec("COMMIT");
        } catch(e) { db.exec("ROLLBACK"); throw e; }
      } else return fail("Choose approve or reject.");
      ops.log(actor,"Registration " + b.action,row.id);
      return res.json({ok:true});
    }
    if (req.method !== "POST") return res.sendStatus(405);
    const id = String(b.id || "").trim().toUpperCase(), email = String(b.email || "").trim().toLowerCase();
    if (req.path === "/register-code") {
      if (!validEmail(email) || email.length>254 || !id || id.length>64) return fail("Enter your employee ID and email.");
      if (ops.limit("reg-ip:"+req.ip,20,600000) || ops.limit("reg-mail:"+email,1,60000)) return fail("Please wait before requesting another code.",429);
      const ticket = randomUUID(), initial = original(id);
      for (const [key,c] of challenges) if (c.until <= Date.now() || (c.id===id && c.email===email)) challenges.delete(key);
      if (initial) {
        const code = String(randomInt(100000,1000000));
        challenges.set(ticket,{code,id,email,initial,until:Date.now()+600000,tries:0});
        try { await mail(email,"Training registration code","Your registration code is "+code+". It expires in 10 minutes."); }
        catch { challenges.delete(ticket); return fail("Email could not be delivered. Contact your administrator."); }
      }
      return res.json({ticket});
    }
    const c=challenges.get(b.ticket);
    if (!c || c.until<=Date.now() || ++c.tries>5 || c.code!==String(b.code)) return fail("Invalid or expired code.");
    if(typeof b.password!=="string" || b.password.trim().length<8 || b.password.length>128) return fail("Choose a password of 8 to 128 characters.");
    challenges.delete(b.ticket);
    const salt=randomBytes(16).toString("hex");
    const hash=await derive(b.password,salt,64);
    if(original(c.id)!==c.initial) return fail("The registration status has changed.");
    db.prepare("INSERT OR REPLACE INTO registration_requests VALUES(?,?,?,?,?,?)").run(randomUUID(),c.id,c.email,"scrypt:"+salt+":"+hash.toString("hex"),c.initial,Date.now());
    return res.json({pending:true});
  };
}
