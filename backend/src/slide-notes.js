import { readFileSync } from "node:fs";

export function slideNotes(course, slides) {
  const lines = readFileSync(new URL("../content/" + course + "-reading.txt", import.meta.url), "utf8").trim().split(/\r?\n/);
  return slides.map(({ number }) => {
    const parts = lines[number - 1]?.split("|");
    if (!parts || parts.length !== 3) throw Error("Missing reading for slide " + number);
    const [title, body, detail] = parts;
    return { label: "Slide " + number + " · " + title, body, detail };
  });
}
