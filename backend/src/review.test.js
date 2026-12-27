import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import ExcelJS from "exceljs";
import { testPortal } from "./test-portal.js";
import { exportWorkbook } from "./exports.js";
import { modules } from "./course.js";

const encode = (s) => Buffer.from(s).toString("base64");
async function until(check) {
  for (let i = 0; i < 100; i++) {
    const value = check();
    if (value) return value;
    await new Promise((done) => setTimeout(done, 50));
  }
  assert.fail("Timed out waiting for a result.");
}
async function sheet(rows) {
  const book = new ExcelJS.Workbook();
  book.addWorksheet("Staff").addRows(rows);
  return Buffer.from(await book.xlsx.writeBuffer()).toString("base64");
}
test("Formatted Excel cells and Unicode text files are read", async (t) => {
  const { client, password, db } = await testPortal(t);
  const a = client();
  await a("login", { id: "ADMIN", password });
  const rich = (text) => ({ richText: [{ text: text.slice(0, 2) }, { text: text.slice(2) }] });
  const excel = await a("trainees/upload", {
    file: await sheet([
      ["Employee ID", "Email", "Name"],
      ["R1", { text: rich("r1@example.com"), hyperlink: "mailto:r1@example.com" }, rich("Asha Rao")],
      ["R2", { text: "r2@example.com", hyperlink: "mailto:r2@example.com" }, "Dev"],
    ]),
  });
  assert.deepEqual([excel.created, excel.invited], [2, 2]);
  assert.equal((await a("trainee?id=R1")).trainee.name, "Asha Rao");
  const email = db.prepare("SELECT email FROM invitations WHERE id=?");
  assert.equal(email.get("R1").email, "r1@example.com");
  const unicode = await a("trainees/upload", {
    file: Buffer.concat([
      Buffer.from([0xff, 0xfe]),
      Buffer.from("Employee ID\tEmail\r\nU1\tu1@example.com", "utf16le"),
    ]).toString("base64"),
  });
  assert.deepEqual([unicode.created, unicode.invited], [1, 1]);
});
test("Large requests need an administrator, and long notes and big selections are accepted", async (t) => {
  const { client, password, base, db } = await testPortal(t);
  const a = client(),
    u = client();
  const big = JSON.stringify({ file: "x".repeat(200000) });
  for (const path of ["course", "trainees/upload", "replenish", "bulk"]) {
    const r = await fetch(base + "/api/" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: big,
    });
    assert.equal(r.status, 401, path);
  }
  await u("login", { id: "DEMO01", password: "demo" });
  await u("enroll", { name: "Notes", role: "Sales", years: 1 });
  await u("course", { file: "x".repeat(200000) }, 413);
  const { outline } = await u("state");
  await u("study", {
    id: outline[0].lessons[0].id,
    star: true,
    note: "ಕ".repeat(3000),
  });
  await a("login", { id: "ADMIN", password });
  const ids = Array.from({ length: 1500 }, (_, i) => "PALC-EMPLOYEE-" + i);
  const upload = await a("trainees/upload", {
    file: encode("Employee ID\n" + ids.join("\n")),
  });
  assert.equal(upload.created, 1500);
  await a("bulk", { action: "manager", manager: "ADMIN", ids });
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM learners WHERE json_extract(data,'$.manager')='ADMIN'",
      )
      .get().n,
    1500,
  );
});
test("An invitation opens while someone else is signed in on the same browser", async (t) => {
  const { client, password, mail } = await testPortal(t);
  const a = client(),
    v = client();
  await a("login", { id: "ADMIN", password });
  const { login } = await a("admins", {
    action: "create",
    id: "VIEW",
    name: "Viewer",
    access: "viewer",
  });
  await v("login", login);
  await a("trainees/upload", { file: encode("Employee ID,Email\nI1,i1@example.com") });
  const text = await until(() => mail().find((m) => m.startsWith("i1@")));
  const token = text.match(/#invite\/(\S+)/)[1];
  assert.equal((await v("invitation", { token })).id, "I1");
  // Registration is open in the same way. A wrong code is refused, not the page.
  const { ticket } = await v("register-code", {
    id: "NOBODY",
    email: "nobody@example.com",
    phone: "9876543210",
  });
  await v("register-submit", { ticket, code: "000000", password: "my own password" }, 400);
  await v("accept-invitation", { token, next: "my own password" });
  await v("login", { id: "I1", password: "my own password" });
  assert.equal((await v("state")).user.id, "I1");
});
test("A mail server that is down is reported once and people can be emailed again", async (t) => {
  // Accept each connection and drop it, as a failing mail server does.
  let connections = 0;
  const smtp = createServer((socket) => {
    connections++;
    socket.on("error", () => {});
    socket.destroy();
  });
  smtp.listen(0, "127.0.0.1");
  await once(smtp, "listening");
  t.after(() => smtp.close());
  const { client, password, db } = await testPortal(t, {
    SMTP_URL: "smtp://127.0.0.1:" + smtp.address().port,
    MAIL_FROM: "training@example.com",
  });
  const a = client();
  await a("login", { id: "ADMIN", password });
  const file = encode(
    "Employee ID,Email\n" +
      Array.from({ length: 40 }, (_, i) => `M${i},m${i}@example.com`).join("\n"),
  );
  assert.equal((await a("trainees/upload", { file })).invited, 40);
  const notices = () =>
    db
      .prepare("SELECT body FROM notifications WHERE body LIKE '%invitation email%'")
      .all();
  await until(() => notices().length);
  assert.equal(notices().length, 1);
  assert.match(notices()[0].body, /^40 invitation emails could not be delivered/);
  assert.ok(connections <= 10, connections + " connections");
  assert.equal((await a("trainees/upload", { file })).invitedAgain, 40);
});
test("Invitations interrupted by a restart are reported and sent on the next upload", async (t) => {
  const { client, password, db, file } = await testPortal(t);
  const a = client();
  await a("login", { id: "ADMIN", password });
  const list = encode("Employee ID,Email\nQ1,q1@example.com");
  await a("trainees/upload", { file: list });
  await until(() => db.prepare("SELECT 1 FROM invitations WHERE sent>0").get());
  assert.equal((await a("trainees/upload", { file: list })).invitedAgain, 0);
  db.exec("UPDATE invitations SET sent=0");
  // Start a second portal on the same database, as a restart would.
  const script = `import(${JSON.stringify(pathToFileURL(resolve("backend/src/server.js")).href)}).then(() => setTimeout(() => process.exit(), 300))`;
  execFileSync(process.execPath, ["-e", script], {
    env: {
      ...process.env,
      DB_FILE: file,
      ADMIN_PASSWORD: password,
      SMTP_URL: "",
      PUBLIC_URL: "",
      NODE_ENV: "test",
      PORT: "0",
    },
  });
  assert.ok(
    db.prepare("SELECT 1 FROM notifications WHERE body LIKE '%portal restarted%'").get(),
  );
  assert.equal((await a("trainees/upload", { file: list })).invitedAgain, 1);
});
test("Videos can be played from any point", async (t) => {
  const { password, base, client } = await testPortal(t);
  const a = client();
  await a("login", { id: "ADMIN", password });
  const c = await a("course");
  const [m] = c.editor;
  const after = await a("course", {
    action: "file",
    module: m.id,
    lesson: m.lessons[0].id,
    revision: c.revision,
    name: "clip.mp4",
    // A video starts with its type. The rest only needs a known order.
    file: encode("\0\0\0\x20ftyp89" + "0123456789".repeat(99)),
  });
  const id = after.editor[0].lessons[0].files[0].id;
  const login = await fetch(base + "/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: "ADMIN", password }),
  });
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const get = (range) =>
    fetch(base + "/api/material?id=" + id, {
      headers: range ? { cookie, range } : { cookie },
    });
  const whole = await get();
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get("content-length"), "1000");
  assert.equal((await whole.text()).length, 1000);
  const part = await get("bytes=995-");
  assert.equal(part.status, 206);
  assert.equal(part.headers.get("content-range"), "bytes 995-999/1000");
  assert.equal(await part.text(), "56789");
  assert.equal(await (await get("bytes=13-15")).text(), "345");
  assert.equal((await get("bytes=5000-")).status, 416);
});
test("One address cannot try a password on every account", async (t) => {
  const { client, password } = await testPortal(t);
  const a = client();
  for (let i = 0; i < 200; i++)
    await a("login", { id: "GUESS" + i, password: "password1" }, 400);
  await a("login", { id: "GUESS", password: "password1" }, 429);
  await a("login", { id: "ADMIN", password }, 429);
});
test("A removed trainee's certificate is not found, and a revoked one is revoked", async (t) => {
  const { client, password, db } = await testPortal(t, {
    PUBLIC_URL: "https://training.example.com",
  });
  const a = client();
  await a("login", { id: "ADMIN", password });
  await a("certificate?id=SAMPLE01");
  await a("certificate?id=SAMPLE04");
  const token = (id) =>
    db
      .prepare(
        "SELECT token FROM verification JOIN learners ON cert=json_extract(data,'$.cert') WHERE id=?",
      )
      .get(id).token;
  const removed = token("SAMPLE01"),
    revoked = token("SAMPLE04");
  await a("trainees/remove", { original: "SAMPLE01" });
  assert.deepEqual(await a("verify?token=" + removed), {
    valid: false,
    revoked: false,
  });
  const { trainee } = await a("trainee?id=SAMPLE04");
  await a("credential", { id: "SAMPLE04", cert: trainee.cert, action: "revoke" });
  assert.equal((await a("verify?token=" + revoked)).revoked, true);
  await a("credential", { id: "SAMPLE04", cert: null, action: "reissue" });
  assert.equal((await a("verify?token=" + revoked)).revoked, true);
});
test("The Excel export keeps its layout and stays small in memory", async () => {
  const structure = modules.map((m, i) => ({
    id: "m" + i,
    title: m.title,
    lessons: m.lessons.map((l, j) => ({ id: i + "-" + j, name: l.name })),
  }));
  const tiles = Array.from({ length: 16 }, (_, i) => ({
    question: "Question " + i,
    options: ["One", "Two", "Three", "Four"],
    correct: 0,
    answer: i % 4 ? 0 : 1,
    order: i + 1,
  }));
  const person = (id) => ({
    id,
    name: "Person " + id,
    role: "Sales",
    years: 2,
    module: modules.length,
    segment: 0,
    completed: Date.now(),
    deadline: Date.now(),
    cert: "C" + id,
    active: null,
    structure,
    history: structure.flatMap((m, module) =>
      m.lessons.map((_, segment) => ({
        module, segment, tiles, result: "passed", correct: 12, count: 16, best: 3,
        started: Date.now(), ended: Date.now(), exits: [Date.now()],
      })),
    ),
  });
  const folder = mkdtempSync(join(tmpdir(), "palc-test-"));
  try {
    const book = new ExcelJS.Workbook();
    await exportWorkbook(["A1", "GONE", "A2"], (id) => id !== "GONE" && person(id), (f) =>
      book.xlsx.readFile(f),
    );
    assert.deepEqual(
      book.worksheets.map((w) => [w.name, w.rowCount]),
      [["Trainees", 3], ["Modules", 13], ["Segments", 61], ["Attempts", 61], ["Access events", 61], ["Answers", 961], ["Feedback", 1]],
    );
    const [trainees] = book.worksheets;
    assert.equal(trainees.getCell("C1").value, "Role");
    assert.equal(trainees.getCell("H2").value, 1);
    assert.equal(trainees.getCell("H2").numFmt, "0%");
    assert.equal(trainees.getCell("E2").font.bold, true);
    assert.ok(trainees.getCell("M2").value instanceof Date);
    assert.equal(trainees.getCell("A3").value, "A2");
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
test("Sign-ups and registration requests follow a changed employee ID and end with the account", async (t) => {
  const { client, password, mail, db } = await testPortal(t);
  const a = client(),
    u = client();
  await a("login", { id: "ADMIN", password });
  await a("trainees/upload", { file: encode("Employee ID,Name\nOLD1,Tom <b>Rao</b>") });
  const { items } = await a("events", {
    action: "create",
    title: "Network basics",
    startsAt: Date.now() + 86400000,
    capacity: 1,
  });
  db.prepare("INSERT INTO event_signups VALUES (?,?,?)").run(items[0].id, "OLD1", Date.now());
  const { ticket } = await u("register-code", {
    id: "OLD1",
    email: "tom@example.com",
    phone: "9876543210",
  });
  const sent = await until(() => mail().find((m) => m.includes("registration code")));
  assert.ok(sent.includes("Tom &lt;b&gt;Rao&lt;/b&gt;"));
  const [, code] = sent.match(/code is (\d{6})/);
  await u("register-submit", { ticket, code, password: "my own password" });
  const row = { name: "Tom Rao", role: "Sales", years: 2 };
  await a("trainees/edit", { original: "OLD1", rows: [{ ...row, id: "NEW1" }] });
  const [event] = (await a("events")).items;
  assert.deepEqual([event.attendees[0].id, event.attendees[0].name], ["NEW1", "Tom Rao"]);
  const [request] = (await a("registration-admin")).items;
  assert.equal(request.id, "NEW1");
  await a("registration-admin", { ticket: request.ticket, action: "approve" });
  await u("login", { id: "NEW1", password: "my own password" });
  await a("trainees/remove", { original: "NEW1" });
  assert.equal((await a("events")).items[0].seatsLeft, 1);
});
