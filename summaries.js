import { versionOf } from "./enrollment.js";

// Lists need totals, not every answer. Each learner is summarised once and again only
// when the stored record changes. SQLite triggers track changes from every writer.
export function summaryStore(db, course) {
  db.exec(`CREATE TABLE IF NOT EXISTS learner_revision(seq INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT UNIQUE);
 CREATE TRIGGER IF NOT EXISTS revise_added AFTER INSERT ON learners BEGIN INSERT OR REPLACE INTO learner_revision(id) VALUES(NEW.id); END;
 CREATE TRIGGER IF NOT EXISTS revise_changed AFTER UPDATE ON learners BEGIN DELETE FROM learner_revision WHERE id=OLD.id; INSERT OR REPLACE INTO learner_revision(id) VALUES(NEW.id); END;
 CREATE TRIGGER IF NOT EXISTS revise_removed AFTER DELETE ON learners BEGIN DELETE FROM learner_revision WHERE id=OLD.id; END;
 INSERT OR IGNORE INTO learner_revision(id) SELECT id FROM learners;`);
  const revisions = db.prepare(
    "SELECT learners.id,seq FROM learners JOIN learner_revision USING(id) ORDER BY learners.rowid",
  );
  const one = db.prepare("SELECT data FROM learners WHERE id=?");
  const cache = new Map();
  let version = 0;
  function summarise(u) {
    const {
      history = [],
      active,
      archived = [],
      supplements,
      study,
      lastRequest,
      learningComplete,
      bankWarning,
      migrations,
      ...profile
    } = u;
    const { structure } = course.forUser(u);
    const logs = [
      ...archived.map((r) => r.attempt),
      ...history,
      ...(active ? [active] : []),
    ];
    const recent = [];
    for (const a of logs) {
      for (const at of a.exits) recent.push([at, "exit"]);
      if (a.ended) recent.push([a.ended, a.result]);
    }
    const passed = (m, i) =>
      i < u.module || m.lessons.every((l) => u.credits?.includes(l.id));
    return {
      ...profile,
      active: !!active,
      enrolledVersion: versionOf(u),
      total: structure.reduce((n, m) => n + m.lessons.length, 0),
      done:
        structure
          .slice(0, u.module)
          .reduce((n, m) => n + m.lessons.length, 0) +
        u.segment +
        (u.credits?.length || 0),
      modules: structure.map((m, i) => [m.id, passed(m, i)]),
      attempts: logs.length,
      exits: logs.reduce((n, a) => n + a.exits.length, 0),
      recent: recent.sort((a, b) => b[0] - a[0]).slice(0, 5),
    };
  }
  return {
    list() {
      // Trainees who have not started follow the latest published course.
      if (version !== course.latest()) cache.clear();
      version = course.latest();
      const seen = new Set();
      const rows = revisions.all().map(({ id, seq }) => {
        seen.add(id);
        const known = cache.get(id);
        if (known?.seq === seq) return known.summary;
        const summary = summarise(JSON.parse(one.get(id).data));
        cache.set(id, { seq, summary });
        return summary;
      });
      for (const id of cache.keys()) if (!seen.has(id)) cache.delete(id);
      return rows;
    },
  };
}
// Read one record at a time and give other requests a turn between groups.
export async function analytics({ ids, read, course, since, until }) {
  const within = (at) => at && at >= since && at < until;
  const modules = new Map(),
    questions = new Map();
  for (const [i, id] of ids.entries()) {
    if (i % 20 === 19) await new Promise((resolve) => setImmediate(resolve));
    const u = read(id);
    if (!u) continue;
    const { structure } = course.forUser(u);
    for (const a of u.history) {
      if (!within(a.ended) || a.result === "interrupted") continue;
      const m = structure[a.module];
      if (!m) continue;
      const row = modules.get(m.title) || {
        runs: 0,
        failed: 0,
        pairs: new Set(),
      };
      modules.set(m.title, row);
      row.runs++;
      row.failed += Number(a.result === "retry");
      row.pairs.add(JSON.stringify([id, m.id, a.segment]));
      for (const t of a.tiles || []) {
        if (t.answer == null) continue;
        const q = questions.get(t.question) || { n: 0, wrong: 0 };
        q.n++;
        q.wrong += Number(t.answer !== t.correct);
        questions.set(t.question, q);
      }
    }
  }
  return {
    modules: [...modules].map(([title, r]) => ({
      title,
      runs: r.runs,
      failed: r.failed,
      attempted: r.pairs.size,
    })),
    questions: [...questions]
      .filter(([, q]) => q.wrong)
      .sort((a, b) => b[1].wrong - a[1].wrong)
      .slice(0, 10)
      .map(([question, q]) => ({ question, ...q })),
  };
}
