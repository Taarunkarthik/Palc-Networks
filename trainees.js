import { DatabaseSync } from "node:sqlite";
import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
const derive = promisify(scrypt);
import ExcelJS from "exceljs";

const headers = ["Employee ID", "Name", "Role", "Years of experience"];
const optional = ["Email (optional)", "Manager ID (optional)"];
const aliases = [
  ["employeeid", "empid", "employeeids", "id"],
  ["name", "employeename", "fullname", "traineename", "names"],
  ["role", "jobrole", "designation", "roles"],
  [
    "yearsofexperience",
    "workexperience",
    "years",
    "experience",
    "yearsofworkexperience",
    "experienceyears",
    "experienceinyears",
  ],
  ["emailoptional", "email", "emailaddress", "workemail"],
  ["manageridoptional", "managerid", "manager"],
];
const hash = (code) => createHash("sha256").update(code).digest("hex");
const clean = (v) => (typeof v === "string" ? v.trim() : "");
const normal = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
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
async function parseFile(encoded) {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(Buffer.from(encoded, "base64"));
  const sheet = book.worksheets[0];
  const findHeader = sheet.getRow(1).values.map((v) => normal(String(v)));
  const columns = aliases.map((names) =>
    findHeader.findIndex((h) => names.includes(h)),
  );
  if (columns.slice(0, headers.length).includes(-1)) throw Error("Missing columns");
  const rows = [];
  sheet.eachRow((row, line) => {
    if (line === 1) return;
    const values = columns.map((n) => {
      if (n < 0) return "";
      const c = row.getCell(n);
      if (
        c.formula ||
        c.type === ExcelJS.ValueType.Date ||
        c.type === ExcelJS.ValueType.Error
      )
        return "";
      if (
        n === columns[0] &&
        typeof c.value === "number" &&
        /^0+$/.test(c.numFmt)
      )
        return c.text.padStart(c.numFmt.length, "0");
      return c.text.trim();
    });
    if (values.some(Boolean)) {
      const [id, name, role, years, email, manager] = values;
      rows.push({ line, id, name, role, years, email, manager });
    }
  });
  return rows;
}

import { archive } from "./records.js";
import { validEmail } from "./mail.js";
export function traineeManager({
  adminPassword,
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
  const lookup = db.prepare("SELECT digest FROM trainee_login WHERE id=?");
  const digestFor = (id) => lookup.get(id)?.digest;
  async function verify(id, password, adminPassword) {
    if (typeof password !== "string" || !password) return false;
    const digest = digestFor(id);
    if (!digest)
      return id === "ADMIN"
        ? hash(password) === hash(adminPassword)
        : demo.includes(id) && password === "demo";
    // Existing random, system-issued credentials retain their original format.
    if (!digest.startsWith("scrypt:")) return digest === hash(password);
    const [, salt, stored] = digest.split(":");
    const key = await derive(password, salt, 64);
    return (
      digestFor(id) === digest &&
      timingSafeEqual(key, Buffer.from(stored, "hex"))
    );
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
    credentials.run(id, "scrypt:" + salt + ":" + key.toString("hex"));
  }
  const invalidate = (id) => {
    for (const [key, owner] of sessions) if (owner === id) sessions.delete(key);
  };
  function validate(rows, original) {
    const seen = new Set();
    return rows.map((row, i) => {
      const id = clean(row.id).toUpperCase(),
        name = clean(row.name),
        raw = clean(row.role);
      const matched = registry.find(raw);
      const role = matched?.name || raw;
      const years = Number(row.years);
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
      if (!name || name.length > 50)
        errors.push("Name required (up to 50 characters)");
      if (!role || role.length > 60)
        errors.push("Role required (up to 60 characters)");
      if (!/^\d+(\.\d+)?$/.test(String(row.years).trim()) || years > 80)
        errors.push("Enter 0 to 80 years");
      const email = clean(row.email).toLowerCase();
      if (email && !validEmail(email)) errors.push("Invalid email address");
      // Leaving the field out of an edit keeps the current manager.
      const lead =
        row.manager === undefined && original
          ? read(original).manager || ""
          : clean(row.manager).toUpperCase();
      if (
        lead &&
        !db
          .prepare("SELECT 1 FROM administrators WHERE id=? AND disabled=0")
          .get(lead)
      )
        errors.push("Manager needs an active administrator account");
      return {
        line: row.line || i + 2,
        id,
        name,
        role,
        years: Number.isFinite(years) ? years : null,
        email,
        manager: lead,
        errors,
      };
    });
  }
  function issue(id) {
    const password = randomBytes(15).toString("base64url");
    credentials.run(id, hash(password));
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
      let external;
      try {
        external = new DatabaseSync(process.env.EMPLOYEE_DB, {
          readOnly: true,
          allowExtension: false,
        });
        const rows = [];
        for (const r of external
          .prepare(
            "SELECT * FROM portal_employees ORDER BY id",
          )
          .iterate()) {
          if (!read(String(r.id).trim().toUpperCase()))
            rows.push({
              id: String(r.id ?? ""),
              name: r.name,
              role: r.role,
              years: r.years,
              email: r.email ?? "",
              manager: r.manager ?? "",
            });
          if (rows.length === maxRows) break;
        }
        if (!rows.length) return bad("No new employees to import.");
        return res.json({ rows: validate(rows) });
      } catch {
        return bad(
          "Could not read the employee directory. Check EMPLOYEE_DB and the portal_employees view.",
        );
      } finally {
        external?.close();
      }
    }
    if (path === "/trainees/preview") {
      return parseFile(b.file)
        .then((rows) => {
          if (!rows.length || rows.length > maxRows)
            return bad("Include 1 to 1,000 trainee rows on the first sheet.");
          return res.json({ rows: validate(rows) });
        })
        .catch(() =>
          bad(
            "Use an .xlsx file with Employee ID, Name, Role and Years of experience in the first row.",
          ),
        );
    }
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
            save({
              ...profile,
              module: 0,
              segment: 0,
              history: [],
              active: null,
              round: 1,
              addedAt: Date.now(),
            });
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
      return bad(e.message);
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
      credentials.run(id, "scrypt:" + salt + ":" + key.toString("hex"));
    },
    changePassword,
  };
  return api;
}
