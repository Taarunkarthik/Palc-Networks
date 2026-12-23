import { randomUUID } from "node:crypto";

// Scheduled training sessions. Administrators manage them; trainees see the
// calendar and register while seats remain.
export function events(db, read) {
  db.exec(`CREATE TABLE IF NOT EXISTS events
    (id TEXT PRIMARY KEY, title TEXT, details TEXT, startsAt INTEGER, place TEXT, capacity INTEGER, at INTEGER);
    CREATE TABLE IF NOT EXISTS event_signups
    (eventId TEXT, employeeId TEXT, at INTEGER, PRIMARY KEY(eventId, employeeId));`);
  const list = () => db.prepare("SELECT * FROM events ORDER BY startsAt").all();
  const signups = (eventId) =>
    db
      .prepare("SELECT employeeId, at FROM event_signups WHERE eventId=? ORDER BY at")
      .all(eventId);
  const taken = db.prepare("SELECT count(*) n FROM event_signups WHERE eventId=?");
  const seatsLeft = (e) =>
    e.capacity ? Math.max(0, e.capacity - taken.get(e.id).n) : null;
  function adminPayload() {
    return list().map((e) => ({
      ...e,
      seatsLeft: seatsLeft(e),
      attendees: signups(e.id).map((s) => ({
        id: s.employeeId,
        name: read(s.employeeId)?.name || s.employeeId,
        at: s.at,
      })),
    }));
  }
  function traineePayload(id) {
    const mine = new Set(
      db
        .prepare("SELECT eventId FROM event_signups WHERE employeeId=?")
        .all(id)
        .map((r) => r.eventId),
    );
    return list().map((e) => ({
      ...e,
      registered: mine.has(e.id),
      seatsLeft: seatsLeft(e),
    }));
  }
  function fields(b) {
    const title = String(b.title || "").trim();
    if (!title || title.length > 120)
      throw Error("Enter a title up to 120 characters.");
    const startsAt = Number(b.startsAt);
    if (!Number.isFinite(startsAt) || startsAt <= 0)
      throw Error("Choose the date and time of the event.");
    const details = String(b.details || "").trim();
    if (details.length > 2000) throw Error("Keep details under 2,000 characters.");
    const place = String(b.place || "").trim();
    if (place.length > 120) throw Error("Keep the place under 120 characters.");
    const capacity = Number(b.capacity || 0);
    if (!Number.isInteger(capacity) || capacity < 0 || capacity > 10000)
      throw Error("Choose a capacity between 0 and 10,000. 0 means no limit.");
    return { title, details, startsAt, place, capacity };
  }
  function change(b) {
    if (b.action === "create") {
      const f = fields(b);
      db.prepare(
        "INSERT INTO events (id,title,details,startsAt,place,capacity,at) VALUES (?,?,?,?,?,?,?)",
      ).run(randomUUID(), f.title, f.details, f.startsAt, f.place, f.capacity, Date.now());
    } else if (b.action === "update") {
      if (!db.prepare("SELECT 1 FROM events WHERE id=?").get(b.id))
        throw Error("This event no longer exists.");
      const f = fields(b);
      db.prepare(
        "UPDATE events SET title=?,details=?,startsAt=?,place=?,capacity=? WHERE id=?",
      ).run(f.title, f.details, f.startsAt, f.place, f.capacity, b.id);
    } else if (b.action === "remove") {
      db.prepare("DELETE FROM events WHERE id=?").run(b.id);
      db.prepare("DELETE FROM event_signups WHERE eventId=?").run(b.id);
    } else throw Error("Choose create, update or remove.");
  }
  function signup(id, eventId) {
    const event = db.prepare("SELECT * FROM events WHERE id=?").get(eventId);
    if (!event) throw Error("This event no longer exists.");
    if (db.prepare("SELECT 1 FROM event_signups WHERE eventId=? AND employeeId=?").get(eventId, id)) {
      db.prepare("DELETE FROM event_signups WHERE eventId=? AND employeeId=?").run(eventId, id);
      return { registered: false };
    }
    if (event.capacity && seatsLeft(event) <= 0) throw Error("This session is full.");
    db.prepare("INSERT INTO event_signups VALUES (?,?,?)").run(eventId, id, Date.now());
    return { registered: true };
  }
  return {
    async handle(req, res, id, isAdmin, fail) {
      const b = req.body || {};
      try {
        if (isAdmin) {
          if (req.method === "GET") return res.json({ items: adminPayload() });
          if (req.method !== "POST") return res.sendStatus(405);
          change(b);
          return res.json({ items: adminPayload() });
        }
        if (req.method === "GET") return res.json({ items: traineePayload(id) });
        if (req.method !== "POST") return res.sendStatus(405);
        if (typeof b.id !== "string" || !b.id) return fail("Choose an event.");
        const result = signup(id, b.id);
        return res.json({ ...result, items: traineePayload(id) });
      } catch (e) {
        return fail(e.message);
      }
    },
  };
}
