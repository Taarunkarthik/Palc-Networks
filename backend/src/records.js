import { randomUUID } from "node:crypto";
export function initializeRecords(db) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS recycle(token TEXT PRIMARY KEY,kind TEXT,label TEXT,at INTEGER,item TEXT)",
  );
  if (
    !db
      .prepare("PRAGMA table_info(administrators)")
      .all()
      .some((c) => c.name === "access")
  )
    db.exec("ALTER TABLE administrators ADD COLUMN access TEXT DEFAULT 'full'");
}
export function archive(db, kind, label, item) {
  db.prepare("INSERT INTO recycle VALUES(?,?,?,?,?)").run(
    randomUUID(),
    kind,
    label,
    Date.now(),
    JSON.stringify(item),
  );
}
export function restoreLearner(db, manager, token) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const row = db
      .prepare("SELECT item FROM recycle WHERE token=? AND kind='Trainee'")
      .get(token);
    if (!row) throw Error("Record already restored.");
    const u = JSON.parse(row.item);
    if (
      db
        .prepare(
          "SELECT id FROM learners WHERE id=? UNION SELECT id FROM administrators WHERE id=?",
        )
        .get(u.id, u.id)
    )
      throw Error("Employee ID in use. Resolve the conflict before restoring.");
    db.prepare("INSERT INTO learners VALUES(?,?)").run(u.id, row.item);
    const login = manager.issue(u.id);
    db.prepare("DELETE FROM recycle WHERE token=?").run(token);
    db.exec("COMMIT");
    return login;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export function permitted(access, path) {
  if (!access || access === "full") return true;
  if (
    [
      "/state",
      "/notifications",
      "/pulse",
      "/account",
      "/login",
      "/logout",
      "/password",
      "/forgot",
      "/reset",
      "/verify-email",
      "/confirm-email",
      "/config",
      "/two-step",
      "/login-code",
    ].includes(path)
  )
    return true;
  return access === "editor"
    ? ["/course", "/course/template", "/material", "/narration", "/practice"].includes(path)
    : [
        "/performance.pdf",
        "/trainees.xlsx",
        "/certificate",
        "/trainee",
        "/analytics",
        // The activity log covers every team, so managers cannot open it.
        ...(access === "manager" ? [] : ["/activity"]),
      ].includes(path);
}
export function compareCourse(before, after) {
  const rows = [];
  function compare(old, next, type, path, describe, children) {
    const byId = new Map(old.map((x) => [x.id, x]));
    for (const [i, item] of next.entries()) {
      const prior = byId.get(item.id),
        name = describe(item),
        label = path + name;
      if (!prior) rows.push(["Added", type, label]);
      else {
        byId.delete(item.id);
        if (old.indexOf(prior) !== i)
          rows.push([
            "Moved",
            type,
            label + " · " + (old.indexOf(prior) + 1) + " → " + (i + 1),
          ]);
        if (children) children(prior, item, label + " / ");
        else if (JSON.stringify(prior) !== JSON.stringify(item))
          rows.push(["Changed", type, path + describe(prior) + " → " + name]);
      }
    }
    for (const item of byId.values())
      rows.push(["Removed", type, path + describe(item)]);
  }
  compare(
    before,
    after,
    "Module",
    "",
    (m) => m.title,
    (a, b, path) => {
      if (a.title !== b.title)
        rows.push(["Renamed", "Module", a.title + " → " + b.title]);
      compare(
        a.lessons,
        b.lessons,
        "Segment",
        path,
        (l) => l.name,
        (x, y, p) => {
          if (x.name !== y.name)
            rows.push(["Renamed", "Segment", path + x.name + " → " + y.name]);
          for (const [i, t] of Array.from(
            { length: Math.max(x.topics.length, y.topics.length) },
            (_, i) => [i, y.topics[i]],
          )) {
            const old = x.topics[i],
              text = (v) =>
                v
                  ? [v.label, v.body, v.detail].filter(Boolean).join(" · ")
                  : "—";
            if (text(old) !== text(t))
              rows.push([
                "Changed",
                "Slide",
                p + (i + 1) + " · " + text(old) + " → " + text(t),
              ]);
          }
          const before = x.roleNotes || {},
            after = y.roleNotes || {};
          for (const role of Object.keys({ ...before, ...after }))
            if ((before[role] || "") !== (after[role] || ""))
              rows.push([
                "Changed",
                "Role note",
                p + role + " · " + (after[role] || "removed"),
              ]);
          compare(x.files, y.files, "File", p, (f) => f.name);
          compare(
            x.bank || [],
            y.bank || [],
            "Question",
            p,
            (q) =>
              q.question +
              " · " +
              q.options.join(" | ") +
              " · Answer " +
              (q.correct + 1) +
              " · " +
              [q.role, q.min, q.max, q.difficulty, q.topic].join(" "),
          );
        },
      );
    },
  );
  return rows;
}
