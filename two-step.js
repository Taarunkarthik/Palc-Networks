import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import QRCode from "qrcode";

// Time-based codes as defined by RFC 6238: SHA-1, six digits, 30 seconds.
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32(bytes) {
  let bits = 0,
    value = 0,
    out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  return bits ? out + alphabet[(value << (5 - bits)) & 31] : out;
}
export function codeAt(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  // RFC 6238 default HMAC for existing authenticator enrollments. Changing
  // this requires coordinated re-enrollment. Passwords use a separate KDF.
  // nosemgrep: javascript.node-stdlib.cryptography.crypto-weak-algorithm.crypto-weak-algorithm
  const mac = createHmac("sha1", Buffer.from(secret, "hex"))
    .update(counter)
    .digest();
  const at = mac.at(-1) & 15;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1000000).padStart(6, "0");
}
const stepNow = () => Math.floor(Date.now() / 30000);
const hash = (code) => createHash("sha256").update(code).digest("hex");
const same = (a, b) =>
  b.length === 6 && !/[^0-9]/.test(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
// Accept one step either side to allow for clock differences.
const match = (secret, code) =>
  [0, -1, 1]
    .map((offset) => stepNow() + offset)
    .find((step) => same(codeAt(secret, step), code));
export function twoStep(db) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS two_step(id TEXT PRIMARY KEY,secret TEXT NOT NULL,last INTEGER NOT NULL,recovery TEXT NOT NULL)",
  );
  const row = (id) => db.prepare("SELECT * FROM two_step WHERE id=?").get(id);
  const pending = new Map();
  return {
    enabled: (id) => !!row(id),
    async begin(id, key) {
      for (const [old, setup] of pending)
        if (setup.until < Date.now()) pending.delete(old);
      const secret = randomBytes(20).toString("hex");
      pending.set(key, { id, secret, until: Date.now() + 600000 });
      const manual = base32(Buffer.from(secret, "hex"));
      const uri =
        "otpauth://totp/" +
        encodeURIComponent("PalC Training:" + id) +
        "?secret=" +
        manual +
        "&issuer=" +
        encodeURIComponent("PalC Training");
      return { manual, image: await QRCode.toDataURL(uri, { margin: 2 }) };
    },
    confirm(id, key, code) {
      const setup = pending.get(key);
      if (!setup || setup.id !== id || setup.until < Date.now())
        throw Error("Setup expired. Start again.");
      const step = match(setup.secret, String(code || "").trim());
      if (step === undefined)
        throw Error("That code is not correct. Check the clock on your phone.");
      pending.delete(key);
      const recovery = Array.from({ length: 8 }, () =>
        randomBytes(5).toString("hex"),
      );
      db.prepare("INSERT OR REPLACE INTO two_step VALUES(?,?,?,?)").run(
        id,
        setup.secret,
        step,
        JSON.stringify(recovery.map(hash)),
      );
      return recovery;
    },
    // Every code works once, so a copied code cannot be replayed.
    verify(id, value) {
      const entry = row(id),
        code = String(value || "")
          .trim()
          .toLowerCase()
          .replaceAll(" ", "");
      if (!entry) return false;
      const step = match(entry.secret, code);
      if (step !== undefined) {
        if (step <= entry.last) return false;
        db.prepare("UPDATE two_step SET last=? WHERE id=?").run(step, id);
        return true;
      }
      const codes = JSON.parse(entry.recovery),
        at = codes.indexOf(hash(code));
      if (at < 0) return false;
      codes.splice(at, 1);
      db.prepare("UPDATE two_step SET recovery=? WHERE id=?").run(
        JSON.stringify(codes),
        id,
      );
      return true;
    },
    remove: (id) => db.prepare("DELETE FROM two_step WHERE id=?").run(id),
  };
}
