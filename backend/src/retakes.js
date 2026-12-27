// Combine two existing decisions without inventing facts or changing answer keys.
export function composeRetake(pool, previous, shuffle) {
  const signature = (q) => q.question.trim().replace(/\s+/g, " ").toLowerCase();
  const seen = new Set(previous.map(signature));
  const chosen = [];
  const prompts = new Set();
  const take = (q) => {
    if (seen.has(signature(q)) || prompts.has(signature(q))) return;
    chosen.push(q);
    prompts.add(signature(q));
  };
  for (const q of pool) {
    take(q);
    if (chosen.length === 16) return chosen;
  }
  // Vary both the scenarios and distractors, keeping the original difficulty filters.
  const ordered = shuffle([...pool]);
  for (let shift = 1; shift < ordered.length; shift++) {
    for (const [index, a] of ordered.entries()) {
      const b = ordered[(index + shift) % ordered.length];
      if (signature(a) === signature(b)) continue;
      const first = a.options[a.correct],
        second = b.options[b.correct];
      const wrong = (q) => shuffle(q.options.filter((_, i) => i !== q.correct));
      const x = wrong(a),
        y = wrong(b);
      const question =
        "Choose the answers for 1 and 2, in that order.\n1. " +
        a.question +
        "\n2. " +
        b.question;
      const options = [
        first + " / " + second,
        x[0] + " / " + second,
        first + " / " + y[0],
        x[0] + " / " + y[0],
      ];
      if (new Set(options).size !== 4) continue;
      take({ id: "pair:" + a.id + ":" + b.id, question, options, correct: 0, topics: [...(a.topics || []), ...(b.topics || [])] });
      if (chosen.length === 16) return chosen;
    }
  }
  // Reuse only after all fresh standalone and combined prompts are exhausted.
  for (const q of shuffle([...pool])) {
    if (prompts.has(signature(q))) continue;
    chosen.push(q);
    prompts.add(signature(q));
    if (chosen.length === 16) return chosen;
  }
  return null;
}
export function assessmentLocks(sessions) {
  const locks = new Map();
  return (id, key, tab, action) => {
    const now = Date.now(),
      owner = locks.get(id);
    if (owner && (owner.until <= now || sessions.get(owner.key) !== id))
      locks.delete(id);
    const current = locks.get(id);
    if (current && (current.key !== key || current.tab !== tab)) return false;
    if (action === "release") locks.delete(id);
    else if (action === "claim" || current)
      locks.set(id, { key, tab, until: now + 25000 });
    return true;
  };
}
