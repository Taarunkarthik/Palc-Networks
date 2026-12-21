import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";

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
    const rounds =
      retries + Number(items.length > 0 && items.at(-1).result !== "retry");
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
                : retries
                  ? "Retry required"
                  : last
                    ? "Interrupted"
                    : "Not started";
      return { name: l.name, entries, last, label };
    });
    return { title: m.title, passed, state, rounds, lessons, items };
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
export async function workbook(users) {
  const book = new ExcelJS.Workbook();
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
  function sheet(title, cols) {
    const ws = book.addWorksheet(title, {
      views: [{ state: "frozen", xSplit: 2, ySplit: 1, showGridLines: false }],
    });
    ws.columns = [...start, ...cols].map(([header, width, numFmt]) => ({
      header,
      width,
      style: { numFmt: numFmt || "General" },
    }));
    ws.autoFilter = { from: "A1", to: { row: 1, column: ws.columnCount } };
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
    return (u, values) => {
      const r = ws.addRow([u.id, u.name, ...values]);
      r.height = title === "Answers" ? 65 : 32;
      r.eachCell({ includeEmpty: true }, (c) => {
        c.alignment = { vertical: "middle", wrapText: true, indent: 1 };
        c.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: r.number % 2 ? "FFFFFFFF" : "FFEEF4FF" },
        };
        if (
          [
            "Passed",
            "Complete",
            "Submitted",
            "Blocked",
            "Interrupted",
            "Retry required",
          ].includes(c.value)
        )
          c.font = {
            bold: true,
            color: {
              argb: ["Passed", "Complete", "Submitted"].includes(c.value)
                ? "FF007056"
                : "FFAD354B",
            },
          };
      });
    };
  }
  const roster = sheet("Trainees", [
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
  ]);
  const mod = sheet("Modules", [
    moduleCol,
    ["Status", 20],
    ["Segments passed", 20],
    pct("Progress"),
    ["Module attempts", 21],
    ["Assignments tried", 22],
    exitCol,
  ]);
  const seg = sheet("Segments", [
    moduleCol,
    lessonCol,
    ["Status", 20],
    ["Latest outcome", 20],
    ["Correct", 14],
    ["Answered", 15],
    pct("Latest marks"),
    ["Attempts", 15],
    exitCol,
  ]);
  const attemptCols = [moduleCol, lessonCol, ["Attempt", 14]];
  const attempt = sheet("Attempts", [
    ...attemptCols,
    ["Outcome", 20],
    ["Correct", 14],
    ["Answered", 15],
    pct("Marks"),
    ["Best streak", 17],
    exitCol,
    date("Started"),
    date("Ended"),
  ]);
  const events = sheet("Access events", [
    date("Event time"),
    ["Event", 24],
    moduleCol,
    lessonCol,
    ["Restored by", 19],
  ]);
  const answer = sheet("Answers", [
    ...attemptCols,
    ["Order", 12],
    ["Question", 76],
    ["Selected answer", 45],
    ["Correct answer", 45],
    ["Result", 16],
  ]);
  const feedback = sheet("Feedback", [
    ["Rating / 5", 14],
    ["Feedback", 65],
    date("Submitted"),
  ]);
  for (const u of users) {
    if (u.feedback)
      feedback(u, [
        u.feedback.rating,
        u.feedback.comment,
        local(u.feedback.at),
      ]);
    const { logs, modules, passed } = report(u);
    const total = modules.reduce((n, m) => n + m.lessons.length, 0);
    roster(u, [
      u.role,
      u.years,
      status(u),
      u.module,
      passed,
      passed / total,
      logs.length,
      exits(logs),
      u.deadline
        ? local((u.extensions?.[0]?.from || u.deadline) - 604800000)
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
    for (const [i, a] of logs.filter((a) => a.archive).entries()) {
      const key = ["Archived v" + a.version, a.archive];
      attempt(u, [
        ...key,
        i + 1,
        outcome(a),
        a.correct,
        a.count,
        score(a),
        a.best,
        a.exits.length,
        local(a.started),
        local(a.ended),
      ]);
      for (const t of a.exits)
        events(u, [local(t), "Full-screen exit", ...key]);
      for (const t of answers(a))
        answer(u, [
          ...key,
          i + 1,
          t.order,
          t.question,
          t.options[t.answer],
          t.options[t.correct],
          t.answer === t.correct ? "Correct" : "Incorrect",
        ]);
    }
    for (const m of modules) {
      mod(u, [
        m.title,
        m.state,
        m.passed,
        m.passed / m.lessons.length,
        m.rounds,
        m.items.length,
        exits(m.items),
      ]);
      for (const l of m.lessons) {
        const key = [m.title, l.name];
        seg(u, [
          ...key,
          l.label,
          l.last ? outcome(l.last) : null,
          l.last?.correct,
          l.last?.count,
          score(l.last),
          l.entries.length,
          exits(l.entries),
        ]);
        l.entries.forEach((a, i) => {
          attempt(u, [
            ...key,
            i + 1,
            outcome(a),
            a.correct,
            a.count,
            score(a),
            a.best,
            a.exits.length,
            local(a.started),
            local(a.ended),
          ]);
          for (const t of a.exits)
            events(u, [local(t), "Full-screen exit", ...key]);
          for (const t of answers(a))
            answer(u, [
              ...key,
              i + 1,
              t.order,
              t.question,
              t.options[t.answer],
              t.options[t.correct],
              t.answer === t.correct ? "Correct" : "Incorrect",
            ]);
        });
      }
    }
    for (const r of u.restorations || []) {
      events(u, [local(r.blocked), "Blocked"]);
      events(u, [local(r.restored), "Restored", null, null, r.admin]);
    }
    if (u.blockedAt) events(u, [local(u.blockedAt), "Blocked"]);
  }
  return book.xlsx.writeBuffer();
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
    u.role +
      "   /   " +
      u.years +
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
      "Module attempts  " +
        m.rounds +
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
