import { createHash, randomBytes } from "node:crypto";
import { mail, validEmail } from "./mail.js";

const week = 7 * 86400000;
const hash = (token) => createHash("sha256").update(token).digest("hex");
export function invitations({ db, site, read, manager, log, alert, onAccept }) {
  db.exec(`CREATE TABLE IF NOT EXISTS invitations(id TEXT PRIMARY KEY,email TEXT NOT NULL,digest TEXT UNIQUE NOT NULL,until INTEGER NOT NULL,sent INTEGER NOT NULL,failed INTEGER DEFAULT 0);
 CREATE TRIGGER IF NOT EXISTS remove_invitation AFTER DELETE ON learners BEGIN DELETE FROM invitations WHERE id=OLD.id; END;
 CREATE TRIGGER IF NOT EXISTS move_invitation AFTER UPDATE OF id ON learners WHEN OLD.id!=NEW.id BEGIN UPDATE invitations SET id=NEW.id WHERE id=OLD.id; END;`);
  const find = (token) =>
    db
      .prepare("SELECT * FROM invitations WHERE digest=? AND until>?")
      .get(hash(String(token || "")), Date.now());
  function create(id, email) {
    const address = String(email || "")
      .trim()
      .toLowerCase();
    if (!validEmail(address)) throw Error("Enter a valid email address.");
    const token = randomBytes(32).toString("base64url");
    db.prepare(
      "INSERT OR REPLACE INTO invitations(id,email,digest,until,sent) VALUES(?,?,?,?,?)",
    ).run(id, address, hash(token), Date.now() + week, 0);
    return { id, email: address, token };
  }
  // Zero in "sent" means the message has not gone out yet. Only a hash of each link is
  // stored, so a message interrupted by a restart needs a new link.
  const lost = db
    .prepare("UPDATE invitations SET failed=1 WHERE sent=0 AND failed=0")
    .run().changes;
  if (lost)
    alert(
      lost +
        (lost === 1 ? " invitation was" : " invitations were") +
        " not emailed because the portal restarted. Upload the employee list again, or resend from the trainee report.",
    );
  const current = (id, token) =>
    db
      .prepare("SELECT 1 FROM invitations WHERE id=? AND digest=?")
      .get(id, hash(token));
  const fail = (id, token) =>
    db
      .prepare("UPDATE invitations SET failed=1 WHERE id=? AND digest=?")
      .run(id, hash(token));
  // Returns null when sent, or the reason it was not.
  async function deliver({ id, email, token }) {
    const u = read(id);
    // The person was removed or has a newer link.
    if (!u || !current(id, token)) return { stale: true };
    try {
      await mail(
        email,
        "Your PalC training invitation",
        "Hello " +
          u.name +
          ",\n\nYou have been invited to the PalC Networks training portal. Your employee ID is " +
          id +
          ".\n\nChoose your password within seven days:\n" +
          site +
          "/#invite/" +
          token +
          "\n\nYour training deadline starts when you begin the course, not today. Contact your training administrator if you did not expect this message.",
      );
      db.prepare("UPDATE invitations SET sent=? WHERE id=? AND digest=?").run(
        Date.now(),
        id,
        hash(token),
      );
      log("System", "Invitation sent", id);
      return null;
    } catch (e) {
      fail(id, token);
      log("System", "Invitation delivery failed", id);
      return { person: u, address: e.code === "EENVELOPE" };
    }
  }
  async function send(invitation) {
    const problem = await deliver(invitation);
    if (problem?.person)
      alert(
        "The invitation email for " + invitation.id + " could not be delivered.",
        problem.person,
      );
    return !problem;
  }
  return {
    create,
    send,
    // Send one at a time so a large import does not flood the mail server.
    async sendAll(list) {
      const failed = [];
      let row = 0;
      try {
        for (const invitation of list) {
          // Five failures in a row that are not about the address mean the mail server
          // is down. Mark the rest as failed instead of waiting for each one.
          if (row >= 5) {
            if (!current(invitation.id, invitation.token)) continue;
            fail(invitation.id, invitation.token);
            failed.push(invitation.id);
            continue;
          }
          const problem = await deliver(invitation);
          if (problem?.person) failed.push(invitation.id);
          row = problem?.person && !problem.address ? row + 1 : 0;
        }
        if (failed.length)
          alert(
            failed.length +
              (failed.length === 1
                ? " invitation email"
                : " invitation emails") +
              " could not be delivered: " +
              failed.slice(0, 5).join(", ") +
              (failed.length > 5
                ? " and " + (failed.length - 5) + " more"
                : "") +
              ". Upload the list again to resend.",
          );
      } catch (e) {
        console.error("Invitations stopped:", e.message);
      }
    },
    all: () =>
      new Map(
        db
          .prepare("SELECT id,email,until,sent,failed FROM invitations")
          .all()
          .map(({ id, ...row }) => [id, { ...row }]),
      ),
    check(token) {
      const row = find(token);
      const u = row && read(row.id);
      return u ? { id: u.id, name: u.name } : null;
    },
    async accept(token, next) {
      const row = find(token);
      if (!row)
        throw Error(
          "This invitation has expired or was already used. Ask your administrator for a new one.",
        );
      await manager.recover(
        row.id,
        next,
        () => find(token)?.id === row.id && !!read(row.id),
      );
      db.prepare("DELETE FROM invitations WHERE id=?").run(row.id);
      // Opening the emailed link proves access to the address.
      db.prepare("INSERT OR REPLACE INTO contacts VALUES(?,?)").run(
        row.id,
        row.email,
      );
      onAccept(row.id);
      log(row.id, "Accepted invitation");
      return row.id;
    },
    cancel: (id) => db.prepare("DELETE FROM invitations WHERE id=?").run(id),
    byEmail: (email) =>
      db
        .prepare("SELECT id FROM invitations WHERE email=? AND until>?")
        .all(email, Date.now())
        .map((r) => r.id),
  };
}
