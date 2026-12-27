// Checks in this portal throw a plain Error with a sentence for the reader. Anything
// else, such as a database or type error, is logged here and never shown to them.
export function publicMessage(error) {
  if (error?.constructor === Error && !error.code) return error.message;
  console.error(error);
  return "Something went wrong. Please try again.";
}
