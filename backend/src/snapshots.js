import { DatabaseSync, backup } from "node:sqlite";
import {
  mkdirSync,
  chmodSync,
  existsSync,
  renameSync,
  readdirSync,
  openSync,
  closeSync,
  unlinkSync,
} from "node:fs";
import { join } from "node:path";
const folder = process.env.BACKUP_DIR || "backups";
function check(db) {
  if (db.prepare("PRAGMA quick_check").get().quick_check !== "ok")
    throw Error("Snapshot verification failed");
  return db.prepare("SELECT count(*) AS n FROM learners").get().n;
}
export async function dailySnapshot(db) {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const today = new Date().toISOString().slice(0, 10);
  const output = join(folder, "daily-" + today + ".sqlite");
  if (existsSync(output)) return;
  const tmp = output + "." + process.pid + ".partial";
  await backup(db, tmp);
  chmodSync(tmp, 0o600);
  const copy = new DatabaseSync(tmp, { readOnly: true });
  try {
    check(copy);
  } finally {
    copy.close();
  }
  renameSync(tmp, output);
  const previous = readdirSync(folder)
    .filter((f) => /^daily-\d{4}-\d{2}-\d{2}\.sqlite$/.test(f))
    .sort();
  for (const f of previous.slice(0, -14)) unlinkSync(join(folder, f));
}
// Course commands keep a copy of the database before they change the draft. On a server the
// code folder is read-only, so the copy belongs with the other backups.
export async function safetyCopy(db, name) {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const destination = join(folder, name + "-" + Date.now() + ".sqlite");
  await backup(db, destination);
  chmodSync(destination, 0o600);
  return destination;
}
export function scheduleBackups(db) {
  if (
    process.env.NODE_ENV === "test" ||
    process.env.PORT === "0" ||
    process.env.AUTO_BACKUP === "off" ||
    (process.env.DB_FILE && !process.env.BACKUP_DIR)
  )
    return;
  const run = () =>
    dailySnapshot(db).catch((e) =>
      console.error("Local backup failed:", e.message),
    );
  run();
  setInterval(run, 3600000).unref();
}
export async function restoreSnapshot(source, target) {
  if (!source || !target)
    throw Error(
      "Provide a snapshot and a new output database path. Existing files are never overwritten.",
    );
  const db = new DatabaseSync(source, { readOnly: true });
  try {
    check(db);
    db.prepare("SELECT data FROM course_versions WHERE id=1").get();
    closeSync(openSync(target, "wx", 0o600));
    await backup(db, target);
    const copy = new DatabaseSync(target, { readOnly: true });
    try {
      return check(copy);
    } finally {
      copy.close();
    }
  } finally {
    db.close();
  }
}
