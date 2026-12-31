import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { testPortal } from "./test-portal.js";

test("Responsive dashboard, editor recovery, learning tools and mandatory feedback", async (t) => {
  const { db, password, base } = await testPortal(t);
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  t.after(() => browser.close());
  const p = await browser.newPage();
  p.setDefaultTimeout(5500);
  const errors = [];
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const post = async (path, data) => {
    const r = await p.request.post(base + "/api/" + path, { data });
    assert.ok(r.ok(), path + " " + r.status());
  };
  const go = async (width) => {
    await p.setViewportSize({ width, height: 800 });
    await p.waitForTimeout(500);
    const scroll = await p.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(
      scroll <= width + 1,
      "Horizontal overflow " + scroll + " at " + width,
    );
  };
  await post("login", { id: "ADMIN", password });
  await p.goto(base);
  await p.waitForSelector(".bento");
  await go(1280);
  assert.equal(await p.locator(".railLink[aria-label=Events]").count(), 1);
  await p.locator(".railLink[aria-label='Account access']").click();
  assert.equal(await p.locator("#records .record").count(), 3);
  await p.getByLabel("Show everyone").check();
  assert.equal(await p.locator("#records .record").count(), 12);
  await p.locator(".railLink[aria-label=Analytics]").click();
  await p.waitForSelector(".insightGrid");
  await p.selectOption("#period", "month");
  for (const width of [1366, 1024, 768, 390]) await go(width);
  await click("Open navigation");
  await click("Course editor");
  await p.waitForSelector(".builder");
  await go(1280);
  await click("Edit module");
  await p.fill("input[name=title]", "Unsaved title");
  await p.keyboard.press("Escape");
  await click("Edit module");
  assert.equal(await p.inputValue("input[name=title]"), "Unsaved title");
  await click("Discard local edits");
  await click("Compare versions");
  await p.getByText("No changes between these versions.").waitFor();
  await p.keyboard.press("Escape");
  await click("Edit module");
  await p.fill("input[name=title]", "Welcome to PalC Networks");
  await click("Save module");
  await click("Publish course");
  // Hold the post-publish response until the user has left the editor.
  const refresh = Promise.withResolvers();
  await p.route(
    "**/api/state",
    async (route) => {
      const response = await route.fetch();
      await refresh.promise;
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  const pending = p.waitForRequest("**/api/state");
  await click("Publish");
  await pending;
  await p.locator(".railLink[aria-label=Trainees]").click();
  const finished = p.waitForResponse("**/api/state");
  refresh.resolve();
  await finished;
  await p
    .getByText("Course published", { exact: true })
    .waitFor({ state: "hidden" });
  await p.waitForSelector("#records [data-trainee=SAMPLE02]");
  // A team manager has no selection column, so the trainee rows need their own layout.
  const lead = await p.request.post(base + "/api/admins", {
    data: { action: "create", id: "LEAD", name: "Team Lead", access: "manager" },
  });
  const { login } = await lead.json();
  const view = await p.request.post(base + "/api/admins", {
    data: { action: "create", id: "VIEW", name: "Report Viewer", access: "viewer" },
  });
  const viewer = await view.json();
  await post("bulk", { action: "manager", manager: "LEAD", ids: ["SAMPLE02"] });
  await post("logout", {});
  await post("login", { id: "LEAD", password: login.password });
  await p.goto(base);
  await p.locator(".railLink[aria-label=Trainees]").click();
  const row = p.locator("#records .record");
  await row.waitFor();
  assert.equal(await row.count(), 1);
  assert.ok((await row.boundingBox()).height < 120, "Trainee row is too tall");
  // The server refuses events to restricted administrators, so the menu leaves them out.
  const eventsLink = p.locator(".railLink[aria-label=Events]");
  assert.equal(await eventsLink.count(), 0, "manager");
  await post("logout", {});
  await post("login", { id: "VIEW", password: viewer.login.password });
  await p.goto(base);
  await p.locator(".railLink[aria-label='Activity log']").waitFor();
  assert.equal(await eventsLink.count(), 0, "viewer");
  await post("logout", {});
  await post("login", { id: "DEMO02", password: "demo" });
  await post("enroll", { name: "Test Learner", years: 2, role: "Sales" });
  await p.goto(base);
  await p.waitForSelector("#remaining");
  const nav = p.getByRole("navigation", { name: "Trainee navigation" });
  assert.equal(await nav.locator(".railLink").count(), 4);
  await click("Collapse navigation");
  await click("Modules");
  await p.getByRole("heading", { name: "Training modules" }).waitFor();
  await nav.locator(".railToggle[aria-expanded=false]").waitFor();
  await p.keyboard.press("Control+k");
  await nav.getByRole("searchbox").fill("cert");
  await p.keyboard.press("Enter");
  await p.getByRole("heading", { name: "Your certificate" }).waitFor();
  await go(390);
  await click("Open navigation");
  await nav.getByRole("button", { name: "Training", exact: true }).click();
  await p.waitForSelector(".hero");
  await go(1280);
  await click("Start learning");
  await p.fill("#journalText", "My notes");
  const bookmark = p.locator(".journal button").first();
  let releaseSave;
  const saveGate = new Promise((resolve) => { releaseSave = resolve; });
  await p.route("**/api/study", async (route) => {
    await saveGate;
    await route.fulfill({ status: 400, json: { error: "Bookmark could not be saved" } });
  }, { times: 1 });
  await click("Bookmark segment");
  try {
    assert.equal(await bookmark.getAttribute("aria-pressed"), "true");
    assert.ok(await bookmark.isDisabled());
  } finally {
    releaseSave();
  }
  await p.getByText("Bookmark could not be saved").waitFor();
  assert.equal(await bookmark.getAttribute("aria-pressed"), "false");
  await click("Bookmark segment");
  await p.getByText("Saved to your profile").waitFor();
  await click("Next slide");
  await p.reload();
  await p.waitForSelector(".hero");
  await click("Start learning");
  assert.equal(await p.inputValue("#journalText"), "My notes");
  assert.match(await p.innerText("#slide"), /Slide 2 of/);
  await go(768);
  await click("I have completed this lesson");
  await p.getByText(/8 correct answers in a row/).waitFor();
  await go(1280);
  await click("Start assignment");
  await p.waitForSelector(".exam");
  const active = () =>
    JSON.parse(
      db.prepare("select data from learners where id='DEMO02'").get().data,
    ).active;
  const attempt = active();
  for (let i = 0; i < 16; i++) {
    const index = 15 - i;
    const box = p.locator(".questionBoxes button").nth(index);
    await box.click();
    await p.getByText(`Question ${index + 1} of 16`).waitFor();
    // Nothing can be sent until an option is chosen.
    assert.ok(await p.getByRole("button", { name: "Submit answer" }).isDisabled());
    await p
      .locator(".option")
      .nth((attempt.tiles[index].correct + 1) % 4)
      .click();
    if (i === 0) {
      // Choosing alone is not final, and the choice survives a look at another question.
      assert.equal(await p.locator(".questionBoxes .done").count(), 0);
      await p.locator(".questionBoxes button").first().click();
      await p.getByText("Question 1 of 16").waitFor();
      // A question opened and left unanswered is red, and can still be opened.
      const skipped = p.locator(".questionBoxes .skipped");
      assert.deepEqual(await skipped.allInnerTexts(), ["16"]);
      await box.click();
      assert.deepEqual(await skipped.allInnerTexts(), ["1"]);
      assert.equal(await p.locator(".option input:checked").count(), 1);
    }
    await click("Submit answer");
    if (i === 15) break;
    // The box turns green, the question is locked and the next open one appears.
    await p.getByText(`${i + 1} of 16 answered`).waitFor();
    assert.equal(await p.locator(".questionBoxes .done").count(), i + 1);
    assert.ok(await box.isDisabled());
    await p.evaluate((n) => openQuestion(n), index);
    assert.equal(await p.getByText(`Question ${index + 1} of 16`).count(), 0);
    if (i === 0) {
      const refused = await p.evaluate((tile) =>
        request("answer", { tile, answer: 0, attempt: user.active.attempt }).then(() => "", (e) => e.message), index);
      assert.match(refused, /unanswered question/);
      for (const width of [390, 768, 1280]) await go(width);
    }
  }
  await p.getByText("0 of 16 correct · 0%").waitFor();
  await p.getByRole("heading", { name: "Topics to revise" }).waitFor();
  await p.getByText("16 wrong answers", { exact: true }).waitFor();
  // The answers are for administrators only.
  assert.equal(await p.getByText(/Correct answer:|missed question/).count(), 0);
  await click("Retake test");
  await click("Start assignment");
  await p.waitForSelector(".exam");
  const next = active();
  // A new attempt starts with no red boxes.
  assert.equal(await p.locator(".questionBoxes .skipped").count(), 0);
  assert.ok(
    next.tiles.every(
      (q) => !attempt.tiles.some((old) => old.question === q.question),
    ),
  );
  for (let i = 0; i < 8; i++) {
    await p.getByText(`Question ${i + 1} of 16`).waitFor();
    await p.locator(".option").nth(next.tiles[i].correct).click();
    await click("Submit answer");
  }
  await p.getByText("You passed this assignment!").waitFor();
  db.prepare(
    "UPDATE learners SET data=json_set(data,'$.module',6,'$.segment',0) WHERE id='DEMO02'",
  ).run();
  await p.reload();
  await p.locator("details.module summary").first().click();
  await p.locator(".segment").first().click();
  await p.getByText(/Revision only/).waitFor();
  assert.equal(await p.getByText("Go to assignment").count(), 0);
  await click("Back to training");
  await click("Submit training");
  await p.waitForSelector("select[name=rating]");
  await p.keyboard.press("Escape");
  assert.equal((await p.request.get(base + "/api/certificate")).status(), 403);
  await click("Rate training to unlock certificate");
  await p.selectOption("select[name=rating]", "5");
  await click("Send feedback");
  await p.waitForSelector('a[href="/api/certificate"]');
  assert.equal((await p.request.get(base + "/api/certificate")).status(), 200);
  await p.waitForTimeout(200);
  assert.ok(
    JSON.parse(
      db.prepare("select data from learners where id='DEMO02'").get().data,
    ).downloadedAt,
  );
  assert.deepEqual(errors, []);
});

test("First full-screen exit shows a popup and second explains the block", async (t) => {
  const { base } = await testPortal(t);
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "msedge" });
  t.after(() => browser.close());
  const page = await browser.newPage();
  for (const [path, data] of [["login", {id:"DEMO01",password:"demo"}], ["enroll", {name:"Exit test",role:"Sales",years:2}]]) {
    assert.ok((await page.request.post(base + "/api/" + path, {data})).ok());
  }
  await page.goto(base);
  await page.getByRole("button", {name:"Start learning",exact:true}).click();
  await page.getByRole("button", {name:"I have completed this lesson",exact:true}).click();
  await page.getByRole("button", {name:"Start assignment",exact:true}).click();
  await page.locator(".exam").waitFor();
  await page.locator(".questionBoxes button").nth(4).click();
  await page.evaluate(() => document.exitFullscreen());
  await page.getByRole("dialog", {name:"Warning 1 of 1"}).waitFor();
  await page.getByRole("button", {name:"I understand, return to assignment",exact:true}).click();
  await page.locator(".exam").waitFor();
  // The red boxes are still there after the warning.
  assert.deepEqual(await page.locator(".questionBoxes .skipped").allInnerTexts(), ["5"]);
  await page.evaluate(() => document.exitFullscreen());
  await page.getByRole("heading", {name:"Account blocked",exact:true}).waitFor();
  await page.getByText(/a second time after receiving a warning/).waitFor();
  assert.equal(await page.getByRole("button", {name:"Back to sign in",exact:true}).count(),1);
});
test("Reloading during a test counts as a full-screen exit, and reloading elsewhere does not", async (t) => {
  const { base, db } = await testPortal(t);
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  t.after(() => browser.close());
  const p = await browser.newPage();
  p.setDefaultTimeout(5500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const post = async (path, data) =>
    assert.ok((await p.request.post(base + "/api/" + path, { data })).ok(), path);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const saved = () =>
    JSON.parse(
      db.prepare("select data from learners where id='DEMO01'").get().data,
    );
  await post("login", { id: "DEMO01", password: "demo" });
  await post("enroll", { name: "Reload test", role: "Sales", years: 2 });
  await p.goto(base);
  await click("Start learning");
  await p.reload();
  await click("Start learning");
  await click("I have completed this lesson");
  await p.reload();
  await click("Start learning");
  await click("I have completed this lesson");
  await click("Start assignment");
  await p.locator(".exam").waitFor();
  assert.equal(saved().warningAt, undefined);
  await p.reload();
  await p.getByRole("dialog", { name: "Warning 1 of 1" }).waitFor();
  assert.equal(saved().active.exits.length, 1);
  // Reloading the warning itself is not a second exit.
  await p.reload();
  await click("Resume assignment");
  await click("Resume assignment");
  await p.locator(".exam").waitFor();
  assert.equal(saved().blockedAt, undefined);
  await p.reload();
  await p.getByRole("heading", { name: "Account blocked", exact: true }).waitFor();
  assert.ok(saved().blockedAt);
  // Closing the tab counts too.
  const q = await (await browser.newContext()).newPage();
  q.setDefaultTimeout(5500);
  for (const [path, data] of [
    ["login", { id: "DEMO02", password: "demo" }],
    ["enroll", { name: "Close test", role: "Sales", years: 2 }],
    ["learning-complete", { confirm: true }],
  ])
    assert.ok((await q.request.post(base + "/api/" + path, { data })).ok());
  await q.goto(base);
  await q.evaluate(() => rules());
  await q.getByRole("button", { name: "Start assignment", exact: true }).click();
  await q.locator(".exam").waitFor();
  await q.close();
  const warned = db.prepare(
    "select json_extract(data,'$.warningAt') at from learners where id='DEMO02'",
  );
  for (let i = 0; i < 60 && !warned.get().at; i++)
    await new Promise((done) => setTimeout(done, 50));
  assert.ok(warned.get().at);
  assert.deepEqual(errors, []);
});
test("Uploading an employee list shows the results and starts each person's account", async (t) => {
  const { password, base, mail } = await testPortal(t);
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 1280, height: 850 } });
  p.setDefaultTimeout(5500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.request.post(base + "/api/login", { data: { id: "ADMIN", password } });
  await p.goto(base);
  await p.getByRole("button", { name: "Upload employee list" }).first().click();
  await p.locator("input[type=file]").setInputFiles({
    name: "staff.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Emp Code,Official Email,Full Name\nZ1,z1@example.com,Priya Nair\nZ2,,Dev Shah\nZ 3,z3@example.com,Eva Paul",
    ),
  });
  await p.getByRole("button", { name: "Create accounts and send emails" }).click();
  const dialog = p.locator("#management");
  await dialog.getByRole("heading", { name: "2 accounts created" }).waitFor();
  await dialog.getByText("Invalid employee ID").waitFor();
  await dialog.getByText("“Official Email”").waitFor();
  const download = p.waitForEvent("download");
  await dialog.getByRole("button", { name: /Save passwords/ }).click();
  assert.equal((await download).suggestedFilename(), "PalC-login-details.txt");
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await p.locator('[data-trainee="Z1"]').getByText("Role not set").waitFor();
  await p.locator('[data-trainee="Z1"] .person').click();
  await p.getByText("Invited at z1@example.com").waitFor();
  const link = mail().find((m) => m.startsWith("z1@")).match(/#invite\/\S+/)[0];
  const q = await (await browser.newContext()).newPage();
  q.setDefaultTimeout(5500);
  q.on("pageerror", (e) => errors.push(e.message));
  await q.goto(base + "/" + link);
  await q.fill("input[name=next]", "my own password");
  await q.getByRole("button", { name: "Save and sign in" }).click();
  await q.getByRole("heading", { name: "Welcome, Priya Nair" }).waitFor();
  await q.selectOption("select[name=role]", "Sales");
  assert.equal(await q.locator("input[name=name]").count(), 0);
  await q.fill("input[name=years]", "2");
  await q.getByRole("button", { name: "Begin training" }).click();
  await q.waitForFunction(() => user?.deadline);
  await q.reload();
  await q.waitForFunction(() => user?.deadline && !document.querySelector(".welcome"));
  assert.deepEqual(errors, []);
});
test("The password box guides each state, suggests a password and works in all four places", async (t) => {
  const { password, base, mail } = await testPortal(t);
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 390, height: 850 } });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: base });
  const p = await context.newPage();
  p.setDefaultTimeout(5500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const button = (name) => p.getByRole("button", { name, exact: true });
  const box = p.getByRole("textbox", { name: "New password", exact: true }),
    hint = p.locator("#passwordHint"),
    says = (text) => hint.filter({ hasText: text }).waitFor();
  const code = async (address) => {
    for (let i = 0; i < 100; i++) {
      const found = mail().findLast((m) => m.startsWith(address) && /code is \d{6}/.test(m));
      if (found) return found.match(/code is (\d{6})/)[1];
      await new Promise((done) => setTimeout(done, 50));
    }
    assert.fail("No code arrived.");
  };
  const admin = await browser.newContext();
  const post = async (path, data) =>
    assert.ok((await admin.request.post(base + "/api/" + path, { data })).ok(), path);
  await post("login", { id: "ADMIN", password });
  await post("trainees/add", {
    rows: [
      { id: "INV1", name: "Priya Nair", role: "Sales", years: 1, email: "inv1@example.com" },
      { id: "REG1", name: "Dev Shah", role: "Sales", years: 1 },
    ],
  });
  let link;
  for (let i = 0; i < 100 && !link; i++) {
    link = mail().join().match(/#invite\/\S+/)?.[0];
    await new Promise((done) => setTimeout(done, 50));
  }

  // Invitation: empty, too short, common, too long, pasted and generated.
  await p.goto(base + "/" + link);
  const save = button("Save and sign in");
  await says("Use at least 8 characters");
  assert.ok(await save.isDisabled());
  assert.equal(await box.getAttribute("autocomplete"), "new-password");
  assert.equal(await p.locator("input[type=password]").count(), 1);
  await box.pressSequentially("pa");
  await says("6 more characters");
  assert.ok(await save.isDisabled());
  await box.pressSequentially("ssword");
  await says("too common");
  await p.getByRole("status").filter({ hasText: "too common" }).waitFor();
  assert.ok(await save.isDisabled());
  await box.press("Enter");
  assert.equal(await box.inputValue(), "password");
  await box.fill("INV1-2026");
  await says("easy to guess");
  await box.fill("a long phrase ".repeat(10));
  await says("Remove 12");
  assert.ok(await save.isDisabled());
  await box.fill("tr4mline");
  await says("Add a symbol or a few more letters");
  assert.ok(await save.isEnabled());
  await p.evaluate(() => navigator.clipboard.writeText("quiet river bicycle"));
  await box.press("Control+a");
  await box.press("Control+v");
  await says("Good password.");
  assert.equal(await box.inputValue(), "quiet river bicycle");
  await button("Show password").click();
  assert.equal(await box.getAttribute("type"), "text");
  await button("Hide password").click();
  assert.equal(await box.getAttribute("type"), "password");
  assert.ok(await button("Copy").isHidden());
  await button("Use a strong password").click();
  await says("Strong password ready");
  const first = await box.inputValue();
  assert.match(first, /^([A-Z][a-z]+-){4}\d$/);
  assert.equal(await box.getAttribute("type"), "text");
  await button("Copy").click();
  await button("Copied").waitFor();
  assert.equal(await p.evaluate(() => navigator.clipboard.readText()), first);
  await button("Use a strong password").click();
  assert.notEqual(await box.inputValue(), first);
  const chosen = await box.inputValue();
  const width = await p.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(width <= 391, "Horizontal overflow " + width);
  // The longest suggestion can be read in full on a phone, in both themes.
  for (const theme of ["dark", "light"])
    assert.ok(
      await p.evaluate((name) => {
        document.documentElement.dataset.theme = name;
        const input = document.querySelector(".newPassword input"),
          before = input.value;
        input.value = "Agile-Agile-Agile-Agile-9";
        const fits = input.scrollWidth <= input.clientWidth;
        input.value = before;
        return fits;
      }, theme),
      theme,
    );
  // A failed request puts the button back. The button shows that it is working.
  let release;
  const held = new Promise((done) => (release = done));
  await p.route("**/api/accept-invitation", async (route) => {
    await held;
    await route.fulfill({ status: 400, json: { error: "Please try again" } });
  }, { times: 1 });
  await save.click();
  assert.ok(await button("Saving…").isDisabled());
  release();
  await p.getByText("Please try again").waitFor();
  assert.equal(await box.inputValue(), chosen);
  await save.click();
  await box.waitFor({ state: "detached" });
  await p.getByRole("heading", { name: "Welcome, Priya Nair" }).waitFor();

  // My profile.
  await p.evaluate(() => changePassword());
  await box.fill("quiet river bicycle");
  assert.ok(await button("Save password").isDisabled());
  await p.getByLabel("Current password").fill(chosen);
  await button("Save password").click();
  await p.getByText("Password changed.").waitFor();

  // Reset.
  await context.clearCookies();
  await p.goto(base);
  await button("Forgot password?").click();
  await p.getByLabel("Employee or admin ID").fill("INV1");
  await button("Send reset code").click();
  await box.fill("amber kite window");
  const reset = button("Reset password");
  assert.ok(await reset.isDisabled());
  await p.getByLabel("Six-digit code").fill(await code("inv1@"));
  await reset.click();
  await p.getByText("Password reset.").waitFor();

  // Registration.
  await button("First time? Register here").click();
  await p.getByLabel("Employee ID").last().fill("REG1");
  await p.getByLabel("Email address").fill("reg1@example.com");
  await p.getByLabel("Phone number").fill("9876543210");
  await button("Send code").click();
  await p.getByLabel("Email code").fill(await code("reg1@"));
  await box.fill("PalC@2026");
  await says("easy to guess");
  await button("Use a strong password").click();
  await button("Request approval").click();
  await p.getByText("Registration submitted.").waitFor();
  assert.deepEqual(errors, ["Please try again"]);
});
test("Training days change what a new trainee sees and hide from other access levels", async (t) => {
  const { password, base } = await testPortal(t);
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "msedge",
  });
  t.after(() => browser.close());
  const context = async (id, secret) => {
    const c = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const r = await c.request.post(base + "/api/login", { data: { id, password: secret } });
    assert.ok(r.ok());
    const page = await c.newPage();
    page.setDefaultTimeout(5500);
    await page.goto(base);
    return page;
  };
  const p = await context("ADMIN", password);
  const link = p.locator(".railLink[aria-label='Training days']");
  await link.click();
  const days = p.locator("#management input[name=days]");
  assert.equal(await days.inputValue(), "7");
  // The browser refuses a number out of range, so the dialog stays open.
  await days.fill("0");
  await p.locator("#management form button").click();
  assert.equal(await days.evaluate((x) => x.validity.valid), false);
  await days.fill("14");
  await p.setViewportSize({ width: 390, height: 800 });
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= 391));
  if (process.env.SHOTS) {
    await p.screenshot({ path: process.env.SHOTS + "/phone.png" });
    await p.setViewportSize({ width: 1280, height: 800 });
    await p.waitForTimeout(400);
    await p.screenshot({ path: process.env.SHOTS + "/dark.png" });
    await p.evaluate(() => (document.documentElement.dataset.theme = "light"));
    await p.screenshot({ path: process.env.SHOTS + "/light.png" });
  }
  await p.locator("#management form button").click();
  await p.getByText("New trainees now get 14 days.").waitFor();
  const u = await context("DEMO01", "demo");
  await u.getByText("You have 14 days to finish").waitFor();
  if (process.env.SHOTS) await u.screenshot({ path: process.env.SHOTS + "/trainee.png" });
  const made = await p.request.post(base + "/api/admins", {
    data: { action: "create", id: "VIEW1", name: "Viewer", access: "viewer" },
  });
  const v = await context("VIEW1", (await made.json()).login.password);
  await v.locator(".railLink[aria-label='Activity log']").waitFor();
  assert.equal(await v.getByRole("button", { name: "Training days" }).count(), 0);
});
test("The test clock shows the time left and opens the result at zero", async (t) => {
  const { base, db } = await testPortal(t);
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "msedge" });
  t.after(() => browser.close());
  const p = await browser.newPage({ viewport: { width: 1920, height: 1070 } });
  p.setDefaultTimeout(5500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const click = (name) => p.getByRole("button", { name, exact: true }).first().click();
  for (const [path, data] of [
    ["login", { id: "DEMO01", password: "demo" }],
    ["enroll", { name: "Clock test", role: "Sales", years: 2 }],
    ["learning-complete", { confirm: true }],
  ])
    assert.ok((await p.request.post(base + "/api/" + path, { data })).ok());
  const endsIn = (ms) =>
    db.prepare("UPDATE learners SET data=json_set(data,'$.active.ends',?) WHERE id='DEMO01'").run(Date.now() + ms);
  await p.goto(base);
  await p.waitForSelector(".hero");
  await p.evaluate(() => rules());
  await click("Start assignment");
  const clock = p.getByRole("timer");
  await clock.filter({ hasText: /^(20:00|19:5\d)$/ }).waitFor();
  // Both cards end at the same height and the page does not scroll.
  const [question, boxes] = await Promise.all(
    [".question", ".questionNav"].map((s) => p.locator(s).boundingBox()),
  );
  assert.ok(Math.abs(question.height - boxes.height) < 1);
  assert.ok(question.height > 700);
  assert.ok(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight));

  // The time runs out during the warning. Returning shows the result, not a new test.
  await p.evaluate(() => document.exitFullscreen());
  await p.getByRole("dialog", { name: "Warning 1 of 1" }).waitFor();
  endsIn(-1);
  await click("I understand, return to assignment");
  await p.getByText(/ran out with 16 questions not answered/).waitFor();

  // The time runs out on the test screen. Leaving full screen then is not a second exit.
  await click("Retake test");
  await click("Start assignment");
  await clock.waitFor();
  await p.locator(".option").first().click();
  endsIn(3000);
  await click("Submit answer");
  await p.locator(".testClock.last").waitFor();
  await p.getByText(/ran out with 15 questions not answered/).waitFor();
  await p.waitForTimeout(300);
  const saved = JSON.parse(db.prepare("select data from learners where id='DEMO01'").get().data);
  assert.equal(saved.blockedAt, undefined);
  assert.equal(saved.active, null);
  assert.equal(saved.history.length, 2);
  assert.deepEqual(errors, []);
});
