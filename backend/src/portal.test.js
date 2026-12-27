import ExcelJS from "exceljs";
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
test("Recovery, reminders, permissions, coverage, feedback and certificate verification", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "palc-test-"));
  const file = join(cwd, "test.sqlite"),
    password = randomUUID();
  const db = new DatabaseSync(file, { timeout: 5000 });
  db.exec("CREATE TABLE learners(id TEXT PRIMARY KEY,data TEXT)");
  const deadline = Date.now() + 3600000;
  for (const [id, extra] of [
    ["DEMO01", {}],
    ["DEMO02", { module: 6, completed: Date.now(), cert: "TEST-CERT" }],
  ]) {
    db.prepare("INSERT INTO learners VALUES (?,?)").run(
      id,
      JSON.stringify({
        id,
        name: "Sam Roy",
        role: "Sales",
        years: 2,
        deadline,
        module: 0,
        segment: 0,
        round: 1,
        history: [],
        ...extra,
      }),
    );
  }
  const directory = join(cwd, "directory.sqlite");
  const external = new DatabaseSync(directory);
  external.exec(
    "CREATE TABLE portal_employees(id TEXT,name TEXT,role TEXT,years REAL);INSERT INTO portal_employees VALUES('EMP0001','Jordan Lee','Sales',2.5)",
  );
  external.close();
  const server = spawn(process.execPath, [resolve("backend/src/server.js"), "--demo"], {
    cwd,
    env: {
      ...process.env,
      NODE_ENV: "test",
      LOCAL_MAIL_DIR: join(cwd, "local-mail"),
      EMPLOYEE_DB: directory,
      SMTP_URL: "",
      DB_FILE: file,
      PUBLIC_URL: "https://training.example.org",
      PORT: "0",
      ADMIN_PASSWORD: password,
    },
  });
  t.after(async () => {
    db.close();
    if (server.exitCode === null) {
      server.kill();
      await once(server, "exit");
    }
    rmSync(cwd, { recursive: true, force: true });
  });
  server.stderr.on("data", (d) => process.stderr.write(d));
  const [msg] = await Promise.race([
    once(server.stdout, "data"),
    once(server, "exit").then(() => {
      throw Error("Server exited");
    }),
  ]);
  const base =
    "http://127.0.0.1:" + msg.toString().trim().split(" ").at(-1) + "/api/";
  function client() {
    let cookie = "";
    return async (path, data, status = 200) => {
      const r = await fetch(base + path, {
        method: data ? "POST" : "GET",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify(data),
      });
      if (r.headers.has("set-cookie"))
        cookie = r.headers.get("set-cookie").split(";")[0];
      assert.equal(r.status, status, path + " " + r.status);
      return r.headers.get("content-type").includes("application/json")
        ? r.json()
        : Buffer.from(await r.arrayBuffer());
    };
  }
  const user = client(),
    admin = client(),
    done = client(),
    anon = client();
  const emails = () =>
    readdirSync(join(cwd, "local-mail")).map((f) =>
      readFileSync(join(cwd, "local-mail", f), "utf8"),
    );
  const code = (subject) =>
    emails()
      .find((s) => s.includes(subject))
      .match(/code is (\d+)/)[1];
  await admin("login", { id: "ADMIN", password });
  await user("login", { id: "DEMO01", password: "demo" });
  await done("login", { id: "DEMO02", password: "demo" });
  const { issued } = await admin("trainees/directory", {});
  assert.equal(issued[0].id, "EMP0001");
  await client()("login", issued[0]);
  const again = await admin("trainees/directory", {});
  assert.deepEqual([again.created, again.existed], [0, 1]);
  await user("activity", undefined, 403);
  await user(
    "verify-email",
    { email: "test@example.com", password: "wrong" },
    400,
  );
  await user("verify-email", { email: "test@example.com", password: "demo" });
  await user("confirm-email", { code: "000000" }, 400);
  await user("confirm-email", { code: code("Verify your") });
  assert.equal(emails().filter((s) => s.includes("24 hours")).length, 1);
  await user("feedback", { rating: 5, comment: "Good" }, 400);
  await done("certificate", undefined, 403);
  await done("feedback", { rating: 0, comment: "Missing rating" }, 400);
  await done("certificate", undefined, 403);
  const preview = await admin("certificate?id=DEMO02&preview=1");
  assert.equal(preview.subarray(0, 4).toString(), "%PDF");
  await done("feedback", { rating: 5, comment: "" });
  assert.equal((await done("state")).user.feedback.rating, 5);
  await done("feedback", { rating: 4, comment: "Again" }, 400);
  await user("extend", { id: "DEMO01", days: 5 }, 403);
  await admin("extend", { id: "DEMO02", days: 3 }, 400);
  await admin("extend", { id: "DEMO01", days: 3 });
  assert.equal((await user("state")).user.deadline, deadline + 3 * 86400000);
  assert.equal(
    (await admin("state")).learners.find((x) => x.id === "DEMO02").feedback
      .rating,
    5,
  );
  assert.ok(
    (await admin("activity")).events.some((e) => e.event.includes("Extended")),
  );
  assert.ok((await admin("trainees.xlsx")).length > 1000);
  const pdf = await done("certificate");
  assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
  const { token } = db.prepare("SELECT token FROM verification").get();
  assert.equal((await anon("verify?token=" + token)).cert, "TEST-CERT");
  assert.equal((await anon("verify?token=missing")).valid, false);
  await anon("forgot", { id: "DEMO01" });
  const next = randomUUID();
  const reset = { id: "DEMO01", code: code("Reset your"), next };
  await anon("reset", reset);
  await anon("reset", reset, 400);
  await user("state", undefined, 401);
  await user("login", { id: "DEMO01", password: next });
  const c = await admin("course");
  const params = {
    revision: c.revision,
    module: c.editor[0].id,
    lesson: c.editor[0].lessons[0].id,
  };
  assert.deepEqual(
    (await admin("course", { ...params, action: "coverage" })).alerts,
    [],
  );
  const bank = await admin("course", { ...params, action: "questions" });
  const duplicate = await admin(
    "course",
    {
      ...params,
      action: "addQuestion",
      item: {
        ...bank.questions[0],
        question: bank.questions[0].question.toUpperCase() + "?",
      },
    },
    400,
  );
  assert.match(duplicate.error, /Duplicate question/);
  const updated = await admin("course", {
    ...params,
    action: "removeQuestion",
    id: bank.questions[0].id,
  });
  const check = await admin("course", {
    ...params,
    action: "coverage",
    revision: updated.revision,
  });
  assert.ok(check.alerts.some((a) => a.min === 31));
  const second = client();
  const { login } = await admin("admins", {
    action: "create",
    name: "New Admin",
    id: "PERSONAL",
  });
  await second("login", login);
  assert.equal((await second("state")).identity.id, "PERSONAL");
  await second("admins", { action: "disable", id: "ADMIN" }, 400);
  await second(
    "bulk",
    { action: "extend", ids: ["DEMO01", "DEMO02"], days: 2 },
    400,
  );
  const oldTime = deadline + 3 * 86400000;
  assert.equal((await user("state")).user.deadline, oldTime);
  await second("bulk", { action: "extend", ids: ["DEMO01"], days: 2 });
  assert.equal((await user("pulse", {})).deadline, oldTime + 2 * 86400000);
  assert.ok(
    (await admin("activity")).events.some((e) => e.actor === "PERSONAL"),
  );
  await admin("admins", { action: "disable", id: "PERSONAL" });
  await second("state", undefined, 401);
  await admin("credential", {
    id: "DEMO02",
    cert: "TEST-CERT",
    action: "revoke",
  });
  assert.equal((await anon("verify?token=" + token)).revoked, true);
  await done("certificate", undefined, 400);
  await admin("credential", { id: "DEMO02", cert: null, action: "reissue" });
  const replacement = (await done("state")).user;
  assert.notEqual(replacement.cert, "TEST-CERT");
  assert.equal((await anon("verify?token=" + token)).valid, false);
  const notices = await done("notifications", {});
  assert.ok(notices.unread >= 2);
  assert.equal(
    (await done("notifications", { mark: notices.items[0].seq })).unread,
    0,
  );
  const publish = { action: "publish", revision: updated.revision };
  await admin("course", publish, 400);
  await admin("course", { ...publish, acceptShortage: true });
  const { plan } = await admin("migrate", { id: "DEMO01" });
  assert.equal(plan.from, 1);
  await admin("migrate", { id: "DEMO01", confirm: true, plan });
  assert.equal((await user("state")).user.version, 2);
  await user("learning-complete", { confirm: true });
  const attempt = (await user("start", {})).user.active.attempt;
  const payload = { attempt, answer: 0, tile: 0, request: randomUUID() };
  await user("answer", payload);
  await user("answer", payload);
  assert.equal(
    (await user("state")).user.active.tiles.filter((t) => !t).length,
    1,
  );
  db.prepare(
    "UPDATE learners SET data=json_set(data,'$.deadline',1) WHERE id='DEMO01'",
  ).run();
  await user("answer", { ...payload, tile: 1, request: randomUUID() }, 409);
  await admin("extend", { id: "DEMO01", days: 1 });
  await user("learning-complete", { confirm: true });
  assert.equal((await user("start", {})).user.active.attempt, attempt);
  // Fill the first bank's history so the next attempt must use fresh questions.
  const fixture = JSON.parse(
    db.prepare("SELECT data FROM learners WHERE id='DEMO01'").get().data,
  );
  fixture.active = null;
  fixture.history = [
    {
      module: 0,
      segment: 0,
      tiles: bank.questions,
      result: "retry",
      exits: [],
    },
  ];
  db.prepare("UPDATE learners SET data=? WHERE id='DEMO01'").run(
    JSON.stringify(fixture),
  );
  await user("learning-complete", { confirm: true });
  const retry = (await user("start", {})).user.active;
  assert.equal(retry.tiles.length, 16);
  assert.equal(new Set(retry.tiles.map((q) => q.question)).size, 16);
  db.prepare("UPDATE learners SET data=? WHERE id='DEMO01'").run(
    JSON.stringify(fixture),
  );
  const book = new ExcelJS.Workbook(),
    sheet = book.addWorksheet("Questions");
  sheet.addRow([
    "Question",
    "Option A",
    "Option B",
    "Option C",
    "Option D",
    "Correct answer",
  ]);
  for (let i = 0; i < 16; i++)
    sheet.addRow([
      "Unique question " + i,
      "Yes",
      "No",
      "Maybe",
      "Unknown",
      "B",
    ]);
  const fileData = Buffer.from(await book.xlsx.writeBuffer()).toString(
    "base64",
  );
  sheet.addRow([" UNIQUE   Question 0?", "Yes", "No", "Maybe", "Unknown", "B"]);
  const repeated = await admin(
    "course",
    {
      action: "preview",
      file: Buffer.from(await book.xlsx.writeBuffer()).toString("base64"),
    },
    400,
  );
  assert.match(repeated.error, /Duplicate question/);
  await admin("replenish", {
    id: "DEMO01",
    module: 0,
    segment: 0,
    version: 2,
    file: fileData,
  });
  await user("learning-complete", { confirm: true });
  const fresh = (await user("start", {})).user;
  assert.ok(
    fresh.active.tiles.every((t) => t.question.startsWith("Unique question")),
  );
  assert.equal(fresh.supplements, undefined);
  assert.equal(fresh.history, undefined);
});

test("Production configuration excludes demos and requires proxy HTTPS", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "palc-config-"));
  const password = randomUUID();
  const server = spawn(process.execPath, [resolve("backend/src/server.js"), "--demo"], {
    cwd,
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: "0",
      DB_FILE: join(cwd, "portal.sqlite"),
      ADMIN_PASSWORD: password,
      SMTP_URL: "smtps://smtp.invalid",
      MAIL_FROM: "training@example.org",
      PUBLIC_URL: "https://portal.example.org",
    },
  });
  t.after(async () => {
    if (server.exitCode === null) {
      server.kill();
      await once(server, "exit");
    }
    rmSync(cwd, { recursive: true, force: true });
  });
  const [msg] = await Promise.race([
    once(server.stdout, "data"),
    once(server, "exit").then(() => {
      throw Error("Production startup failed");
    }),
  ]);
  const base =
    "http://127.0.0.1:" + msg.toString().trim().split(" ").at(-1) + "/api/";
  const headers = {
    "x-forwarded-proto": "https",
    "content-type": "application/json",
  };
  assert.equal((await fetch(base + "config")).status, 403);
  assert.equal(
    (await (await fetch(base + "config", { headers })).json()).demo,
    false,
  );
  const login = (id, password) =>
    fetch(base + "login", {
      method: "POST",
      headers,
      body: JSON.stringify({ id, password }),
    });
  assert.equal((await login("DEMO01", "demo")).ok, false);
  const response = await login("ADMIN", password);
  assert.ok(response.ok);
  assert.match(response.headers.get("set-cookie"), /Secure/);
});

test("Inactivity expires an idle session but a full-screen assessment stays active", async (t) => {
  const { operations } = await import("./operations.js");
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec("CREATE TABLE learners(id TEXT PRIMARY KEY,data TEXT)");
  t.mock.timers.enable({ apis: ["Date"], now: 100000 });
  const sessions = new Map([
    ["idle", "A"],
    ["working", "B"],
    ["exam", "C"],
    ["practice", "ADMIN"],
  ]);
  const practice = new Map([["practice", {}]]);
  const ops = operations({
    db,
    sessions,
    practice,
    read: () => ({ active: {}, deadline: Date.now() + 1000 }),
  });
  const response = { json: (x) => x };
  for (const key of sessions.keys()) ops.touch(key);
  t.mock.timers.tick(ops.idleMs - 100);
  for (const [key, id] of sessions)
    ops.common(
      id,
      key,
      "/pulse",
      { exam: ["exam", "practice"].includes(key), active: key === "working" },
      response,
    );
  t.mock.timers.tick(110);
  assert.equal(ops.expired("idle"), true);
  for (const key of ["exam", "practice", "working"])
    assert.equal(ops.expired(key), false);
  t.mock.timers.tick(ops.idleMs);
  assert.equal(ops.expired("exam"), true);
});
test("Migration retains later passes, remaps history and archives removed lessons", async () => {
  const { migration, advance } = await import("./enrollment.js");
  const u = {
    version: 1,
    deadline: 1234,
    module: 0,
    segment: 3,
    round: 1,
    history: [0, 1, 2].map((segment) => ({
      module: 0,
      segment,
      result: "passed",
    })),
  };
  const lessons = (ids) => ids.map((id) => ({ id, name: id }));
  const modules = [{ id: "M", lessons: lessons(["A", "NEW", "B", "C"]) }];
  const c = {
    forUser: () => ({
      modules: [
        {
          id: "M",
          title: "Original",
          lessons: lessons(["A", "B", "OLD", "C"]),
        },
      ],
    }),
    latest: () => 2,
    get: () => ({ modules }),
  };
  const plan = migration(u, c);
  assert.equal(plan.retained, 2);
  assert.equal(u.segment, 1);
  assert.equal(u.history[1].segment, 2);
  assert.equal(u.archived[0].name, "OLD");
  assert.deepEqual(u.credits, ["B"]);
  u.segment++;
  advance(u, modules);
  assert.equal(u.segment, 3);
  assert.equal(u.deadline, 1234);
});
