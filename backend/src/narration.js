import { fileURLToPath } from "node:url";

const folder = fileURLToPath(new URL("../content/narration/", import.meta.url));

// Recordings of the prepared lessons, named after the text they speak. A lesson without one
// is read by a voice on the trainee's device, so a missing file is not an error.
export function sendNarration(req, res) {
  if (!/^[0-9a-f]{16}$/.test(req.query.key)) return res.sendStatus(404);
  res.sendFile(
    req.query.key + ".ogg",
    { root: folder, headers: { "Content-Type": "audio/ogg" } },
    (error) => {
      if (error && !res.headersSent) res.sendStatus(404);
    },
  );
}
