import { promisify } from "node:util";
import { inflateRaw } from "node:zlib";

const inflate = promisify(inflateRaw);
const MB = 1024 * 1024;
export const maxUnpacked = 30 * MB;
const refused = () =>
  Object.assign(
    Error("This Excel file is too large once opened. Remove unused sheets and rows, then upload it again."),
    { tooLarge: true },
  );

// A small .xlsx can unpack to gigabytes. The sizes written in the file can be false, so
// unpack each part with a limit before the Excel reader sees it.
export async function checkWorkbook(data, limit = maxUnpacked) {
  const end = data.lastIndexOf("PK\x05\x06", undefined, "latin1");
  if (end < 0 || end + 22 > data.length) throw Error("Not a workbook.");
  const count = data.readUInt16LE(end + 10);
  let at = data.readUInt32LE(end + 16),
    left = limit;
  // These values mean the ZIP64 format, which no file of this size needs.
  if (count === 0xffff || at === 0xffffffff) throw Error("Not a workbook.");
  if (count > 2000) throw refused();
  for (let i = 0; i < count; i++) {
    if (data.readUInt32LE(at) !== 0x02014b50) throw Error("Not a workbook.");
    const method = data.readUInt16LE(at + 10),
      packed = data.readUInt32LE(at + 20),
      local = data.readUInt32LE(at + 42);
    if (data.readUInt32LE(local) !== 0x04034b50) throw Error("Not a workbook.");
    const start =
      local + 30 + data.readUInt16LE(local + 26) + data.readUInt16LE(local + 28);
    if (start + packed > data.length) throw Error("Not a workbook.");
    if (method === 0) left -= packed;
    else if (method === 8 && left > 0) {
      try {
        left -= (
          await inflate(data.subarray(start, start + packed), {
            maxOutputLength: left,
          })
        ).length;
      } catch (e) {
        throw e.code === "ERR_BUFFER_TOO_LARGE" ? refused() : e;
      }
    } else if (method !== 8) throw Error("Not a workbook.");
    if (left < 0) throw refused();
    at +=
      46 +
      data.readUInt16LE(at + 28) +
      data.readUInt16LE(at + 30) +
      data.readUInt16LE(at + 32);
  }
}

// The file name can say anything, so compare the first bytes with the type it claims.
export function matchesType(data, ext) {
  const text = (from, to) => data.toString("latin1", from, to);
  const office = (folder) =>
    text(0, 4) === "PK\x03\x04" && data.includes(folder + "/");
  switch (ext) {
    case "pdf":
      return text(0, 1024).includes("%PDF-");
    case "docx":
      return office("word");
    case "pptx":
      return office("ppt");
    case "png":
      return text(0, 8) === "\x89PNG\r\n\x1a\n";
    case "jpg":
    case "jpeg":
      return text(0, 3) === "\xff\xd8\xff";
    case "mp4":
      return ["ftyp", "moov", "mdat", "free", "skip", "wide"].includes(text(4, 8));
    case "mp3":
      return text(0, 3) === "ID3" || (data[0] === 0xff && (data[1] & 0xe0) === 0xe0);
    case "txt":
      return ["\xff\xfe", "\xfe\xff"].includes(text(0, 2)) || !data.includes(0);
    default:
      return false;
  }
}
