import { readFileSync } from "node:fs";
import {
  longest,
  passwordProblem,
  readWords,
  shortest,
} from "../../frontend/public/password-rules.js";

const common = new Set(
  readWords(
    readFileSync(
      new URL("../../frontend/vendor/passwords/common-passwords.txt", import.meta.url),
      "utf8",
    ),
  ),
);
const lengths = `Use ${shortest} to ${longest} characters for your new password.`;
const messages = {
  short: lengths,
  long: lengths,
  common: "This password is too common. Choose a few unrelated words instead.",
  personal:
    "This password is easy to guess. Choose words that are not your ID or the company name.",
};

// Every place that saves a chosen password calls this. Signing in does not, so passwords
// chosen before this rule keep working.
export function checkNewPassword(password, id) {
  const problem =
    typeof password === "string" ? passwordProblem(password, common, id) : "short";
  if (problem) throw Error(messages[problem]);
}
