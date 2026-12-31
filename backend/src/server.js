import { summaryStore, analytics } from "./summaries.js";
import { twoStep } from "./two-step.js";
import { signInLimits } from "./sign-in-limits.js";
import { publicMessage } from "./errors.js";
import { singleSignOn, ssoLabel } from "./sso.js";
import { operations } from "./operations.js";
import { advance, availableBank, versionOf } from "./enrollment.js";
import { services, production, site } from "./services.js";
import { priority, scenarioBuilder, authored } from "./personalize.js";
import express from "express";
import { DatabaseSync } from "node:sqlite";
import { randomUUID, randomInt } from "node:crypto";
import { certificateRegistry } from "./certificate.js";
import { modules as original } from "./course.js";
import { roleSettings } from "./role-settings.js";
import { trainingDays } from "./training-days.js";
import { curriculum } from "./curriculum.js";
import { exportWorkbook, performancePDF } from "./exports.js";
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

import { attemptReview, segmentResults, timeUp, TEST_MS } from "./results.js";
import { composeRetake, assessmentLocks } from "./retakes.js";
const app = express();
const db = new DatabaseSync(process.env.DB_FILE || "training.sqlite", { timeout: 5000 });
const course = curriculum(db, () => registry);
const adminRecord = (u) => ({
  ...u,
  supplements: undefined,
  study: undefined,
  enrolledVersion: versionOf(u),
  latestVersion: course.latest(),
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
const learnerBatch = db.prepare(`
  SELECT learners.data FROM json_each(?) AS ids
  JOIN learners ON learners.id = ids.value ORDER BY ids.key
`);
const readLearners = (ids) =>
  learnerBatch.all(JSON.stringify(ids)).map(({ data }) => JSON.parse(data));
const summaries = summaryStore(db, course);
// Lists use summaries. Reports and exports load the complete records they need.
const all = () => {
  const pending = ops.invites.all();
  return summaries.list().map((u) => ({ ...u, invitation: pending.get(u.id) }));
};
const sessions = new Map();
const lease = assessmentLocks(sessions);
// One temporary practice attempt per admin session. Never write it to learners.
const practice = new Map();
const demo = ["DEMO01", "DEMO02", "ADMIN"];
// The two demo logins have a public password, so they work only when asked for with
// "npm run demo", and never in production.
const demoLogins = !production && process.argv.includes("--demo");
const certificates = certificateRegistry(db);
const registry = roleSettings(db);
const schedule = trainingDays(db);
if (
  production &&
  db
    .prepare(
      "SELECT 1 FROM learners WHERE json_extract(data,'$.sample') IS NOT NULL OR id IN ('DEMO01','DEMO02')",
    )
    .get()
)
  throw Error("Use a separate database without demo accounts.");
const secondStep = twoStep(db);
// Administrators must use two-step sign-in in production unless IT turns this off.
const requireSecondStep =
  process.env.ADMIN_TWO_STEP === "required" ||
  (production && process.env.ADMIN_TWO_STEP !== "optional");
const signInWaits = signInLimits(db, production);
const manager = traineeManager({
  signInWaits,
  adminPassword,
  demoLogins,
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
  secondStep,
});
import { initializeRecords, restoreLearner, permitted } from "./records.js";
import { sendNarration } from "./narration.js";
initializeRecords(db);
const ops = services({
  signInWaits,
  db,
  manager,
  sessions,
  practice,
  read,
  save,
  all,
  tools,
});
import { registrations } from "./registration.js";
import { events as eventSessions } from "./events.js";
const register = registrations(db, ops, read, save);
const eventsApi = eventSessions(db);
app.disable("x-powered-by");
if (production) app.set("trust proxy", "loopback");
// Event attributes are part of the interface, so script-src-attr allows them. Injected
// script elements and scripts from other sites stay blocked.
const policy = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "script-src-attr 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");
app.use((req, res, next) => {
  res.set({
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": policy,
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Permissions-Policy":
      "camera=(), microphone=(), geolocation=(), payment=(), fullscreen=(self)",
  });
  if (production)
    res.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  if (production && !req.secure) return res.sendStatus(403);
  next();
});
// Send a trainee only the note for their own role.
function personalOutline(outline, u) {
  const profile = u.role && registry.profile(u);
  return outline.map((m) => ({
    ...m,
    lessons: m.lessons.map(({ roleNotes, ...l }) => ({
      ...l,
      roleNote:
        profile &&
        Object.entries(roleNotes).find(([role]) => profile.matches(role))?.[1],
    })),
  }));
}
function shuffle(items) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
function view(u) {
  const { history, active, supplements, archived, lastRequest, ...profile } = u;
  const structure = course.forUser(u).structure;
  return {
    ...profile,
    results: segmentResults(history || [], structure),
    lastAttempt: attemptReview((history || []).at(-1), structure),
    active: active && {
      attempt: active.attempt || String(active.started),
      tiles: active.tiles.map((t) =>
        t.answer != null ? null : { question: t.question, options: t.options },
      ),
      exits: active.exits.length,
      // Time left, not a clock time, so a wrong clock on the trainee's device does not matter.
      left: active.ends && Math.max(0, active.ends - Date.now()),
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
      topics: item.topics?.length
        ? item.topics
        : [item.topic || segment.name],
    });
  };
  const fallback = () => {
    const candidates = availableBank(u, segment, profile, []).map((q) => {
      if (!q.sample)
        return {
          ...q,
          question: authored(q, profile),
          topics: q.topic ? [q.topic] : [],
        };
      const [i, j] = q.id.split("-").map(Number);
      return { id: q.id, ...build(i, j) };
    });
    if (!segment.bank && lesson)
      lesson.topics.forEach((t, i) =>
        t.cases.forEach((_, j) => {
          candidates.push(
            { id: i + "-" + j, ...build(i, j) },
            { id: "match-" + i + "-" + j, ...build(i, j, true) },
          );
        }),
      );
    if (candidates.length < 16) return false;
    const set = composeRetake(shuffle(candidates), previous, shuffle);
    if (!set) return false;
    tiles.length = 0;
    for (const q of set) add(q.id, q);
    return true;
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
    if (pool.length < 16) {
      if (!previous.length || !fallback()) return null;
    } else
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
        if (variants.length < 4) {
          if (!fallback()) return null;
          break;
        }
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
  const priorPrompts = new Set(previous.map((q) => q.question));
  if (
    (tiles.some((t) => priorPrompts.has(t.question)) ||
      new Set(tiles.map((t) => t.question)).size < 16) &&
    !fallback()
  )
    return null;
  return {
    module: u.module,
    segment: u.segment,
    attempt: randomUUID(),
    started: Date.now(),
    ends: Date.now() + TEST_MS,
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
  // A failed test repeats the same segment. Earlier passes always stand.
  if (result === "retry") u.round = (u.round || 1) + 1;
  if (result === "passed") u.round = 1;
  if (result === "passed" && ++u.segment === modules[u.module].lessons.length) {
    u.module++;
    u.segment = 0;
    u.round = 1;
  }
  if (result === "passed") advance(u, modules);
}
// The server keeps the time, so a reload, a warning or a closed tab does not stop it.
function closeExpired(u) {
  const a = u.active;
  if (!a?.ends || Date.now() < a.ends) return false;
  finish(u, timeUp(a));
  u.history.at(-1).ended = a.ends;
  save(u);
  return true;
}
// Close tests that were left open, so reports are right even if the trainee never returns.
const expired = db.prepare(
  "SELECT id FROM learners WHERE json_extract(data,'$.active.ends') <= ?",
);
setInterval(() => {
  for (const { id } of expired.all(Date.now()))
    try {
      closeExpired(read(id));
    } catch (e) {
      console.error("Expired test not closed:", e.message);
    }
}, 30000).unref();
const tickets = new Map();
function openSession(id, req, res) {
  const old = sessionKey(req);
  practice.delete(old);
  sessions.delete(old);
  const token = randomUUID();
  sessions.set(token, id);
  tools.touch(token);
  if (tools.isAdmin(id)) ops.log(id, "Sign in");
  res.cookie("session", token, {
    secure: production,
    httpOnly: true,
    sameSite: "strict",
  });
  signInWaits.trust(id, req, res);
}
// Password and single sign-on both end here, so neither can skip the second step.
function signIn(id, req, res) {
  if (tools.account(id)?.disabled) return { error: "unknown" };
  if (read(id)?.blockedAt) return { error: "blocked" };
  if (tools.isAdmin(id) && secondStep.enabled(id)) {
    for (const [key, entry] of tickets)
      if (entry.until < Date.now()) tickets.delete(key);
    const ticket = randomUUID();
    tickets.set(ticket, { id, until: Date.now() + 300000, tries: 5 });
    return { ticket };
  }
  openSession(id, req, res);
  return {};
}
const sso = singleSignOn({
  site,
  production,
  signIn,
  resolve({ id, email }) {
    if (id) return tools.isAdmin(id) || read(id) ? id : null;
    if (!email) return null;
    const matches = new Set([
      ...db
        .prepare("SELECT id FROM contacts WHERE lower(email)=?")
        .all(email)
        .map((r) => r.id),
      ...ops.invites.byEmail(email),
    ]);
    const known = [...matches].filter((m) => tools.isAdmin(m) || read(m));
    return known.length === 1 ? known[0] : null;
  },
});
if (ssoLabel) {
  app.get("/api/sso/start", (req, res) =>
    ops.limit("sso:" + req.ip, 30, 60000)
      ? res.redirect("/#sso/busy")
      : sso.start(req, res),
  );
  app.get("/api/sso/callback", (req, res) => sso.callback(req, res));
}
const sessionKey = (req) =>
  req.headers.cookie?.match(/(?:^|; *)session=([a-f0-9-]+)/)?.[1];
// Only a signed-in administrator can send a large request. Anyone else could use one
// to fill the server's memory.
function adminBody(limit) {
  const parse = express.json({ limit });
  return (req, res, next) => {
    if (req.method !== "POST") return next();
    const id = sessions.get(sessionKey(req));
    if (!id) return res.status(401).json({ error: "Please sign in." });
    return tools.isAdmin(id) ? parse(req, res, next) : next();
  };
}
app.use("/api/course", adminBody("36mb"));
app.use("/api/replenish", adminBody("8mb"));
app.use("/api/trainees", adminBody("28mb"));
app.use("/api/bulk", adminBody("512kb"));
app.use(express.json({ limit: "32kb" }));
// These pages work without an account, so another session in the browser must not block them.
const openPaths = [
  "/login",
  "/login-code",
  "/forgot",
  "/reset",
  "/invitation",
  "/accept-invitation",
  "/register-code",
  "/register-submit",
];
app.use("/api", async (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (req.method === "POST" && !req.is("application/json"))
    return res.sendStatus(415);
  const key = sessionKey(req);
  const ended = tools.ended(key);
  const id = sessions.get(key);
  const { path, body: b } = req;
  const fail = (error, status = 400) => res.status(status).json({ error });
  if (path === "/config")
    return res.json({
      demo: demoLogins,
      localMail: !process.env.SMTP_URL,
      sso: ssoLabel,
    });
  if (path === "/verify" && req.method === "GET")
    return res.json(certificates.verify(String(req.query.token || "")));
  if (
    req.method === "POST" &&
    (!b || typeof b !== "object" || Array.isArray(b))
  )
    return fail("Invalid request.");
  if (ended && !openPaths.includes(path)) return fail(ended, 401);
  const tabId = req.get("X-Portal-Tab") || "default";
  if (id && path === "/pulse" && b?.exam) lease(id, key, tabId, "renew");
  const access = id && tools.account(id)?.access;
  if (!openPaths.includes(path) && !permitted(access, path))
    return fail("Your administrator role does not allow this action.", 403);
  const mustSetUp =
    requireSecondStep && tools.isAdmin(id) && !secondStep.enabled(id);
  if (
    mustSetUp &&
    ![
      "/state",
      "/two-step",
      "/account",
      "/password",
      "/pulse",
      "/notifications",
      "/login",
      "/logout",
    ].includes(path)
  )
    return fail("Set up two-step sign-in to continue.", 403);
  if (id && path !== "/pulse") tools.touch(key);
  if (
    id &&
    req.method === "POST" &&
    ["/pulse", "/notifications"].includes(path)
  )
    return tools.common(id, key, path, b, res);
  if (["/register-code","/register-submit","/registration-admin"].includes(path)) return register(req,res,id,fail);
  if ((await ops.handle(req, res, id, key)) !== false) return;
  if (id && sessions.get(key) !== id) return fail("Please sign in.", 401);
  if (path === "/login" && req.method === "POST") {
    const name = String(b.id).trim().toUpperCase();
    if (production && ["DEMO01", "DEMO02"].includes(name))
      return fail("Demo access is disabled.");
    const attempts = signInWaits.key(name, req),
      minutes = signInWaits.minutesLeft(attempts);
    if (minutes)
      return fail(
        "Too many attempts. Try again in " +
          minutes +
          (minutes === 1 ? " minute." : " minutes."),
        429,
      );
    // The second limit stops one address from trying a common password on every ID.
    // It counts failures only, so a whole office can sign in through one address.
    const wrong = "wrong:" + req.ip;
    if (
      ops.limit("login:" + req.ip + ":" + name.slice(0, 64), 20, 60000) ||
      ops.limit(wrong, 200, 600000, false)
    )
      return fail("Too many attempts. Wait a few minutes and try again.", 429);
    signInWaits.count(attempts);
    const allowed = await manager.verify(name, b.password, adminPassword);
    if (!allowed || tools.account(name)?.disabled) {
      ops.limit(wrong, 200, 600000);
      return fail("Check your employee ID and password.");
    }
    signInWaits.clear(attempts);
    const result = signIn(name, req, res);
    if (result.error === "blocked")
      return fail(
        "Account blocked. Ask an administrator to restore access.",
        403,
      );
    return res.json(result.ticket ? { ticket: result.ticket } : { ok: true });
  }
  if (path === "/login-code" && req.method === "POST") {
    const entry = tickets.get(b.ticket);
    if (!entry || entry.until < Date.now() || entry.tries-- <= 0) {
      tickets.delete(b.ticket);
      return fail("This sign-in has expired. Start again.", 401);
    }
    if (ops.limit("code:" + entry.id, 15, 600000))
      return fail("Too many codes. Wait ten minutes and try again.", 429);
    if (!tools.isAdmin(entry.id) || !secondStep.verify(entry.id, b.code))
      return fail("That code is not correct or was already used.");
    tickets.delete(b.ticket);
    openSession(entry.id, req, res);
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
  if (
    ["/password", "/two-step"].includes(path) &&
    req.method === "POST" &&
    ops.limit("secret:" + id, 20, 600000)
  )
    return fail("Too many attempts. Wait ten minutes and try again.", 429);
  if (path === "/password" && req.method === "POST") {
    try {
      await manager.changePassword(id, key, b.current, b.next, adminPassword);
      signInWaits.trust(id, req, res);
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
    // A manager sees the trainees assigned to them and nobody else.
    const mayView = (u) => access !== "manager" || u?.manager === id;
    const visible = () => all().filter(mayView);
    const record = () => {
      const u = typeof req.query.id === "string" && read(req.query.id);
      return u && mayView(u) ? u : null;
    };
    if (path === "/two-step" && req.method === "POST") {
      try {
        if (b.action === "confirm") {
          const recovery = secondStep.confirm(id, key, b.code);
          ops.log(id, "Set up two-step sign-in");
          return res.json({ recovery });
        }
        if (!mustSetUp && !(await manager.verifyCurrent(id, b.password)))
          return fail("Check your current password.");
        if (b.action === "begin")
          return res.json(await secondStep.begin(id, key));
        if (b.action === "remove" && !requireSecondStep) {
          secondStep.remove(id);
          ops.log(id, "Removed two-step sign-in");
          return res.json({ ok: true });
        }
        return fail("Two-step sign-in is required for administrators.");
      } catch (e) {
        return fail(e.message);
      }
    }
    if (path === "/trash" && req.method === "GET")
      return res.json({
        items: db
          .prepare(
            "SELECT token,kind,label,at FROM recycle WHERE kind='Trainee' ORDER BY at DESC",
          )
          .all(),
      });
    if (path === "/trash" && req.method === "POST") {
      try {
        return res.json({
          login: restoreLearner(db, manager, b.token),
          learners: all(),
        });
      } catch (e) {
        return fail(publicMessage(e));
      }
    }
    if (
      req.method === "POST" &&
      ["/admins", "/bulk", "/migrate", "/replenish", "/credential"].includes(
        path,
      )
    ) {
      try {
        return res.json(await tools.handle(id, key, path, b, ops));
      } catch (e) {
        return fail(publicMessage(e));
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
    if (path === "/training-days") {
      if (req.method === "POST") {
        const before = schedule.get();
        try {
          schedule.set(b.days);
        } catch (e) {
          return fail(publicMessage(e));
        }
        res.locals.target = before + " → " + b.days + " days";
      }
      return res.json({ days: schedule.get() });
    }
    if (path === "/events")
      return eventsApi.handle(req, res, id, true, fail);
    if (path === "/practice" && req.method === "POST") {
      const attempt = practice.get(key);
      if (!attempt || attempt.token !== b.token)
        return fail("Preview expired. Reopen the test.");
      if (b.stop) {
        practice.delete(key);
        return res.json({ ok: true });
      }
      const result =
        Date.now() >= attempt.active.ends
          ? timeUp(attempt.active)
          : grade(attempt.active, b);
      if (result === false)
        return fail("Select an unanswered question and one option.");
      if (result) practice.delete(key);
      return res.json({
        active: view(attempt).active,
        result,
        review: result ? attempt.active : null,
      });
    }
    if (path === "/certificate" && req.method === "GET") {
      const trainee = record();
      if (!trainee?.cert) return fail("No certificate issued.", 404);
      if (req.query.preview !== undefined)
        return certificates.preview(trainee, res);
      return certificates.download(trainee, res);
    }
    if (path === "/material") return course.file(req, res);
    if (path === "/narration") return sendNarration(req, res);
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
            "Add questions to this segment before trying the test.",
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
      const trainee = record();
      if (!trainee) return fail("Unknown trainee.", 404);
      return performancePDF(adminRecord(trainee), res);
    }
    if (req.method === "GET" && path === "/trainees.xlsx") {
      return exportWorkbook(
        visible().map((u) => u.id),
        (id) => {
          const u = read(id);
          return u && adminRecord(u);
        },
        (file) =>
          new Promise((resolve) =>
            res.download(file, "PalC-trainees.xlsx", (e) => {
              // The browser closing early is not a fault.
              if (e && !res.headersSent) res.sendStatus(500);
              resolve();
            }),
          ),
      );
    }
    if (path === "/trainee" && req.method === "GET") {
      const trainee = record();
      if (!trainee) return fail("Unknown trainee.", 404);
      return res.json({
        trainee: {
          ...adminRecord(trainee),
          email: ops.contact(trainee.id) || "",
          invitation: ops.invites.all().get(trainee.id),
        },
      });
    }
    if (path === "/analytics" && req.method === "GET") {
      const since = Number(req.query.since) || 0,
        until = Number(req.query.until) || Infinity;
      return res.json(
        await analytics({
          ids: visible().map((u) => u.id),
          readLearners,
          course,
          since,
          until,
        }),
      );
    }
    if (path === "/state")
      return res.json({
        admin: true,
        setUpTwoStep: mustSetUp,
        twoStep: secondStep.enabled(id),
        twoStepRequired: requireSecondStep,
        managers:
          access === "full"
            ? tools
                .admins()
                .filter((a) => !a.disabled && a.access !== "editor")
                .map((a) => ({ id: a.id, name: a.name }))
            : [],
        identity: tools.account(id),
        unread: tools.unread(id),
        idleMs: tools.idleMs,
        directory: !!process.env.EMPLOYEE_DB,
        learners: access === "editor" || mustSetUp ? [] : visible(),
        outline: course
          .get(course.latest())
          .outline.map(({ id, title, icon, lessons }) => ({
            id,
            title,
            icon,
            lessons: lessons.map(({ id, name }) => ({ id, name })),
          })),
        roles: registry.names(),
        settings: registry.list(),
      });
    if (path === "/unblock" && req.method === "POST") {
      const target = typeof b.id === "string" && read(b.id);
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
  if (closeExpired(u)) {
    lease(id, key, tabId, "release");
    if (path === "/answer") {
      const review = view(u).lastAttempt;
      return res.json({ user: view(u), result: review.result, review });
    }
  }
  if (path.startsWith("/course"))
    return fail("Administrator access required.", 403);
  if (path === "/material")
    return u.deadline ? course.file(req, res, u) : res.sendStatus(403);
  if (path === "/narration") return sendNarration(req, res);
  const { modules, outline } = course.forUser(u);
  if (["/unblock", "/training-days"].includes(path))
    return fail("Administrator access required.", 403);
  const state = () =>
    res.json({
      user: view(u),
      outline: personalOutline(outline, u),
      roles: registry.names(),
      trainingDays: schedule.get(),
      unread: tools.unread(id),
      idleMs: tools.idleMs,
    });
  if (path === "/study" && req.method === "POST") {
    const segment = modules
      .flatMap((m) => m.lessons)
      .find((l) => l.id === b.id);
    if (
      !segment ||
      typeof b.note !== "string" ||
      b.note.length > 3000 ||
      typeof b.star !== "boolean"
    )
      return fail("Check the segment and use up to 3,000 characters.");
    (u.study ??= {})[segment.id] = { note: b.note, star: b.star };
    save(u);
    return res.json({ ok: true });
  }
  if (path === "/state") return state();
  if (!tools.isAdmin(id) && path === "/events" && req.method === "GET")
    return eventsApi.handle(req, res, id, false, fail);
  if (path === "/certificate" && req.method === "GET" && u.cert) {
    if (!u.feedback)
      return fail(
        "Rate your training before downloading your certificate.",
        403,
      );
    const cert = u.cert;
    res.once("finish", () => {
      try {
        const person = read(id);
        if (person?.cert === cert && res.statusCode === 200) {
          person.downloadedAt = Date.now();
          save(person);
        }
      } catch (e) {
        console.error("Download time not saved:", e.message);
      }
    });
    return certificates.download(u, res);
  }
  if (req.method !== "POST") return fail("Unavailable.");
  if (!tools.isAdmin(id) && path === "/events/signup")
    return eventsApi.handle(req, res, id, false, fail);
  if (path === "/enroll" && !u.deadline) {
    u.version = course.latest();
    // An employee list can leave out parts of the profile. Ask only for those.
    const needs = {
      name: !u.name || u.name === u.id,
      role: !u.role,
      years: !Number.isFinite(u.years),
    };
    if (
      (needs.role && !registry.names().includes(b.role)) ||
      (needs.name &&
        (typeof b.name !== "string" || !b.name.trim() || b.name.length > 50)) ||
      (needs.years &&
        (!Number.isInteger(b.years) || b.years < 0 || b.years > 80))
    )
      return fail("Check your profile details.");
    if (needs.name) u.name = b.name.trim();
    if (needs.role) u.role = b.role;
    if (needs.years) u.years = b.years;
    schedule.begin(u);
    save(u);
    return state();
  }
  // The browser sends a UUID here so that a repeated message is counted once.
  if (
    ["/answer", "/exit"].includes(path) &&
    b.request !== undefined &&
    (typeof b.request !== "string" || b.request.length > 64)
  )
    return fail("Invalid request.");
  if (path === "/answer" && b.request && u.lastRequest?.id === b.request)
    return res.json({
      user: view(u),
      result: u.lastRequest.result,
      review: u.lastRequest.result ? view(u).lastAttempt : undefined,
    });
  if (u.deadline && Date.now() >= u.deadline && !u.completed)
    return res.status(409).json({
      expired: true,
      deadline: u.deadline,
      error: "Training deadline passed. Your progress is saved.",
    });
  if (!u.deadline || u.completed)
    return fail("This course is not open for submissions.");
  if (path === "/submit" && u.module === modules.length) {
    u.completed = Date.now();
    u.cert = certificates.issue(u.completed);
    tools.broadcast(u.name + " completed training.", u);
    tools.notify(
      id,
      "Training submitted. Rate your training to unlock your certificate download.",
    );
    save(u);
    return state();
  }
  if (u.module >= modules.length) return fail("All modules passed.");
  if (
    ["/start", "/answer", "/exit"].includes(path) &&
    !lease(id, key, tabId, "claim")
  )
    return fail(
      "This test is open in another tab or device. Close it and wait 25 seconds before resuming here.",
      409,
    );
  // One confirmation covers every retake of the segment.
  const learningKey = [versionOf(u), u.module, u.segment].join(":");
  if (path === "/learning-complete") {
    if (b.confirm !== true) return fail("Confirm that you completed the lesson.");
    u.learningComplete = learningKey;
    save(u);
    return state();
  }
  if (path === "/start") {
    // Resuming a test that has ended shows its result. It must not start a new one.
    if (b.attempt && b.attempt !== (u.active?.attempt || String(u.active?.started))) {
      lease(id, key, tabId, "release");
      return state();
    }
    if (!u.active && u.learningComplete !== learningKey)
      return fail("Complete the lesson and confirm it before starting the assessment.", 409);
    if (!u.active) u.active = newAttempt(u);
    // Tests opened before the time limit existed get the full time from here.
    if (u.active) u.active.ends ??= Date.now() + TEST_MS;
    if (!u.active && !u.shortage)
      tools.broadcast(
        u.id +
          " needs more eligible questions in " +
          modules[u.module].lessons[u.segment].name +
          ".",
        u,
      );
    u.shortage = !u.active;
    if (!u.active) lease(id, key, tabId, "release");
    else {
      const segment = modules[u.module].lessons[u.segment];
      const prior = u.history
        .filter((a) => a.module === u.module && a.segment === u.segment)
        .flatMap((a) => a.tiles);
      const left = segment.bank
        ? availableBank(u, segment, registry.profile(u), [
            ...prior,
            ...u.active.tiles,
          ]).length
        : Math.max(0, 64 - prior.length - 16);
      const warning = segment.id + ":" + left;
      if (left < 16 && u.bankWarning !== warning) {
        tools.broadcast(
          u.id +
            " · " +
            segment.name +
            " has " +
            left +
            " unused standalone questions. Add more before the next retake or the portal will combine existing questions.",
          u,
        );
        u.bankWarning = warning;
      }
    }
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
    if (b.request && a.lastExit === b.request) {
      lease(id, key, tabId, "release");
      return state();
    }
    a.lastExit = b.request;
    a.exits.push(Date.now());
    if (u.warningAt) {
      u.blockedAt = Date.now();
      tools.broadcast(u.id + " was blocked after a second full-screen exit.", u);
      finish(u, "interrupted");
      save(u);
      for (const [k, v] of sessions) if (v === id) sessions.delete(k);
      return logout();
    }
    lease(id, key, tabId, "release");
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
      return fail("Select an unanswered question and one option.");
    if (b.request) u.lastRequest = { id: b.request, result };
    if (result) {
      finish(u, result);
      lease(id, key, tabId, "release");
    }
    save(u);
    return res.json({
      user: view(u),
      result,
      review: result ? view(u).lastAttempt : undefined,
    });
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
app.get("/html-escaper.js", (req, res) => res.sendFile("node_modules/html-escaper/min.js", { root: process.cwd() }));
app.use("/pdfjs", express.static("frontend/vendor/pdfjs/build"));
app.use("/pdf-fonts", express.static("frontend/vendor/pdfjs/standard_fonts"));
app.use("/icons", express.static("node_modules/lucide/dist/umd"));
app.use(
  "/fonts",
  express.static("node_modules/@fontsource-variable/manrope/files"),
);
app.use("/passwords", express.static("frontend/vendor/passwords"));
app.use(express.static("frontend/public"));
// Report malformed requests without exposing file paths or stack traces.
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error.status >= 400 && error.status < 500 ? error.status : 500;
  if (status === 500) console.error(error);
  res.status(status).json({
    error:
      status === 413
        ? "File is too large."
        : status === 500
          ? "Something went wrong. Please try again."
          : "Invalid request.",
  });
});
import { scheduleBackups } from "./snapshots.js";
scheduleBackups(db);
const listener = app.listen(Number(process.env.PORT || 3180), "127.0.0.1");
listener.on("error", (error) => {
  console.error(
    "Training portal could not start on port " +
      (process.env.PORT || 3180) +
      ": " +
      error.message,
  );
  process.exit(1);
});
listener.on("listening", () =>
  console.log("Training portal ready " + listener.address().port),
);
