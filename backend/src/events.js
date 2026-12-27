import { randomUUID } from "node:crypto";
import { publicMessage } from "./errors.js";

// Scheduled training sessions. Administrators manage them; trainees see the
// calendar and register while seats remain.
export function events(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS events
    (id TEXT PRIMARY KEY, title TEXT, details TEXT, startsAt INTEGER, place TEXT, capacity INTEGER, at INTEGER);
    CREATE TABLE IF NOT EXISTS event_signups
    (eventId TEXT, employeeId TEXT, at INTEGER, PRIMARY KEY(eventId, employeeId));
    CREATE INDEX IF NOT EXISTS events_start ON events(startsAt);
    CREATE INDEX IF NOT EXISTS event_signups_event_time ON event_signups(eventId, at);
    CREATE TRIGGER IF NOT EXISTS move_signups AFTER UPDATE OF id ON learners WHEN OLD.id!=NEW.id BEGIN
    UPDATE event_signups SET employeeId=NEW.id WHERE employeeId=OLD.id; END;
    CREATE TRIGGER IF NOT EXISTS signups_removed AFTER DELETE ON learners BEGIN
    DELETE FROM event_signups WHERE employeeId=OLD.id; END;`);
  const taken = db.prepare("SELECT count(*) n FROM event_signups WHERE eventId=?");
  const available = (event, count) =>
    event.capacity ? Math.max(0, event.capacity - count) : null;
  const adminEvents = db.prepare("SELECT * FROM events ORDER BY startsAt");
  const attendees = db.prepare(`
    SELECT s.eventId, s.employeeId, s.at, json_extract(l.data, '$.name') AS name
    FROM event_signups s JOIN events e ON e.id = s.eventId
    LEFT JOIN learners l ON l.id = s.employeeId
    ORDER BY s.eventId, s.at
  `);
  const traineeEvents = db.prepare(`
    SELECT e.*, count(s.employeeId) AS enrolled,
      max(CASE WHEN s.employeeId = ? THEN 1 ELSE 0 END) AS registered
    FROM events e LEFT JOIN event_signups s ON s.eventId = e.id
    GROUP BY e.id ORDER BY e.startsAt
  `);
  function adminPayload() {
    const byEvent = new Map();
    for (const { eventId, employeeId, name, at } of attendees.all()) {
      if (!byEvent.has(eventId)) byEvent.set(eventId, []);
      byEvent.get(eventId).push({ id: employeeId, name: name || employeeId, at });
    }
    return adminEvents.all().map((event) => {
      const attendees = byEvent.get(event.id) || [];
      return { ...event, seatsLeft: available(event, attendees.length), attendees };
    });
  }
  function traineePayload(id) {
    return traineeEvents.all(id).map(({ enrolled, registered, ...event }) => ({
      ...event,
      registered: Boolean(registered),
      seatsLeft: available(event, enrolled),
    }));
  }
  const latest = Date.UTC(2100, 0, 1);
  function fields(b) {
    for (const name of ["title", "details", "place"])
      if (b[name] !== undefined && typeof b[name] !== "string")
        throw Error("Enter the title, details and place as text.");
    const title = String(b.title || "").trim();
    if (!title || title.length > 120)
      throw Error("Enter a title up to 120 characters.");
    const startsAt = Number(b.startsAt);
    if (!Number.isInteger(startsAt) || startsAt <= 0 || startsAt >= latest)
      throw Error("Choose a date and time before the year 2100.");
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
    if (["update", "remove"].includes(b.action) && (typeof b.id !== "string" || !b.id))
      throw Error("Choose an event.");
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
    if (event.capacity && available(event, taken.get(eventId).n) <= 0) throw Error("This session is full.");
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
        return fail(publicMessage(e));
      }
    },
  };
}
