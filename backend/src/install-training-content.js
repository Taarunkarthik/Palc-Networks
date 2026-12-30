import { DatabaseSync, backup } from "node:sqlite";
import { readFile, mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";

const databaseFile = process.env.DB_FILE || "training.sqlite";
const db = new DatabaseSync(databaseFile, { timeout: 5000 });
try {
  const bundle = JSON.parse(await readFile(new URL("../content/starter-modules.json", import.meta.url), "utf8"));
  if (bundle.length !== 2) throw Error("Training content bundle is incomplete.");
  const draftRow = db.prepare("SELECT data FROM course_versions WHERE id=0").get();
  const latest = db.prepare("SELECT MAX(id) AS id FROM course_versions").get().id;
  const modules = draftRow
    ? JSON.parse(draftRow.data).modules
    : JSON.parse(db.prepare("SELECT data FROM course_versions WHERE id=?").get(latest).data);
  const missing = bundle.filter((module) => !modules.some((existing) => existing.title === module.title));
  if (!missing.length) {
    console.log("POSH and Information Security are already in Course editor.");
    process.exit(0);
  }
  const assets = new Map();
  for (const module of missing)
    for (const lesson of module.lessons)
      for (const file of lesson.files)
        for (const slide of file.slides || [])
          assets.set(slide.id, await readFile(new URL("../content/starter-assets/" + slide.id, import.meta.url)));
  await mkdir("backups", { recursive: true });
  await backup(db, "backups/before-content-install-" + Date.now() + ".sqlite");
  db.exec("BEGIN IMMEDIATE");
  try {
    const posh = missing.find((module) => module.title.startsWith("POSH Awareness"));
    const security = missing.find((module) => module.title.startsWith("Information Security Awareness"));
    if (posh) modules.unshift(posh);
    if (security) {
      const after = modules.findIndex((module) => module.title.startsWith("POSH Awareness"));
      modules.splice(after + 1, 0, security);
    }
    for (const [id, bytes] of assets)
      db.prepare("INSERT OR IGNORE INTO course_files(id,data) VALUES(?,?)").run(id, bytes);
    db.prepare("INSERT OR REPLACE INTO course_versions(id,data) VALUES(0,?)")
      .run(JSON.stringify({ modules, revision: randomUUID() }));
    db.exec("COMMIT");
    console.log("Added POSH and Information Security to the Course editor draft.");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
} finally {
  db.close();
}
