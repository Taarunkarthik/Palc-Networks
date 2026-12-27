export const PASS_MARK = 12;
export const STREAK_MARK = 8;

// Credit each half of a two-part question separately, so a trainee who knew one
// topic is only sent back to the other.
function missedTopics(tile) {
  const topics = tile.topics || [];
  if (tile.answer === tile.correct) return [];
  if (topics.length !== 2) return topics;
  const chosen = tile.options[tile.answer].split(" / ");
  const right = tile.options[tile.correct].split(" / ");
  if (chosen.length !== 2 || right.length !== 2) return topics;
  return topics.filter((_, i) => chosen[i] !== right[i]);
}
export function topicScores(tiles) {
  const scores = new Map();
  for (const tile of tiles) {
    if (tile.answer == null) continue;
    const missed = missedTopics(tile);
    for (const topic of new Set(tile.topics || [])) {
      const row = scores.get(topic) || { topic, asked: 0, missed: 0 };
      row.asked++;
      row.missed += Number(missed.includes(topic));
      scores.set(topic, row);
    }
  }
  return [...scores.values()].sort(
    (a, b) => b.missed / b.asked - a.missed / a.asked,
  );
}
// What a trainee may see after an attempt ends. Unopened tiles stay private
// because a later retake can still use them.
export function attemptReview(a, structure) {
  if (!a?.ended || !["passed", "retry"].includes(a.result)) return null;
  const module = structure[a.module],
    lesson = module?.lessons[a.segment];
  if (!lesson) return null;
  return {
    module: a.module,
    segment: a.segment,
    name: lesson.name,
    result: a.result,
    correct: a.correct,
    count: a.count,
    best: a.best,
    ended: a.ended,
    topics: topicScores(a.tiles),
    wrong: a.tiles
      .filter((t) => t.answer != null && t.answer !== t.correct)
      .sort((x, y) => x.order - y.order)
      .map((t) => ({
        question: t.question,
        selected: t.options[t.answer],
        correct: t.options[t.correct],
      })),
  };
}
export function segmentResults(history, structure) {
  const results = {};
  for (const a of history) {
    const id = structure[a.module]?.lessons[a.segment]?.id;
    if (!id || !["passed", "retry"].includes(a.result)) continue;
    const row = (results[id] ??= { attempts: 0 });
    row.attempts++;
    Object.assign(row, {
      correct: a.correct,
      count: a.count,
      result: a.result,
    });
  }
  return results;
}
