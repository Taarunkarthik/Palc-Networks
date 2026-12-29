// The rules for a new password. The server and the browser both import this file, so the
// hints on the page always match what the server accepts.
export const shortest = 8;
export const longest = 128;
const swaps = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", "@": "a", $: "s", "!": "i" };
export const readWords = (text) => text.split(/\r?\n/).filter(Boolean);

// Returns nothing when the password is fine, or "short", "long", "common" or "personal".
// "common" is the set of passwords to refuse, in lower case, and "id" is the employee ID.
export function passwordProblem(password, common, id = "") {
  const length = password.trim().length;
  if (length < shortest) return "short";
  if (password.length > longest) return "long";
  const plain = password.trim().toLowerCase();
  // P@ssword is as easy to guess as password, and so is Sunshine2026!
  const unswapped = plain.replace(/[013457@$!]/g, (c) => swaps[c]);
  const withoutEnding = plain.replace(/[^a-z]{1,5}$/, "");
  const endingUnswapped = withoutEnding.replace(/[013457@$!]/g, (c) => swaps[c]);
  if (
    [plain, unswapped, withoutEnding, endingUnswapped].some((p) => common.has(p)) ||
    new Set(plain).size < 4
  )
    return "common";
  // Take away the words a colleague would try first, then see if enough is left.
  const guesses = ["palcnetworks", "networks", "palc", "password"];
  if (id.length > 2) guesses.unshift(id.toLowerCase());
  for (const text of [plain, unswapped]) {
    const rest = guesses.reduce((left, word) => left.replaceAll(word, ""), text);
    if (
      rest !== text &&
      rest.length < 10 &&
      rest.replace(/[^\p{L}]/gu, "").length < 4
    )
      return "personal";
  }
}
