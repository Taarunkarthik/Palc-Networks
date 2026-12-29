import { draftLessons } from "./draft-lessons.js";
import { documentText } from "./document-text.js";
import { renderPresentation } from "./presentations.js";
import { randomUUID } from "node:crypto";
import ExcelJS from "exceljs";
import { publicMessage } from "./errors.js";
import { modules as initial } from "./course.js";
import { checkWorkbook, matchesType } from "./file-checks.js";
import { shownText } from "./employee-list.js";

const types = {
  pdf: "application/pdf",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  mp4: "video/mp4",
  mp3: "audio/mpeg",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  txt: "text/plain",
};
const labels = [
  "Question",
  "Option A",
  "Option B",
  "Option C",
  "Option D",
  "Correct answer",
  "Role (optional)",
  "Min years (optional)",
  "Max years (optional)",
  "Difficulty (optional)",
  "Topic (optional)",
];
async function template() {
  const book = new ExcelJS.Workbook();
  const ws = book.addWorksheet("Questions", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  ws.columns = labels.map((header, i) => ({
    header,
    width: i === 0 ? 58 : i < 5 ? 32 : 25,
  }));
  ws.getRow(1).height = 29;
  ws.getRow(1).eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF173260" },
    };
    c.alignment = { vertical: "middle", indent: 1 };
  });
  ws.dataValidations.add("J2:J2001", {
    type: "list",
    formulae: ['"Easy,Medium,Hard"'],
    allowBlank: true,
  });
  ws.dataValidations.add("F2:F2001", {
    type: "list",
    formulae: ['"A,B,C,D"'],
    showErrorMessage: true,
    error: "Choose A, B, C or D.",
  });
  const notes = book.addWorksheet("Instructions");
  notes.getColumn(1).width = 110;
  for (const line of [
    "One question per row on the Questions sheet. Use four distinct choices and one correct letter (A–D).",
    "Leave role and years blank for all trainees. Both year limits are inclusive.",
    "Choose Easy, Medium or Hard for a specific difficulty. Blank questions are available at all levels.",
    "Topic names appear in the trainee's results, so they know what to revise. Use the slide titles where possible.",
    "Include at least 16 matching questions per trainee and 32 for a full retake.",
    "Uploading replaces the question bank for the selected segment when you confirm.",
  ])
    notes.addRow([line]);
  return book.xlsx.writeBuffer();
}
function requireValue(value, msg) {
  if (!value) throw Error(msg);
}
function text(value, limit = 120) {
  const s = typeof value === "string" ? value.trim() : "";
  requireValue(
    s && s.length <= limit,
    "Enter text between 1 and " + limit + " characters.",
  );
  return s;
}
const promptKey = (value) =>
  value
    .normalize("NFKC")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[.?!]+$/, "")
    .trim();
function validateQuestion(
  { question, options, correct, role, min, max },
  seen,
  valid = requireValue,
) {
  valid(
    question && question.length <= 600,
    "Enter a question up to 600 characters.",
  );
  const q = promptKey(question);
  valid(!seen.has(q), "Duplicate question.");
  seen.add(q);
  valid(
    options.length === 4 &&
      options.every((v) => v && v.length <= 240) &&
      new Set(options.map((v) => v.toLowerCase())).size === 4,
    "Enter four distinct options up to 240 characters each.",
  );
  valid(
    Number.isInteger(correct) && correct >= 0 && correct < 4,
    "Correct answer must be A, B, C or D.",
  );
  valid(
    role.length <= 60 &&
      [min, max].every((v) => !v || /^\d+(\.\d+)?$/.test(v)) &&
      Number(min) <= Number(max || 80) &&
      Number(max || 80) <= 80,
    "Check the role and experience limits (0–80).",
  );
}
function difficulty(value) {
  const v = String(value ?? "")
    .trim()
    .toLowerCase();
  requireValue(
    ["", "easy", "medium", "hard"].includes(v),
    "Difficulty must be Easy, Medium, Hard or blank.",
  );
  return v ? v[0].toUpperCase() + v.slice(1) : "";
}
function topicName(value) {
  const v = String(value ?? "").trim();
  requireValue(v.length <= 100, "Use up to 100 characters for the topic.");
  return v;
}
// Built-in lessons keep their extended text in lessons.js. A version stored before that
// text existed, or a slide nobody edited, uses it until an editor saves other text.
function builtIn(l) {
  return l.source ? initial[l.source[0]]?.lessons[l.source[1]] : null;
}
function defaultDetail(l, topic) {
  return (
    builtIn(l)?.topics.find(
      (t) => t.label === topic.label && t.body === topic.body,
    )?.detail || ""
  );
}
const lessonTopics = (l) =>
  l.topics.map((t) => ({
    label: t.label,
    body: t.body,
    detail: t.detail ?? defaultDetail(l, t),
  }));
const sameNotes = (a, b = {}) =>
  Object.keys({ ...a, ...b }).every((role) => (a[role] || "") === (b[role] || ""));
const lessonNotes = (l) => l.roleNotes ?? builtIn(l)?.roleNotes ?? {};
function segmentQuestions(l) {
  if (l.bank) return l.bank;
  if (!l.source) return [];
  const [m, s] = l.source;
  const lesson = initial[m].lessons[s];
  return lesson.topics.flatMap((topic, i) =>
    topic.cases.map((v, j) => ({
      id: i + "-" + j,
      question:
        (lesson.direct
          ? v
          : (m === 0 && s === 0 ? "You need help with " : "You encounter ") +
            v +
            ".") +
        " " +
        lesson.prompt,
      options: lesson.topics.map((t) => t.label),
      correct: i,
      topic: topic.label,
      role: "",
      min: 0,
      max: 80,
      sample: true,
    })),
  );
}
function changeQuestion(l, b) {
  const rows = segmentQuestions(l);
  const index = rows.findIndex((q) => q.id === b.id);
  if (b.action === "questions") return rows;
  if (b.action !== "addQuestion")
    requireValue(index >= 0, "Question not found. Refresh the editor.");
  if (b.action === "removeQuestion") rows.splice(index, 1);
  else {
    const data = b.item;
    const item = {
      id: index < 0 ? randomUUID() : rows[index].id,
      question: text(data.question, 600),
      options: data.options.map((o) => text(o, 240)),
      correct: data.correct,
      role: String(data.role ?? "").trim(),
      difficulty: difficulty(data.difficulty),
      topic: topicName(data.topic),
      min: String(data.min ?? "").trim(),
      max: String(data.max ?? "").trim(),
    };
    const seen = new Set(
      rows.filter((_, i) => i !== index).map((q) => promptKey(q.question)),
    );
    validateQuestion(item, seen);
    item.min = Number(item.min);
    item.max = Number(item.max || 80);
    if (b.action === "addQuestion") {
      requireValue(
        index < 0 && rows.length < 2000,
        "A bank supports up to 2,000 questions.",
      );
      rows.push(item);
    } else rows[index] = item;
  }
  l.bank = rows;
  return rows;
}
export async function parseBank(file) {
  const book = new ExcelJS.Workbook();
  try {
    const data = Buffer.from(String(file || ""), "base64");
    await checkWorkbook(data);
    await book.xlsx.load(data);
  } catch (e) {
    if (e.tooLarge) throw e;
    throw Error("Upload an Excel .xlsx workbook.");
  }
  const ws = book.worksheets[0];
  const rows = [],
    seen = new Set();
  const key = (s) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .replace("optional", "");
  const cols = ws.getRow(1).values.map((v) => key(String(v)));
  const indices = labels.map((label) => cols.indexOf(key(label)));
  requireValue(
    indices.slice(0, 6).every((c) => c > 0),
    "Use the column names in the question template.",
  );
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const cells = indices.map((i) => (i > 0 ? row.getCell(i) : null));
    const values = cells.map((c) => c ? shownText(c) : "");
    if (!values.some(Boolean)) return;
    const [question, a, b, c, d, letter, role, min, max] = values;
    const options = [a, b, c, d],
      correct = "ABCD".indexOf(letter.toUpperCase());
    const valid = (ok, msg) => requireValue(ok, "Row " + n + " — " + msg);
    valid(!cells.some((c) => c?.formula), "Use values instead of formulas.");
    validateQuestion(
      {
        question,
        options,
        correct: letter.length === 1 ? correct : -1,
        role,
        min,
        max,
      },
      seen,
      valid,
    );
    rows.push({
      id: randomUUID(),
      question,
      options,
      correct,
      role,
      difficulty: difficulty(values[9]),
      topic: topicName(values[10]),
      min: Number(min),
      max: Number(max || 80),
    });
  });
  requireValue(
    rows.length >= 16 && rows.length <= 2000,
    "Provide 16 to 2,000 unique questions.",
  );
  return rows;
}
function publicOutline(modules) {
  return modules.map(({ id, title, icon, lessons }) => ({
    id,
    title,
    icon,
    lessons: lessons.map((l) => ({
      id: l.id,
      name: l.name,
      topics: lessonTopics(l),
      roleNotes: lessonNotes(l),
      files: l.files,
    })),
  }));
}
// Sweep inclusive question boundaries inside each experience band, including fractional years.
function coverage(modules, registry) {
  const alerts = [];
  const roles = registry.list().filter((r) => !r.removed);
  for (const m of modules)
    for (const l of m.lessons) {
      if (!l.bank && l.source) continue;
      for (const role of roles) {
        const profile = registry.profile({ role: role.name, years: 0 });
        for (const [i, band] of role.bands.entries()) {
          const end = role.bands[i + 1]?.from ?? 81;
          const level = ["Easy", "Medium", "Hard"][band.level];
          const events = new Map([[band.from, [0, 0]]]);
          function point(at) {
            if (!events.has(at)) events.set(at, [0, 0]);
            return events.get(at);
          }
          for (const q of l.bank || []) {
            if (
              (q.role && !profile.matches(q.role)) ||
              (q.difficulty && q.difficulty !== level) ||
              q.max < band.from ||
              q.min >= end
            )
              continue;
            point(Math.max(band.from, q.min))[0]++;
            if (q.max < end && q.max < 80) point(q.max)[1]++;
          }
          let count = 0,
            min = Infinity,
            where = "";
          for (const at of [...events.keys()].sort((a, b) => a - b)) {
            const [start, stop] = events.get(at);
            count += start;
            if (count < min) {
              min = count;
              where = at + " years";
            }
            count -= stop;
            if (count < min) {
              min = count;
              where = "just above " + at + " years";
            }
          }
          if (min < 32)
            alerts.push({
              segment: m.title + " / " + l.name,
              role: role.name,
              level,
              where,
              min,
            });
        }
      }
    }
  return alerts.sort((a, b) => a.min - b.min);
}
import { archive, compareCourse } from "./records.js";
export function curriculum(db, getRegistry) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS course_versions (id INTEGER PRIMARY KEY, data TEXT); CREATE TABLE IF NOT EXISTS course_files (id TEXT PRIMARY KEY, data BLOB)",
  );
  const init = initial.map((m, i) => ({
    ...m,
    id: "module-" + i,
    lessons: m.lessons.map((l, j) => ({
      ...l,
      id: "lesson-" + i + "-" + j,
      files: [],
      source: [i, j],
      roleNotes: undefined,
      topics: l.topics.map(({ label, body }) => ({ label, body })),
    })),
  }));
  db.prepare("INSERT OR IGNORE INTO course_versions VALUES(1,?)").run(
    JSON.stringify(init),
  );
  const latest = () =>
    db.prepare("SELECT MAX(id) id FROM course_versions").get().id;
  const cache = new Map();
  function get(id) {
    if (!cache.has(id)) {
      const modules = JSON.parse(
        db.prepare("SELECT data FROM course_versions WHERE id=?").get(id).data,
      );
      const outline = publicOutline(modules);
      const structure = outline.map(({ id, title, lessons }) => ({
        id,
        title,
        lessons: lessons.map(({ id, name }) => ({ id, name })),
      }));
      cache.set(id, { modules, outline, structure });
    }
    return cache.get(id);
  }
  const forUser = (u, publishedVersion) =>
    get(u.version || (u.deadline ? 1 : (publishedVersion ?? latest())));
  const draft = () =>
    JSON.parse(
      db.prepare("SELECT data FROM course_versions WHERE id=0").get()?.data ||
        "null",
    );
  function state() {
    const pending = draft(),
      version = latest();
    const modules = pending?.modules || get(version).modules;
    const editor = publicOutline(modules);
    editor.forEach((m, i) =>
      m.lessons.forEach((l, j) => {
        const src = modules[i].lessons[j];
        l.count = src.bank?.length ?? (src.source ? 32 : 0);
        l.custom = !!src.bank;
      }),
    );
    return {
      editor,
      version,
      dirty: !!pending,
      revision: pending?.revision || String(version),
    };
  }
  function cleanup() {
    const ids = new Set();
    for (const { data } of db
      .prepare("SELECT data FROM course_versions")
      .all()) {
      const value = JSON.parse(data);
      for (const m of value.modules || value)
        for (const l of m.lessons) for (const file of l.files) { ids.add(file.id); for (const slide of file.slides || []) ids.add(slide.id); }
    }
    for (const row of db
      .prepare(
        "SELECT kind,item FROM recycle WHERE kind IN ('Module','Segment')",
      )
      .all()) {
      const { value } = JSON.parse(row.item);
      for (const l of row.kind === "Module" ? value.lessons : [value])
        for (const f of l.files) { ids.add(f.id); for (const slide of f.slides || []) ids.add(slide.id); }
    }
    for (const { id } of db.prepare("SELECT id FROM course_files").all())
      if (!ids.has(id))
        db.prepare("DELETE FROM course_files WHERE id=?").run(id);
  }
  async function handle(req, res, startPractice) {
    if (req.method === "GET" && req.path === "/course/template")
      return res.attachment("PalC-questions.xlsx").send(await template());
    if (req.method === "GET" && req.path === "/course")
      return res.json(state());
    const b = req.body;
    if (req.method !== "POST" || req.path !== "/course")
      return res.sendStatus(404);
    try {
      const bank = ["preview", "bank"].includes(b.action)
        ? await parseBank(b.file)
        : null;
      const version = latest(),
        pending = draft();
      requireValue(
        b.revision === (pending?.revision || String(version)),
        "Course changed. Refresh the editor before saving.",
      );
      const modules = pending?.modules || structuredClone(get(version).modules);
      if (b.action === "coverage")
        return res.json({ alerts: coverage(modules, getRegistry()) });
      const m = modules.find((x) => x.id === b.module),
        l = m?.lessons.find((x) => x.id === b.lesson);
      let upload, removed, renderedFiles = [];
      if (b.action === "compare") {
        const versionData = (v) => {
          if (v === "draft") return modules;
          requireValue(
            Number.isInteger(v) && v >= 1 && v <= version,
            "Unknown version",
          );
          return get(v).modules;
        };
        const expanded = (v) =>
          versionData(v).map((x) => ({
            ...x,
            lessons: x.lessons.map((s) => ({
              ...s,
              topics: lessonTopics(s),
              roleNotes: lessonNotes(s),
            })),
          }));
        return res.json({
          changes: compareCourse(expanded(b.from), expanded(b.to)),
        });
      }
      if (b.action === "trash")
        return res.json({
          items: db
            .prepare(
              "SELECT token,kind,label,at FROM recycle WHERE kind!='Trainee' ORDER BY at DESC",
            )
            .all(),
        });
      if (b.action === "removeModule" && m)
        removed = ["Module", m.title, { value: m, index: modules.indexOf(m) }];
      if (b.action === "removeLesson" && l)
        removed = [
          "Segment",
          l.name,
          { value: l, module: m.id, index: m.lessons.indexOf(l) },
        ];
      if (b.action === "removeQuestion" && l) {
        const rows = segmentQuestions(l),
          q = rows.find((x) => x.id === b.id);
        if (q)
          removed = [
            "Question",
            q.question,
            { value: q, module: m.id, lesson: l.id, index: rows.indexOf(q) },
          ];
      }
      switch (b.action) {
        case "restore": {
          const row = db
            .prepare("SELECT * FROM recycle WHERE token=? AND kind!='Trainee'")
            .get(b.token);
          requireValue(row, "Item already restored.");
          const { value, module, lesson, index } = JSON.parse(row.item);
          const parent = modules.find((x) => x.id === module);
          const target = parent?.lessons.find((x) => x.id === lesson);
          const list =
            row.kind === "Module"
              ? modules
              : row.kind === "Segment"
                ? parent?.lessons
                : target && segmentQuestions(target);
          requireValue(list, "Restore the parent module or segment first.");
          requireValue(
            !list.some(
              (x) =>
                x.id === value.id ||
                (value.question &&
                  promptKey(x.question) === promptKey(value.question)),
            ),
            "Item already present in draft.",
          );
          list.splice(index, 0, value);
          if (target) target.bank = list;
          break;
        }
        case "practice":
          requireValue(l, "Select a segment to preview.");
          return startPractice(l, modules.indexOf(m), m.lessons.indexOf(l));
        case "questions":
        case "addQuestion":
        case "editQuestion":
        case "removeQuestion": {
          requireValue(l, "Segment not found.");
          const questions = changeQuestion(l, b);
          if (b.action === "questions") return res.json({ questions });
          break;
        }
        case "module":
          if (b.module) m.title = text(b.title, 65);
          else
            modules.push({
              id: randomUUID(),
              title: text(b.title, 65),
              icon: "book-open",
              lessons: [],
            });
          break;
        case "removeModule":
          requireValue(m, "Module not found.");
          modules.splice(modules.indexOf(m), 1);
          break;
        case "lesson": {
          const name = text(b.name, 65);
          requireValue(Array.isArray(b.topics) && b.topics.length <= 40, "Supply up to 40 slides.");
          const topics = b.topics.map((t) => {
            requireValue(t && typeof t === "object" && !Array.isArray(t) &&
              (t.detail === undefined || typeof t.detail === "string"), "Invalid slide.");
            const topic = {
              label: text(t.label, 100),
              body: text(t.body, 4000),
            };
            const detail = String(t.detail ?? "").trim();
            requireValue(
              detail.length <= 8000,
              "Use up to 8,000 characters for the detailed reading.",
            );
            // Unchanged built-in text stays in lessons.js.
            if (!l || detail !== defaultDetail(l, topic)) topic.detail = detail;
            return topic;
          });
          requireValue(b.roleNotes === undefined || (b.roleNotes &&
            typeof b.roleNotes === "object" && !Array.isArray(b.roleNotes)), "Invalid role notes.");
          const roleNotes = Object.create(null);
          for (const [role, value] of Object.entries(b.roleNotes || {})) {
            requireValue(typeof value === "string" && role.trim() &&
              !["__proto__", "prototype", "constructor"].includes(role), "Invalid role note.");
            const note = value.trim();
            requireValue(
              role.length <= 60 && note.length <= 2000,
              "Use up to 2,000 characters for each role note.",
            );
            if (note) roleNotes[role] = note;
          }
          const notes = sameNotes(roleNotes, builtIn(l || {})?.roleNotes)
            ? undefined
            : roleNotes;
          if (b.lesson) {
            requireValue(l, "Segment not found.");
            l.name = name;
            l.topics = topics;
            if (b.roleNotes !== undefined) l.roleNotes = notes;
          } else
            m.lessons.push({
              id: randomUUID(),
              name,
              topics,
              roleNotes,
              files: [],
            });
          break;
        }
        case "removeLesson":
          requireValue(l, "Segment not found.");
          m.lessons.splice(m.lessons.indexOf(l), 1);
          break;
        case "importMaterial": {
          const name = text(b.name, 180).replace(/[\\/\r\n]/g, "_");
          const ext = name.split(".").pop().toLowerCase();
          const bytes = Buffer.from(String(b.file || ""), "base64");
          requireValue(Object.hasOwn(types, ext) && bytes.length && bytes.length <= 25 * 1024 * 1024 && matchesType(bytes, ext),
            "Choose a supported, valid training file up to 25 MB.");
          const file = { id: randomUUID(), name, ext, size: bytes.length };
          let slides;
          if (ext === "pptx") {
            const rendered = await renderPresentation(bytes);
            slides = rendered.slides;
            renderedFiles = rendered.files;
            file.slides = slides;
          } else {
            const pages = await documentText(
              ["mp4", "mp3"].includes(ext) ? Buffer.from(String(b.transcript || ""), "utf8") : bytes,
              ["mp4", "mp3"].includes(ext) ? "txt" : ext,
            );
            slides = pages.filter((page) => page.trim()).map((page, index) => ({
              number: index + 1, text: page,
            }));
          }
          const lessons = draftLessons(slides);
          requireValue(lessons.every((lesson) => lesson.bank.length >= 16),
            "The material needs more distinct readable facts to create 16 questions per segment.");
          for (const lesson of lessons) {
            if (file.slides) {
              const start = lessons.indexOf(lesson) * slides.length / 5;
              const end = (lessons.indexOf(lesson) + 1) * slides.length / 5;
              lesson.files = [{ ...file, slides: slides.filter((_, i) => Math.floor(i * 5 / slides.length) === lessons.indexOf(lesson)) }];
            } else lesson.files = [file];
          }
          modules.push({ id: randomUUID(), title: text(b.title || name.replace(/\.[^.]+$/, ""), 65), icon: "book-open", lessons });
          upload = { id: file.id, bytes };
          break;
        }
        case "file": {
          const name = text(b.name, 180).replace(/[\\/\r\n]/g, "_"),
            ext = name.split(".").pop().toLowerCase();
          requireValue(Object.hasOwn(types, ext), "Unsupported file type.");
          const bytes = Buffer.from(String(b.file || ""), "base64");
          requireValue(
            bytes.length && bytes.length <= 25 * 1024 * 1024,
            "Choose a nonempty file up to 25 MB.",
          );
          requireValue(
            matchesType(bytes, ext),
            "The contents of this file do not match its ." + ext + " name. Export it again and retry.",
          );
          const id = randomUUID();
          const file = { name, id, ext, size: bytes.length };
          if (ext === "pptx") {
            const rendered = await renderPresentation(bytes);
            file.slides = rendered.slides;
            renderedFiles = rendered.files;
            l.topics = rendered.slides.map((slide) => ({
              label: "Slide " + slide.number,
              body: slide.text.slice(0, 4000) || "Review the presentation slide.",
              detail: slide.text.slice(4000, 8000),
            }));
            l.roleNotes = {};
            l.bank = [];
            delete l.source;
          }
          l.files.push(file);
          upload = { id, bytes };
          break;
        }
        case "removeFile":
          l.files = l.files.filter((f) => f.id !== b.id);
          break;
        case "preview":
          return res.json({
            count: bank.length,
            preview: bank.slice(0, 4),
            general: bank.filter(
              (q) => !q.difficulty && !q.role && !q.min && q.max === 80,
            ).length,
          });
        case "bank":
          l.bank = bank;
          break;
        case "publish":
          requireValue(
            b.acceptShortage === true ||
              !coverage(modules, getRegistry()).length,
            "Question shortages detected. Check coverage and confirm to publish.",
          );
          requireValue(modules.length, "Add at least one module.");
          for (const mod of modules) {
            requireValue(
              mod.lessons.length,
              mod.title + " needs at least one segment.",
            );
            for (const seg of mod.lessons) {
              requireValue(
                seg.topics.length || seg.files.length,
                seg.name + " needs training material.",
              );
              requireValue(
                seg.bank ? seg.bank.length >= 16 : !!seg.source,
                seg.name + " needs questions.",
              );
            }
          }
          break;
        case "discard":
          break;
        default:
          throw Error("Unknown editor action.");
      }
      requireValue(
        b.revision === (draft()?.revision || String(latest())),
        "Course changed during conversion. Refresh the editor and upload again.",
      );
      db.exec("BEGIN IMMEDIATE");
      try {
        if (removed) archive(db, ...removed);
        for (const image of renderedFiles)
          db.prepare("INSERT INTO course_files VALUES (?,?)").run(image.id, image.bytes);
        if (b.action === "restore")
          db.prepare("DELETE FROM recycle WHERE token=?").run(b.token);
        if (upload)
          db.prepare("INSERT INTO course_files VALUES (?,?)").run(
            upload.id,
            upload.bytes,
          );
        if (b.action === "publish" || b.action === "discard") {
          if (b.action === "publish")
            db.prepare("INSERT INTO course_versions VALUES (?,?)").run(
              version + 1,
              JSON.stringify(modules),
            );
          db.exec("DELETE FROM course_versions WHERE id=0");
        } else
          db.prepare("INSERT OR REPLACE INTO course_versions VALUES (0,?)").run(
            JSON.stringify({ modules, revision: randomUUID() }),
          );
        if (
          ["removeFile", "removeLesson", "removeModule", "discard"].includes(
            b.action,
          )
        )
          cleanup();
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
      return res.json({ ...state(), outline: get(latest()).outline });
    } catch (e) {
      return res.status(400).json({ error: publicMessage(e) });
    }
  }
  function file(req, res, u) {
    const mods = u
      ? forUser(u).modules
      : [...(draft()?.modules || []), ...get(latest()).modules];
    for (const [i, m] of mods.entries())
      for (const [j, l] of m.lessons.entries()) {
        if (u && (i > u.module || (i === u.module && j > u.segment))) continue;
        const assets = l.files.flatMap((file) => [
          file, ...(file.slides || []).map((slide) => ({ id: slide.id, ext: "png", name: "Slide " + slide.number })),
        ]);
        const f = assets.find((f) => f.id === req.query.id);
        if (f) {
          if (u && (req.query.download || ["pptx", "docx", "txt"].includes(f.ext)))
            return res.status(403).json({ error: "Read this material inside the lesson." });
          const size = db
            .prepare("SELECT length(data) size FROM course_files WHERE id=?")
            .get(f.id)?.size;
          if (!size) break;
          // The browser's PDF viewer needs a lighter policy than the portal pages.
          res.set("Content-Security-Policy", "frame-ancestors 'self'");
          if (req.query.download || ["docx", "pptx"].includes(f.ext))
            res.attachment(f.name);
          res.type(types[f.ext]).set("Accept-Ranges", "bytes");
          // Browsers ask for part of a video to seek in it. Safari needs this to play one.
          const parts = req.range(size);
          if (parts === -1)
            return res.set("Content-Range", "bytes */" + size).sendStatus(416);
          const part =
            parts?.type === "bytes" && parts.length === 1
              ? parts[0]
              : { start: 0, end: size - 1 };
          if (parts?.length === 1 && parts.type === "bytes")
            res
              .status(206)
              .set(
                "Content-Range",
                "bytes " + part.start + "-" + part.end + "/" + size,
              );
          const { data } = db
            .prepare("SELECT substr(data,?,?) data FROM course_files WHERE id=?")
            .get(part.start + 1, part.end - part.start + 1, f.id);
          return res.end(Buffer.from(data));
        }
      }
    res.sendStatus(404);
  }
  return { get, latest, handle, forUser, file };
}
