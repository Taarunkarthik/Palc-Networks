import { operations } from "./operations.js";
import { advance, availableBank, versionOf } from "./enrollment.js";
import { services, production } from "./services.js";
import { priority, scenarioBuilder, authored } from "./personalize.js";
import express from "express";
import { DatabaseSync } from "node:sqlite";
import { randomUUID, randomInt } from "node:crypto";
import { certificateRegistry } from "./certificate.js";
import { modules as original } from "./course.js";
import { roleSettings } from "./role-settings.js";
import { curriculum } from "./curriculum.js";
import { workbook, performancePDF } from "./exports.js";
import { traineeManager } from "./trainees.js";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

function localAdminPassword() {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  const file = "admin-password.txt";
  if (!existsSync(file))
    writeFileSync(file, randomUUID().slice(0, 13), { flag: "wx", mode: 0o600 });
  return readFileSync(file, "utf8").trim();
}
const adminPassword = localAdminPassword();

const app = express();
const db = new DatabaseSync(process.env.DB_FILE || "training.sqlite");
const course = curriculum(db, () => registry);
const adminRecord = (u) => ({
  ...u,
  supplements: undefined,
  enrolledVersion: versionOf(u),
  latestVersion: course.latest(),
  certificateTemplate: u.cert ? certificates.current(u.cert) : undefined,
  structure: course.forUser(u).structure,
});
db.exec("CREATE TABLE IF NOT EXISTS learners(id TEXT PRIMARY KEY, data TEXT)");
const save = (u) =>
  db
    .prepare(
      "INSERT INTO learners VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
    )
    .run(u.id, JSON.stringify(u));
const read = (id) =>
  JSON.parse(
    db.prepare("SELECT data FROM learners WHERE id=?").get(id)?.data || "null",
  );
const all = () =>
  db
    .prepare("SELECT data FROM learners")
    .all()
    .map((row) => adminRecord(JSON.parse(row.data)));
const sessions = new Map();
// One temporary practice attempt per admin session. Never write it to learners.
const practice = new Map();
const week = 7 * 24 * 3600000;
const demo = ["DEMO01", "DEMO02", "ADMIN"];
const certificates = certificateRegistry(db);
const registry = roleSettings(db);
if (
  production &&
  db
    .prepare(
      "SELECT 1 FROM learners WHERE json_extract(data,'$.sample') IS NOT NULL OR id IN ('DEMO01','DEMO02')",
    )
    .get()
)
  throw Error("Use a separate database without demo accounts.");
const manager = traineeManager({
  adminPassword,
  db,
  read,
  save,
  all,
  sessions,
  demo,
  registry,
});
const tools = operations({
  db,
  manager,
  sessions,
  practice,
  read,
  save,
  all,
  registry,
  course,
  certificates,
  demo,
});
const ops = services({
  db,
  manager,
  sessions,
  practice,
  read,
  save,
  all,
  tools,
});
app.disable("x-powered-by");
if (production) app.set("trust proxy", "loopback");
app.use((req, res, next) => {
  res.set("Referrer-Policy", "no-referrer");
  if (production && !req.secure) return res.sendStatus(403);
  next();
});
function shuffle(items) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
function view(u) {
  const { history, active, supplements, archived, lastRequest, ...profile } = u;
  return {
    ...profile,
    active: active && {
      attempt: active.attempt || String(active.started),
      tiles: active.tiles.map((t) =>
        t.answer != null ? null : { question: t.question, options: t.options },
      ),
      exits: active.exits.length,
    },
  };
}
function newAttempt(
  u,
  segment = course.forUser(u).modules[u.module].lessons[u.segment],
) {
  const lesson = segment.source
    ? original[segment.source[0]].lessons[segment.source[1]]
    : null;
  const previous = u.history
    .filter((a) => a.module === u.module && a.segment === u.segment)
    .flatMap((a) => a.tiles);
  const used = new Set(previous.map((t) => t.id));
  const tiles = [];
  const profile = registry.profile(u);
  const build = lesson ? scenarioBuilder(profile, segment, lesson) : null;
  const add = (id, item) => {
    const options = shuffle([...item.options]);
    tiles.push({
      id,
      question: item.question,
      options,
      correct: options.indexOf(item.options[item.correct]),
    });
  };
  const extra = u.supplements?.[segment.id];
  if (
    segment.bank ||
    (extra?.length &&
      lesson.topics.some((t, i) =>
        ["", "match-"].every(
          (prefix) =>
            t.cases.filter((_, j) => !used.has(prefix + i + "-" + j)).length <
            4,
        ),
      ))
  ) {
    const pool = shuffle(availableBank(u, segment, profile, previous));
    pool.sort((a, b) => priority(b, profile) - priority(a, profile));
    if (pool.length < 16) return null;
    for (const q of pool.slice(0, 16)) {
      if (q.sample) {
        const [i, j] = q.id.split("-").map(Number);
        add(q.id, build(i, j));
      } else add(q.id, { ...q, question: authored(q, profile) });
    }
  } else {
    for (const [i, topic] of lesson.topics.entries()) {
      const available = shuffle(
        topic.cases.map((_, j) => j).filter((j) => !used.has(i + "-" + j)),
      );
      if (available.length < 4) {
        const variants = shuffle(
          topic.cases
            .map((_, j) => j)
            .filter((j) => !used.has("match-" + i + "-" + j)),
        );
        if (variants.length < 4) return null;
        for (const j of variants.slice(0, 4))
          add("match-" + i + "-" + j, build(i, j, true));
      } else {
        // Keep one role-specific case and one of each question style per topic.
        const chosen = [];
        for (let k = 0; k < 4; k++) {
          const j =
            k === 0 && available.includes(0)
              ? 0
              : available.find((j) => j % 4 === k);
          if (j !== undefined) chosen.push(j);
        }
        for (const j of [...new Set([...chosen, ...available])].slice(0, 4))
          add(i + "-" + j, build(i, j));
      }
    }
  }
  return {
    module: u.module,
    segment: u.segment,
    attempt: randomUUID(),
    started: Date.now(),
    exits: [],
    tiles: shuffle(tiles),
    streak: 0,
    best: 0,
    correct: 0,
    count: 0,
  };
}
function finish(u, result) {
  const { modules } = course.forUser(u);
  u.history.push({ ...u.active, result, ended: Date.now() });
  u.active = null;
  if (result === "retry") {
    u.segment = 0;
    u.round++;
    u.credits = u.credits?.filter(
      (id) => !modules[u.module].lessons.some((l) => l.id === id),
    );
  }
  if (result === "passed" && ++u.segment === modules[u.module].lessons.length) {
    u.module++;
    u.segment = 0;
    u.round = 1;
  }
  if (result === "passed") advance(u, modules);
}
app.use("/api/course", express.json({ limit: "36mb" }));
app.use("/api/replenish", express.json({ limit: "8mb" }));
app.use("/api/trainees", express.json({ limit: "8mb" }));
app.use(express.json({ limit: "8kb" }));
app.use("/api", async (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (req.method === "POST" && !req.is("application/json"))
    return res.sendStatus(415);
  const key = req.headers.cookie?.match(/(?:^|; *)session=([a-f0-9-]+)/)?.[1];
  const timedOut = tools.expired(key);
  const id = sessions.get(key);
  const { path, body: b } = req;
  const fail = (error, status = 400) => res.status(status).json({ error });
  if (path === "/config")
    return res.json({ demo: !production, localMail: !process.env.SMTP_URL });
  if (path === "/verify" && req.method === "GET")
    return res.json(certificates.verify(String(req.query.token || "")));
  if (
    req.method === "POST" &&
    (!b || typeof b !== "object" || Array.isArray(b))
  )
    return fail("Invalid request.");
  if (timedOut && path !== "/login")
    return fail("Signed out due to inactivity.", 401);
  if (id && path !== "/pulse") tools.touch(key);
  if (
    id &&
    req.method === "POST" &&
    ["/pulse", "/notifications"].includes(path)
  )
    return tools.common(id, key, path, b, res);
  if ((await ops.handle(req, res, id, key)) !== false) return;
  if (id && sessions.get(key) !== id) return fail("Please sign in.", 401);
  if (path === "/login" && req.method === "POST") {
    const name = String(b.id).trim().toUpperCase();
    if (production && ["DEMO01", "DEMO02"].includes(name))
      return fail("Demo access is disabled.");
    if (ops.limit("login:" + req.ip + ":" + name, 20, 60000))
      return fail("Please wait a minute and try again.", 429);
    const allowed = await manager.verify(name, b.password, adminPassword);
    if (!allowed || tools.account(name)?.disabled)
      return fail("Check your employee ID and password.");
    if (read(name)?.blockedAt)
      return fail(
        "Account blocked. Ask an administrator to restore access.",
        403,
      );
    const token = randomUUID();
    practice.delete(key);
    sessions.delete(key);
    sessions.set(token, name);
    tools.touch(token);
    if (tools.isAdmin(name)) ops.log(name, "Sign in");
    res.cookie("session", token, {
      secure: production,
      httpOnly: true,
      sameSite: "strict",
    });
    return res.json({ ok: true });
  }
  if (!id) return fail("Please sign in.", 401);
  function logout() {
    practice.delete(key);
    sessions.delete(key);
    res.clearCookie("session");
    return res.json({ logout: true });
  }
  if (path === "/logout" && req.method === "POST") {
    if (tools.isAdmin(id)) ops.log(id, "Logout");
    return logout();
  }
  if (path === "/password" && req.method === "POST") {
    try {
      await manager.changePassword(id, key, b.current, b.next, adminPassword);
      ops.log(id, "Changed password");
    } catch (e) {
      return fail(e.message);
    }
    for (const [token, owner] of sessions) {
      if (owner === id && token !== key) {
        practice.delete(token);
        sessions.delete(token);
      }
    }
    return res.json({ ok: true });
  }
  if (path.startsWith("/trainees/"))
    return tools.isAdmin(id)
      ? manager.handle(req, res)
      : fail("Administrator access required.", 403);
  if (tools.isAdmin(id)) {
    if (
      req.method === "POST" &&
      ["/admins", "/bulk", "/migrate", "/replenish", "/credential"].includes(
        path,
      )
    ) {
      try {
        return res.json(await tools.handle(id, key, path, b, ops));
      } catch (e) {
        return fail(e.message);
      }
    }

    if (path === "/roles" && req.method === "POST") {
      try {
        registry.change(b);
      } catch (e) {
        return fail(e.message);
      }
      return res.json({
        learners: all(),
        roles: registry.names(),
        settings: registry.list(),
      });
    }
    if (path === "/practice" && req.method === "POST") {
      const attempt = practice.get(key);
      if (!attempt || attempt.token !== b.token)
        return fail("Preview expired. Reopen the puzzle.");
      if (b.stop) {
        practice.delete(key);
        return res.json({ ok: true });
      }
      const result = grade(attempt.active, b);
      if (result === false)
        return fail("Select an unanswered tile and one option.");
      if (result) practice.delete(key);
      return res.json({
        active: view(attempt).active,
        result,
        review: result ? attempt.active : null,
      });
    }
    if (path === "/certificate" && req.method === "GET") {
      const trainee = typeof req.query.id === "string" && read(req.query.id);
      if (!trainee?.cert) return fail("No certificate issued.", 404);
      if (req.query.preview !== undefined) {
        if (
          typeof req.query.preview !== "string" ||
          !/^[1-4]$/.test(req.query.preview)
        )
          return fail("Invalid certificate template.");
        return certificates.preview(trainee, res, Number(req.query.preview));
      }
      return certificates.download(trainee, res);
    }
    if (path === "/certificate" && req.method === "POST") {
      const trainee = typeof b.id === "string" && read(b.id);
      if (!trainee?.cert || b.cert !== trainee.cert)
        return fail("Certificate unavailable. Refresh the dashboard.", 404);
      if (![1, 2, 3, 4].includes(b.template))
        return fail("Choose a certificate template.");
      if (certificates.current(trainee.cert) !== b.previous)
        return fail(
          "Template changed. Refresh the dashboard and try again.",
          409,
        );
      certificates.set(trainee.cert, b.template);
      return res.json({ template: b.template });
    }
    if (path === "/material") return course.file(req, res);
    if (path === "/course" || path === "/course/template")
      return course.handle(req, res, (segment, module, index) => {
        if (
          typeof b.role !== "string" ||
          !b.role.trim() ||
          !Number.isFinite(b.years) ||
          b.years < 0 ||
          b.years > 80
        )
          return fail("Choose a role and experience between 0 and 80 years.");
        if (!segment.source && !segment.bank)
          return fail(
            "Add questions to this segment before trying the puzzle.",
          );
        const active = newAttempt(
          {
            module,
            segment: index,
            role: b.role.trim(),
            years: b.years,
            history: [],
          },
          segment,
        );
        if (!active)
          return fail(
            "Fewer than 16 questions match this profile. Change the profile or add questions.",
          );
        const token = randomUUID();
        practice.set(key, { token, active });
        return res.json({ token, active: view({ active }).active });
      });
    if (req.method === "GET" && path === "/performance.pdf") {
      const trainee = typeof req.query.id === "string" && read(req.query.id);
      if (!trainee) return fail("Unknown trainee.", 404);
      return performancePDF(adminRecord(trainee), res);
    }
    if (req.method === "GET" && path === "/trainees.xlsx") {
      return workbook(all()).then((data) =>
        res.attachment("PalC-trainees.xlsx").send(data),
      );
    }
    if (path === "/state")
      return res.json({
        admin: true,
        identity: tools.account(id),
        unread: tools.unread(id),
        idleMs: tools.idleMs,
        directory: !!process.env.EMPLOYEE_DB,
        learners: all(),
        outline: course.get(course.latest()).outline,
        roles: registry.names(),
        settings: registry.list(),
      });
    if (path === "/unblock" && req.method === "POST") {
      const target = read(b.id);
      if (!target?.blockedAt) return fail("No blocked account found.");
      tools.restore(target, id);
      return res.json({ learners: all() });
    }
    return fail("Unknown action.", 403);
  }
  const u = read(id) || {
    id,
    module: 0,
    segment: 0,
    round: 1,
    history: [],
    active: null,
  };
  if (u.blockedAt) return logout();
  if (path.startsWith("/course"))
    return fail("Administrator access required.", 403);
  if (path === "/material")
    return u.deadline ? course.file(req, res, u) : res.sendStatus(403);
  const { modules, outline } = course.forUser(u);
  if (path === "/unblock") return fail("Administrator access required.", 403);
  const state = () =>
    res.json({
      user: view(u),
      outline,
      roles: registry.names(),
      unread: tools.unread(id),
      idleMs: tools.idleMs,
    });
  if (path === "/state") return state();
  if (path === "/certificate" && req.method === "GET" && u.cert)
    return certificates.download(u, res);
  if (req.method !== "POST") return fail("Unavailable.");
  if (path === "/enroll" && !u.deadline) {
    u.version = course.latest();
    if (u.name) {
      u.deadline = Date.now() + week;
      save(u);
      return state();
    }
    if (
      !registry.names().includes(b.role) ||
      typeof b.name !== "string" ||
      !b.name.trim() ||
      b.name.length > 50 ||
      !Number.isInteger(b.years) ||
      b.years < 0 ||
      b.years > 80
    )
      return fail("Check your profile details.");
    Object.assign(u, {
      name: b.name.trim(),
      role: b.role,
      years: b.years,
      deadline: Date.now() + week,
    });
    save(u);
    return state();
  }
  if (path === "/answer" && b.request && u.lastRequest?.id === b.request)
    return res.json({ user: view(u), result: u.lastRequest.result });
  if (u.deadline && Date.now() >= u.deadline && !u.completed)
    return res
      .status(409)
      .json({
        expired: true,
        deadline: u.deadline,
        error: "Training deadline passed. Your progress is saved.",
      });
  if (!u.deadline || u.completed)
    return fail("This course is not open for submissions.");
  if (path === "/submit" && u.module === modules.length) {
    u.completed = Date.now();
    u.cert = certificates.issue(u.completed);
    tools.broadcast(u.name + " completed training.");
    tools.notify(id, "Your certificate is ready.");
    save(u);
    return state();
  }
  if (u.module >= modules.length) return fail("All modules passed.");
  if (path === "/start") {
    if (!u.active) u.active = newAttempt(u);
    if (!u.active && !u.shortage)
      tools.broadcast(
        u.id +
          " needs more eligible questions in " +
          modules[u.module].lessons[u.segment].name +
          ".",
      );
    u.shortage = !u.active;
    save(u);
    if (u.shortage)
      return fail(
        "More questions are needed. The administrator dashboard has been flagged.",
      );
    return state();
  }
  const a = u.active;
  if (!a) return fail("No assessment in progress.");
  if (b.attempt && b.attempt !== (a.attempt || String(a.started)))
    return fail("This assignment changed. Reopen your training.", 409);
  if (path === "/exit") {
    if (b.request && a.lastExit === b.request) return state();
    a.lastExit = b.request;
    a.exits.push(Date.now());
    if (u.warningAt) {
      u.blockedAt = Date.now();
      tools.broadcast(u.id + " was blocked after a second full-screen exit.");
      finish(u, "interrupted");
      save(u);
      for (const [k, v] of sessions) if (v === id) sessions.delete(k);
      return logout();
    }
    u.warningAt = Date.now();
    tools.notify(
      id,
      "Full-screen warning used. Another exit blocks your account.",
    );
    save(u);
    return state();
  }
  if (path === "/answer") {
    const result = grade(a, b);
    if (result === false)
      return fail("Select an unanswered tile and one option.");
    if (b.request) u.lastRequest = { id: b.request, result };
    if (result) finish(u, result);
    save(u);
    return res.json({ user: view(u), result });
  }
  return fail("Unknown action.");
});
function grade(a, b) {
  const t = a.tiles[b.tile];
  if (
    !Number.isInteger(b.tile) ||
    !t ||
    t.answer != null ||
    !Number.isInteger(b.answer) ||
    b.answer < 0 ||
    b.answer > 3
  )
    return false;
  t.answer = b.answer;
  t.order = ++a.count;
  if (t.correct === t.answer) {
    a.streak++;
    a.correct++;
  } else a.streak = 0;
  a.best = Math.max(a.best, a.streak);
  let result;
  if (a.streak === 8 || a.count === 16) {
    result = a.streak === 8 || a.correct >= 12 ? "passed" : "retry";
  }
  return result;
}
app.use("/pdfjs", express.static("node_modules/pdfjs-dist/build"));
app.use("/pdf-fonts", express.static("node_modules/pdfjs-dist/standard_fonts"));
app.use("/icons", express.static("node_modules/lucide/dist/umd"));
app.use(
  "/fonts",
  express.static("node_modules/@fontsource-variable/manrope/files"),
);
app.use(express.static("public"));
const listener = app.listen(Number(process.env.PORT || 3180), "127.0.0.1", () =>
  console.log("Training portal ready", listener.address().port),
);
