import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { safetyCopy } from "./snapshots.js";
import { poshModule } from "./posh-module.js";

const db = new DatabaseSync(process.env.DB_FILE || "training.sqlite", { timeout: 5000 });
try {
  const row = db.prepare("SELECT data FROM course_versions WHERE id=0").get();
  if (!row) throw Error("No course draft exists.");
  const draft = JSON.parse(row.data);
  const current = draft.modules.find((module) => module.title.startsWith("POSH Awareness"));
  if (!current || current.lessons.length !== 5) throw Error("POSH draft not found.");
  const slides = current.lessons.flatMap((lesson) => lesson.files[0].slides);
  const revised = await poshModule(slides);
  await safetyCopy(db, "before-posh-questions");
  for (const [index, lesson] of current.lessons.entries())
    lesson.bank = revised.lessons[index].bank;
  draft.revision = randomUUID();
  const result = db.prepare("UPDATE course_versions SET data=? WHERE id=0 AND data=?")
    .run(JSON.stringify(draft), row.data);
  if (!result.changes) throw Error("The draft changed during the update.");
  console.log("Updated 160 POSH questions in the local draft.");
} finally {
  db.close();
}
