import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const run = promisify(execFile);
export async function documentText(bytes, ext) {
  if (ext === "txt") return bytes.toString("utf8").split(/\n\s*\n/).filter(Boolean);
  if (ext !== "pdf") throw Error("Provide a text transcript for video or audio.");
  const folder = await mkdtemp(join(tmpdir(), "palc-text-"));
  try {
    const source = join(folder, "source.pdf");
    await writeFile(source, bytes);
    const script = "import fitz,json,sys; d=fitz.open(sys.argv[1]); print(json.dumps([p.get_text() for p in d]))";
    const { stdout } = await run("python", ["-c", script, source], {
      timeout: 60000, maxBuffer: 8 * 1024 * 1024,
    });
    return JSON.parse(stdout);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
