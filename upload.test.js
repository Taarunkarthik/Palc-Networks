import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { testPortal } from "./test-portal.js";
import { readList } from "./employee-list.js";

const encode = (s) => Buffer.from(s).toString("base64");
async function sheet(rows, setUp = () => {}) {
  const book = new ExcelJS.Workbook();
  book.addWorksheet("Notes").addRow(["Internal use only"]);
  const page = book.addWorksheet("Staff");
  page.addRows(rows);
  setUp(page);
  return Buffer.from(await book.xlsx.writeBuffer()).toString("base64");
}
async function until(check) {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await new Promise((done) => setTimeout(done, 50));
  }
  assert.fail("Timed out waiting for a result.");
}
test("Employee lists are read whatever the columns are called", async (t) => {
  // The headings are on the third row, and other people's addresses are nearby.
  const excel = await readList(
    await sheet(
      [
        ["Staff list"],
        [],
        ["S.No", "Manager Email", "Official Email ID", "Emp Code", "Designation", "Total Experience"],
        [1, "boss@example.com", "", 7, "Sales", "3.5 years"],
      ],
      (page) => {
        page.getCell("D4").numFmt = "0000";
        page.getCell("C4").value = {
          text: "asha@example.com",
          hyperlink: "mailto:asha@example.com",
        };
      },
    ),
  );
  assert.deepEqual(excel.columns, { id: "Emp Code", email: "Official Email ID" });
  assert.deepEqual(excel.rows, [
    { line: 4, id: "0007", name: "", role: "Sales", years: "3.5", email: "asha@example.com", manager: "" },
  ]);
  // Semicolons, quotes, split names, Windows encoding and an unlabelled email column.
  const csv = await readList(
    Buffer.from(
      'Contact;Employee No.;First Name;Last Name\r\nr@example.com;E1;Ren\xe9;"Roy; Jr"\r\n',
      "latin1",
    ).toString("base64"),
  );
  assert.equal(csv.rows[0].name, "René Roy; Jr");
  assert.equal(csv.rows[0].email, "r@example.com");
  const { cwd } = await testPortal(t);
  const file = join(cwd, "hr.sqlite");
  const db = new DatabaseSync(file);
  db.exec(
    "CREATE TABLE departments(id INTEGER,name TEXT);INSERT INTO departments VALUES(1,'Sales');CREATE TABLE staff(id INTEGER,emp_code TEXT,mail TEXT);INSERT INTO staff VALUES(9,'0042','x@example.com');CREATE VIEW broken AS SELECT * FROM missing",
  );
  db.close();
  const sqlite = await readList(readFileSync(file).toString("base64"));
  assert.equal(sqlite.rows[0].id, "0042");
  assert.equal(sqlite.rows[0].email, "x@example.com");
  await assert.rejects(readList(encode("City,Phone\nPune,1")), /Columns found: City, Phone/);
  await assert.rejects(readList(encode("PK not a workbook")), /Couldn’t read this file/);
  await assert.rejects(readList(""), /Couldn’t read this file/);
});
test("One upload creates accounts and emails people a link to set a password", async (t) => {
  const { client, password, mail, db } = await testPortal(t);
  const a = client();
  await a("login", { id: "ADMIN", password });
  const upload = (rows) =>
    a("trainees/upload", {
      file: encode(["Emp ID,Work Email,Name,Role,Years", ...rows].join("\n")),
    });
  const first = await upload([
    "N1,n1@example.com,Asha Rao,Sales,2",
    "N2,n2@example.com",
    "N3,,Dev Shah,Sales,1",
    "N4,not-an-email,Eva,Sales,1",
    "N1,n1@example.com,Copy,Sales,2",
    "ADMIN,admin@example.com,Not Me,Sales,2",
  ]);
  assert.deepEqual([first.created, first.invited, first.existed], [3, 2, 0]);
  assert.deepEqual(first.issued.map((x) => x.id), ["N3"]);
  assert.deepEqual(first.skipped.map((x) => x.line), [5, 6, 7]);
  await until(() => mail().length === 2);
  const letter = (to) => mail().filter((m) => m.startsWith(to)).at(-1);
  const token = (to) => letter(to).match(/#invite\/(\S+)/)[1];
  assert.match(letter("n1@example.com"), /employee ID is N1\./);
  // Someone listed with only an ID and an email completes the rest once.
  const u = client();
  await u("accept-invitation", { token: token("n2@example.com"), next: "my own password" });
  await u("login", { id: "N2", password: "my own password" });
  await u("enroll", {}, 400);
  await u("enroll", { name: "Ben Roy", role: "Sales", years: 4 });
  const { user } = await u("state");
  assert.deepEqual([user.name, user.role, user.years], ["Ben Roy", "Sales", 4]);
  // A complete profile from the list cannot be changed by the trainee.
  const n1 = client();
  await n1("accept-invitation", { token: token("n1@example.com"), next: "my own password" });
  await n1("login", { id: "N1", password: "my own password" });
  await n1("enroll", { name: "Other", role: "Marketing", years: 9 });
  assert.equal((await n1("state")).user.name, "Asha Rao");
  await client()("login", first.issued[0]);
  // Uploading again adds nobody twice and only emails people who still need a link.
  const second = await upload([
    "N1,other@example.com,Changed,Sales,2",
    "N2,n2@example.com",
    "N3,n3@example.com,Dev Shah,Sales,1",
    "N4,n4@example.com,Eva,Sales,1",
  ]);
  assert.deepEqual(
    [second.created, second.invited, second.invitedAgain, second.existed],
    [1, 1, 1, 3],
  );
  await until(() => mail().length === 4);
  assert.ok(!mail().some((m) => m.startsWith("other@example.com")));
  const third = await upload(["N4,n4@example.com"]);
  assert.equal(third.invitedAgain, 0);
  db.exec("UPDATE invitations SET failed=1 WHERE id='N4'");
  const old = token("n4@example.com");
  assert.equal((await upload(["N4,n4@example.com"])).invitedAgain, 1);
  await client()("invitation", { token: old }, 400);
  const audit = db
    .prepare("SELECT target FROM audit WHERE event='trainees/upload'")
    .all();
  assert.equal(audit[0].target, "3 created, 2 emailed, 3 skipped");
  // Only full administrators can upload.
  const { login } = await a("admins", {
    action: "create",
    id: "LEAD",
    name: "Lead",
    access: "manager",
  });
  const lead = client();
  await lead("login", login);
  await lead("trainees/upload", { file: encode("Emp ID\nX1") }, 403);
  await u("trainees/upload", { file: encode("Emp ID\nX1") }, 403);
  await a("performance.pdf?id=N4");
  await a("trainees.xlsx");
});

test("Employee with no listed email registers only after OTP and owner approval", async (t) => {
  const { client, password, mail } = await testPortal(t);
  const admin = client(), employee = client();
  await admin("login", { id: "ADMIN", password });
  await admin("trainees/upload", { file: encode("Employee ID,Name\nREG1,Example Employee") });
  const { ticket } = await employee("register-code", { id:"reg1", email:"employee@example.com" });
  const code = mail().find(m => m.includes("Training registration code")).match(/code is (\d{6})/)[1];
  const next = "my registration password";
  await employee("register-submit", { ticket, code:"incorrect", password:next }, 400);
  await employee("register-submit", { ticket, code, password:next });
  await employee("register-submit", { ticket, code, password:next }, 400);
  await employee("login", { id:"REG1", password:next }, 400);
  const {items} = await admin("registration-admin");
  assert.equal(items[0].email,"employee@example.com");
  const action = {ticket:items[0].ticket,action:"approve"};
  await employee("registration-admin", action, 403);
  await admin("registration-admin", action);
  await employee("login", { id:"REG1", password:next });
});
