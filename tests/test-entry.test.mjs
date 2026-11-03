import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { DatabaseSync } from "node:sqlite";
import { request } from "node:http";

const port = 4396, base = `http://localhost:${port}`;
const storage = mkdtempSync(join(tmpdir(), "rv-local-entry-"));
let child;
async function start(extra = {}) {
  child = spawn(process.execPath, ["server/index.mjs"], {
    env: { ...process.env, PORT: String(port), RV_ORIGIN: base,
      RV_STORAGE: storage, RV_TEST_PORT: String(port + 1), ...extra },
    stdio: "ignore",
  });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(base + "/api/v1/health")).ok) return; } catch {}
    await delay(100);
  }
  throw new Error("Main service did not start");
}
async function stop() {
  if (child.exitCode !== null) return;
  const exited = new Promise(resolve => child.once("exit", resolve));
  child.kill("SIGTERM");
  await exited;
}
async function call(url, method = "GET", data, headers = {}) {
  const response = await fetch(url, { method,
    headers: { "X-RV-Client": "web", Origin: new URL(url).origin,
      ...(data ? { "Content-Type": "application/json" } : {}), ...headers },
    body: data ? JSON.stringify(data) : undefined });
  return { status: response.status, body: await response.json() };
}
test("passwordless entry is local, isolated, persistent and can be disabled", async () => {
  try {
    await start();
    assert.equal((await call(base + "/api/v1/me")).status, 401);
    assert.equal((await call(base + "/api/v1/setup")).body.data.testEntry, true);
    for (const headers of [
      { Origin: "https://untrusted.invalid" },
      { "X-Forwarded-For": "203.0.113.1" },
      { "X-RV-Client": "" },
    ]) assert.equal((await call(base + "/api/v1/test/enter", "POST", null, headers)).status, 403, JSON.stringify(headers));
    const hostileHost = await new Promise((resolve, reject) => {
      const req = request(base + "/api/v1/test/enter", { method: "POST",
        headers: { Host: "untrusted.invalid", Origin: base, "X-RV-Client": "web" } },
        res => { res.resume(); resolve(res.statusCode); });
      req.on("error", reject); req.end();
    });
    assert.equal(hostileHost, 403);
    const entered = await call(base + "/api/v1/test/enter", "POST");
    assert.equal(entered.status, 200, JSON.stringify(entered.body));
    const target = entered.body.data.url;
    assert.equal(target, `http://localhost:${port + 1}`);
    assert.equal((await call(target + "/api/v1/setup")).body.data.required, false);
    const me = (await call(target + "/api/v1/me")).body.data;
    assert.equal(me.testMode, true);
    assert.equal(me.user.name, "本地测试");
    assert.equal(me.returnUrl, base);
    const created = await call(target + "/api/v1/projects", "POST", {
      name: "Isolated test project", domain: "warehouse" });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal((await call(target + "/api/v1/projects")).body.data.length, 1);
    assert.equal((await call(base + "/api/v1/me")).status, 401);
    assert.equal((await call(base + "/api/v1/setup")).body.data.required, true);
    const db = new DatabaseSync(join(storage, "platform.sqlite"), { readOnly: true });
    assert.equal(db.prepare("SELECT count(*) n FROM user").get().n, 0);
    assert.equal(db.prepare("SELECT count(*) n FROM projects").get().n, 0);
    db.close();
    assert.equal((await call(target + "/api/v1/me", "GET", null,
      { "X-Forwarded-For": "203.0.113.1" })).status, 403);
    assert.equal((await call(base + "/api/v1/test/enter", "POST")).body.data.url, target);
    await stop();
    await start();
    const reopened = await call(base + "/api/v1/test/enter", "POST");
    assert.equal(reopened.status, 200);
    assert.equal((await call(target + "/api/v1/projects")).body.data[0].id, created.body.data.id);
    await stop();
    await start({ RV_TEST_ENTRY: "0" });
    assert.equal((await call(base + "/api/v1/setup")).body.data.testEntry, false);
    assert.equal((await call(base + "/api/v1/test/enter", "POST")).status, 403);
  } finally {
    if (child) await stop();
    rmSync(storage, { recursive: true, force: true });
  }
});
