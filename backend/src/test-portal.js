import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";
export async function testPortal(t, extra = {}, args = ["--demo"]) {
  const cwd = mkdtempSync(join(tmpdir(), "palc-run-")),
    file = join(cwd, "local.sqlite"),
    password = randomUUID();
  const env = {
    ...process.env,
    DB_FILE: file,
    ADMIN_PASSWORD: password,
    SMTP_URL: "",
    PUBLIC_URL: "",
    NODE_ENV: "test",
    PORT: "0",
    LOCAL_MAIL_DIR: join(cwd, "mail"),
    ...extra,
  };
  execFileSync(process.execPath, [resolve("backend/src/seed-demo.js")], { cwd, env });
  const db = new DatabaseSync(file, { timeout: 5000 });
  const proc = spawn(process.execPath, [resolve("backend/src/server.js"), ...args], {
    env,
    stdio: ["ignore", "pipe", "inherit"],
  });
  t.after(async () => {
    db.close();
    if (proc.exitCode === null) {
      proc.kill();
      await once(proc, "exit");
    }
    rmSync(cwd, { recursive: true, force: true, maxRetries: 4 });
  });
  const base =
    "http://127.0.0.1:" +
    String((await once(proc.stdout, "data"))[0])
      .trim()
      .split(" ")
      .at(-1);
  function client() {
    let cookie = "";
    return async (path, data, status = 200, tab = "one") => {
      const r = await fetch(base + "/api/" + path, {
        method: data ? "POST" : "GET",
        headers: {
          cookie,
          "Content-Type": "application/json",
          "X-Portal-Tab": tab,
        },
        body: JSON.stringify(data),
      });
      if (r.headers.has("set-cookie"))
        cookie = r.headers.get("set-cookie").split(";")[0];
      const body = r.headers.get("content-type")?.includes("json")
        ? await r.json()
        : Buffer.from(await r.arrayBuffer());
      assert.equal(r.status, status, path + " " + (body.error || r.status));
      return body;
    };
  }
  const mail = () =>
    existsSync(join(cwd, "mail"))
      ? readdirSync(join(cwd, "mail"))
          .sort()
          .map((f) => readFileSync(join(cwd, "mail", f), "utf8"))
      : [];
  return { mail, db, cwd, file, password, base, client };
}
