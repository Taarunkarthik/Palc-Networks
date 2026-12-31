import { DatabaseSync, backup } from "node:sqlite";
import { readFile, mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";

const databaseFile = process.env.DB_FILE || "training.sqlite";
const db = new DatabaseSync(databaseFile, { timeout: 5000 });
try {
  const bundle = JSON.parse(await readFile(new URL("../content/starter-modules.json", import.meta.url), "utf8"));
  const privacy = JSON.parse(await readFile(new URL("../content/privacy-modules.json", import.meta.url), "utf8"));
  bundle.push(...privacy);
  const draftRow = db.prepare("SELECT data FROM course_versions WHERE id=0").get();
  const latest = db.prepare("SELECT MAX(id) AS id FROM course_versions").get().id;
  const modules = draftRow
    ? JSON.parse(draftRow.data).modules
    : JSON.parse(db.prepare("SELECT data FROM course_versions WHERE id=?").get(latest).data);
  const missing = bundle.filter((module) => !modules.some((existing) => existing.id === module.id || existing.title === module.title));
  const refreshed = [];
  for (const source of privacy) {
    const existing = modules.find((module) => module.id === source.id);
    for (const lesson of source.lessons) {
      const target = existing?.lessons.find((item) => item.id === lesson.id);
      const file = target?.files.find((item) => item.id === lesson.files[0].id);
      const updated = lesson.files[0];
      if (file && updated.previousSlideIds?.length === file.slides?.length &&
          file.slides.every((slide, index) => slide.id === updated.previousSlideIds[index])) {
        file.slides = updated.slides;
        refreshed.push(...updated.slides);
      }
    }
  }
  if (!missing.length && !refreshed.length) {
    console.log("All starter modules are already in Course editor.");
    process.exit(0);
  }
  const assets = new Map();
  for (const slide of refreshed)
    assets.set(slide.id, await readFile(new URL("../content/starter-assets/" + slide.id, import.meta.url)));
  for (const module of missing)
    for (const lesson of module.lessons)
      for (const file of lesson.files)
        for (const slide of file.slides || [])
          assets.set(slide.id, await readFile(new URL("../content/starter-assets/" + slide.id, import.meta.url)));
  await mkdir("backups", { recursive: true });
  await backup(db, "backups/before-content-install-" + Date.now() + ".sqlite");
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const module of missing) {
      const preceding = bundle.slice(0, bundle.indexOf(module)).reverse();
      const previous = preceding.find((item) => modules.some((m) => m.id === item.id || m.title === item.title));
      const index = previous ? modules.findIndex((m) => m.id === previous.id || m.title === previous.title) + 1 : 0;
      modules.splice(index, 0, module);
    }
    for (const [id, bytes] of assets)
      db.prepare("INSERT OR IGNORE INTO course_files(id,data) VALUES(?,?)").run(id, bytes);
    db.prepare("INSERT OR REPLACE INTO course_versions(id,data) VALUES(0,?)")
      .run(JSON.stringify({ modules, revision: randomUUID() }));
    db.exec("COMMIT");
    console.log("Starter content updated in the Course editor draft.");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
} finally {
  db.close();
}
