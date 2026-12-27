import { execFile } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ExcelJS from "exceljs";
import { checkWorkbook } from "./file-checks.js";
import { validEmail } from "./mail.js";

export const maxPeople = 5000;
const text = (v) =>
  ["string", "number", "bigint"].includes(typeof v) ? String(v).trim() : "";
const normal = (s) => text(s).toLowerCase().replace(/[^a-z0-9]/g, "");
const someoneElse = /manager|supervisor|reporting|lead|head|emergency|father|spouse/;

// Companies name their columns differently. Each list runs from the clearest name to
// the weakest, and the first match wins.
const fields = {
  id: [
    /^(employee|emp|staff|associate|personnel|worker)s?(id|code|no|num|number)s?$/,
    /^(user|person)(id|code)$/,
    /^e?id$/,
  ],
  email: [
    /^(work|office|official|company|corporate|business).*mail/,
    /^(employee|emp|staff)?e?mail(id|address|addresses|optional)?$/,
    /mail/,
  ],
  name: [
    /^(employee|emp|staff|trainee|full|display)s?(full)?names?$/,
    /^nameof(the)?employee$/,
    /^names?$/,
  ],
  first: [/^(first|given)name$/],
  last: [/^(last|sur|family)name$/],
  role: [/^(job)?roles?$/, /^designation$/, /^(job)?title$/, /^(job)?position$/],
  years: [
    /^(total|work|relevant|overall)?(years?|yrs)?(of)?(work)?(experience|exp)(in)?(years?|yrs)?$/,
    /^years$/,
  ],
  manager: [/^(reporting)?manager(id|code)?(optional)?$/],
};
function matchColumns(header) {
  const names = header.map(normal);
  const found = {};
  for (const [field, patterns] of Object.entries(fields))
    for (const pattern of patterns) {
      const at = names.findIndex(
        (n) =>
          pattern.test(n) && (field === "manager" || !someoneElse.test(n)),
      );
      if (at < 0) continue;
      found[field] = at;
      break;
    }
  return found;
}
// Find the sheet or table, and the heading row in it, that describes employees best.
function choose(grids) {
  let best = null;
  for (const grid of grids)
    for (const [at, header] of grid.rows.slice(0, 15).entries()) {
      const columns = matchColumns(header);
      if (columns.id === undefined) continue;
      const body = grid.rows.slice(at + 1);
      columns.email ??= emailColumn(header, body);
      const score =
        Object.values(columns).filter((c) => c !== undefined).length +
        (columns.email === undefined ? 0 : 3);
      if (!best || score > best.score)
        best = { grid, at, header, body, columns, score };
    }
  return best;
}
// An unlabelled column still counts when most of its values are email addresses.
function emailColumn(header, body) {
  const at = header.findIndex((name, i) => {
    if (someoneElse.test(normal(name))) return false;
    const values = body.map((r) => text(r[i])).filter(Boolean);
    return values.length && values.filter(validEmail).length > values.length / 2;
  });
  return at < 0 ? undefined : at;
}
function people(grids) {
  const best = choose(grids);
  if (!best) {
    const seen = grids
      .map((g) => g.rows.find((r) => r.filter((c) => text(c)).length > 1))
      .find(Boolean);
    throw Error(
      "Couldn’t find a column with employee IDs. Name it Employee ID and upload the file again." +
        (seen
          ? " Columns found: " + seen.map(text).filter(Boolean).slice(0, 12).join(", ") + "."
          : ""),
    );
  }
  const { header, body, columns, at } = best;
  const rows = [];
  for (const [i, cells] of body.entries()) {
    if (!cells.some((c) => text(c))) continue;
    const get = (field) => text(cells[columns[field]]);
    rows.push({
      line: at + i + 2,
      id: get("id"),
      name:
        get("name") || [get("first"), get("last")].filter(Boolean).join(" "),
      role: get("role"),
      years: get("years").replace(/\s*(years?|yrs?)\.?$/i, ""),
      email: get("email"),
      manager: get("manager"),
    });
  }
  if (!rows.length) throw Error("The file has headings but no employees.");
  if (rows.length > maxPeople)
    throw Error("Upload up to 5,000 employees at a time.");
  return {
    rows,
    columns: {
      id: text(header[columns.id]),
      email:
        columns.email === undefined
          ? null
          : text(header[columns.email]) || "Column " + (columns.email + 1),
    },
  };
}

// Text pasted into Excel can keep its formatting, including inside an email link.
export function shownText(cell) {
  const plain = (v) =>
    Array.isArray(v?.richText) ? v.richText.map((r) => r.text).join("") : v;
  const value = plain(cell.value?.hyperlink ? cell.value.text : cell.value);
  return typeof value === "string" ? value.trim() : cell.text.trim();
}
function cellText(cell) {
  if (cell.type === ExcelJS.ValueType.Date || cell.type === ExcelJS.ValueType.Error)
    return "";
  if (cell.formula) return text(cell.result);
  // Keep the zeros that Excel shows for a number formatted like 00000.
  if (typeof cell.value === "number" && /^0+$/.test(cell.numFmt))
    return String(cell.value).padStart(cell.numFmt.length, "0");
  return shownText(cell);
}
async function excel(data) {
  await checkWorkbook(data);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(data);
  return book.worksheets.map((sheet) => {
    const rows = [];
    // Keep blank rows so that reported row numbers match the sheet.
    sheet.eachRow((row, line) => {
      while (rows.length < line - 1) rows.push([]);
      const cells = [];
      row.eachCell((cell, column) => (cells[column - 1] = cellText(cell)));
      rows.push(Array.from(cells, (c) => c ?? ""));
    });
    return { rows };
  });
}
function csv(data) {
  let source;
  try {
    source = new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    source = new TextDecoder("windows-1252").decode(data);
  }
  const start = source.slice(0, 2000);
  const mark = [",", ";", "\t"].reduce((a, b) =>
    start.split(b).length > start.split(a).length ? b : a,
  );
  const rows = [[]];
  let value = "",
    quoted = false;
  const endCell = () => {
    rows.at(-1).push(value);
    value = "";
  };
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c !== '"') value += c;
      else if (source[i + 1] === '"') value += source[++i];
      else quoted = false;
    } else if (c === '"' && !value) quoted = true;
    else if (c === mark) endCell();
    else if (c === "\n") {
      endCell();
      rows.push([]);
    } else if (c !== "\r") value += c;
  }
  endCell();
  return [{ rows }];
}
export function readDatabase(file) {
  const db = new DatabaseSync(file, { readOnly: true, allowExtension: false });
  try {
    const names = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name",
      )
      .all()
      .map((t) => t.name);
    const prepared = names.filter((n) => n === "portal_employees");
    return people(
      (prepared.length ? prepared : names).flatMap((name) => {
        try {
          return [table(db, name)];
        } catch (e) {
          // One broken view must not hide the other tables.
          if (names.length === 1 || prepared.length) throw e;
          return [];
        }
      }),
    );
  } finally {
    db.close();
  }
}
const reader = fileURLToPath(new URL("./read-database.js", import.meta.url));
// A view inside a database file can run forever and would freeze the portal for everyone.
// Read the file in its own process and stop that process after a few seconds.
export function openDatabase(file, timeout = 10000) {
  return new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      ["--no-warnings", reader, file],
      {
        timeout,
        killSignal: "SIGKILL",
        maxBuffer: 64 * 1024 * 1024,
        windowsHide: true,
        // The reader needs none of the portal's passwords. Windows needs SystemRoot.
        env: process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {},
      },
      (failure, output) => {
        if (failure?.killed)
          return reject(
            Error(
              "Reading this database took too long. Export the employee table to Excel or CSV and upload that instead.",
            ),
          );
        try {
          const { list, error, code } = JSON.parse(output);
          if (list) return resolve(list);
          reject(Object.assign(Error(error), { code }));
        } catch {
          reject(failure || Error("The database could not be read."));
        }
      },
    );
  });
}
function table(db, name) {
  const query = db.prepare(
    'SELECT * FROM "' + name.replaceAll('"', '""') + '" LIMIT ' + (maxPeople + 1),
  );
  return {
    rows: [
      query.columns().map((c) => c.name),
      ...query.all().map((r) => Object.values(r)),
    ],
  };
}
// Recognise the file by its contents, because the name can be wrong.
export async function readList(encoded) {
  const data = Buffer.from(String(encoded || ""), "base64");
  const starts = (s) => data.subarray(0, s.length).toString("latin1") === s;
  const unreadable = Error(
    "Couldn’t read this file. Use an Excel (.xlsx), CSV or SQLite file. Save other formats, such as .xls, as .xlsx or CSV first.",
  );
  if (starts("PK")) {
    let grids;
    try {
      grids = await excel(data);
    } catch (e) {
      throw e.tooLarge ? e : unreadable;
    }
    return people(grids);
  }
  if (starts("SQLite format 3\0")) {
    const folder = mkdtempSync(join(tmpdir(), "palc-list-"));
    try {
      const file = join(folder, "list.sqlite");
      writeFileSync(file, data, { mode: 0o600 });
      return await openDatabase(file);
    } catch (e) {
      throw e.code ? unreadable : e;
    } finally {
      rmSync(folder, { recursive: true, force: true, maxRetries: 4 });
    }
  }
  // Excel's "Unicode Text" format.
  if (starts("\xff\xfe"))
    return people(csv(Buffer.from(data.toString("utf16le"))));
  if (!data.length || data.includes(0)) throw unreadable;
  return people(csv(data));
}
