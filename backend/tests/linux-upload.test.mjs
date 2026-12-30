import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { testPortal } from "../src/test-portal.js";
test("Upload and publish the real Information Security deck", async (t) => {
  const p = await testPortal(t),
    admin = p.client();
  await admin("login", { id: "ADMIN", password: p.password });
  let course = await admin("course");
  const edit = async (action, fields = {}) =>
    (course = await admin("course", {
      action,
      revision: course.revision,
      ...fields,
    }));
  const old = course.editor.map((m) => m.id);
  await edit("importMaterial", {
    name: "Security.pptx",
    file: readFileSync("docs/PalC-Information-Security-Training.pptx").toString(
      "base64",
    ),
  });
  for (const module of old) await edit("removeModule", { module });
  const lessons = course.editor[0].lessons;
  assert.equal(lessons.length, 5);
  for (const l of lessons) {
    assert.equal(l.files[0].slides.length, 6);
    assert.ok(l.topics.some((t) => t.body.length > 25));
  }
  const coverage = await admin("course", {
    action: "coverage",
    revision: course.revision,
  });
  await edit("publish", { acceptShortage: coverage.alerts.length > 0 });
  const learner = p.client();
  await learner("login", { id: "DEMO01", password: "demo" });
  await learner("enroll", { name: "Upload test", role: "Sales", years: 2 });
  for (const s of lessons[0].files[0].slides) {
    const b = await learner("material?id=" + s.id);
    assert.equal(b.toString("ascii", 1, 4), "PNG");
  }
  execFileSync(
    process.env.BROWSER_NODE || process.execPath,
    [
      "backend/tests/check-upload-view.mjs",
      p.base,
      lessons[0].topics[0].body.slice(0, 35),
    ],
    { stdio: "inherit" },
  );
});
