const day = 86400000;
// The course-wide number of days for trainees who have not started yet. The deadline is
// fixed when someone begins, so a change never moves the deadline of a person in training.
export function trainingDays(db) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS portal_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
  );
  const stored = db.prepare(
    "SELECT value FROM portal_settings WHERE key='training_days'",
  );
  const get = () => Number(stored.get()?.value) || 7;
  function set(days) {
    if (!Number.isInteger(days) || days < 1 || days > 365)
      throw Error("Choose a whole number of days from 1 to 365.");
    db.prepare(
      "INSERT OR REPLACE INTO portal_settings VALUES ('training_days',?)",
    ).run(String(days));
  }
  // The start date is stored because the deadline alone no longer shows it.
  function begin(u) {
    u.startedAt = Date.now();
    u.deadline = u.startedAt + get() * day;
  }
  return { get, set, begin };
}
// Records from before the start date was stored always had seven days.
export const enrolledAt = (u) =>
  u.startedAt ?? (u.extensions?.[0]?.from || u.deadline) - 7 * day;
