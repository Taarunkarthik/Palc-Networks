import { restoreSnapshot } from "./snapshots.js";
const [, , source, target] = process.argv;
const count = await restoreSnapshot(source, target);
console.log(
  "Restored",
  count,
  "trainees into",
  target,
  ". Start the portal with DB_FILE set to this file.",
);
