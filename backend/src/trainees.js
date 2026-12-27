import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
const derive = promisify(scrypt);
import ExcelJS from "exceljs";

const headers = ["Employee ID", "Name", "Role", "Years of experience"];
const optional = ["Email (optional)", "Manager ID (optional)"];
const hash = (code) => createHash("sha256").update(code).digest("hex");
const clean = (v) => (typeof v === "string" ? v.trim() : "");
const maxRows = 1000;

async function template() {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Trainees", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  sheet.columns = [...headers, ...optional].map((header, i) => ({
    header,
    width: [23, 35, 34, 28, 38, 26][i],
    style: { numFmt: i === 3 ? "General" : "@" },
  }));
  sheet.getRow(1).height = 28;
  sheet.getRow(1).eachCell((c) => {
    c.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF173260" },
    };
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.alignment = { vertical: "middle", indent: 1 };
  });
  sheet.dataValidations.add("D2:D1001", {
    type: "decimal",
    operator: "between",
    formulae: [0, 80],
    showErrorMessage: true,
    error: "Enter years from 0 to 80.",
  });
  return book.xlsx.writeBuffer();
}
import { publicMessage } from "./errors.js";
import { archive } from "./records.js";
import { localMail, validEmail } from "./mail.js";
import { openDatabase, readList } from "./employee-list.js";
export function traineeManager({
  signInWaits,
  adminPassword,
  demoLogins,
  db,
  read,
  save,
  all,
  sessions,
  demo,
  registry,
}) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS trainee_login (id TEXT PRIMARY KEY, digest TEXT NOT NULL)",
  );
  const credentials = db.prepare(
    "INSERT OR REPLACE INTO trainee_login VALUES (?,?)",
  );
  const spareSalt = randomBytes(16).toString("hex");
  function setPassword(id, digest) {
    credentials.run(id, digest);
    signInWaits.passwordChanged(id);
  }
  const lookup = db.prepare("SELECT digest FROM trainee_login WHERE id=?");
  const digestFor = (id) => lookup.get(id)?.digest;
  async function verify(id, password, adminPassword) {
    if (typeof password !== "string" || !password) return false;
    const digest = digestFor(id);
    const chosen = digest?.startsWith("scrypt:");
    // Do the same slow work whatever is stored, so the reply time does not show which IDs
    // exist or who has not chosen a password yet.
    const [, salt, stored] = chosen ? digest.split(":") : ["", spareSalt];
    const key = await derive(password, salt, 64);
    if (digestFor(id) !== digest) return false;
    if (chosen) return timingSafeEqual(key, Buffer.from(stored, "hex"));
    // Existing random, system-issued credentials retain their original format.
    if (digest) return digest === hash(password);
    return id === "ADMIN"
      ? hash(password) === hash(adminPassword)
      : demoLogins && demo.includes(id) && password === "demo";
  }
  async function changePassword(id, session, current, next, adminPassword) {
    if (typeof next !== "string" || next.trim().length < 8 || next.length > 128)
      throw Error("Use 8 to 128 characters for your new password.");
    const original = digestFor(id);
    if (!(await verify(id, current, adminPassword)))
      throw Error("Current password is incorrect.");
    if (current === next) throw Error("Choose a different password.");
    const salt = randomBytes(16).toString("hex");
    const key = await derive(next, salt, 64);
    if (
      sessions.get(session) !== id ||
      digestFor(id) !== original ||
      read(id)?.blockedAt
    )
      throw Error("Account changed. Sign in again.");
    setPassword(id, "scrypt:" + salt + ":" + key.toString("hex"));
  }
  const invalidate = (id) => {
    for (const [key, owner] of sessions) if (owner === id) sessions.delete(key);
  };
  // Rows from an employee list may leave out the profile. The person fills it in later.
  function validate(rows, original, list = false) {
    const seen = new Set();
    return rows.map((row, i) => {
      const id = clean(row.id).toUpperCase(),
        name = clean(row.name),
        raw = clean(row.role);
      const matched = registry.find(raw);
      const role = matched?.name || raw;
      const years = validYears(row.years) ? Number(row.years) : null;
      const errors = [];
      if (
        matched?.removed &&
        (!original || registry.find(read(original).role)?.id !== matched.id)
      )
        errors.push("Role removed. Restore it or choose another role.");
      if (!/^[A-Z0-9][A-Z0-9_.@-]{0,63}$/.test(id))
        errors.push("Invalid employee ID");
      else if (
        id !== original &&
        (demo.includes(id) ||
          read(id) ||
          db.prepare("SELECT 1 FROM administrators WHERE id=?").get(id))
      )
        errors.push("ID already in use");
      if (seen.has(id)) errors.push("Duplicate ID in file");
      seen.add(id);
      if (!list && (!name || name.length > 50))
        errors.push("Name required (up to 50 characters)");
      if (!list && (!role || role.length > 60))
        errors.push("Role required (up to 60 characters)");
      if (!list && years === null) errors.push("Enter 0 to 80 years");
      const email = clean(row.email).toLowerCase();
      if (email && !validEmail(email)) errors.push("Invalid email address");
      // Leaving the field out of an edit keeps the current manager.
      const lead =
        row.manager === undefined && original
          ? read(original).manager || ""
          : clean(row.manager).toUpperCase();
      if (lead && !activeAdmin(lead))
        errors.push("Manager needs an active administrator account");
      return {
        line: row.line || i + 2,
        id,
        name,
        role,
        years,
        email,
        manager: lead,
        errors,
      };
    });
  }
  const validYears = (v) =>
    /^\d+(\.\d+)?$/.test(String(v).trim()) && Number(v) <= 80;
  const activeAdmin = (id) =>
    !!db
      .prepare("SELECT 1 FROM administrators WHERE id=? AND disabled=0")
      .get(id);
  function create({ id, name, role, years, manager }) {
    save({
      id,
      name,
      role: role && registry.ensure(role),
      years,
      manager: manager || undefined,
      module: 0,
      segment: 0,
      history: [],
      active: null,
      round: 1,
      addedAt: Date.now(),
    });
  }
  // Only the ID is essential. Unusable profile values are left for the person to enter.
  function fromList(row) {
    const id = clean(row.id).toUpperCase(),
      name = clean(row.name),
      role = clean(row.role),
      manager = clean(row.manager).toUpperCase();
    return {
      line: row.line,
      id,
      name: name && name.length <= 50 ? name : id,
      role: role.length > 60 || registry.find(role)?.removed ? "" : role,
      years: validYears(row.years) ? row.years : null,
      email: row.email,
      manager: activeAdmin(manager) ? manager : "",
    };
  }
  // Someone who never used an emailed link gets a new one when the list is uploaded
  // again. Anyone who has chosen a password or started training is left alone.
  function needsInvitation(id, email, invitation) {
    if (!validEmail(email)) return false;
    if (invitation)
      return (
        !!invitation.failed ||
        invitation.until < Date.now() ||
        invitation.email !== email
      );
    return (
      !!digestFor(id) &&
      !digestFor(id).startsWith("scrypt:") &&
      !read(id).deadline &&
      !db.prepare("SELECT 1 FROM contacts WHERE id=?").get(id)
    );
  }
  // Create an account for every usable row. Rows with mistakes are reported and do not
  // stop the others.
  function createAll({ rows: source, columns }, res) {
    const invitations = api.invites.all();
    const known = [],
      fresh = [];
    for (const row of source.map(fromList))
      (row.id && read(row.id) ? known : fresh).push(row);
    const rows = validate(fresh, null, true);
    const ready = rows.filter((r) => !r.errors.length),
      skipped = rows.filter((r) => r.errors.length);
    const issued = [],
      invited = [],
      again = new Map();
    for (const { id, email } of known) {
      const address = clean(email).toLowerCase();
      if (needsInvitation(id, address, invitations.get(id)))
        again.set(id, address);
    }
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const row of ready) {
        create(row);
        const login = issue(row.id);
        if (row.email) invited.push(api.invites.create(row.id, row.email));
        else issued.push({ ...login, name: row.name });
      }
      for (const [id, email] of again)
        invited.push(api.invites.create(id, email));
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
    if (invited.length) api.invites.sendAll(invited);
    res.locals.target =
      ready.length +
      " created, " +
      invited.length +
      " emailed, " +
      skipped.length +
      " skipped";
    return res.json({
      learners: all(),
      columns,
      created: ready.length,
      invited: ready.length - issued.length,
      invitedAgain: again.size,
      existed: known.length,
      issued,
      skipped,
      localMail,
      roles: registry.names(),
      settings: registry.list(),
    });
  }
  function issue(id) {
    const password = randomBytes(15).toString("base64url");
    setPassword(id, hash(password));
    return { id, password };
  }
  function handle(req, res) {
    const { path, body: b } = req;
    const bad = (error) => res.status(400).json({ error });
    if (path === "/trainees/template" && req.method === "GET")
      return template().then((buffer) =>
        res.attachment("PalC-trainee-template.xlsx").send(buffer),
      );
    if (req.method !== "POST" || !b) return bad("Invalid request.");
    if (path === "/trainees/directory" && process.env.EMPLOYEE_DB) {
      return openDatabase(process.env.EMPLOYEE_DB).then(
        (list) => createAll(list, res),
        () =>
          bad(
            "Could not read the employee directory. Check EMPLOYEE_DB and the portal_employees view.",
          ),
      );
    }
    if (path === "/trainees/upload")
      return readList(b.file).then(
        (list) => createAll(list, res),
        (e) => bad(e.message),
      );
    const u = typeof b.original === "string" && read(b.original);
    if (path !== "/trainees/add" && !u)
      return bad("Trainee no longer exists. Refresh the directory.");
    const issued = [],
      invited = [];
    db.exec("BEGIN IMMEDIATE");
    try {
      if (path === "/trainees/add" || path === "/trainees/edit") {
        const edit = path === "/trainees/edit";
        if (
          !Array.isArray(b.rows) ||
          !b.rows.length ||
          b.rows.length > (edit ? 1 : maxRows)
        )
          throw Error("Check the number of trainees.");
        const rows = validate(b.rows, edit ? u.id : null);
        const invalid = rows.find((r) => r.errors.length);
        if (invalid) throw Error(invalid.errors.join(". "));
        for (const { id, name, role, years, email, manager } of rows) {
          const profile = {
            id,
            name,
            role: registry.ensure(role),
            years,
            manager: manager || undefined,
          };
          if (edit) {
            if (id !== u.id) {
              db.prepare("UPDATE contacts SET id=? WHERE id=?").run(id, u.id);
              db.prepare("UPDATE sent SET id=? WHERE id=?").run(id, u.id);
              db.prepare("UPDATE learners SET id=? WHERE id=?").run(id, u.id);
              const moved = db
                .prepare("UPDATE trainee_login SET id=? WHERE id=?")
                .run(id, u.id);
              if (!moved.changes) issued.push(issue(id));
              if (demo.includes(u.id)) credentials.run(u.id, "disabled");
            }
            save({ ...u, ...profile });
          } else {
            create(profile);
            // An invited trainee chooses a password from the emailed link instead.
            const login = issue(id);
            if (email) invited.push(api.invites.create(id, email));
            else issued.push(login);
          }
        }
      } else if (path === "/trainees/remove") {
        archive(db, "Trainee", u.name + " · " + u.id, u);
        db.prepare("DELETE FROM learners WHERE id=?").run(u.id);
        db.prepare("DELETE FROM trainee_login WHERE id=?").run(u.id);
        if (demo.includes(u.id)) credentials.run(u.id, "disabled");
      } else if (path === "/trainees/password") {
        issued.push(issue(u.id));
        api.invites.cancel(u.id);
      } else throw Error("Unknown action.");
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      return bad(publicMessage(e));
    }
    if (u && path !== "/trainees/add") invalidate(u.id);
    if (invited.length) api.invites.sendAll(invited);
    res.json({
      learners: all(),
      issued,
      invited: invited.map(({ id, email }) => ({ id, email })),
      roles: registry.names(),
      settings: registry.list(),
    });
  }
  const api = {
    handle,
    verify,
    issue,
    // services.js supplies this once mail is ready.
    invites: null,
    verifyCurrent: (id, p) => verify(id, p, adminPassword),
    async recover(id, next, valid) {
      if (
        typeof next !== "string" ||
        next.trim().length < 8 ||
        next.length > 128
      )
        throw Error("Use 8 to 128 characters. Request a fresh code.");
      const salt = randomBytes(16).toString("hex");
      const key = await derive(next, salt, 64);
      if (!valid()) throw Error("Account changed. Request a new code.");
      setPassword(id, "scrypt:" + salt + ":" + key.toString("hex"));
    },
    changePassword,
  };
  return api;
}
