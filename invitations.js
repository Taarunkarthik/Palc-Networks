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
    ).run(id, address, hash(token), Date.now() + week, Date.now());
    return { id, email: address, token };
  }
  async function send({ id, email, token }) {
    const u = read(id);
    if (!u) return false;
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
      log("System", "Invitation sent", id);
      return true;
    } catch {
      db.prepare("UPDATE invitations SET failed=1 WHERE id=? AND digest=?").run(
        id,
        hash(token),
      );
      log("System", "Invitation delivery failed", id);
      alert("The invitation email for " + id + " could not be delivered.", u);
      return false;
    }
  }
  return {
    create,
    send,
    // Send one at a time so a large import does not flood the mail server.
    async sendAll(list) {
      for (const invitation of list) await send(invitation);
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
