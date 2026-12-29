import test from "node:test";
import assert from "node:assert/strict";
import { poshModule } from "./posh-module.js";
import { testPortal } from "./test-portal.js";
import { chromium } from "playwright-core";

test("POSH slides, five question banks and trainee material access", async (t) => {
  const portal = await testPortal(t);
  const slides = Array.from({ length: 20 }, (_, index) => ({
    id: "posh-slide-" + index, number: index + 1, text: "Slide " + (index + 1), width: 1200, height: 675,
  }));
  const module = await poshModule(slides);
  assert.equal(module.lessons.length, 5);
  for (const lesson of module.lessons) {
    assert.equal(lesson.bank.length, 32);
    assert.equal(new Set(lesson.bank.map((question) => question.question)).size, 32);
    assert.equal(lesson.topics.length, lesson.files[0].slides.length);
    assert.ok(lesson.topics.every((topic) => topic.body.length > 80 && topic.detail.length > 80));
    assert.ok(lesson.bank.every((question) => question.options.length === 4 && question.correct >= 0 && question.correct < 4));
  }
  const modules = JSON.parse(portal.db.prepare("SELECT data FROM course_versions WHERE id=1").get().data);
  modules[0] = module;
  portal.db.prepare("INSERT INTO course_versions VALUES(0,?)").run(JSON.stringify({ modules, revision: "posh-test" }));
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
  for (const slide of slides) portal.db.prepare("INSERT INTO course_files VALUES(?,?)").run(slide.id, png);
  const admin = portal.client();
  await admin("login", { id: "ADMIN", password: portal.password });
  const coverage = await admin("course", { action: "coverage", revision: "posh-test" });
  assert.deepEqual(coverage.alerts, []);
  await admin("course", { action: "publish", revision: "posh-test" });
  const trainee = portal.client();
  await trainee("login", { id: "DEMO01", password: "demo" });
  await trainee("enroll", { name: "POSH learner", role: "Sales", years: 2 });
  assert.ok(Buffer.isBuffer(await trainee("material?id=" + slides[0].id)));
  await trainee("material?id=" + module.lessons[0].files[0].id, undefined, 403);
  await trainee("material?id=" + slides[0].id + "&download=1", undefined, 403);
  await trainee("material?id=" + slides[19].id, undefined, 404);
  const state = await trainee("state");
  assert.ok(!JSON.stringify(state).includes('"correct"'));
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "msedge" });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(portal.base);
  await page.request.post(portal.base + "/api/login", { data: { id: "DEMO01", password: "demo" } });
  await page.reload();
  await page.getByRole("button", { name: "Start learning", exact: true }).click();
  const viewer = page.locator(".presentationViewer");
  await viewer.waitFor();
  assert.equal(await viewer.locator("figure:not([hidden])").count(), 1);
  await viewer.getByRole("button", { name: "Next slide", exact: true }).click();
  assert.match(await viewer.locator("figure:not([hidden])").innerText(), /Slide 2 of 5/);
  assert.equal(await page.locator(".resource a[download]").count(), 0);
  await page.evaluate(() => document.documentElement.dataset.theme = "light");
  assert.ok(await viewer.isVisible());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});
