import { randomUUID } from "node:crypto";
import { roles } from "./course.js";
import { profileFor } from "./personalize.js";

const key = (name) => name.trim().toLowerCase().replace(/\s+/g, " ");
const defaults = () => [
  { from: 0, level: 0 },
  { from: 2, level: 1 },
  { from: 5, level: 2 },
];
export function roleSettings(db) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS role_settings (id TEXT PRIMARY KEY, settings TEXT NOT NULL)",
  );
  const write = db.prepare("INSERT OR REPLACE INTO role_settings VALUES (?,?)");
  const list = () =>
    db
      .prepare("SELECT settings FROM role_settings ORDER BY rowid")
      .all()
      .map((r) => JSON.parse(r.settings));
  function store(r) {
    write.run(r.id, JSON.stringify(r));
  }
  function find(name, items = list()) {
    if (!name) return;
    const exact = items.find((r) => r.names.some((v) => key(v) === key(name)));
    if (exact) return exact;
    const base = profileFor({ role: name, years: 0 }).role;
    return items.find((r) => key(r.names[0]) === key(base));
  }
  function ensure(name) {
    const existing = find(name);
    if (existing) return existing.name;
    store({
      name,
      names: [name],
      id: randomUUID(),
      bands: defaults(),
      removed: false,
    });
    return name;
  }
  if (!list().length) Object.keys(roles).forEach(ensure);
  for (const row of db
    .prepare("SELECT DISTINCT json_extract(data,'$.role') role FROM learners")
    .all())
    if (row.role) ensure(row.role);
  const names = () =>
    list()
      .filter((r) => !r.removed)
      .map((r) => r.name);
  function profile(u) {
    const items = list();
    const r = find(u.role, items);
    const p = profileFor({ ...u, role: r?.names[0] || u.role });
    if (r) {
      p.role = r.name;
      p.level = r.bands.findLast((b) => b.from <= u.years).level;
    }
    p.matches = (name) =>
      r ? find(name, items)?.id === r.id : key(name) === key(u.role);
    return p;
  }
  function change(b) {
    const items = list();
    const entry = items.find((r) => r.id === b.id);
    if (b.id && !entry) throw Error("Role not found.");
    if (entry && ["remove", "restore"].includes(b.action)) {
      if (b.action === "remove" && !entry.removed && names().length === 1)
        throw Error("Keep at least one active role.");
      entry.removed = b.action === "remove";
      store(entry);
      return;
    }
    const name =
      typeof b.name === "string" ? b.name.trim().replace(/\s+/g, " ") : "";
    if (!name || name.length > 60)
      throw Error("Enter a role name up to 60 characters.");
    const match = items.find((r) => r.names.some((v) => key(v) === key(name)));
    if (match && match.id !== entry?.id)
      throw Error("That role already exists. Check active and removed roles.");
    if (!Array.isArray(b.bands) || !b.bands.length || b.bands[0].from !== 0)
      throw Error("The first range must start at zero.");
    const bands = b.bands.map(({ from, level }, i) => {
      if (
        !Number.isFinite(from) ||
        from > 80 ||
        (i && from <= b.bands[i - 1].from) ||
        ![0, 1, 2].includes(level)
      )
        throw Error(
          "Start years must increase from 0 to 80. Choose a difficulty for each range.",
        );
      return { from, level };
    });
    const r = entry || { id: randomUUID(), names: [], removed: false };
    db.exec("BEGIN IMMEDIATE");
    try {
      if (entry && entry.name !== name) {
        const update = db.prepare(
          "UPDATE learners SET data=json_set(data,'$.role',?) WHERE id=?",
        );
        for (const row of db
          .prepare("SELECT id,json_extract(data,'$.role') role FROM learners")
          .all()) {
          if (find(row.role, items)?.id === entry.id) update.run(name, row.id);
        }
      }
      if (!r.names.includes(name)) r.names.push(name);
      store({ ...r, name, bands });
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  return { list, names, profile, find, ensure, change };
}
