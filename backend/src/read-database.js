// Started by employee-list.js as a separate process, so that a database that never
// finishes answering can be stopped without stopping the portal.
import { readDatabase } from "./employee-list.js";

let result;
try {
  result = { list: readDatabase(process.argv[2]) };
} catch (e) {
  result = { error: e.message, code: e.code };
}
process.stdout.write(JSON.stringify(result));
