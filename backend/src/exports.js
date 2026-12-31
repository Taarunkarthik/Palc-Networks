import { enrolledAt } from "./training-days.js";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const outcome = (a) =>
  ({ passed: "Passed", retry: "Retry required", interrupted: "Interrupted" })[
    a.result
  ] || "In progress";
const exits = (logs) => logs.reduce((n, a) => n + a.exits.length, 0);
const answers = (a) =>
  a.tiles.filter((t) => t.order).sort((x, y) => x.order - y.order);
const score = (a) => (a?.count ? a.correct / a.count : null);
const marks = (a) =>
  a?.count ? `${a.correct}/${a.count}  (${Math.round(score(a) * 100)}%)` : "—";
const status = (u) =>
  u.blockedAt
    ? "Blocked"
    : u.completed
      ? "Submitted"
      : !u.deadline
        ? "Not started"
        : u.deadline < Date.now()
          ? "Overdue"
          : u.warningAt
            ? "Warned"
            : u.active
              ? "In assignment"
              : "In progress";
function report(u) {
  const logs = u.active ? [...u.history, u.active] : u.history;
  const modules = u.structure.map((m, i) => {
    const items = logs.filter((a) => a.module === i);
    const prefix =
      i < u.module ? m.lessons.length : i === u.module ? u.segment : 0;
    const passed =
      prefix + m.lessons.filter((l) => u.credits?.includes(l.id)).length;
    const retries = items.filter((a) => a.result === "retry").length;
    const state =
      passed === m.lessons.length
        ? "Complete"
        : i > u.module
          ? "Locked"
          : u.blockedAt
            ? "Blocked"
            : items.at(-1)?.result === "retry"
              ? "Retry required"
              : items.length
                ? "In progress"
                : "Not started";
    const lessons = m.lessons.map((l, j) => {
      const entries = items.filter((a) => a.segment === j);
      const last = entries.at(-1);
      const label =
        j < prefix || u.credits?.includes(l.id)
          ? "Passed"
          : i > u.module || j > prefix
            ? "Locked"
            : u.blockedAt
              ? "Blocked"
              : last && !last.result
                ? "In progress"
                : last?.result === "retry"
                  ? "Retry required"
                  : last
                    ? "Interrupted"
                    : "Not started";
      return { name: l.name, entries, last, label };
    });
    return { title: m.title, passed, state, retries, lessons, items };
  });
  const archived = (u.archived || []).map((r) => ({
    ...r.attempt,
    archive: r.title + " / " + r.name,
    version: r.version,
  }));
  return {
    logs: [...logs, ...archived],
    modules,
    passed: modules.reduce((n, m) => n + m.passed, 0),
  };
}

// Excel stores wall-clock dates without offsets. Both exports use Indian Standard Time.
const local = (t) => (t ? new Date(t + 330 * 60000) : null);
const stamp = (t) =>
  t ? local(t).toISOString().slice(0, 19).replace("T", " ") : "—";
// Excel allows 1,048,576 rows on a sheet, so a long sheet continues on another one.
const sheetRows = 1000000;
const goodResults = ["Passed", "Complete", "Submitted"];
const badResults = ["Blocked", "Interrupted", "Retry required"];
const bandStyles = ["FFFFFFFF", "FFEEF4FF"].map((argb) => {
  const base = {
    alignment: { vertical: "middle", wrapText: true, indent: 1 },
    fill: { type: "pattern", pattern: "solid", fgColor: { argb } },
  };
  const colored = (color) => ({
    ...base,
    font: { bold: true, color: { argb: color } },
  });
  return { base, good: colored("FF007056"), bad: colored("FFAD354B") };
});
// Rows go to a temporary file one trainee at a time. Holding every answer in memory
// could stop the server when hundreds of people have finished.
export async function exportWorkbook(ids, load, send) {
  const folder = mkdtempSync(join(tmpdir(), "palc-export-"));
  try {
    const file = join(folder, "trainees.xlsx");
    await writeWorkbook(ids, load, file);
    await send(file);
  } finally {
    try {
      rmSync(folder, { recursive: true, force: true, maxRetries: 4 });
    } catch (e) {
      // Windows can hold the file briefly after a cancelled download.
      console.error("Temporary export not removed:", e.message);
    }
  }
}
async function writeWorkbook(ids, load, filename) {
  const book = new ExcelJS.stream.xlsx.WorkbookWriter({
    filename,
    useStyles: true,
  });
  book.creator = "PalC Networks";
  const start = [
    ["Employee ID", 18],
    ["Name", 26],
  ];
  const moduleCol = ["Module", 34],
    lessonCol = ["Segment", 36],
    exitCol = ["Full-screen exits", 20];
  const date = (label) => [label + " (IST)", 24, "dd mmm yyyy hh:mm:ss"];
  const pct = (label) => [label, 16, "0%"];
  async function sheet(title, cols, fill) {
    const columns = [...start, ...cols];
    let ws,
      part = 0;
    function open() {
      ws?.commit();
      part++;
      ws = book.addWorksheet(part > 1 ? title + " " + part : title, {
        views: [
          { state: "frozen", xSplit: 2, ySplit: 1, showGridLines: false },
        ],
      });
      ws.columns = columns.map(([header, width]) => ({ header, width }));
      ws.autoFilter = { from: "A1", to: { row: 1, column: columns.length } };
      const head = ws.getRow(1);
      head.height = 30;
      head.eachCell((c) => {
        c.font = { bold: true, color: { argb: "FFFFFFFF" } };
        c.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FF173260" },
        };
        c.alignment = { vertical: "middle", indent: 1 };
      });
      head.commit();
    }
    // Sharing style objects keeps large exports fast.
    const styles = columns.map(([, , numFmt = "General"]) =>
      bandStyles.map(({ base, good, bad }) => ({
        base: { ...base, numFmt },
        good: { ...good, numFmt },
        bad: { ...bad, numFmt },
      })),
    );
    open();
    let line = 1;
    const add = (u, values) => {
      if (line === sheetRows) {
        open();
        line = 1;
      }
      line++;
      const r = ws.getRow(line);
      r.height = title === "Answers" ? 65 : 32;
      [u.id, u.name, ...values].forEach((value, i) => {
        const cell = r.getCell(i + 1);
        cell.value = value ?? null;
        const style = styles[i][1 - (line % 2)];
        cell.style = goodResults.includes(value)
          ? style.good
          : badResults.includes(value)
            ? style.bad
            : style.base;
      });
      r.commit();
    };
    for (const id of ids) {
      const u = load(id);
      if (u) fill(u, add);
      // Give other requests a turn.
      await new Promise((resolve) => setImmediate(resolve));
    }
    ws.commit();
  }
  // One pass over a trainee's attempts, shared by the attempt, event and answer sheets.
  function eachAttempt({ logs, modules }, visit) {
    for (const [i, a] of logs.filter((a) => a.archive).entries())
      visit(a, ["Archived v" + a.version, a.archive], i + 1);
    for (const m of modules)
      for (const l of m.lessons)
        l.entries.forEach((a, i) => visit(a, [m.title, l.name], i + 1));
  }
  const attemptCols = [moduleCol, lessonCol, ["Attempt", 14]];
  await sheet("Trainees", [
    ["Role", 27],
    ["Years", 12],
    ["Status", 20],
    ["Modules passed", 20],
    ["Segments passed", 20],
    pct("Progress"),
    ["Attempts", 16],
    exitCol,
    date("Enrolled"),
    date("Deadline"),
    date("Submitted"),
    ["Certificate ID", 45],
    date("Warning"),
    date("Blocked"),
    ["Sample record", 19],
    ["Needs questions", 20],
    date("Latest trainee download"),
    ["Feedback status", 24],
  ], (u, add) => {
    const { logs, modules, passed } = report(u);
    const total = modules.reduce((n, m) => n + m.lessons.length, 0);
    add(u, [
      u.role || "Not set",
      u.years ?? "",
      status(u),
      u.module,
      passed,
      passed / total,
      logs.length,
      exits(logs),
      u.deadline
        ? local(enrolledAt(u))
        : null,
      local(u.deadline),
      local(u.completed),
      u.revoked ? "Revoked · " + u.revoked.cert : u.cert,
      local(u.warningAt),
      local(u.blockedAt),
      u.sample ? "Yes" : "No",
      u.shortage ? "Yes" : "No",
      local(u.downloadedAt),
      u.feedback ? "Received" : u.completed ? "Pending" : "Not yet eligible",
    ]);
  });
  await sheet("Modules", [
    moduleCol,
    ["Status", 20],
    ["Segments passed", 20],
    pct("Progress"),
    ["Failed tests", 21],
    ["Assignments tried", 22],
    exitCol,
  ], (u, add) => {
    for (const m of report(u).modules)
      add(u, [
        m.title,
        m.state,
        m.passed,
        m.passed / m.lessons.length,
        m.retries,
        m.items.length,
        exits(m.items),
      ]);
  });
  await sheet("Segments", [
    moduleCol,
    lessonCol,
    ["Status", 20],
    ["Latest outcome", 20],
    ["Correct", 14],
    ["Answered", 15],
    pct("Latest marks"),
    ["Attempts", 15],
    exitCol,
  ], (u, add) => {
    for (const m of report(u).modules)
      for (const l of m.lessons)
        add(u, [
          m.title,
          l.name,
          l.label,
          l.last ? outcome(l.last) : null,
          l.last?.correct,
          l.last?.count,
          score(l.last),
          l.entries.length,
          exits(l.entries),
        ]);
  });
  await sheet("Attempts", [
    ...attemptCols,
    ["Outcome", 20],
    ["Correct", 14],
    ["Answered", 15],
    pct("Marks"),
    ["Best streak", 17],
    exitCol,
    date("Started"),
    date("Ended"),
  ], (u, add) => {
    eachAttempt(report(u), (a, key, n) =>
      add(u, [
        ...key,
        n,
        outcome(a),
        a.correct,
        a.count - (a.unanswered || 0),
        score(a),
        a.best,
        a.exits.length,
        local(a.started),
        local(a.ended),
      ]),
    );
  });
  await sheet("Access events", [
    date("Event time"),
    ["Event", 24],
    moduleCol,
    lessonCol,
    ["Restored by", 19],
  ], (u, add) => {
    eachAttempt(report(u), (a, key) => {
      for (const t of a.exits) add(u, [local(t), "Full-screen exit", ...key]);
    });
    for (const r of u.restorations || []) {
      add(u, [local(r.blocked), "Blocked"]);
      add(u, [local(r.restored), "Restored", null, null, r.admin]);
    }
    if (u.blockedAt) add(u, [local(u.blockedAt), "Blocked"]);
  });
  await sheet("Answers", [
    ...attemptCols,
    ["Order", 12],
    ["Question", 76],
    ["Selected answer", 45],
    ["Correct answer", 45],
    ["Result", 16],
  ], (u, add) => {
    eachAttempt(report(u), (a, key, n) => {
      for (const t of answers(a))
        add(u, [
          ...key,
          n,
          t.order,
          t.question,
          t.options[t.answer],
          t.options[t.correct],
          t.answer === t.correct ? "Correct" : "Incorrect",
        ]);
    });
  });
  await sheet("Feedback", [
    ["Rating / 5", 14],
    ["Feedback", 65],
    date("Submitted"),
  ], (u, add) => {
    if (u.feedback)
      add(u, [u.feedback.rating, u.feedback.comment, local(u.feedback.at)]);
  });
  await book.commit();
}
export function performancePDF(u, res) {
  const { logs, modules, passed } = report(u);
  const total = modules.reduce((n, m) => n + m.lessons.length, 0);
  const doc = new PDFDocument({
    size: "A4",
    margin: 0,
    autoFirstPage: false,
    info: { Title: "Training performance — " + u.id },
  });
  res.attachment("PalC-" + u.id + "-performance.pdf");
  doc.pipe(res);
  const navy = "#14294B",
    blue = "#315BD0",
    muted = "#455876",
    green = "#00745D",
    red = "#AD354B";
  let page = 0,
    y = 0;
  function text(value, x, top, width, size = 10, bold = false, color = navy) {
    doc
      .font(bold ? "Helvetica-Bold" : "Helvetica")
      .fontSize(size)
      .fillColor(color)
      .text(String(value), x, top, { width, lineGap: 1 });
  }
  function band(top, h, color) {
    doc.rect(36, top, 523, h).fill(color);
  }
  function start(title) {
    doc.addPage();
    doc.rect(0, 0, 596, 60).fill(navy);
    text("PalC Networks", 36, 20, 210, 16, true, "#FFFFFF");
    text("EMPLOYEE ONBOARDING    /    ADMIN", 355, 25, 210, 9, true, "#C1D8FE");
    text(title, 36, 80, 520, 21, true);
    text(u.name + "   /   " + u.id, 36, 109, 522, 11, true, blue);
    text(
      "Generated " + stamp(Date.now()) + " IST     /     All times in IST",
      36,
      810,
      435,
      9,
      false,
      muted,
    );
    text("Page " + ++page, 507, 810, 60, 9, true);
    y = 137;
  }
  function line(values, header = false) {
    if (header) band(y, 19, "#E2ECFF");
    const xs = [43, 257, 376, 467, 530],
      widths = [210, 115, 89, 58, 28];
    values.forEach((v, i) =>
      text(
        v,
        xs[i],
        y + 5,
        widths[i],
        9,
        header,
        header ? blue : v === "Passed" ? green : v === "Blocked" ? red : navy,
      ),
    );
    y += 20;
  }
  start("Training performance");
  text(
    (u.role || "Role not set") +
      "   /   " +
      (u.years ?? "—") +
      " years of experience   /   " +
      status(u) +
      (u.sample ? "   /   Sample record" : ""),
    36,
    y,
    522,
    11,
    true,
  );
  y += 21;
  text(
    "Due " +
      stamp(u.deadline) +
      (u.completed ? "     Submitted " + stamp(u.completed) : ""),
    36,
    y,
    522,
    10,
    false,
    muted,
  );
  y += 19;
  if (u.revoked) {
    text(
      "Certificate revoked · " + u.revoked.cert,
      36,
      y,
      520,
      9,
      false,
      muted,
    );
    y += 16;
  }
  if (u.cert) {
    text("Certificate ID   " + u.cert, 36, y, 520, 9, false, muted);
    y += 19;
  }
  band(y, 52, "#EFF4FC");
  [
    ["Modules passed", u.module + "/" + modules.length],
    ["Segments passed", passed + "/" + total],
    ["Attempts", logs.length],
    ["Full-screen exits", exits(logs)],
  ].forEach(([key, value], i) => {
    text(key, 46 + i * 130, y + 8, 125, 9, false, muted);
    text(value, 46 + i * 130, y + 23, 125, 16, true);
  });
  y += 65;
  text(
    "Marks show correct answers out of questions answered. Active and interrupted marks are partial.",
    36,
    y,
    525,
    10,
    false,
    muted,
  );
  y += 26;
  modules.forEach((m, i) => {
    if (y + Math.min(650, 70 + m.lessons.length * 20) > 791)
      start("Module progress");
    text(i + 1 + ". " + m.title, 36, y, 310, 13, true);
    text(
      m.state + "   /   " + m.passed + " of " + m.lessons.length + " passed",
      346,
      y + 2,
      220,
      10,
      true,
      blue,
    );
    y += 36;
    text(
      "Failed tests  " +
        m.retries +
        "     /     Full-screen exits  " +
        exits(m.items),
      36,
      y,
      520,
      9,
      false,
      muted,
    );
    y += 15;
    line(
      ["Segment", "Current status", "Latest marks", "Attempts", "Exits"],
      true,
    );
    for (const l of m.lessons) {
      if (y > 750) {
        start("Module progress");
        text(m.title, 36, y, 520, 12, true);
        y += 26;
        line(
          ["Segment", "Current status", "Latest marks", "Attempts", "Exits"],
          true,
        );
      }
      line([
        l.name,
        l.label,
        marks(l.last),
        l.entries.length,
        exits(l.entries),
      ]);
      if (l.name.length > 38) y += 16;
    }
    y += 12;
  });
  if (u.blockedAt || u.warningAt || u.restorations?.length) {
    const records = (u.restorations || []).map(
      (r) =>
        "Blocked " +
        stamp(r.blocked) +
        "    /    Restored " +
        stamp(r.restored) +
        " by " +
        r.admin,
    );
    if (u.warningAt) records.push("Warning " + stamp(u.warningAt));
    if (u.blockedAt) records.push("Blocked " + stamp(u.blockedAt));
    for (const msg of records) {
      if (y > 760) start("Account access");
      text(msg, 36, y, 520, 10, true, muted);
      y += 19;
    }
  }
  const counts = new Map();
  for (const a of logs) {
    const key = a.archive || a.module + "." + a.segment;
    counts.set(key, (counts.get(key) || 0) + 1);
    const name = a.archive || modules[a.module].lessons[a.segment].name;
    const title = a.archive
      ? "Archived v" + a.version + " · " + name
      : a.module +
        1 +
        "." +
        (a.segment + 1) +
        "   " +
        name +
        "   /   Attempt " +
        counts.get(key);
    const heading = (continued) => {
      band(y, 24, "#E2ECFF");
      text(
        title + (continued ? " (continued)" : ""),
        44,
        y + 7,
        505,
        11,
        true,
        blue,
      );
      y += 32;
    };
    if ((counts.size === 1 && counts.get(key) === 1) || y > 645)
      start("Assignment history");
    heading(false);
    text(
      outcome(a) +
        (a.timedOut ? " (time ran out)" : "") +
        "    /    " +
        marks(a) +
        "    /    Best streak " +
        a.best +
        "    /    Full-screen exits " +
        a.exits.length,
      36,
      y,
      522,
      10,
      true,
    );
    y += 16;
    text(
      "Started " +
        stamp(a.started) +
        (a.ended ? "     Ended " + stamp(a.ended) : ""),
      36,
      y,
      522,
      9,
      false,
      muted,
    );
    y += 16;
    if (a.exits.length) {
      text(
        "Exited " + a.exits.map(stamp).join("   /   "),
        36,
        y,
        520,
        9,
        false,
        red,
      );
      y += 16;
    }
    for (const t of answers(a)) {
      const right = t.answer === t.correct;
      const q = t.order + ". " + t.question;
      const reply =
        "Selected — " +
        t.options[t.answer] +
        (right
          ? "  (correct)"
          : "     /     Correct — " + t.options[t.correct]);
      const height = (s, size) =>
        doc
          .font("Helvetica")
          .fontSize(size)
          .heightOfString(s, { width: 520, lineGap: 1 });
      const h = height(q, 10),
        d = height(reply, 9);
      if (y + h + d + 13 > 790) {
        start("Assignment history");
        heading(true);
      }
      text(q, 36, y, 520);
      y += h + 3;
      text(reply, 36, y, 520, 9, false, right ? green : red);
      y += d + 10;
    }
    y += 10;
  }
  doc.end();
}
