import { readFile } from "node:fs/promises";
import { randomUUID, randomInt } from "node:crypto";

export async function poshModule(slides) {
  const sections = JSON.parse((await readFile(new URL("../content/posh-segments.json", import.meta.url), "utf8")).replace(/^ï»¿/, ""));
  const distractors = JSON.parse((await readFile(new URL("../content/posh-distractors.json", import.meta.url), "utf8")).replace(/^\uFEFF/, ""));
  return {
    id: randomUUID(), title: "POSH Awareness â€” Respectful Workplace", icon: "shield-check",
    lessons: sections.map((section, sectionIndex) => {
      const selected = section.slides.map((number) => slides.find((slide) => slide.number === number));
      if (selected.some((slide) => !slide)) throw Error("The POSH presentation must contain all 20 slides.");
      return {
        id: randomUUID(), name: section.name, roleNotes: {},
        topics: section.notes.map((detail, index) => ({
          label: section.name + " Â· " + (index + 1), body: detail.split(". ")[0] + (detail.includes(". ") ? "." : ""),
          detail: detail.includes(". ") ? detail.slice(detail.indexOf(". ") + 2) : "",
        })),
        files: [{ id: randomUUID(), ext: "pptx", name: "PalC POSH Awareness Â· " + section.name, slides: selected }],
        bank: section.groups.flatMap(([answer, scenarios], group) =>
          scenarios.split(";").map((scenario, index) => {
            const wrong = distractors[sectionIndex].flat();
            const choices = [
              ...distractors[sectionIndex][group].slice(index % 3),
              ...distractors[sectionIndex][group].slice(0, index % 3),
            ];
            // Vary the distractors between scenarios within the same topic.
            choices[index % 3] = wrong[(group * 3 + index + 3) % wrong.length];
            const options = [answer + ".", ...choices.map((text) => text + ".")];
            // Rotate the stored key as well as the choices shuffled during the test.
            const correct = randomInt(4);
            [options[0], options[correct]] = [options[correct], options[0]];
            return {
              id: randomUUID(),
              question: scenario[0].toUpperCase() + scenario.slice(1) + ". " + section.prompt,
              options, correct, role: "", min: 0, max: 80, difficulty: "", topic: section.name,
            };
          })),
      };
    }),
  };
}
