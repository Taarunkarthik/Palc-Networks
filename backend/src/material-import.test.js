import test from "node:test";
import assert from "node:assert/strict";
import { testPortal } from "./test-portal.js";
import { poshModule } from "./posh-module.js";

test("POSH options vary across topics and retain one correct answer", async () => {
  const module = await poshModule(Array.from({ length: 20 }, (_, i) => ({ number: i + 1 })));
  for (const lesson of module.lessons) {
    assert.ok(new Set(lesson.bank.map((q) => JSON.stringify([...q.options].sort()))).size >= 4);
    for (const q of lesson.bank) {
      assert.equal(new Set(q.options).size, 4);
      assert.ok(q.correct >= 0 && q.correct < 4);
    }
  }
});

test("Import text creates a new draft module without modifying published lessons", async (t) => {
  const portal = await testPortal(t);
  const admin = portal.client();
  await admin("login", { id: "ADMIN", password: portal.password });
  const course = await admin("course");
  const subjects = ["firewalls", "routers", "switches", "servers", "backups", "accounts", "databases", "networks", "sensors", "systems"];
  const actions = ["monitoring", "reviewing", "documenting", "verifying", "testing", "reporting", "maintaining", "recording", "checking", "updating"];
  const paragraphs = subjects.flatMap((subject) => actions.map((action) =>
    "Employees must document " + subject + " carefully before " + action + " the approved operational procedure."));
  const result = await admin("course", {
    action: "importMaterial", revision: course.revision, title: "Procedure training",
    name: "training.txt", file: Buffer.from(paragraphs.join("\n\n")).toString("base64"),
  });
  const module = result.editor.at(-1);
  assert.equal(module.title, "Procedure training");
  assert.equal(module.lessons.length, 5);
  assert.ok(module.lessons.every((lesson) => lesson.count >= 16));
  assert.equal(result.version, course.version);
});
