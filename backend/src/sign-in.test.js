import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:net";
import { testPortal } from "./test-portal.js";

const wrongPassword = "Check your employee ID and password.";
// Sends one request and keeps every cookie, as a browser does.
function browser(base) {
  const jar = new Map();
  const send = async (path, data) => {
    const r = await fetch(base + "/api/" + path, {
      method: data ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        cookie: [...jar].map((c) => c.join("=")).join("; "),
      },
      body: JSON.stringify(data),
    });
    for (const line of r.headers.getSetCookie()) {
      const [, name, value] = line.match(/^([^=]+)=([^;]*)/);
      jar.set(name, value);
    }
    return { status: r.status, cookies: r.headers.getSetCookie(), ...(await r.json()) };
  };
  return { jar, send, login: (id, password) => send("login", { id, password }) };
}
// Pretend that time has passed since the last wrong password.
const later = (db, minutes) =>
  db.prepare("UPDATE sign_in_failures SET at=at-?").run(minutes * 60000);
async function until(check) {
  for (let i = 0; i < 100; i++) {
    const found = check();
    if (found) return found;
    await new Promise((done) => setTimeout(done, 50));
  }
  assert.fail("Nothing arrived in time.");
}
const code = (mail) => mail().at(-1).match(/code is (\d{6})/)[1];

test("Wrong passwords make an account wait longer each time, up to 15 minutes", async (t) => {
  const { base, db, file, password } = await testPortal(t);
  const refused = async (id, minutes) => {
    // A new browser each time, with the right password for the real account.
    const r = await browser(base).login(id, id === "DEMO01" ? "demo" : "any");
    assert.equal(r.status, 429);
    assert.equal(r.error, `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`);
  };
  const wrong = async (id) => {
    const r = await browser(base).login(id, "wrong");
    assert.deepEqual([r.status, r.error], [400, wrongPassword]);
  };
  // An ID that does not exist gives exactly the same replies.
  const ids = ["DEMO01", "NOBODY"];
  for (const id of ids) {
    for (let i = 0; i < 5; i++) await wrong(id);
    await refused(id, 5);
  }
  later(db, 4);
  for (const id of ids) await refused(id, 1);
  for (const wait of [10, 15, 15, 15]) {
    later(db, 15);
    for (const id of ids) {
      await wrong(id);
      await refused(id, wait);
    }
  }
  // Another process that opens the same database, as after a restart, still refuses.
  // It is stopped straight away, because Windows cannot delete a database that is in use.
  const stop = [];
  try {
    const restarted = await testPortal(
      { after: (done) => stop.push(done) },
      { DB_FILE: file, ADMIN_PASSWORD: password },
    );
    assert.equal((await browser(restarted.base).login("DEMO01", "demo")).status, 429);
  } finally {
    for (const done of stop) await done();
  }
  // Other accounts are not affected, and only hashes of the typed IDs are stored.
  assert.equal((await browser(base).login("DEMO02", "demo")).status, 200);
  for (const { key } of db.prepare("SELECT key FROM sign_in_failures").all())
    assert.match(key, /^[0-9a-f]{64}$/);
  // The right password works after the wait and starts the count again.
  later(db, 15);
  assert.equal((await browser(base).login("DEMO01", "demo")).status, 200);
  for (let i = 0; i < 4; i++) await wrong("DEMO01");
  assert.equal((await browser(base).login("DEMO01", "demo")).status, 200);
  // A day without a wrong password also clears the count.
  later(db, 24 * 60);
  await wrong("NOBODY");
  await wrong("NOBODY");
});
test("Guesses sent at the same moment cannot pass the limit", async (t) => {
  const { base } = await testPortal(t);
  const replies = await Promise.all(
    Array.from({ length: 15 }, () => browser(base).login("DEMO01", "wrong")),
  );
  assert.equal(replies.filter((r) => r.status === 400).length, 5);
  assert.equal(replies.filter((r) => r.status === 429).length, 10);
});
test("Someone else's wrong passwords do not lock a person out of their own browser", async (t) => {
  const { base, password } = await testPortal(t);
  const own = browser(base);
  const first = await own.login("ADMIN", password);
  assert.match(first.cookies.find((c) => c.startsWith("browser=")), /HttpOnly; SameSite=Strict/);
  await own.send("logout", {});
  const attack = async () => {
    for (let i = 0; i < 6; i++) await browser(base).login("ADMIN", "wrong");
  };
  await attack();
  assert.equal((await browser(base).login("ADMIN", password)).status, 429);
  assert.equal((await own.login("ADMIN", password)).status, 200);
  // Signing in there does not end the wait for everyone else.
  assert.equal((await browser(base).login("ADMIN", password)).status, 429);
  // The cookie signs nobody in, and it helps only with the account that used it.
  const copied = browser(base);
  copied.jar.set("browser", own.jar.get("browser"));
  assert.equal((await copied.send("state")).status, 401);
  for (let i = 0; i < 5; i++) await browser(base).login("DEMO01", "wrong");
  assert.equal((await copied.login("DEMO01", "demo")).status, 429);
  // The known browser has the same limit.
  for (let i = 0; i < 5; i++) assert.equal((await copied.login("ADMIN", "wrong")).status, 400);
  assert.equal((await own.login("ADMIN", password)).status, 429);
});
test("Sign-in, registration and password reset work while an account is under attack", async (t) => {
  const { base, password, mail } = await testPortal(t);
  const attack = async (id) => {
    for (let i = 0; i < 5; i++) await browser(base).login(id, "wrong");
    assert.equal((await browser(base).login(id, "wrong")).status, 429);
  };
  const admin = browser(base);
  await admin.login("ADMIN", password);
  // Registration, from an account that was just created.
  await admin.send("trainees/add", { rows: [{ id: "NEW1", name: "New", role: "Sales", years: 1 }] });
  const person = browser(base);
  const { ticket } = await person.send("register-code", {
    id: "NEW1", email: "new1@example.com", phone: "9876543210",
  });
  const sent = (await until(() => mail().find((m) => m.includes("registration code"))))
    .match(/code is (\d{6})/)[1];
  const asked = await person.send("register-submit", { ticket, code: sent, password: "chosen password" });
  assert.equal(asked.pending, true);
  const { items } = await admin.send("registration-admin");
  await admin.send("registration-admin", { ticket: items[0].ticket, action: "approve" });
  assert.equal((await person.login("NEW1", "chosen password")).status, 200);
  await attack("NEW1");
  // A browser that never signed in can still get back in through the emailed code.
  const other = browser(base);
  await other.send("forgot", { id: "NEW1" });
  assert.equal((await other.send("reset", { id: "NEW1", code: code(mail), next: "second password" })).ok, true);
  assert.equal((await browser(base).login("NEW1", "chosen password")).status, 400);
  await attack("NEW1");
  assert.equal((await other.login("NEW1", "second password")).status, 200);
  // The new password also removed the first browser's own count.
  assert.equal((await person.login("NEW1", "second password")).status, 429);
  // Changing the password keeps the browser that changed it, and a reset by an
  // administrator ends the wait.
  const changed = await other.send("password", { current: "second password", next: "third password" });
  assert.equal(changed.ok, true);
  await attack("NEW1");
  assert.equal((await other.login("NEW1", "third password")).status, 200);
  const { issued } = await admin.send("trainees/password", { original: "NEW1" });
  assert.equal((await browser(base).login("NEW1", issued[0].password)).status, 200);
});
test("Known browsers follow a changed employee ID and end with the account", async (t) => {
  const { base, password, db } = await testPortal(t);
  const admin = browser(base);
  await admin.login("ADMIN", password);
  const { issued } = await admin.send("trainees/add", {
    rows: [{ id: "OLD1", name: "New", role: "Sales", years: 1 }],
  });
  const { cookies } = await browser(base).login("OLD1", issued[0].password);
  assert.equal(cookies.length, 2);
  const known = (id) =>
    db.prepare("SELECT COUNT(*) n FROM trusted_browsers WHERE id=?").get(id).n;
  assert.equal(known("OLD1"), 1);
  await admin.send("trainees/edit", {
    original: "OLD1", rows: [{ id: "MOVED1", name: "New", role: "Sales", years: 1 }],
  });
  assert.deepEqual([known("OLD1"), known("MOVED1")], [0, 1]);
  await admin.send("trainees/remove", { original: "MOVED1" });
  assert.equal(known("MOVED1"), 0);
});
test("Unknown IDs and one-time passwords take as long to refuse as a chosen password", async (t) => {
  const { base, password } = await testPortal(t);
  const admin = browser(base);
  await admin.login("ADMIN", password);
  const chosen = Array.from({ length: 5 }, (_, i) => "CHOSE" + i);
  const issued = Array.from({ length: 5 }, (_, i) => "ISSUED" + i);
  const added = await admin.send("trainees/add", {
    rows: [...chosen, ...issued].map((id) => ({ id, name: "Person", role: "Sales", years: 1 })),
  });
  for (const id of chosen) {
    const person = browser(base);
    const current = added.issued.find((x) => x.id === id).password;
    await person.login(id, current);
    assert.equal((await person.send("password", { current, next: "chosen password" })).ok, true);
  }
  const missing = chosen.map((id) => "NO" + id);
  const times = new Map([chosen, issued, missing].map((group) => [group, []]));
  // Take turns, so a slow moment on the machine affects every group.
  for (let round = 0; round < 4; round++)
    for (let i = 0; i < 5; i++)
      for (const [group, list] of times) {
        const start = performance.now();
        assert.equal((await browser(base).login(group[i], "wrong")).error, wrongPassword);
        list.push(performance.now() - start);
      }
  const middle = (list) => list.sort((a, b) => a - b)[list.length / 2];
  // Before the fix, the quick replies took about a twentieth of the time.
  for (const group of [issued, missing])
    assert.ok(middle(times.get(group)) > middle(times.get(chosen)) / 2);
});
test("Asking for a registration code gives the same quick reply for every ID", async (t) => {
  // A mail server that accepts the connection and then says nothing.
  const waiting = [];
  const smtp = createServer((socket) => waiting.push(socket.on("error", () => {}))).listen(0);
  t.after(() => smtp.close());
  await once(smtp, "listening");
  const { base, password, db } = await testPortal(t, {
    SMTP_URL: "smtp://127.0.0.1:" + smtp.address().port,
    MAIL_FROM: "training@example.com",
  });
  const admin = browser(base);
  await admin.login("ADMIN", password);
  await admin.send("trainees/add", { rows: [{ id: "NEW1", name: "New", role: "Sales", years: 1 }] });
  const ask = async (id, email) => {
    const start = performance.now();
    const { ticket, ...rest } = await browser(base).send("register-code", { id, email, phone: "9876543210" });
    assert.ok(performance.now() - start < 1000, "The reply does not wait for the email.");
    assert.match(ticket, /^[0-9a-f-]{36}$/);
    return { ticket, rest };
  };
  const real = await ask("NEW1", "new1@example.com");
  const unknown = await ask("NOBODY", "nobody@example.com");
  assert.deepEqual(real.rest, unknown.rest);
  // Only the real ID causes an email. A failed one is written in the activity log.
  await until(() => waiting.length);
  assert.equal(waiting.length, 1);
  waiting[0].destroy();
  const failed = await until(() =>
    db.prepare("SELECT target FROM audit WHERE event='Code delivery failed'").get(),
  );
  assert.equal(failed.target, "NEW1");
  // Afterwards both still give the same reply to a wrong code.
  const submit = ({ ticket }) =>
    browser(base).send("register-submit", { ticket, code: "000000", password: "my own password" });
  assert.deepEqual(await submit(real), await submit(unknown));
});
