import { DatabaseSync, backup } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { slideNotes } from "./slide-notes.js";

const db = new DatabaseSync(process.env.DB_FILE || "training.sqlite", { timeout: 5000 });
try {
  const row = db.prepare("SELECT data FROM course_versions WHERE id=0").get();
  if (!row) throw Error("Create a course draft first.");
  const draft = JSON.parse(row.data);
  for (const [title, course, count] of [
    ["POSH Awareness — Respectful Workplace", "posh", 20],
    ["Information Security Awareness & Compliance Training", "security", 30],
  ]) {
    const module = draft.modules.find((item) => item.title === title);
    if (!module) throw Error("Missing module: " + title);
    const numbers = [];
    for (const lesson of module.lessons) {
      const slides = lesson.files.flatMap((file) => file.slides || []);
      numbers.push(...slides.map((slide) => slide.number));
      lesson.topics = slideNotes(course, slides);
    }
    if (numbers.length !== count || numbers.some((n, i) => n !== i + 1))
      throw Error("Unexpected slide order in " + title);
  }
  await mkdir("backups", { recursive: true });
  await backup(db, "backups/before-reading-" + Date.now() + ".sqlite");
  draft.revision = randomUUID();
  const result = db.prepare("UPDATE course_versions SET data=? WHERE id=0 AND data=?").run(JSON.stringify(draft), row.data);
  if (!result.changes) throw Error("Draft changed. Retry the update.");
  console.log("Saved notes for 20 POSH and 30 information security slides.");
} finally {
  db.close();
}
