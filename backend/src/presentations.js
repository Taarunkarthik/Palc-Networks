import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { checkWorkbook } from "./file-checks.js";

const execute = promisify(execFile);
let converting = false;

export async function renderPresentation(bytes) {
  if (converting) throw Error("Another presentation is converting. Try again shortly.");
  converting = true;
  let folder;
  try {
    await checkWorkbook(bytes);
    folder = await mkdtemp(join(tmpdir(), "palc-slides-"));
    const input = join(folder, "source.pptx");
    await writeFile(input, bytes);
    if (process.platform === "linux") {
      const profile = pathToFileURL(join(folder, "profile")).href;
      await execute("libreoffice", [
        "-env:UserInstallation=" + profile, "--headless", "--convert-to", "pdf",
        "--outdir", folder, input,
      ], { timeout: 120000 });
      await execute("python3", [
        fileURLToPath(new URL("./render-slides.py", import.meta.url)), folder,
      ], { timeout: 120000 });
    } else if (process.platform === "win32") {
      await execute("powershell.exe", [
      "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File",
      fileURLToPath(new URL("./render-presentation.ps1", import.meta.url)),
      "-InputFile", input, "-OutputDirectory", folder,
    ], { windowsHide: true, timeout: 120000, maxBuffer: 1024 * 1024 });
    } else {
      throw Error("Presentation conversion requires Linux or Windows.");
    }
    const slides = JSON.parse((await readFile(join(folder, "slides.json"), "utf8")).replace(/^\uFEFF/, ""));
    const files = [];
    for (const slide of slides) {
      const id = randomUUID();
      files.push({ id, bytes: await readFile(join(folder, slide.file)) });
      slide.id = id;
      delete slide.file;
    }
    return { slides, files };
  } finally {
    converting = false;
    if (folder) await rm(folder, { recursive: true, force: true });
  }
}
