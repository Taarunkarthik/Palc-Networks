// Run with node seed-demo.js, or use --clear to remove only these fixtures.
import { DatabaseSync } from "node:sqlite";
import { modules, roles } from "./course.js";
if (process.env.NODE_ENV === "production")
  throw Error("Demo records are disabled in production.");
const db = new DatabaseSync(process.env.DB_FILE || "training.sqlite", {
  timeout: 5000,
});
const marker = "palc-sample-cohort-v1";
const rows = [
  ["Ananya Rao", 30, 4, "complete", 5],
  ["Kabir Singh", 17, 2, "learning", 18],
  ["Nisha Menon", 9, 3, "blocked", 42],
  ["Aditya Iyer", 30, 6, "complete", 190],
  ["Sara Thomas", 24, 1, "learning", 85],
  ["Rohan Das", 13, 2, "active", 1],
  ["Meera Shah", 30, 3, "complete", 410],
  ["Arjun Nair", 6, 0, "warned", 60],
  ["Priya Verma", 21, 5, "blocked", 110],
  ["Zoya Khan", 3, 1, "learning", 32],
  ["Dev Patel", 30, 5, "complete", 770],
  ["Ishaan Roy", 28, 3, "learning", 220],
];
const now = Date.now(),
  min = 60000;
function fixture([name, n, years, state, ago], i) {
  const id = "SAMPLE" + String(i + 1).padStart(2, "0");
  const role = Object.keys(roles)[i % Object.keys(roles).length];
  const end = now - ago * min;
  const start = end - (n * 210 + 50 + i * 7) * min;
  const u = {
    id,
    name,
    role,
    years,
    sample: marker,
    module: Math.floor(n / 5),
    segment: n % 5,
    round: 1,
    deadline: start + 7 * 86400000,
    history: [],
    active: null,
  };
  const extra = ["blocked", "warned", "active"].includes(state);
  for (let k = 0; k < n + Number(extra); k++) {
    const module = Math.floor(k / 5),
      segment = k % 5;
    const lesson = modules[module].lessons[segment];
    const live = k === n;
    const ended = end - (n - k - Number(!extra)) * 210 * min;
    const a = {
      module,
      segment,
      started: ended - 8 * min,
      exits: [],
      tiles: [],
      count: 0,
      correct: 0,
      streak: 0,
      best: 0,
    };
    const pattern = live
      ? "11011"
      : ["11111111", "1110111011101110", "11011111111", "1011111111"][
          (k + i) % 4
        ];
    for (let j = 0; j < 16; j++) {
      const key = (j + i + k) % 4,
        idx = (Math.floor(j / 4) + i) % 8;
      const topic = lesson.topics[key];
      const options = lesson.topics.map((t) => t.label);
      const tile = {
        id: key + "-" + idx,
        question: topic.cases[idx] + ". " + lesson.prompt,
        options,
        correct: key,
      };
      if (j < pattern.length) {
        const right = pattern[j] === "1";
        tile.answer = right ? key : (key + 1) % 4;
        tile.order = ++a.count;
        a.correct += Number(right);
        a.streak = right ? a.streak + 1 : 0;
        a.best = Math.max(a.best, a.streak);
      }
      a.tiles.push(tile);
    }
    if (live && state !== "active") {
      u.warningAt = ended - 4 * min;
      a.exits.push(u.warningAt);
      if (state === "blocked") {
        u.blockedAt = ended;
        a.exits.push(ended);
      }
    }
    if (live && !u.blockedAt) u.active = a;
    else
      u.history.push({ ...a, ended, result: live ? "interrupted" : "passed" });
  }
  if (state === "complete") {
    u.completed = end;
    u.history.at(-1).ended -= min;
    u.cert = "SAMPLE-CERT-" + id.slice(-2);
  }
  return u;
}
db.exec("CREATE TABLE IF NOT EXISTS learners(id TEXT PRIMARY KEY, data TEXT)");
const add = db.prepare("INSERT OR IGNORE INTO learners VALUES (?,?)");
db.exec("BEGIN IMMEDIATE");
try {
  if (process.argv.includes("--clear")) {
    // A sample may have been renamed or assigned a password in the dashboard.
    const exists = db.prepare(
      "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",
    );
    if (exists.get("trainee_login"))
      db.prepare(
        "DELETE FROM trainee_login WHERE id IN (SELECT id FROM learners WHERE json_extract(data, '$.sample')=?)",
      ).run(marker);
    if (exists.get("certificate_designs"))
      db.prepare(
        "DELETE FROM certificate_designs WHERE certificate IN (SELECT json_extract(data,'$.cert') FROM learners WHERE json_extract(data,'$.sample')=?)",
      ).run(marker);
    console.log(
      "Removed",
      db
        .prepare("DELETE FROM learners WHERE json_extract(data, '$.sample')=?")
        .run(marker).changes,
    );
  } else {
    let count = 0;
    for (const u of rows.map(fixture))
      count += add.run(u.id, JSON.stringify(u)).changes;
    console.log("Added", count, "sample trainees");
  }
  db.exec("COMMIT");
} catch (error) {
  db.exec("ROLLBACK");
  throw error;
} finally {
  db.close();
}
