// Run on the server when an administrator has lost both the phone and the recovery codes.
import { DatabaseSync } from "node:sqlite";
const id = String(process.argv[2] || "")
  .trim()
  .toUpperCase();
if (!id) throw Error("Use: npm run reset-two-step -- ADMIN");
const db = new DatabaseSync(process.env.DB_FILE || "training.sqlite", {
  timeout: 5000,
});
const { changes } = db.prepare("DELETE FROM two_step WHERE id=?").run(id);
db.close();
console.log(
  changes
    ? "Two-step sign-in removed for " + id + ". Set it up again after signing in."
    : "Two-step sign-in was not set up for " + id + ".",
);
