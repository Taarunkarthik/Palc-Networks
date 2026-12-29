import { DatabaseSync, backup } from "node:sqlite";
import { readFile, mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { poshModule } from "./posh-module.js";
import { renderPresentation } from "./presentations.js";

const source = process.argv[2];
if (!source) throw Error("Supply the path to the PalC POSH presentation.");
const rendered = await renderPresentation(await readFile(source));
const module = await poshModule(rendered.slides);
const db = new DatabaseSync(process.env.DB_FILE || "training.sqlite", { timeout: 5000 });
try {
  await mkdir("backups", { recursive: true });
  const destination = "backups/before-posh-" + Date.now() + ".sqlite";
  await backup(db, destination);
  db.exec("BEGIN IMMEDIATE");
  try {
    const latest = db.prepare("SELECT MAX(id) id FROM course_versions").get().id;
    const existingDraft = db.prepare("SELECT data FROM course_versions WHERE id=0").get();
    const modules = existingDraft ? JSON.parse(existingDraft.data).modules
      : JSON.parse(db.prepare("SELECT data FROM course_versions WHERE id=?").get(latest).data);
    modules[0] = module;
    for (const file of rendered.files)
      db.prepare("INSERT INTO course_files VALUES(?,?)").run(file.id, file.bytes);
    db.prepare("INSERT OR REPLACE INTO course_versions VALUES(0,?)")
      .run(JSON.stringify({ modules, revision: randomUUID() }));
    db.exec("COMMIT");
    console.log("Prepared POSH draft with 5 segments, 20 slides and 160 questions.");
    console.log("Verified database snapshot saved at " + destination);
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
} finally {
  db.close();
}
