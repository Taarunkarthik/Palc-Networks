import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { once } from "node:events";
import { createServer } from "node:net";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import ExcelJS from "exceljs";
import { checkWorkbook, matchesType } from "./file-checks.js";
import { openDatabase } from "./employee-list.js";
import { testPortal } from "./test-portal.js";

// A one-file ZIP whose header can claim any unpacked size.
function zip(content, claimed = content.length) {
  const name = Buffer.from("xl/a.xml"),
    data = deflateRawSync(content);
  const local = Buffer.alloc(30),
    central = Buffer.alloc(46),
    end = Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(claimed, 22);
  local.writeUInt16LE(name.length, 26);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(claimed, 24);
  central.writeUInt16LE(name.length, 28);
  const at = 30 + name.length + data.length;
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(46 + name.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([local, name, data, central, name, end]);
}
test("Uploads cannot freeze the portal, fill its memory or hide their type", async (t) => {
  const { client, password, cwd } = await testPortal(t);
  const a = client();
  await a("login", { id: "ADMIN", password });

  const file = join(cwd, "endless.sqlite");
  const db = new DatabaseSync(file);
  db.exec(
    'CREATE VIEW staff AS WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM c) SELECT count(*) AS "Employee ID" FROM c',
  );
  db.close();
  await assert.rejects(openDatabase(file, 1500), /took too long/);
  const upload = a(
    "trainees/upload",
    { file: readFileSync(file).toString("base64") },
    400,
  );
  await new Promise((done) => setTimeout(done, 1000));
  const before = Date.now();
  await client()("config");
  assert.ok(Date.now() - before < 1000, "The portal answers while the file is read.");
  assert.match((await upload).error, /took too long/);

  // 60 MB of spaces, once declared honestly and once declared as 10 bytes.
  const spaces = Buffer.alloc(60 * 1024 * 1024, 32);
  for (const bomb of [zip(spaces), zip(spaces, 10)]) {
    assert.ok(bomb.length < 100000);
    await assert.rejects(checkWorkbook(bomb), /too large once opened/);
    const { error } = await a("trainees/upload", { file: bomb.toString("base64") }, 400);
    assert.match(error, /too large once opened/);
  }
  const book = new ExcelJS.Workbook();
  book.addWorksheet("Staff").addRows([["Employee ID"], ["Z1"]]);
  await checkWorkbook(Buffer.from(await book.xlsx.writeBuffer()));

  const html = Buffer.from("<script>alert(1)</script>");
  for (const ext of ["pdf", "png", "jpg", "mp4", "mp3", "docx", "pptx"])
    assert.equal(matchesType(html, ext), false, ext);
  const c = await a("course"),
    [m] = c.editor;
  const { error } = await a(
    "course",
    {
      action: "file",
      module: m.id,
      lesson: m.lessons[0].id,
      revision: c.revision,
      name: "notes.pdf",
      file: html.toString("base64"),
    },
    400,
  );
  assert.match(error, /do not match its \.pdf name/);
});
test("A session ends at its maximum age even while it is in use", async (t) => {
  // About two seconds.
  const { client, password } = await testPortal(t, { SESSION_HOURS: "0.0006" });
  const a = client(),
    u = client();
  await a("login", { id: "ADMIN", password });
  await u("login", { id: "DEMO01", password: "demo" });
  await u("enroll", { name: "Sam", role: "Sales", years: 2 });
  await u("learning-complete", { confirm: true });
  await u("start", {});
  await a("pulse", { active: true });
  await u("pulse", { exam: true });
  await new Promise((done) => setTimeout(done, 2500));
  assert.match((await a("pulse", { active: true }, 401)).error, /time limit/);
  await a("state", undefined, 401);
  // A test in progress is not cut off.
  await u("answer", { tile: 0, answer: 0 });
  await a("login", { id: "ADMIN", password });
  await a("state");
});
test("The default maximum is 12 hours, with two more to finish a test", async (t) => {
  const { operations } = await import("./operations.js");
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec("CREATE TABLE learners(id TEXT PRIMARY KEY,data TEXT)");
  t.mock.timers.enable({ apis: ["Date"], now: 100000 });
  const sessions = new Map([
    ["working", "A"],
    ["exam", "B"],
  ]);
  const ops = operations({
    db,
    sessions,
    practice: new Map(),
    read: () => ({ active: {}, deadline: Infinity }),
  });
  for (const key of sessions.keys()) ops.touch(key);
  // Send the same activity signal as an open page, every 30 seconds.
  const pass = (minutes) => {
    for (let i = 0; i < minutes * 2; i++) {
      t.mock.timers.tick(30000);
      for (const [key, id] of sessions)
        if (!ops.expired(key))
          ops.common(id, key, "/pulse", { active: true, exam: key === "exam" }, { json: () => {} });
    }
  };
  pass(12 * 60 - 1);
  assert.deepEqual([...sessions.keys()], ["working", "exam"]);
  pass(1);
  assert.deepEqual([...sessions.keys()], ["exam"]);
  pass(119);
  assert.deepEqual([...sessions.keys()], ["exam"]);
  pass(1);
  assert.deepEqual([...sessions.keys()], []);
});
test("Oversized, mistyped and impossible values are refused", async (t) => {
  const { client, password, db } = await testPortal(t);
  const a = client(),
    u = client();
  await a("login", { id: "ADMIN", password });
  for (const id of [{ a: 1 }, [1], 5, null]) await a("unblock", { id }, 400);
  const event = { action: "create", title: "Intro", startsAt: Date.now() + 86400000 };
  for (const wrong of [
    { startsAt: 1e300 },
    { startsAt: Date.UTC(2100, 0, 1) },
    { startsAt: 1.5 },
    { startsAt: "soon" },
    { title: { a: 1 } },
    { details: ["x"] },
    { place: 7 },
  ])
    await a("events", { ...event, ...wrong }, 400);
  assert.equal((await a("events", event)).items.length, 1);

  await u("login", { id: "DEMO01", password: "demo" });
  await u("enroll", { name: "Sam", role: "Sales", years: 2 });
  await u("learning-complete", { confirm: true });
  await u("start", {});
  for (const request of [{ junk: 1 }, "x".repeat(65), 5]) {
    await u("answer", { tile: 0, answer: 0, request }, 400);
    await u("exit", { request }, 400);
  }
  const { active, warningAt, lastRequest } = JSON.parse(
    db.prepare("SELECT data FROM learners WHERE id='DEMO01'").get().data,
  );
  assert.deepEqual([active.count, active.exits.length, warningAt, lastRequest], [0, 0, undefined, undefined]);
  await u("answer", { tile: 0, answer: 0, request: crypto.randomUUID() });
});
test("Demo logins work only when the portal is started as a demo", async (t) => {
  const { client, password } = await testPortal(t, {}, []);
  const a = client();
  assert.equal((await a("config")).demo, false);
  for (const id of ["DEMO01", "DEMO02"]) await a("login", { id, password: "demo" }, 400);
  await a("login", { id: "ADMIN", password });
  const demo = await testPortal(t);
  const d = demo.client();
  assert.equal((await d("config")).demo, true);
  await d("login", { id: "DEMO01", password: "demo" });
});
test("A whole office can join through one address, and guessing is still limited", async (t) => {
  const { client, password, mail } = await testPortal(t);
  const a = client(),
    u = client();
  await a("login", { id: "ADMIN", password });
  const rows = Array.from({ length: 30 }, (_, i) => ({
    id: "OFF" + i,
    name: "Person " + i,
    role: "Sales",
    years: 1,
    email: "off" + i + "@example.com",
  }));
  await a("trainees/add", { rows });
  const tokens = () => mail().map((m) => m.match(/#invite\/(\S+)/)?.[1]).filter(Boolean);
  for (let i = 0; i < 100 && tokens().length < 30; i++)
    await new Promise((done) => setTimeout(done, 50));
  assert.equal(tokens().length, 30);
  for (const token of tokens()) {
    await u("invitation", { token });
    await u("accept-invitation", { token, next: "office password" });
  }
  for (let i = 0; i < 200; i++) await u("invitation", { token: "wrong" + i }, 400);
  await u("invitation", { token: "wrong" }, 429);

  const ask = (id, email, status) =>
    u("register-code", { id, email, phone: "9876543210" }, status);
  for (let i = 0; i < 30; i++) await ask("NEW" + i, "new" + i + "@example.com");
  for (let i = 0; i < 5; i++) await ask("SAME", "same" + i + "@example.com");
  await ask("SAME", "same5@example.com", 429);
  for (let i = 0; i < 264; i++) await ask("MORE" + i, "more" + i + "@example.com");
  await ask("LAST", "last@example.com", 429);
});
// Words that only a database or JavaScript error would contain.
const internals =
  /sqlite|syntax|parameter|cannot read|no such|unrecognized|constraint|SELECT |FROM |\bat .+:\d+/i;
test("Wrongly typed requests get a plain message, not a database or code error", async (t) => {
  const { client, password } = await testPortal(t);
  const a = client();
  await a("login", { id: "ADMIN", password });
  const { revision } = await a("course");
  for (const value of [{ a: 1 }, [1], true])
    for (const [path, body] of [
      ["events", { action: "update", id: value }],
      ["events", { action: "remove", id: value }],
      ["trash", { token: value }],
      ["bulk", { action: "manager", manager: value, ids: ["SAMPLE02"] }],
      ["course", { action: "restore", token: value, revision }],
      ["trainees/add", { rows: [null] }],
    ]) {
      const { error } = await a(path, body, 400);
      assert.ok(error, path);
      assert.doesNotMatch(error, internals, path);
    }
  // Messages written for people still arrive unchanged.
  const { error } = await a("events", { action: "create", title: "" }, 400);
  assert.equal(error, "Enter a title up to 120 characters.");
});
test("Classic SQL injection payloads sign nobody in, return no data and change nothing", async (t) => {
  const { client, password, db } = await testPortal(t);
  const a = client(),
    trainee = client(),
    visitor = client();
  await a("login", { id: "ADMIN", password });
  await trainee("login", { id: "DEMO01", password: "demo" });
  const event = {
    action: "create", title: "Kept", place: "Room 1", capacity: 5, startsAt: Date.now() + 86400000,
  };
  const { items } = await a("events", event);
  const rows = () =>
    ["learners", "trainee_login", "administrators", "events", "event_signups", "registration_requests"].map(
      (table) => db.prepare("SELECT * FROM " + table).all(),
    );
  const before = rows();
  // Each payload is refused with a plain sentence.
  const refused = async (who, path, body, status = 400) => {
    const { error, ...rest } = await who(path, body, status);
    assert.ok(error, path);
    assert.doesNotMatch(error, internals, path);
    assert.deepEqual(rest, {}, path + " returned data");
  };
  for (const payload of [
    "' OR 1=1 --",
    "' OR '1'='1",
    "ADMIN' --",
    "' UNION SELECT id, data FROM learners --",
    "'; DROP TABLE learners; --",
  ]) {
    await refused(visitor, "login", { id: payload, password: payload });
    await refused(visitor, "login", { id: "ADMIN", password: payload });
    await visitor("state", undefined, 401);
    const text = encodeURIComponent(payload);
    // The certificate check is the one lookup that anybody can use without signing in.
    assert.deepEqual(
      await visitor("verify?token=" + text),
      await visitor("verify?token=unknown"),
    );
    await refused(a, "trainee?id=" + text, undefined, 404);
    await refused(a, "events", { ...event, action: "update", id: payload });
    // Removing an event that does not exist succeeds, and must not touch the real one.
    await a("events", { action: "remove", id: payload });
    await refused(a, "trash", { token: payload });
    await refused(a, "registration-admin", { ticket: payload, action: "approve" });
    await refused(trainee, "events/signup", { id: payload });
  }
  assert.deepEqual(rows(), before);
  // The same characters are ordinary text when somebody types them into a field.
  const title = "'; DROP TABLE events; --";
  const saved = await a("events", { ...event, action: "update", id: items[0].id, title });
  assert.deepEqual(saved.items.map((e) => e.title), [title]);
});
test("Email is never sent through a mail server without encryption", async (t) => {
  // This server works, but does not offer TLS.
  const received = [];
  const smtp = createServer((socket) => {
    let body = false;
    socket.on("error", () => {});
    socket.write("220 ready\r\n");
    socket.on("data", (chunk) => {
      const text = String(chunk);
      received.push(text);
      if (body) {
        body = !text.endsWith("\r\n.\r\n");
        if (!body) socket.write("250 saved\r\n");
      } else if (/^STARTTLS/i.test(text)) socket.write("502 not available\r\n");
      else if (/^QUIT/i.test(text)) socket.end("221 bye\r\n");
      else {
        body = /^DATA/i.test(text);
        socket.write(body ? "354 go on\r\n" : "250 ok\r\n");
      }
    });
  }).listen(0);
  t.after(() => smtp.close());
  await once(smtp, "listening");
  const { client, db } = await testPortal(t, {
    SMTP_URL: "smtp://127.0.0.1:" + smtp.address().port,
    MAIL_FROM: "training@example.com",
  });
  db.prepare("INSERT INTO contacts VALUES (?,?)").run("DEMO01", "demo@example.com");
  await client()("forgot", { id: "DEMO01" });
  const outcome = () =>
    db.prepare("SELECT 1 FROM audit WHERE event='Code delivery failed'").get() ||
    /Your code is/.test(received.join(""));
  for (let i = 0; i < 100 && !outcome(); i++)
    await new Promise((done) => setTimeout(done, 50));
  assert.ok(outcome());
  // Neither the address nor the code reaches the server.
  assert.doesNotMatch(received.join(""), /RCPT|DATA|demo@example\.com|code is/i);
});
