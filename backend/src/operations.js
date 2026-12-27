import { randomUUID } from "node:crypto";
import { migration, replenish, versionOf } from "./enrollment.js";
import { parseBank } from "./curriculum.js";

import { archive } from "./records.js";
export function operations({
  db,
  read,
  save,
  all,
  manager,
  registry,
  course,
  certificates,
  sessions,
  practice,
  demo,
  secondStep,
}) {
  db.exec(`CREATE TABLE IF NOT EXISTS administrators(id TEXT PRIMARY KEY,name TEXT,disabled INTEGER DEFAULT 0);
 INSERT OR IGNORE INTO administrators(id,name) VALUES('ADMIN','Administrator');
 CREATE TABLE IF NOT EXISTS notifications(seq INTEGER PRIMARY KEY,owner TEXT,at INTEGER,body TEXT,seen INTEGER DEFAULT 0);
 CREATE INDEX IF NOT EXISTS owner_seen ON notifications(owner,seen);
 CREATE TRIGGER IF NOT EXISTS clear_notifications AFTER DELETE ON learners BEGIN DELETE FROM notifications WHERE owner=OLD.id; END;
 CREATE TRIGGER IF NOT EXISTS move_notifications AFTER UPDATE OF id ON learners BEGIN UPDATE notifications SET owner=NEW.id WHERE owner=OLD.id; END;`);
  const account = (id) =>
    id ? db.prepare("SELECT * FROM administrators WHERE id=?").get(id) : null;
  const admins = () =>
    db.prepare("SELECT * FROM administrators ORDER BY id").all();
  const list = () =>
    admins().map((a) => ({ ...a, twoStep: secondStep.enabled(a.id) }));
  const isAdmin = (id) => account(id)?.disabled === 0;
  const postNotice = db.prepare(
    "INSERT INTO notifications(owner,at,body) VALUES (?,?,?)",
  );
  const notify = (id, message) => postNotice.run(id, Date.now(), message);
  const recipients = () =>
    admins().filter((a) => !a.disabled && a.access !== "editor");
  // A manager only receives notices about trainees assigned to them.
  const broadcast = (message, learner) =>
    recipients()
      .filter(
        (a) =>
          a.access !== "manager" || (learner && learner.manager === a.id),
      )
      .forEach((a) => notify(a.id, message));
  const unread = (id) =>
    db
      .prepare("SELECT COUNT(*) n FROM notifications WHERE owner=? AND seen=0")
      .get(id).n;
  const idleMs = Math.max(1, Number(process.env.IDLE_MINUTES) || 30) * 60000;
  // Activity cannot extend a session past this age, so a copied cookie stops working.
  const hours = Number(process.env.SESSION_HOURS);
  const maxAge = (hours > 0 ? hours : 12) * 3600000;
  const clocks = new Map();
  function touch(key) {
    const clock = clocks.get(key);
    if (clock) clock.seen = Date.now();
    else clocks.set(key, { started: Date.now(), seen: Date.now(), exam: 0 });
  }
  // Someone in the middle of a test may finish it, for up to two more hours.
  function tooOld({ started, exam }) {
    const over = Date.now() - started - maxAge;
    return over >= 0 && (over >= 2 * 3600000 || Date.now() - exam > 60000);
  }
  // Returns the reason when a session has just ended.
  function ended(key) {
    if (!sessions.has(key)) return "";
    const clock = clocks.get(key);
    const reason =
      !clock || Date.now() - clock.seen >= idleMs
        ? "Signed out due to inactivity."
        : tooOld(clock)
          ? "Your session reached its time limit. Please sign in again."
          : "";
    if (!reason) return "";
    practice.delete(key);
    sessions.delete(key);
    clocks.delete(key);
    return reason;
  }
  const expired = (key) => !!ended(key);
  setInterval(() => {
    for (const k of clocks.keys())
      if (!sessions.has(k) || expired(k)) clocks.delete(k);
  }, 60000).unref();
  const invalidate = (id) => {
    for (const [token, owner] of sessions)
      if (owner === id) {
        practice.delete(token);
        sessions.delete(token);
      }
  };
  function transaction(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const r = fn();
      db.exec("COMMIT");
      return r;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  function extend(u, days, id) {
    if (
      !u?.deadline ||
      u.completed ||
      !Number.isInteger(days) ||
      days < 1 ||
      days > 365
    )
      throw Error("Select unfinished, enrolled trainees and add 1–365 days.");
    const from = u.deadline;
    u.deadline = Math.max(Date.now(), from) + days * 86400000;
    (u.extensions ??= []).push({
      at: Date.now(),
      from,
      to: u.deadline,
      days,
      admin: id,
    });
    save(u);
    notify(
      u.id,
      "Your training deadline was extended to " +
        new Date(u.deadline).toUTCString() +
        ".",
    );
  }
  function restore(u, id) {
    if (!u.blockedAt)
      throw Error("Only select blocked trainees for this action.");
    (u.restorations ??= []).push({
      blocked: u.blockedAt,
      restored: Date.now(),
      admin: id,
    });
    u.blockedAt = null;
    u.warningAt = null;
    save(u);
    notify(u.id, "Your training access has been restored.");
  }
  function common(id, key, path, b, res) {
    if (path === "/pulse") {
      const u = isAdmin(id) ? null : read(id);
      const exam =
        b.exam && ((u?.active && u.deadline > Date.now()) || practice.has(key));
      if (b.active || exam) touch(key);
      if (exam) clocks.get(key).exam = Date.now();
      return res.json({
        id,
        now: Date.now(),
        idleMs,
        unread: unread(id),
        deadline: u?.deadline,
        version: u && versionOf(u),
        cert: u?.cert || null,
        revoked: !!u?.revoked,
        stamp: u?.updatedAt,
      });
    }
    if (path === "/notifications") {
      if (b.mark)
        db.prepare(
          "UPDATE notifications SET seen=1 WHERE owner=? AND seq<=?",
        ).run(id, Number(b.mark));
      return res.json({
        items: db
          .prepare(
            "SELECT * FROM notifications WHERE owner=? ORDER BY seq DESC LIMIT 100",
          )
          .all(id),
        unread: unread(id),
      });
    }
  }
  async function handle(id, key, path, b, ops) {
    if (path === "/admins") {
      if (id !== "ADMIN")
        throw Error(
          "Only the primary administrator can manage administrators.",
        );
      if (!b.action) return { admins: list() };
      const target = String(b.id || "")
        .trim()
        .toUpperCase();
      if (!/^[A-Z0-9][A-Z0-9_.@-]{0,63}$/.test(target) || demo.includes(target))
        throw Error("Use a unique administrator ID.");
      const access = b.access ?? "full";
      if (!["full", "editor", "viewer", "manager"].includes(access))
        throw Error("Choose an access level.");
      let login;
      transaction(() => {
        if (b.action === "create") {
          const name = String(b.name || "").trim();
          if (
            !name ||
            name.length > 60 ||
            account(target) ||
            read(target) ||
            db.prepare("SELECT 1 FROM trainee_login WHERE id=?").get(target)
          )
            throw Error("Use an unused ID and a name of up to 60 characters.");
          db.prepare(
            "INSERT INTO administrators(id,name,access) VALUES (?,?,?)",
          ).run(target, name, access);
          login = manager.issue(target);
          notify(
            target,
            "Your administrator account is active. Set your password and verify your email in My profile.",
          );
        } else {
          if (!account(target)) throw Error("Administrator not found.");
          if (b.action === "access")
            db.prepare("UPDATE administrators SET access=? WHERE id=?").run(
              access,
              target,
            );
          else if (b.action === "reset") login = manager.issue(target);
          else if (b.action === "resetTwoStep") secondStep.remove(target);
          else if (["enable", "disable"].includes(b.action))
            db.prepare("UPDATE administrators SET disabled=? WHERE id=?").run(
              Number(b.action === "disable"),
              target,
            );
          else throw Error("Choose an administrator action.");
          invalidate(target);
        }
        ops.log(id, "Administrator " + b.action, target);
      });
      return { admins: list(), login };
    }
    if (path === "/bulk") {
      const ids = b.ids;
      if (
        !Array.isArray(ids) ||
        !ids.length ||
        ids.length > 5000 ||
        new Set(ids).size !== ids.length
      )
        throw Error("Choose 1–5,000 different trainees.");
      const users = ids.map(
        (target) => typeof target === "string" && read(target),
      );
      if (users.some((u) => !u))
        throw Error("Trainee list changed. Refresh and try again.");
      transaction(() => {
        for (const u of users) {
          if (b.action === "extend") extend(u, b.days, id);
          else if (b.action === "unblock") restore(u, id);
          else if (
            b.action === "role" &&
            registry.names().includes(b.role) &&
            !u.completed &&
            !u.active
          ) {
            u.role = b.role;
            u.updatedAt = Date.now();
            save(u);
            notify(u.id, "Your training role changed to " + u.role + ".");
          } else if (
            b.action === "manager" &&
            (b.manager === "" || isAdmin(b.manager))
          ) {
            u.manager = b.manager || undefined;
            save(u);
          } else if (b.action === "remove" && b.confirm === "REMOVE") {
            archive(db, "Trainee", u.name + " · " + u.id, u);
            db.prepare("DELETE FROM learners WHERE id=?").run(u.id);
            db.prepare("DELETE FROM trainee_login WHERE id=?").run(u.id);
            if (demo.includes(u.id))
              db.prepare(
                "INSERT INTO trainee_login VALUES (?, 'disabled')",
              ).run(u.id);
          } else
            throw Error(
              "Check the action and selection. Role changes require unfinished trainees outside an assignment.",
            );
          ops.log(
            id,
            "Bulk " +
              b.action +
              (b.action === "extend" ? " +" + b.days + " days" : ""),
            u.id,
          );
        }
      });
      for (const u of users) {
        if (b.action === "remove") invalidate(u.id);
        if (b.action === "extend") ops.sendExtension(u);
      }
      return { learners: all() };
    }
    const bank =
      path === "/replenish" && b.file ? await parseBank(b.file) : null;
    if (sessions.get(key) !== id) throw Error("Sign in again.");
    const u = typeof b.id === "string" && read(b.id);
    if (!u) throw Error("Choose a trainee.");
    let message;
    if (path === "/migrate") {
      const plan = migration(u, course);
      if (!b.confirm) return { plan };
      if (JSON.stringify(plan) !== JSON.stringify(b.plan))
        throw Error("Course or progress changed. Review migration again.");
      (u.migrations ??= []).push({ ...plan, at: Date.now(), admin: id });
      message =
        "Your enrollment moved to course version " +
        plan.to +
        ". " +
        plan.retained +
        " segment passes carried over.";
    } else if (path === "/replenish") {
      if (
        versionOf(u) !== b.version ||
        u.module !== b.module ||
        u.segment !== b.segment
      )
        throw Error("Trainee progress changed. Refresh and try again.");
      const counts = replenish(u, course, registry, bank);
      message =
        counts.added +
        " new questions added to your current segment. You can resume training.";
    } else if (path === "/credential") {
      if (!u.completed || b.cert !== u.cert)
        throw Error("Certificate changed. Refresh the report.");
      if (b.action === "revoke" && u.cert) {
        u.revoked = {
          cert: u.cert,
          at: Date.now(),
          admin: id,
        };
        message =
          "Certificate " + u.cert + " was revoked. Contact your administrator.";
        u.cert = null;
        delete u.downloadedAt;
      } else if (b.action === "reissue" && u.revoked && !u.cert) {
        (u.previousCertificates ??= []).push(u.revoked);
        u.cert = certificates.issue(Date.now());
        delete u.revoked;
        message =
          "Replacement certificate " +
          u.cert +
          (u.feedback
            ? " is ready for download."
            : " issued. Rate your training to unlock the download.");
      } else throw Error("Check the current certificate status.");
    } else throw Error("Unknown action.");
    u.updatedAt = Date.now();
    transaction(() => {
      save(u);
      notify(u.id, message);
      if (path === "/credential")
        broadcast(
          id +
            " " +
            (u.revoked ? "revoked" : "reissued") +
            " the certificate for " +
            u.id +
            ".",
          u,
        );
      ops.log(id, path.slice(1) + " · " + message, u.id);
    });
    return { message, learners: all() };
  }
  return {
    account,
    isAdmin,
    notify,
    broadcast,
    recipients,
    admins,
    unread,
    touch,
    expired,
    ended,
    extend,
    restore,
    common,
    handle,
    idleMs,
  };
}
