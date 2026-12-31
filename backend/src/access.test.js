import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { generateKeyPairSync, sign } from "node:crypto";
import { testPortal } from "./test-portal.js";
import { enrolledAt } from "./training-days.js";
import { codeAt } from "./two-step.js";
import { topicScores } from "./results.js";
import { modules } from "./course.js";
import { profileFor, scenarioBuilder } from "./personalize.js";

async function eventually(check) {
  for (let i = 0; i < 60; i++) {
    const value = check();
    if (value) return value;
    await new Promise((done) => setTimeout(done, 50));
  }
  assert.fail("Timed out waiting for a result.");
}
test("Two-part questions never reveal the answer through repeated wording", () => {
  const profile = profileFor({ role: "Network operations", years: 10 });
  const most = (items) => {
    const count = (x) => items.filter((y) => y === x).length;
    return items.filter((x) => count(x) === Math.max(...items.map(count)));
  };
  let checked = 0;
  modules.forEach((m, i) =>
    m.lessons.forEach((lesson, j) => {
      const build = scenarioBuilder(profile, { source: [i, j] }, lesson);
      for (let topic = 0; topic < 4; topic++)
        for (let item = 0; item < 8; item++) {
          const q = build(topic, item);
          if (q.topics.length !== 2) continue;
          checked++;
          const halves = q.options.map((o) => o.split(" / "));
          assert.equal(new Set(q.options).size, 4);
          assert.equal(q.options[q.correct], q.topics.join(" / "));
          for (const side of [0, 1])
            assert.equal(most(halves.map((h) => h[side])).length, 4);
        }
    }),
  );
  assert.ok(checked > 400);
});
test("Topic scores credit the half of a two-part answer that was right", () => {
  const options = ["A / B", "C / B", "A / D", "C / D"];
  const tile = { topics: ["A", "B"], options, correct: 0, order: 1 };
  assert.deepEqual(topicScores([{ ...tile, answer: 1 }]), [
    { topic: "A", asked: 1, missed: 1 },
    { topic: "B", asked: 1, missed: 0 },
  ]);
});
test("Lessons show longer reading and only the note for the trainee's role", async (t) => {
  const { client, password } = await testPortal(t);
  const u = client(),
    a = client();
  await u("login", { id: "DEMO01", password: "demo" });
  await u("enroll", { name: "Reader", role: "Sales", years: 1 });
  const { outline } = await u("state");
  for (const m of outline)
    for (const l of m.lessons) {
      assert.ok(l.roleNote, l.name);
      assert.equal(l.roleNotes, undefined);
      assert.ok(l.topics.every((x) => x.detail.length > 150));
    }
  // Saving an untouched built-in lesson must not look like a content change.
  await a("login", { id: "ADMIN", password });
  const c = await a("course");
  const lesson = c.editor[0].lessons[2];
  const save = (data) => ({
    action: "lesson",
    module: c.editor[0].id,
    lesson: lesson.id,
    name: lesson.name,
    topics: lesson.topics,
    roleNotes: lesson.roleNotes,
    ...data,
  });
  const same = await a("course", { ...save({}), revision: c.revision });
  const compare = async (revision) =>
    (await a("course", { action: "compare", from: 1, to: "draft", revision }))
      .changes;
  assert.deepEqual(await compare(same.revision), []);
  const edited = await a("course", {
    ...save({ roleNotes: { ...lesson.roleNotes, Sales: "New note" } }),
    revision: same.revision,
  });
  assert.deepEqual(
    (await compare(edited.revision)).map((x) => x[1]),
    ["Role note"],
  );
});
test("Invitations let a trainee choose a password once", async (t) => {
  const { client, password, mail, db } = await testPortal(t);
  const a = client(),
    u = client();
  await a("login", { id: "ADMIN", password });
  const row = { name: "New Person", role: "Sales", years: "1" };
  const added = await a("trainees/add", {
    rows: [
      { ...row, id: "NEW1", email: "new@example.com" },
      { ...row, id: "NEW2" },
    ],
  });
  assert.deepEqual(
    added.issued.map((x) => x.id),
    ["NEW2"],
  );
  assert.deepEqual(added.invited, [{ id: "NEW1", email: "new@example.com" }]);
  await a("trainees/add", { rows: [{ ...row, id: "BAD", email: "nope" }] }, 400);
  const link = (text) => text.match(/#invite\/(\S+)/)[1];
  const token = link(
    await eventually(() => mail().find((m) => m.includes("invitation"))),
  );
  assert.equal((await u("invitation", { token })).name, "New Person");
  await u("accept-invitation", { token, next: "short" }, 400);
  await u("accept-invitation", { token, next: "a good password" });
  await u("accept-invitation", { token, next: "another password" }, 400);
  await u("login", { id: "NEW1", password: "a good password" });
  assert.equal((await u("account")).email, "new@example.com");
  // A replacement cancels the earlier link, and an expired link stops working.
  await a("invite", { id: "NEW2", email: "two@example.com" });
  const first = link(mail().at(-1));
  await a("invite", { id: "NEW2", email: "two@example.com" });
  await u("invitation", { token: first }, 400);
  const second = link(mail().filter((m) => !m.includes(first)).at(-1));
  db.exec("UPDATE invitations SET until=1");
  await u("invitation", { token: second }, 400);
  await u("invite", { id: "NEW2", email: "x@example.com" }, 400);
});
test("Managers see only their own trainees and receive their overdue alerts", async (t) => {
  const { client, password, db, cwd, file } = await testPortal(t);
  const a = client(),
    m = client();
  await a("login", { id: "ADMIN", password });
  const { login } = await a("admins", {
    action: "create",
    id: "LEAD",
    name: "Team lead",
    access: "manager",
  });
  await a("bulk", { action: "manager", ids: ["SAMPLE02"], manager: "LEAD" });
  await a("bulk", { action: "manager", ids: ["SAMPLE02"], manager: "NOBODY" }, 400);
  await m("login", login);
  assert.deepEqual(
    (await m("state")).learners.map((u) => u.id),
    ["SAMPLE02"],
  );
  assert.equal((await m("trainee?id=SAMPLE02")).trainee.id, "SAMPLE02");
  await m("trainee?id=SAMPLE01", undefined, 404);
  await m("performance.pdf?id=SAMPLE01", undefined, 404);
  await m("certificate?id=SAMPLE01", undefined, 404);
  await m("activity", undefined, 403);
  await m("extend", { id: "SAMPLE02", days: 1 }, 403);
  await m("trainees/add", { rows: [] }, 403);
  const mine = await m("analytics"),
    everyone = await a("analytics");
  const runs = (r) => r.modules.reduce((n, x) => n + x.runs, 0);
  assert.ok(runs(mine) > 0 && runs(mine) < runs(everyone));
  for (const id of ["SAMPLE02", "SAMPLE05"])
    db.prepare(
      "UPDATE learners SET data=json_set(data,'$.deadline',?) WHERE id=?",
    ).run(Date.now() - 3 * 86400000, id);
  // Alerts run at startup, so a second server on the same data sends them once.
  for (let i = 0; i < 2; i++) {
    const other = spawn(process.execPath, [resolve("backend/src/server.js")], {
      cwd,
      env: {
        ...process.env,
        DB_FILE: file,
        ADMIN_PASSWORD: password,
        NODE_ENV: "test",
        PORT: "0",
        SMTP_URL: "",
        LOCAL_MAIL_DIR: cwd + "/mail",
      },
      stdio: ["ignore", "pipe", "inherit"],
    });
    await once(other.stdout, "data");
    other.kill();
    await once(other, "exit");
  }
  const alerts = async (c) =>
    (await c("notifications", {})).items
      .map((n) => n.body)
      .filter((n) => n.includes("overdue"));
  const lead = await alerts(m),
    owner = await alerts(a);
  assert.equal(lead.length, 1);
  assert.match(lead[0], /1 trainee is overdue.*SAMPLE02/);
  assert.equal(owner.length, 1);
  assert.match(owner[0], /2 trainees are overdue/);
});
test("Two-step sign-in protects administrators and can be required", async (t) => {
  const { client, password, db } = await testPortal(t, {
    ADMIN_TWO_STEP: "required",
  });
  const a = client(),
    b = client();
  await a("login", { id: "ADMIN", password });
  const state = await a("state");
  assert.equal(state.setUpTwoStep, true);
  assert.equal(state.learners.length, 0);
  await a("trainees.xlsx", undefined, 403);
  await a("two-step", { action: "begin" });
  await a("two-step", { action: "confirm", code: "12" }, 400);
  const { manual } = await a("two-step", { action: "begin" });
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...manual]
    .map((c) => letters.indexOf(c).toString(2).padStart(5, "0"))
    .join("");
  const secret = bits
    .match(/.{8}/g)
    .map((x) => parseInt(x, 2).toString(16).padStart(2, "0"))
    .join("");
  const step = Math.floor(Date.now() / 30000);
  const { recovery } = await a("two-step", {
    action: "confirm",
    code: codeAt(secret, step),
  });
  assert.equal(recovery.length, 8);
  assert.equal((await a("state")).learners.length, 12);
  await a("two-step", { action: "remove", password }, 400);
  const { ticket } = await b("login", { id: "ADMIN", password });
  assert.ok(ticket);
  await b("state", undefined, 401);
  // The code used during setup cannot be used again.
  await b("login-code", { ticket, code: codeAt(secret, step) }, 400);
  await b("login-code", { ticket, code: recovery[0] });
  assert.equal((await b("state")).admin, true);
  const again = await client()("login", { id: "ADMIN", password });
  await client()("login-code", { ticket: again.ticket, code: recovery[0] }, 400);
  for (let i = 0; i < 4; i++)
    await b("login-code", { ticket: again.ticket, code: "000000" }, 400);
  await b("login-code", { ticket: again.ticket, code: recovery[1] }, 401);
  assert.equal(db.prepare("SELECT count(*) n FROM two_step").get().n, 1);
});
test("Codes match the published RFC 6238 examples", () => {
  const secret = Buffer.from("12345678901234567890").toString("hex");
  assert.equal(codeAt(secret, Math.floor(59 / 30)), "287082");
  assert.equal(codeAt(secret, Math.floor(1111111109 / 30)), "081804");
  assert.equal(codeAt(secret, Math.floor(20000000000 / 30)), "353130");
});
test("Company sign-in accepts only verified, linked accounts", async (t) => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k", alg: "RS256" };
  let claims = {},
    nonce = "",
    issuer = "";
  const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const provider = createServer((req, res) => {
    const json = (v) => {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(v));
    };
    if (req.url.includes("openid-configuration"))
      return json({
        issuer,
        authorization_endpoint: issuer + "/authorize",
        token_endpoint: issuer + "/token",
        jwks_uri: issuer + "/keys",
        response_types_supported: ["code"],
        id_token_signing_alg_values_supported: ["RS256"],
      });
    if (req.url === "/keys") return json({ keys: [jwk] });
    const now = Math.floor(Date.now() / 1000);
    const body =
      b64({ alg: "RS256", kid: "k" }) +
      "." +
      b64({
        iss: issuer,
        aud: "portal",
        sub: "person",
        iat: now,
        exp: now + 60,
        nonce,
        ...claims,
      });
    json({
      access_token: "token",
      token_type: "bearer",
      id_token:
        body +
        "." +
        sign("sha256", Buffer.from(body), privateKey).toString("base64url"),
    });
  });
  provider.listen(0, "127.0.0.1");
  await once(provider, "listening");
  t.after(() => provider.close());
  issuer = "http://127.0.0.1:" + provider.address().port;
  const { base, db } = await testPortal(t, {
    OIDC_ISSUER: issuer,
    OIDC_CLIENT_ID: "portal",
    OIDC_CLIENT_SECRET: "secret",
  });
  db.prepare("INSERT INTO contacts VALUES('SAMPLE02','kabir@example.com')").run();
  db.prepare("INSERT INTO contacts VALUES('SAMPLE03','nisha@example.com')").run();
  async function attempt(next, change = (url) => url) {
    claims = next;
    const start = await fetch(base + "/api/sso/start", { redirect: "manual" });
    const target = new URL(start.headers.get("location"));
    assert.equal(target.searchParams.get("code_challenge_method"), "S256");
    nonce = target.searchParams.get("nonce");
    const back = change(
      base +
        "/api/sso/callback?code=x&state=" +
        target.searchParams.get("state"),
    );
    const done = await fetch(back, {
      redirect: "manual",
      headers: { cookie: start.headers.get("set-cookie").split(";")[0] },
    });
    return {
      to: done.headers.get("location"),
      cookie: done.headers.getSetCookie().find((c) => c.startsWith("session=")),
    };
  }
  const email = "kabir@example.com";
  const ok = await attempt({ email, email_verified: true });
  assert.equal(ok.to, "/");
  assert.match(ok.cookie, /SameSite=Strict/);
  const state = await fetch(base + "/api/state", {
    headers: { cookie: ok.cookie.split(";")[0] },
  });
  assert.equal((await state.json()).user.id, "SAMPLE02");
  const refused = async (claim, reason, change) => {
    const r = await attempt(claim, change);
    assert.equal(r.to, "/#sso/" + reason);
    assert.equal(r.cookie, undefined);
  };
  await refused({ email }, "unknown");
  await refused({ email: "other@example.com", email_verified: true }, "unknown");
  await refused(
    { email: "nisha@example.com", email_verified: true },
    "blocked",
  );
  await refused({ email, email_verified: true, aud: "someone" }, "rejected");
  await refused({ email, email_verified: true }, "rejected", (url) => url + "x");
});
test("Security headers are set and malformed requests stay private", async (t) => {
  const { base } = await testPortal(t);
  const page = await fetch(base + "/");
  const policy = page.headers.get("content-security-policy");
  assert.match(policy, /script-src 'self'/);
  assert.ok(!/script-src [^;]*'unsafe-inline'/.test(policy));
  assert.equal(page.headers.get("x-content-type-options"), "nosniff");
  const bad = await fetch(base + "/api/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{bad",
  });
  assert.equal(bad.status, 400);
  assert.deepEqual(await bad.json(), { error: "Invalid request." });
});
test("The admin list stays small and follows changes from any writer", async (t) => {
  const { client, password, db } = await testPortal(t);
  const a = client();
  await a("login", { id: "ADMIN", password });
  const { data } = db
    .prepare("SELECT data FROM learners WHERE id='SAMPLE01'")
    .get();
  const add = db.prepare("INSERT INTO learners VALUES(?,?)");
  db.exec("BEGIN");
  for (let i = 0; i < 300; i++)
    add.run("BULK" + i, JSON.stringify({ ...JSON.parse(data), id: "BULK" + i }));
  db.exec("COMMIT");
  const { learners } = await a("state");
  assert.equal(learners.length, 312);
  assert.ok(JSON.stringify(learners).length < 1000000);
  const one = learners.find((u) => u.id === "BULK7");
  assert.deepEqual([one.done, one.total, one.attempts], [30, 30, 30]);
  db.exec(
    "UPDATE learners SET data=json_set(data,'$.name','Changed') WHERE id='BULK7'",
  );
  db.exec("DELETE FROM learners WHERE id='BULK8'");
  const next = (await a("state")).learners;
  assert.equal(next.length, 311);
  assert.equal(next.find((u) => u.id === "BULK7").name, "Changed");
});
test("Full administrators set the training days for people who have not started", async (t) => {
  const { client, password, db } = await testPortal(t);
  const day = 86400000;
  const a = client(),
    first = client(),
    second = client();
  await a("login", { id: "ADMIN", password });
  assert.equal((await a("training-days")).days, 7);
  await first("login", { id: "DEMO01", password: "demo" });
  assert.equal((await first("state")).trainingDays, 7);
  const profile = { name: "Early Starter", role: "Sales", years: 1 };
  const early = (await first("enroll", profile)).user;
  assert.ok(Math.abs(early.deadline - Date.now() - 7 * day) < 60000);
  for (const days of [0, 366, 2.5, "10", null, undefined])
    await a("training-days", { days }, 400);
  await first("training-days", { days: 30 }, 403);
  await first("training-days", undefined, 403);
  assert.equal((await a("training-days")).days, 7);
  assert.equal((await a("training-days", { days: 10 })).days, 10);
  assert.equal((await first("state")).user.deadline, early.deadline);
  await second("login", { id: "DEMO02", password: "demo" });
  assert.equal((await second("state")).trainingDays, 10);
  const late = (await second("enroll", { ...profile, name: "Later Starter" })).user;
  assert.ok(Math.abs(late.deadline - Date.now() - 10 * day) < 60000);
  // The enrolment date must not be worked out from a seven-day deadline any more.
  const listed = (await a("state")).learners.find((u) => u.id === "DEMO02");
  assert.ok(Math.abs(listed.startedAt - Date.now()) < 60000);
  const log = db.prepare("SELECT * FROM audit WHERE event='Changed training days'").all();
  assert.deepEqual(log.map((x) => [x.actor, x.target]), [["ADMIN", "7 → 10 days"]]);
  // Other access levels cannot read or change it.
  for (const access of ["editor", "viewer", "manager"]) {
    const id = "DAYS-" + access.toUpperCase();
    const { login } = await a("admins", { action: "create", id, name: access, access });
    const other = client();
    await other("login", { id, password: login.password });
    await other("training-days", { days: 20 }, 403);
  }
  assert.equal((await a("training-days")).days, 10);
});
test("Enrolment dates are right for records with and without a stored start", () => {
  const day = 86400000;
  assert.equal(enrolledAt({ deadline: 9 * day }), 2 * day);
  assert.equal(
    enrolledAt({ deadline: 20 * day, extensions: [{ from: 9 * day }] }),
    2 * day,
  );
  assert.equal(enrolledAt({ startedAt: 5, deadline: 30 * day }), 5);
});
