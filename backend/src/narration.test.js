import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { existsSync, readFileSync } from "node:fs";
import { modules } from "./course.js";
import { testPortal } from "./test-portal.js";
import { chromium } from "playwright-core";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const page = vm.createContext({});
vm.runInContext(read("../../frontend/public/narration.js"), page);
const parts = (lesson) => page.narrationParts(lesson);
const prepared = [
  ...modules,
  ...JSON.parse(read("../content/starter-modules.json")),
  ...JSON.parse(read("../content/privacy-modules.json")),
];

test("Every prepared segment has a recording for each slide and role note", () => {
  const missing = [];
  for (const module of prepared)
    for (const lesson of module.lessons) {
      const slides = lesson.files?.flatMap((file) => file.slides || []) || [];
      for (const roleNote of [undefined, ...Object.values(lesson.roleNotes || {})]) {
        const read = parts({ ...lesson, roleNote });
        assert.equal(read.length, (slides.length || lesson.topics.length) + (roleNote ? 1 : 0), lesson.name);
        for (const part of read)
          if (!existsSync(new URL("../content/narration/" + part.key + ".ogg", import.meta.url)))
            missing.push(module.title + " / " + lesson.name + ", part " + part.slide);
      }
    }
  assert.deepEqual(missing, [], "Record these again, because their text changed");
});

test("Slides are read with their own notes and without page furniture", () => {
  const read = parts({
    topics: [
      { label: "Slide 2 · Asking IT", body: "Contact IT on 10.1.0.0/16.", detail: "$ show version\nIn practice: A login appears at 22:05." },
      { label: "Slide 1 · Start", body: "A first note." },
    ],
    files: [{ slides: [
      { number: 1, text: "PALC LEARN  |  POSH\nPOSH\rAWARENESS\nA Safe\r& Fair Workplace" },
      { number: 2, text: "01 | IT\nReport it\n02\n• A login appears at 22:05.\r• Names, \naccounts and [Privacy/DPO Desk]" },
    ] }],
    roleNote: "Tell HR.",
  });
  assert.equal(read[0].paragraphs.join(" "), "Posh awareness. A Safe and Fair Workplace. Start. A first note.");
  assert.equal(
    read[1].paragraphs.join(" "),
    "Report it. A login appears at 10 oh 5 PM. Names, accounts and Privacy or DPO Desk. Asking I T. Contact I T on 10 dot 1 dot 0 dot 0 slash 16.",
  );
  assert.equal(read[2].paragraphs.join(" "), "In your role. Tell HR.");
});

test("Reading aloud turns the slides, pauses, continues and falls back to a device voice", async (t) => {
  const portal = await testPortal(t);
  const [starter] = JSON.parse(read("../content/starter-modules.json"));
  const lesson = starter.lessons[0],
    slides = lesson.files[0].slides;
  // An edited last slide has no recording.
  slides[slides.length - 1].text += "\nThis line was added later. So was this one.";
  const row = portal.db.prepare("SELECT data FROM course_versions WHERE id=1").get();
  const saved = JSON.parse(row.data);
  (saved.modules || saved)[0] = starter;
  portal.db.prepare("UPDATE course_versions SET data=? WHERE id=1").run(JSON.stringify(saved));
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
  for (const slide of slides)
    portal.db.prepare("INSERT OR IGNORE INTO course_files VALUES(?,?)").run(slide.id, png);

  const key = parts(lesson)[0].key;
  assert.equal((await fetch(portal.base + "/api/narration?key=" + key)).status, 401);
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
    args: ["--autoplay-policy=no-user-gesture-required"],
  });
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(10000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  // Records what a device voice is asked to say.
  await p.addInitScript(() => {
    window.said = [];
    Object.defineProperty(window, "speechSynthesis", { value: {
      getVoices: () => [
        { name: "Remote", lang: "en-IN", localService: false },
        { name: "Device", lang: "en-GB", localService: true },
      ],
      cancel() {},
      speak(words) {
        window.said.push([words.text, words.voice.name]);
        setTimeout(() => words.onend(), 5);
      },
    } });
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  });
  const post = (path, data) => p.request.post(portal.base + "/api/" + path, { data });
  await p.goto(portal.base);
  await post("login", { id: "DEMO02", password: "demo" });
  await post("enroll", { name: "Test Learner", years: 2, role: "Sales" });
  assert.equal((await p.request.get(portal.base + "/api/narration?key=../../server")).status(), 404);
  assert.equal((await p.request.get(portal.base + "/api/narration?key=" + "0".repeat(16))).status(), 404);
  await p.reload();
  const button = (name) => p.getByRole("button", { name, exact: true });
  const status = p.locator(".listenBar small");
  const shown = p.locator(".presentationViewer figure:not([hidden]) figcaption");
  const playing = (at) => p.waitForFunction(
    (n) => narrator?.at === n && !narrator.audio.paused && narrator.audio.currentTime > 0, at);
  await button("Start learning").click();
  await button("Listen").click();
  await playing(0);
  assert.equal(await status.innerText(), "Reading slide 1 of 5");
  // The end of a recording moves both the voice and the slide on.
  await p.evaluate(() => { narrator.audio.currentTime = narrator.audio.duration - 0.2; });
  await playing(1);
  assert.match(await shown.innerText(), /Slide 2 of 5/);
  await button("Next slide").click();
  await playing(2);
  await p.evaluate(() => { narrator.audio.currentTime = 6; });
  await p.waitForFunction(() => narrator.from >= 6);
  await button("Pause").click();
  assert.equal(await status.innerText(), "Starts at slide 3 of 5");
  assert.ok(await p.evaluate(() => narrator.audio.paused));
  // The place is kept after the page is opened again.
  await p.reload();
  await button("Start learning").click();
  await button("Listen").click();
  await playing(2);
  assert.ok(await p.evaluate(() => narrator.audio.currentTime >= 5.9));
  assert.match(await shown.innerText(), /Slide 3 of 5/);
  await button("Next slide").click();
  await button("Next slide").click();
  await p.getByText("Finished", { exact: true }).waitFor();
  const said = await p.evaluate(() => window.said);
  assert.ok(said.some(([text]) => text === "So was this one."));
  assert.ok(said.every(([text, voice]) => voice === "Device" && text.length < 400));
  // Leaving the lesson stops the voice.
  await button("Listen").click();
  await playing(0);
  await p.evaluate(() => { window.last = narrator.audio; });
  await button("My training").first().click();
  assert.ok(await p.evaluate(() => window.last.paused));
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
});
