import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const launcher = new URL("../启动软件.command", import.meta.url);
const stubHttp = `
const fs = require("node:fs");
const mode = process.env.QA_MODE;
const file = process.env.QA_ROOT + "/attempts";
let attempt = Number(fs.existsSync(file) && fs.readFileSync(file, "utf8"));
const refuse = () => { throw Object.assign(new Error("fetch failed"), { cause: { code: "ECONNREFUSED" } }); };
global.fetch = async (url) => {
  if (url.pathname === "/api/v1/health") {
    fs.writeFileSync(file, String(++attempt));
    if (mode === "exit" || (mode === "cold" && attempt <= 33)) refuse();
    return Response.json({ data: { status: "online", version: mode === "old" ? "4.4.0" : "4.5.0" } });
  }
  if (url.pathname === "/") {
    const title = mode === "foreign" ? "Other dashboard" : "RelVerify3D · 空间智能研究平台";
    if (mode === "no-module") return new Response("<title>" + title + "</title>");
    return new Response('<title>' + title + '</title><script src="/assets/app.js" type="module"></script>');
  }
  if (url.pathname === "/assets/app.js") {
    if (mode === "warming" && attempt <= 2) throw new DOMException("timeout", "TimeoutError");
    if (mode === "warming" && attempt <= 4) return new Response(null, { status: 503 });
    if (mode === "missing-asset") return new Response(null, { status: 404 });
    if (mode === "html-fallback") return new Response("<html/>", { headers: { "Content-Type": "text/html" } });
    if (mode === "wrong-bytes") return new Response("<!doctype html>", { headers: { "Content-Type": "text/javascript" } });
    return new Response("console.log(1)", { headers: { "Content-Type": "text/javascript" } });
  }
  throw new Error("Unexpected path: " + url);
};
`;

async function fixture(t, mode) {
  const root = mkdtempSync(join(tmpdir(), "rv-launcher-"));
  cpSync(launcher, join(root, "启动软件.command"));
  mkdirSync(join(root, "runtime"));
  mkdirSync(join(root, "node_modules/better-auth"), { recursive: true });
  writeFileSync(join(root, "package.json"), JSON.stringify({ version: "4.5.0" }));
  writeFileSync(join(root, "probe-stub.cjs"), stubHttp);
  function executable(name, contents) {
    writeFileSync(join(root, "runtime", name), contents, { mode: 0o755 });
  }
  executable("node", `#!/bin/sh
if [ "$1" = "server/index.mjs" ]; then exec "$QA_NODE" "$QA_ROOT/child.cjs"; fi
if [ "$1" = "--input-type=module" ]; then exec "$QA_NODE" --require "$QA_ROOT/probe-stub.cjs" "$@"; fi
exec "$QA_NODE" "$@"`);
  writeFileSync(join(root, "child.cjs"), `
    const fs = require("node:fs");
    const record = name => fs.appendFileSync(process.env.QA_ROOT + "/" + name, process.pid + "\\n");
    record("spawned");
    if (process.env.QA_MODE === "exit") process.exit(12);
    process.on("SIGTERM", () => { record("stopped"); process.exit(0); });
    setInterval(() => {}, 5000);
  `);
  executable("open", '#!/bin/sh\nprintf "%s\\n" "$1" >> "$QA_ROOT/opened"');
  executable("sleep", '#!/bin/sh\nexec /bin/sleep 0.02');
  const child = spawn("/bin/zsh", [join(root, "启动软件.command")], {
    cwd: root,
    env: { ...process.env, QA_MODE: mode, QA_ROOT: root, QA_NODE: process.execPath, PORT: "4390" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const done = once(child, "exit");
  let output = "";
  child.stdout.on("data", s => output += s);
  child.stderr.on("data", s => output += s);
  const read = name => existsSync(join(root, name)) ? readFileSync(join(root, name), "utf8").trim() : "";
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) { child.kill("SIGTERM"); await done; }
    rmSync(root, { recursive: true, force: true });
  });
  return { child, done, read, output: () => output };
}

test("macOS launcher accepts only a ready matching product and preserves process ownership", { timeout: 30000, skip: !existsSync("/bin/zsh") }, async t => {
  await t.test("a slow child survives the former thirty-probe deadline, then Ctrl+C stops it", async t => {
    const run = await fixture(t, "cold");
    for (let i = 0; i < 700 && !run.read("opened") && run.child.exitCode === null; i++) await delay(20);
    assert.equal(run.read("opened"), "http://localhost:4390", run.output());
    assert.ok(Number(run.read("attempts")) >= 34);
    assert.match(run.output(), /iCloud/);
    run.child.kill("SIGINT");
    const [code] = await run.done;
    assert.equal(code, 130);
    assert.equal(run.read("stopped"), run.read("spawned"));
    assert.ok(run.read("spawned"));
  });
  for (const [mode, expected] of [["old", /v4\.4\.0.*v4\.5\.0/], ["foreign", /其他应用/], ["exit", /退出码 12/]]) {
    await t.test(mode, async t => {
      const run = await fixture(t, mode);
      assert.equal((await run.done)[0], 1);
      assert.match(run.output(), expected);
      assert.equal(run.read("opened"), "");
      if (mode === "exit") assert.ok(Number(run.read("attempts")) < 10);
      else assert.equal(run.read("spawned"), "");
    });
  }
  for (const mode of ["missing-asset", "no-module", "html-fallback", "wrong-bytes"]) {
    await t.test(mode, async t => {
      const run = await fixture(t, mode);
      assert.equal((await run.done)[0], 1);
      assert.match(run.output(), /前端资源不完整.*platform-dist/);
      assert.equal(run.read("attempts"), "1");
      assert.equal(run.read("opened"), "");
      assert.equal(run.read("spawned"), "");
    });
  }
  await t.test("existing matching service is reused when its web entry actually serves JavaScript", async t => {
    const run = await fixture(t, "warming");
    assert.equal((await run.done)[0], 0);
    assert.equal(run.read("opened"), "http://localhost:4390");
    assert.equal(run.read("attempts"), "5");
    assert.equal(run.read("spawned"), "");
  });
});
