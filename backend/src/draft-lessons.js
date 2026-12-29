import { randomUUID, randomInt } from "node:crypto";

// Build extractive questions from source sentences for administrator review.
export function draftLessons(slides, files = []) {
  const usable = slides.filter((slide) => slide.text?.trim().length >= 20);
  if (usable.length < 5)
    throw Error("Provide at least five sections of readable text to create five segments.");
  const sections = Array.from({ length: 5 }, () => []);
  usable.forEach((slide, index) => sections[Math.floor(index * 5 / usable.length)].push(slide));
  return sections.map((section, index) => {
    const sentences = section.flatMap((slide) =>
      slide.text.split(/(?<=[.!?])\s+|\n+/).map((line) => line.trim())
        .filter((line) => line.length >= 30 && line.length <= 230));
    const unique = [...new Set(sentences)];
    const bank = [];
    for (const sentence of unique) {
      const words = [...sentence.matchAll(/\b[A-Za-z]{6,}\b/g)];
      const word = words.sort((a, b) => b[0].length - a[0].length)[0];
      if (!word) continue;
      const others = [...new Set(unique.flatMap((s) => s.match(/\b[A-Za-z]{6,}\b/g) || []))]
        .filter((value) => value.toLowerCase() !== word[0].toLowerCase() &&
          !sentence.toLowerCase().includes(value.toLowerCase()));
      if (others.length < 3) continue;
      const options = [word[0], ...others.slice(0, 3)];
      const correct = randomInt(4);
      [options[0], options[correct]] = [options[correct], options[0]];
      bank.push({
        id: randomUUID(),
        question: "Complete the statement from the material: " +
          sentence.slice(0, word.index) + "____" + sentence.slice(word.index + word[0].length),
        options, correct, role: "", min: 0, max: 80, difficulty: "",
        topic: "Segment " + (index + 1),
      });
      if (bank.length === 32) break;
    }
    return {
      id: randomUUID(), name: "Segment " + (index + 1), roleNotes: {},
      topics: section.map((slide, i) => ({
        label: "Reading " + (i + 1), body: slide.text.slice(0, 4000),
        detail: slide.text.slice(4000, 12000),
      })),
      files: files.length ? [{ ...files[0], slides: section }] : [],
      bank,
    };
  });
}
