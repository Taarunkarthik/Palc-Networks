import { randomInt } from "node:crypto";
import { mail, localMail, validEmail } from "./mail.js";
import { checkNewPassword } from "./passwords.js";
import { invitations } from "./invitations.js";

export const production = process.env.NODE_ENV === "production";
export const site = (
  process.env.PUBLIC_URL || "http://127.0.0.1:" + (process.env.PORT || 3180)
).replace(/\/$/, "");
if (
  production &&
  (!site.startsWith("https://") ||
    !process.env.ADMIN_PASSWORD ||
    !process.env.SMTP_URL ||
    !process.env.MAIL_FROM ||
    !process.env.DB_FILE ||
    process.env.DB_FILE === ":memory:")
)
  throw Error(
    "Set PUBLIC_URL (HTTPS), DB_FILE, ADMIN_PASSWORD, SMTP_URL and MAIL_FROM before production startup.",
  );
export function services({
  signInWaits,
  db,
  read,
  save,
  all,
  manager,
  sessions,
  practice,
  tools,
}) {
  db.exec(`CREATE TABLE IF NOT EXISTS contacts(id TEXT PRIMARY KEY,email TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS sent(id TEXT,deadline INTEGER,stage TEXT,PRIMARY KEY(id,deadline,stage));
 CREATE TABLE IF NOT EXISTS audit(seq INTEGER PRIMARY KEY,at INTEGER,actor TEXT,event TEXT,target TEXT);
 CREATE TRIGGER IF NOT EXISTS remove_contact AFTER DELETE ON learners BEGIN DELETE FROM contacts WHERE id=OLD.id;DELETE FROM sent WHERE id=OLD.id;END;`);
  const contact = (id) =>
    db.prepare("SELECT email FROM contacts WHERE id=?").get(id)?.email;
  const log = (actor, event, target = "") =>
    db
      .prepare("INSERT INTO audit(at,actor,event,target) VALUES(?,?,?,?)")
      .run(Date.now(), actor, event, String(target).slice(0, 250));
  const challenges = new Map(),
    limits = new Map();
  const stamp = (id) =>
    db.prepare("SELECT digest FROM trainee_login WHERE id=?").get(id)?.digest;
  function limit(key, max, ms, count = true) {
    const now = Date.now();
    const last = (limits.get(key) || []).filter((t) => t > now - ms);
    if (last.length >= max) return true;
    if (count) limits.set(key, [...last, now]);
    return false;
  }
  const invites = invitations({
    db,
    site,
    read,
    manager,
    log,
    alert: tools.broadcast,
    onAccept(id) {
      challenges.delete("reset:" + id);
      for (const [token, owner] of sessions)
        if (owner === id) sessions.delete(token);
    },
  });
  manager.invites = invites;
  // Tell administrators once per deadline. Managers hear only about their own team.
  function overdueAlerts() {
    const late = [];
    for (const row of db
      .prepare(
        "SELECT id,json_extract(data,'$.name') name,json_extract(data,'$.manager') manager,json_extract(data,'$.deadline') deadline FROM learners WHERE json_extract(data,'$.completed') IS NULL AND json_extract(data,'$.deadline')<=?",
      )
      .all(Date.now()))
      if (
        db
          .prepare("INSERT OR IGNORE INTO sent VALUES(?,?,'admin overdue')")
          .run(row.id, row.deadline).changes
      )
        late.push(row);
    if (!late.length) return;
    for (const a of tools.recipients()) {
      const mine = late.filter((u) => a.access !== "manager" || u.manager === a.id);
      if (!mine.length) continue;
      const names = mine
        .slice(0, 5)
        .map((u) => u.name + " (" + u.id + ")")
        .join(", ");
      tools.notify(
        a.id,
        (mine.length === 1
          ? "1 trainee is overdue: "
          : mine.length + " trainees are overdue: ") +
          names +
          (mine.length > 5 ? " and " + (mine.length - 5) + " more" : "") +
          ".",
      );
      const email = contact(a.id);
      if (email)
        mail(
          email,
          "PalC training: " + mine.length + " overdue",
          "These trainees passed their deadline without finishing:\n\n" +
            mine
              .map(
                (u) =>
                  "- " +
                  u.name +
                  " (" +
                  u.id +
                  "), due " +
                  new Date(u.deadline).toUTCString(),
              )
              .join("\n") +
            "\n\nOpen " +
            site +
            " to extend a deadline or review progress.",
        ).catch(() => log("System", "Overdue email failed", a.id));
    }
  }
  const day = 86400000;
  let running = false;
  async function reminders() {
    if (running) return;
    running = true;
    try {
      overdueAlerts();
      for (const { id, email, deadline } of db
        .prepare(
          "SELECT learners.id,email,json_extract(data,'$.deadline') deadline FROM learners LEFT JOIN contacts USING(id) WHERE json_extract(data,'$.completed') IS NULL AND json_extract(data,'$.deadline') IS NOT NULL",
        )
        .all()) {
        const left = deadline - Date.now();
        if (left > 3 * day || left < -day) continue;
        const stage =
          left <= 0
            ? "Overdue"
            : left <= day
              ? "Due within 24 hours"
              : "Due within 3 days";
        const notice = db
          .prepare("INSERT OR IGNORE INTO sent VALUES(?,?,?)")
          .run(id, deadline, "in-app " + stage);
        if (notice.changes)
          tools.notify(
            id,
            stage +
              " · Your training deadline is " +
              new Date(deadline).toUTCString() +
              ".",
          );
        if (!email) continue;
        const claim = db
          .prepare("INSERT OR IGNORE INTO sent VALUES(?,?,?)")
          .run(id, deadline, stage);
        if (!claim.changes) continue;
        try {
          await mail(
            email,
            "PalC training • " + stage,
            "Employee " +
              id +
              "\nYour training deadline is " +
              new Date(deadline).toUTCString() +
              ".\nOpen " +
              site +
              " to review your progress. Contact the administrator if you need more time.",
          );
          log("System", stage + " reminder", id);
        } catch {
          db.prepare(
            "DELETE FROM sent WHERE id=? AND deadline=? AND stage=?",
          ).run(id, deadline, stage);
          log("System", "Reminder delivery failed", id);
        }
      }
    } finally {
      running = false;
    }
  }
  const sweep = () => {
    for (const [key, entry] of challenges)
      if (entry.until < Date.now()) challenges.delete(key);
    for (const [key, arr] of limits)
      if (arr.at(-1) < Date.now() - 3600000) limits.delete(key);
    reminders().catch(() => console.error("Reminder sweep failed"));
  };
  setInterval(sweep, 15 * 60000).unref();
  sweep();
  async function handle(req, res, id, key) {
    const path = req.path,
      b = req.body || {},
      post = req.method === "POST";
    const fail = (error, status = 400) => res.status(status).json({ error });
    const ok = () => res.json({ ok: true });
    const admin = tools.isAdmin(id);
    if (admin) {
      const event =
        path === "/extend"
          ? "Extended deadline by " + b.days + " days"
          : path === "/course"
            ? "course/" + b.action
            : path === "/roles"
              ? "roles/" + b.action
              : path === "/training-days"
                ? "Changed training days"
                : path.slice(1);
      if (
        (post &&
          ![
            "/practice",
            "/admins",
            "/bulk",
            "/credential",
            "/replenish",
            "/migrate",
            "/pulse",
            "/notifications",
            "/password",
            "/logout",
            "/login",
            "/forgot",
            "/reset",
          ].includes(path) &&
          !(
            path === "/course" &&
            ["questions", "practice", "preview", "coverage"].includes(b.action)
          )) ||
        ["/performance.pdf", "/trainees.xlsx"].includes(path)
      ) {
        res.once("finish", () => {
          if (res.statusCode >= 300) return;
          try {
            log(
              id,
              event,
              res.locals.target ||
                b.original ||
                (Array.isArray(b.rows) &&
                  b.rows.map((r) => r?.id).join(", ")) ||
                b.name ||
                b.id ||
                b.lesson ||
                b.module ||
                req.query.id ||
                "",
            );
          } catch (e) {
            console.error("Activity not logged:", e.message);
          }
        });
      }
    }
    if (post && ["/invitation", "/accept-invitation"].includes(path)) {
      // Count only links that do not work, so a whole office can join through one address.
      const wrong = "invite:" + req.ip;
      if (limit(wrong, 200, 600000, false))
        return fail("Too many requests. Try again later.", 429);
      if (!invites.check(b.token)) limit(wrong, 200, 600000);
      if (path === "/invitation") {
        const person = invites.check(b.token);
        return person
          ? res.json(person)
          : fail(
              "This invitation has expired or was already used. Ask your administrator for a new one.",
            );
      }
      try {
        return res.json({ id: await invites.accept(b.token, b.next) });
      } catch (e) {
        return fail(e.message);
      }
    }
    if (admin && post && path === "/invite") {
      const u = typeof b.id === "string" && read(b.id);
      if (!u) return fail("Choose a trainee.");
      let invitation;
      try {
        invitation = invites.create(u.id, b.email);
      } catch (e) {
        return fail(e.message);
      }
      if (!(await invites.send(invitation)))
        return fail("Email delivery failed. Check mail configuration.");
      return res.json({ ok: true, email: invitation.email });
    }
    if (path === "/account" && id)
      return res.json({
        email: contact(id) || "",
        phone: read(id)?.phone || "",
        local: localMail,
      });
    const reset = path === "/forgot" || path === "/reset";
    if (
      post &&
      (reset || (id && ["/verify-email", "/confirm-email"].includes(path)))
    ) {
      const target = reset
        ? String(b.id || "")
            .trim()
            .toUpperCase()
        : id;
      const name = (reset ? "reset:" : "email:") + target.slice(0, 64);
      if (limit("mail:" + req.ip, 40, 600000))
        return fail("Too many requests. Try again later.", 429);
      if (path === "/forgot" || path === "/verify-email") {
        if (limit(name, 3, 600000))
          return reset
            ? ok()
            : fail("Please wait before requesting another code.");
        const email = reset
          ? contact(target)
          : String(b.email || "")
              .trim()
              .toLowerCase();
        if (reset && !email) return ok();
        if (!reset) {
          if (!validEmail(email))
            return fail("Enter a valid email address.");
          if (
            !(await manager.verifyCurrent(id, b.password)) ||
            sessions.get(key) !== id
          )
            return fail("Check your current password.");
        }
        const code = String(randomInt(100000, 1000000));
        const challenge = {
          code,
          email,
          until: Date.now() + 600000,
          tries: 5,
          stamp: stamp(target),
          key: reset ? null : key,
        };
        challenges.set(name, challenge);
        const deliver = mail(
          email,
          reset ? "Reset your PalC password" : "Verify your PalC email",
          "Your code is " +
            code +
            ". It expires in 10 minutes. Do not share it. If you did not request this, ignore this message.",
        ).catch(() => {
          if (challenges.get(name) === challenge) challenges.delete(name);
          log("System", "Code delivery failed", target);
          return false;
        });
        if (!reset && (await deliver) === false)
          return fail("Email delivery failed. Check mail configuration.");
        return ok();
      }
      const c = challenges.get(name);
      if (
        !c ||
        c.until < Date.now() ||
        c.tries-- <= 0 ||
        c.code !== String(b.code) ||
        c.stamp !== stamp(target) ||
        (reset ? contact(target) !== c.email : c.key !== key)
      )
        return fail("Code invalid or expired. Request a new code if needed.");
      if (reset) {
        // Check this first, so a refused password does not use up the emailed code.
        try {
          checkNewPassword(b.next, target);
        } catch (e) {
          return fail(e.message);
        }
      }
      challenges.delete(name);
      if (reset) {
        try {
          await manager.recover(
            target,
            b.next,
            () => contact(target) === c.email && stamp(target) === c.stamp,
          );
        } catch (e) {
          return fail(e.message);
        }
        for (const [token, owner] of sessions)
          if (owner === target) {
            practice.delete(token);
            sessions.delete(token);
          }
        // The code proves who this is, so nobody else's wrong passwords can delay them here.
        signInWaits.trust(target, req, res);
        log(target, "Password recovered");
      } else {
        db.prepare("INSERT OR REPLACE INTO contacts VALUES(?,?)").run(
          id,
          c.email,
        );
        challenges.delete("reset:" + id);
        await reminders();
      }
      return ok();
    }
    if (id && !admin && ["/activity", "/extend"].includes(path))
      return fail("Administrator access required.", 403);
    if (admin && path === "/activity" && !post)
      return res.json({
        events: db
          .prepare("SELECT * FROM audit ORDER BY seq DESC LIMIT 1000")
          .all(),
        local: localMail,
      });
    if (admin && post && path === "/extend") {
      const u = typeof b.id === "string" && read(b.id);
      try {
        tools.extend(u, b.days, id);
      } catch (e) {
        return fail(e.message);
      }
      sendExtension(u);
      return res.json({ learners: all() });
    }
    if (id && !admin && post && path === "/feedback") {
      const u = read(id);
      if (
        !u?.completed ||
        u.feedback ||
        !Number.isInteger(b.rating) ||
        b.rating < 1 ||
        b.rating > 5 ||
        typeof b.comment !== "string" ||
        b.comment.length > 1500
      )
        return fail("Submit one rating from 1 to 5 after completion.");
      u.feedback = {
        rating: b.rating,
        comment: b.comment.trim(),
        at: Date.now(),
      };
      save(u);
      tools.broadcast(
        u.id + " submitted a training rating of " + b.rating + "/5.",
        u,
      );
      return res.json({ feedback: u.feedback });
    }
    return false;
  }
  // One at a time, because a bulk extension can cover thousands of people.
  let extensions = Promise.resolve();
  function sendExtension(u) {
    const email = contact(u.id);
    if (!email) return;
    const text =
      "Your new deadline is " +
      new Date(u.deadline).toUTCString() +
      ". Open " +
      site;
    extensions = extensions
      .then(() => mail(email, "PalC training deadline extended", text))
      .catch(() => log("System", "Extension email failed", u.id))
      .catch((e) => console.error("Extension email not logged:", e.message));
  }
  return { handle, log, limit, sendExtension, invites, contact };
}
