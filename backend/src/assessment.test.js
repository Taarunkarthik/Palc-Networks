import ExcelJS from "exceljs";
import { testPortal } from "./test-portal.js";
import test from "node:test";
import assert from "node:assert/strict";
import { restoreSnapshot } from "./snapshots.js";
import { join } from "node:path";
test("Repeated failures, interruptions, account access, concurrent sessions and pass thresholds", async (t) => {
  const { db, client, password } = await testPortal(t);
  const a = client(),
    u = client(),
    other = client();
  const login = { id: "DEMO01", password: "demo" };
  await a("login", { id: "ADMIN", password });
  await u("login", login);
  await u("enroll", { name: "Test learner", role: "Sales", years: 3 });
  const record = () =>
    JSON.parse(
      db.prepare("SELECT data FROM learners WHERE id='DEMO01'").get().data,
    );
  await u("start", {}, 409);
  await u("learning-complete", { confirm: true });
  const first = await u("start", {});
  await other("login", login);
  await other("start", {}, 409);
  await u("start", {}, 409, "two");
  await u("exit", { attempt: first.user.active.attempt });
  await u("start", {});
  await u("exit", { attempt: first.user.active.attempt });
  assert.ok(record().blockedAt);
  await a("unblock", { id: "DEMO01" });
  await u("login", login);
  let prior = [];
  async function play(bits, result) {
    await u("learning-complete", { confirm: true });
    const state = await u("start", {});
    const { tiles, attempt } = record().active;
    assert.equal(tiles.length, 16);
    const signatures = tiles.map((q) => q.question);
    assert.equal(new Set(signatures).size, 16);
    assert.ok(!signatures.some((q) => prior.includes(q)));
    prior.push(...signatures);
    let i = 0;
    for (const bit of bits) {
      const tile = 15 - i,
        correct = tiles[tile].correct;
      const r = await u("answer", {
        tile,
        attempt,
        answer: bit === "1" ? correct : (correct + 1) % 4,
      });
      i++;
      if (i < bits.length) assert.ok(!r.result);
      else assert.equal(r.result, result);
    }
  }
  for (let i = 0; i < 5; i++) await play("1110111011101100", "retry");
  await play("1110111011101110", "passed");
  assert.equal(record().segment, 1);
  // Failing a later segment repeats that segment and keeps the earlier pass.
  await play("0000000000000000", "retry");
  assert.equal(record().segment, 1);
  const failed = (await u("state")).user;
  assert.equal(failed.lastAttempt.correct, 0);
  // A trainee gets the score and topics. Only an administrator gets the answers.
  const { tiles } = record().history.at(-1);
  const seen = JSON.stringify(failed);
  assert.ok(!tiles.some((x) => seen.includes(JSON.stringify(x.question))));
  assert.deepEqual(Object.keys(failed.lastAttempt).sort(), [
    "best", "correct", "count", "ended", "module", "name",
    "result", "segment", "timedOut", "topics", "unanswered",
  ]);
  const report = await a("trainee?id=DEMO01");
  assert.ok(JSON.stringify(report).includes(JSON.stringify(tiles[0].question)));
  for (const path of ["trainee?id=DEMO01", "performance.pdf?id=DEMO01"])
    await assert.rejects(u(path));
  assert.ok(failed.lastAttempt.topics.every((x) => x.missed === x.asked));
  assert.equal(Object.keys(failed.results).length, 2);
  await play("11111111", "passed");
  assert.equal(record().segment, 2);
  assert.ok(
    (await a("notifications", {})).items.some((x) =>
      JSON.stringify(x).includes("standalone"),
    ),
  );
});
test("Administrator scopes, trash, draft comparison and verified database restore", async (t) => {
  const { client, password, cwd, file, db } = await testPortal(t);
  const a = client();
  await a("login", { id: "ADMIN", password });
  for (const access of ["viewer", "editor"]) {
    const { login } = await a("admins", {
      action: "create",
      id: access,
      name: access,
      access,
    });
    const user = client();
    await user("login", login);
    await user("bulk", {}, 403);
    if (access === "viewer") await user("course", undefined, 403);
    else {
      assert.equal((await user("state")).learners.length, 0);
      await user("trainees.xlsx", undefined, 403);
    }
  }
  const c = await a("course");
  const d = await a("course", {
    action: "removeModule",
    revision: c.revision,
    module: c.editor[0].id,
  });
  const req = (action, extra = {}) =>
    a("course", { action, revision: d.revision, ...extra });
  assert.ok(
    (await req("compare", { from: 1, to: "draft" })).changes.some(
      (r) => r[0] === "Removed",
    ),
  );
  const { items } = await req("trash");
  const restored = await req("restore", { token: items[0].token });
  assert.deepEqual(restored.editor, c.editor);
  await a("trainees/remove", { original: "SAMPLE01" });
  const trash = await a("trash");
  const back = await a("trash", { token: trash.items[0].token });
  assert.equal(back.learners.length, 12);
  const record = JSON.parse(
    db.prepare("SELECT data FROM learners WHERE id='SAMPLE01'").get().data,
  );
  const old = record.history.shift();
  old.exits = [Date.now()];
  record.archived = [
    { title: "Retired course", name: "Old lesson", version: 1, attempt: old },
  ];
  db.prepare("UPDATE learners SET data=? WHERE id='SAMPLE01'").run(
    JSON.stringify(record),
  );
  const pdf = await a("performance.pdf?id=SAMPLE01");
  assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await a("trainees.xlsx"));
  assert.ok(
    book
      .getWorksheet("Attempts")
      .getSheetValues()
      .some((row) => row?.includes("Archived v1")),
  );
  assert.ok(
    book
      .getWorksheet("Access events")
      .getSheetValues()
      .some((row) => row?.includes("Archived v1")),
  );
  const target = join(cwd, "restored.sqlite");
  assert.equal(await restoreSnapshot(file, target), 12);
  await assert.rejects(restoreSnapshot(file, target));
});

 test("Exhausted banks reuse questions while preserving fresh priority and unique tiles", async () => {
  const { composeRetake } = await import("./retakes.js");
  const pool = Array.from({ length: 16 }, (_, id) => ({ id: String(id), question: "Question " + id, options: ["A", "B", "C", "D"], correct: 0 }));
  const shuffle = (items) => items;
  const history = [...pool];
  for (let a = 0; a < 16; a++) for (let b = 0; b < 16; b++) if (a !== b)
    history.push({ question: "Choose the answers for 1 and 2, in that order.\n1. " + pool[a].question + "\n2. " + pool[b].question });
  for (let attempt = 0; attempt < 10; attempt++) {
    const tiles = composeRetake(pool, history, shuffle);
    assert.equal(tiles.length, 16);
    assert.equal(new Set(tiles.map(q => q.question)).size, 16);
    history.push(...tiles);
  }
  const fresh = { ...pool[0], id: "new", question: "New question" };
  assert.equal(composeRetake([...pool, fresh], history, shuffle)[0].question, fresh.question);
});

test("A test ends after 20 minutes and unanswered questions count as wrong", async (t) => {
  const { db, client, password } = await testPortal(t);
  const a = client(),
    u = client();
  await a("login", { id: "ADMIN", password });
  await u("login", { id: "DEMO01", password: "demo" });
  await u("enroll", { name: "Timed", role: "Sales", years: 3 });
  await u("learning-complete", { confirm: true });
  const record = () =>
    JSON.parse(db.prepare("SELECT data FROM learners WHERE id='DEMO01'").get().data);
  const expire = () =>
    db.prepare("UPDATE learners SET data=json_set(data,'$.active.ends',?) WHERE id='DEMO01'").run(Date.now() - 1);
  // Answer from the last question back, always breaking the streak before 8 in a row.
  const play = async (bits) => {
    const { tiles, attempt } = record().active;
    for (const [i, bit] of [...bits].entries())
      await u("answer", { tile: 15 - i, attempt, answer: (tiles[15 - i].correct + (bit === "1" ? 0 : 1)) % 4 });
    return attempt;
  };
  const { active } = (await u("start", {})).user;
  assert.ok(active.left > 19 * 60000 && active.left <= 20 * 60000);
  const { ends } = record().active;
  // A warning and a second start do not give more time.
  await u("exit", { attempt: active.attempt });
  await u("start", { attempt: active.attempt });
  assert.equal(record().active.ends, ends);

  // Too few correct answers. A late answer is refused and does not add to the score.
  const first = await play("110");
  const { correct } = record().active.tiles[0];
  expire();
  const late = await u("answer", { tile: 0, attempt: first, answer: correct });
  assert.equal(late.result, "retry");
  assert.equal(late.review.correct, 2);
  assert.equal(late.review.count, 16);
  assert.equal(late.review.unanswered, 13);
  assert.ok(late.review.timedOut && late.review.topics.length);
  assert.equal(late.review.wrong, undefined);
  assert.equal(record().segment, 0);
  // Resuming the ended test must not quietly start another one.
  assert.equal((await u("start", { attempt: first })).user.active, null);

  // Leaving after the time is over is not a second exit.
  await u("start", {});
  const second = record().active.attempt;
  assert.notEqual(second, first);
  expire();
  await u("exit", { attempt: second }, 400);
  assert.equal(record().blockedAt, undefined);
  assert.equal(record().segment, 0);

  // Twelve correct answers already submitted still pass.
  await u("start", {});
  await play("11110111101111");
  expire();
  const passed = (await u("state")).user;
  assert.equal(passed.lastAttempt.result, "passed");
  assert.equal(passed.lastAttempt.unanswered, 2);
  assert.equal(record().segment, 1);

  // A test opened before the limit existed gets the full time when it is resumed.
  await u("learning-complete", { confirm: true });
  await u("start", {});
  db.exec("UPDATE learners SET data=json_remove(data,'$.active.ends') WHERE id='DEMO01'");
  const old = (await u("state")).user.active;
  assert.equal(old.left, undefined);
  assert.ok((await u("start", { attempt: old.attempt })).user.active.left > 19 * 60000);
  assert.equal((await a("performance.pdf?id=DEMO01")).subarray(0, 4).toString(), "%PDF");
});
