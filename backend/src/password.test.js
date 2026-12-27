import test from "node:test";
import assert from "node:assert/strict";
import { scryptSync } from "node:crypto";
import { checkNewPassword } from "./passwords.js";
import { testPortal } from "./test-portal.js";

const common = /too common/,
  easy = /easy to guess/;

test("New passwords are checked for length, common choices, the ID and the company name", () => {
  const refused = {
    "": /8 to 128/,
    short: /8 to 128/,
    "       a       ": /8 to 128/,
    ["a long phrase ".repeat(10)]: /8 to 128/,
    password: common,
    PassWord123: common,
    "P@ssw0rd": common,
    "Sunshine2026!": common,
    qwertyuiop: common,
    aaaaaaaaaaaa: common,
    "PalC@2026": easy,
    "palcnetworks1": easy,
    "Emp-2045": easy,
    "EMP-2045!!": easy,
  };
  for (const [password, reason] of Object.entries(refused))
    assert.throws(() => checkNewPassword(password, "EMP-2045"), reason, password);
  for (const value of [undefined, 12345678, ["a good password"]])
    assert.throws(() => checkNewPassword(value, "EMP-2045"), /8 to 128/);
  // No capital, number or symbol is needed, and a long phrase is welcome.
  for (const password of [
    "my own password",
    "quiet river bicycle",
    "Velvet-Moth-Arcade-Tulip-9",
    "tr4mline",
    "நல்ல கடவுச்சொல்",
    "x".repeat(60) + "yz4".repeat(20),
    "palc 8392 7716 2231",
  ])
    checkNewPassword(password, "EMP-2045");
});
test("Each way of choosing a password refuses a common one, and earlier passwords still work", async (t) => {
  const { db, password, client, mail } = await testPortal(t);
  const refused = async (send, path, data, reason = common) =>
    assert.match((await send(path, data, 400)).error, reason);
  const until = async (find) => {
    for (let i = 0; i < 100; i++) {
      const found = find();
      if (found) return found;
      await new Promise((done) => setTimeout(done, 50));
    }
    assert.fail("Nothing arrived in time.");
  };
  const admin = client();
  await admin("login", { id: "ADMIN", password });
  await admin("trainees/add", {
    rows: [
      { id: "INV1", name: "Invited", role: "Sales", years: 1, email: "inv1@example.com" },
      { id: "REG1", name: "Registered", role: "Sales", years: 1 },
    ],
  });
  // Invitation. The link still works after a refusal.
  const person = client();
  const token = (await until(() => mail().find((m) => m.startsWith("inv1@")))).match(/#invite\/(\S+)/)[1];
  await refused(person, "accept-invitation", { token, next: "password123" });
  await refused(person, "accept-invitation", { token, next: "inv1-2026" }, easy);
  await person("accept-invitation", { token, next: "quiet river bicycle" });
  await person("login", { id: "INV1", password: "quiet river bicycle" });
  // My profile.
  await refused(person, "password", { current: "quiet river bicycle", next: "password123" });
  // Reset. The same emailed code still works after a refusal.
  await person("forgot", { id: "INV1" });
  const code = (await until(() => mail().find((m) => m.includes("Reset your PalC password")))).match(/code is (\d{6})/)[1];
  await refused(person, "reset", { id: "INV1", code, next: "password123" });
  await person("login", { id: "INV1", password: "quiet river bicycle" });
  await person("reset", { id: "INV1", code, next: "amber kite window" });
  await person("login", { id: "INV1", password: "amber kite window" });
  // Registration.
  const { ticket } = await person("register-code", { id: "REG1", email: "reg1@example.com", phone: "9876543210" });
  const sent = (await until(() => mail().find((m) => m.startsWith("reg1@")))).match(/code is (\d{6})/)[1];
  await refused(person, "register-submit", { ticket, code: sent, password: "password123" });
  await person("register-submit", { ticket, code: sent, password: "paper lantern coast" });
  // A common password chosen before this rule. The hash is for "password123".
  db.prepare("UPDATE trainee_login SET digest=? WHERE id='INV1'").run(
    "scrypt:abcd:" + scryptSync("password123", "abcd", 64).toString("hex"),
  );
  await person("login", { id: "INV1", password: "password123" });
});
