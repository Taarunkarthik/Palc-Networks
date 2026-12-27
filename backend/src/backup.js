import { DatabaseSync, backup } from "node:sqlite";
import { mkdirSync, chmodSync } from "node:fs";
import { join } from "node:path";

const folder = process.env.BACKUP_DIR || "backups";
const db = new DatabaseSync(process.env.DB_FILE || "training.sqlite", {
  readOnly: true,
  timeout: 5000,
});
try {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const destination = join(
    folder,
    "palc-" + new Date().toISOString().replaceAll(":", "-") + ".sqlite",
  );
  await backup(db, destination);
  chmodSync(destination, 0o600);
  const copy = new DatabaseSync(destination, { readOnly: true });
  try {
    if (copy.prepare("PRAGMA quick_check").get().quick_check !== "ok")
      throw Error("Backup verification failed");
    const count = copy.prepare("SELECT COUNT(*) AS n FROM learners").get().n;
    console.log("Verified snapshot", destination, "with", count, "trainees");
  } finally {
    copy.close();
  }
} finally {
  db.close();
}
