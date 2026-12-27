import { priority, authored } from "./personalize.js";

export function versionOf(u) {
  return u.version || (u.deadline ? 1 : 0);
}
export function advance(u, modules) {
  while (u.module < modules.length) {
    const lessons = modules[u.module].lessons;
    if (u.segment >= lessons.length) {
      u.module++;
      u.segment = 0;
      u.round = 1;
      continue;
    }
    const index = u.credits?.indexOf(lessons[u.segment].id) ?? -1;
    if (index < 0) break;
    u.credits.splice(index, 1);
    u.segment++;
  }
}
export function migration(u, course) {
  if (!u.deadline || u.completed || versionOf(u) === course.latest())
    throw Error("Choose an unfinished enrollment on an older course.");
  if (u.active)
    throw Error("Finish the active assignment before migrating this trainee.");
  const old = course.forUser(u).modules,
    latest = course.get(course.latest()).modules;
  const passed = new Set(u.credits);
  old.forEach((m, i) =>
    m.lessons.forEach((l, j) => {
      if (i < u.module || (i === u.module && j < u.segment)) passed.add(l.id);
    }),
  );
  const positions = new Map();
  latest.forEach((m, module) =>
    m.lessons.forEach((l, segment) => positions.set(l.id, { module, segment })),
  );
  const retained = [...passed].filter((id) => positions.has(id));
  const plan = {
    from: versionOf(u),
    to: course.latest(),
    retained: retained.length,
    removed: passed.size - retained.length,
    remaining: positions.size - retained.length,
  };
  const mapped = [];
  for (const a of u.history) {
    const m = old[a.module],
      l = m.lessons[a.segment],
      position = positions.get(l.id);
    if (position) mapped.push({ ...a, ...position });
    else
      (u.archived ??= []).push({
        version: plan.from,
        title: m.title,
        name: l.name,
        attempt: a,
      });
  }
  const oldModule = old[u.module]?.id,
    round = u.round;
  Object.assign(u, {
    module: 0,
    segment: 0,
    round: 1,
    history: mapped,
    credits: retained,
    version: plan.to,
    shortage: false,
  });
  advance(u, latest);
  if (latest[u.module]?.id === oldModule) u.round = round;
  return plan;
}
export const canonical = (s) => s.trim().replace(/\s+/g, " ").toLowerCase();
export function availableBank(u, segment, profile, used) {
  const seen = new Set(used.map((t) => canonical(t.question)));
  const keys = new Set(used.map((t) => t.id));
  const pool = [];
  for (const q of [
    ...(segment.bank || []),
    ...(u.supplements?.[segment.id] || []),
  ]) {
    if (keys.has(q.id) || priority(q, profile) < 0) continue;
    const content = canonical(authored(q, profile));
    if (seen.has(content)) continue;
    seen.add(content);
    pool.push(q);
  }
  return pool;
}
export function replenish(u, course, registry, bank) {
  const lesson = course.forUser(u).modules[u.module]?.lessons[u.segment];
  if (!lesson || !u.deadline || u.completed || u.active)
    throw Error("Choose an enrolled trainee between assignments.");
  const source =
    bank ||
    course
      .get(course.latest())
      .modules.flatMap((m) => m.lessons)
      .find((l) => l.id === lesson.id)?.bank;
  if (!source?.length)
    throw Error(
      "No published custom bank for this segment. Upload a workbook instead.",
    );
  const profile = registry.profile(u);
  const used = u.history
    .filter((a) => a.module === u.module && a.segment === u.segment)
    .flatMap((a) => a.tiles);
  const before = availableBank(u, lesson, profile, used);
  const existing = u.supplements?.[lesson.id] || [];
  const old = new Set(
    [...(lesson.bank || []), ...existing].map((q) => canonical(q.question)),
  );
  const add = source.filter(
    (q) =>
      !q.sample && !old.has(canonical(q.question)) && priority(q, profile) >= 0,
  );
  (u.supplements ??= {})[lesson.id] = [...existing, ...add];
  const after = availableBank(u, lesson, profile, used);
  if (after.length <= before.length)
    throw Error(
      "No new eligible questions. Check for repeats, role, experience and difficulty.",
    );
  if (after.length < 16)
    throw Error(
      "Only " +
        after.length +
        " unused questions would match. Include at least 16 eligible questions.",
    );
  u.shortage = false;
  return { added: after.length - before.length, available: after.length };
}
