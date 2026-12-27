import { createHash, randomBytes } from "node:crypto";

const minute = 60000;
const day = 24 * 60 * minute;
const freeTries = 5;
// Minutes to wait after the fifth wrong password, the sixth, and every later one. The
// last value stays short, because anyone can type wrong passwords for a colleague's ID.
const waits = [5, 10, 15];
const trustedFor = 90 * day;
const hash = (text) => createHash("sha256").update(text).digest("hex");
const cookieToken = (req) =>
  req.headers.cookie?.match(/(?:^|; *)browser=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];

// Wrong passwords are counted for each account across all network addresses, and kept in
// the database so a restart does not clear them. IDs that do not exist are counted in the
// same way, so a wait never shows which IDs are real.
//
// A browser that has signed in to the account before has a count of its own. Without
// this, someone could keep a colleague out by typing wrong passwords again and again.
export function signInLimits(db, secure) {
  db.exec(`CREATE TABLE IF NOT EXISTS sign_in_failures(key TEXT PRIMARY KEY,failures INTEGER NOT NULL,at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS trusted_browsers(digest TEXT,id TEXT,until INTEGER NOT NULL,PRIMARY KEY(id,digest));
 CREATE TRIGGER IF NOT EXISTS remove_trusted_browsers AFTER DELETE ON learners BEGIN DELETE FROM trusted_browsers WHERE id=OLD.id; END;
 CREATE TRIGGER IF NOT EXISTS move_trusted_browsers AFTER UPDATE OF id ON learners WHEN OLD.id!=NEW.id BEGIN UPDATE trusted_browsers SET id=NEW.id WHERE id=OLD.id; END;`);
  const find = db.prepare("SELECT failures,at FROM sign_in_failures WHERE key=?");
  const write = db.prepare("INSERT OR REPLACE INTO sign_in_failures VALUES(?,?,?)");
  const forget = db.prepare("DELETE FROM sign_in_failures WHERE key=?");
  const trusted = db.prepare(
    "SELECT 1 FROM trusted_browsers WHERE id=? AND digest=? AND until>?",
  );
  const remember = db.prepare("INSERT OR REPLACE INTO trusted_browsers VALUES(?,?,?)");
  function tidy() {
    db.prepare("DELETE FROM sign_in_failures WHERE at<=?").run(Date.now() - day);
    db.prepare("DELETE FROM trusted_browsers WHERE until<=?").run(Date.now());
  }
  tidy();
  setInterval(tidy, 60 * minute).unref();
  // Only a hash of the ID is stored, because people sometimes type a password there.
  const accountKey = (id) => hash("account:" + id);
  // A count is forgotten after a day without a wrong password.
  function current(key) {
    const row = find.get(key);
    return row && row.at > Date.now() - day ? row : { failures: 0, at: 0 };
  }
  return {
    // Which count this request belongs to.
    key(id, req) {
      const token = cookieToken(req);
      const digest = token && hash(token);
      return digest && trusted.get(id, digest, Date.now())
        ? hash("browser:" + digest + ":" + id)
        : accountKey(id);
    },
    // Whole minutes left to wait, or 0.
    minutesLeft(key) {
      const { failures, at } = current(key);
      if (failures < freeTries) return 0;
      const wait = waits[Math.min(failures - freeTries, waits.length - 1)] * minute;
      // If the server clock is moved back, the wait still cannot exceed its full length.
      const left = Math.min(at + wait - Date.now(), wait);
      return left > 0 ? Math.ceil(left / minute) : 0;
    },
    // Call this before checking the password, and clear() if it was right. Otherwise many
    // guesses sent at the same moment would all be checked before the first was counted.
    count: (key) => write.run(key, current(key).failures + 1, Date.now()),
    clear: (key) => forget.run(key),
    // A new password ends any wait, and earlier browsers have to sign in again.
    passwordChanged(id) {
      forget.run(accountKey(id));
      db.prepare("DELETE FROM trusted_browsers WHERE id=?").run(id);
    },
    // Call this only after the person has proved who they are. The cookie signs nobody in.
    trust(id, req, res) {
      const known = cookieToken(req);
      const token = known || randomBytes(32).toString("base64url");
      remember.run(hash(token), id, Date.now() + trustedFor);
      if (!known)
        res.cookie("browser", token, {
          secure,
          httpOnly: true,
          sameSite: "strict",
          maxAge: 365 * day,
        });
    },
  };
}
