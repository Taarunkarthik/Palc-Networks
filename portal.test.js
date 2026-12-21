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
  const db = new DatabaseSync(file);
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
  const server = spawn(process.execPath, [resolve("server.js")], {
    cwd,
    env: {
      ...process.env,
      NODE_ENV: "test",
      LOCAL_MAIL_DIR: join(cwd, "local-mail"),
      EMPLOYEE_DB: directory,
      SMTP_URL: "",
      DB_FILE: file,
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
  const batch = await admin("trainees/directory", {});
  assert.equal(batch.rows[0].id, "EMP0001");
  const { issued } = await admin("trainees/add", batch);
  await client()("login", issued[0]);
  await admin("trainees/directory", {}, 400);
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
  await done("feedback", { rating: 5, comment: "Clear examples" });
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
});

test("Production configuration excludes demos and requires proxy HTTPS", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "palc-config-"));
  const password = randomUUID();
  const server = spawn(process.execPath, [resolve("server.js")], {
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
