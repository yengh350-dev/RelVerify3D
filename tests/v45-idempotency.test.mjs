import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";

test("experiment submissions remain atomic, replayable and permission-scoped", { timeout: 60000 }, async t => {
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  const base = `http://127.0.0.1:${port}`;
  const storage = mkdtempSync(join(tmpdir(), "rv-run-receipts-"));
  let child, inspector, admin;
  async function start() {
    child = spawn(process.execPath, ["server/index.mjs"], {
      env: { ...process.env, PORT: String(port), RV_ORIGIN: base, RV_STORAGE: storage, RV_TEST_MODE: "0" },
      stdio: ["ignore", "ignore", "pipe"],
    });
    let log = "";
    child.stderr.on("data", bytes => log += bytes);
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) break;
      try { if ((await fetch(base + "/api/v1/health")).ok) return; } catch {}
      await delay(100);
    }
    throw new Error("API did not start: " + log);
  }
  async function stop() {
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const exit = once(child, "exit");
    child.kill("SIGTERM");
    await exit;
  }
  async function call(path, body, { key, cookie = admin, method = "POST" } = {}) {
    const response = await fetch(base + path, {
      method,
      headers: {
        Origin: base, "X-RV-Client": "web",
        ...(cookie ? { Cookie: cookie } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(key === undefined ? {} : { "Idempotency-Key": key }),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return {
      status: response.status, body: await response.json(),
      replayed: response.headers.get("Idempotency-Replayed"),
      cookie: response.headers.getSetCookie().map(value => value.split(";")[0]).join("; "),
    };
  }
  function accepted(result) {
    assert.equal(result.status, 202, JSON.stringify(result.body));
    return result.body.data;
  }
  const key = "e31ad3df-1946-4811-8e40-42256c417748";
  const config = { domain: "warehouse", device: "robot", ordering: "exact" };
  const body = { name: "Run A", config };
  const batch = { ...body, orderings: ["euclidean", "exact"] };
  try {
    await start();
    const credentials = { name: "Admin QA", email: "idem-admin@example.test", password: "RelVerify-Local-QA-2026!" };
    assert.equal((await call("/api/v1/setup", credentials)).status, 200);
    const login = await call("/api/auth/sign-in/email", credentials);
    assert.equal(login.status, 200);
    admin = login.cookie;
    const makeProject = async name => {
      const result = await call("/api/v1/projects", { name, domain: "warehouse" });
      assert.equal(result.status, 201);
      return result.body.data.id;
    };
    const projectId = await makeProject("Atomic submission");
    const path = `/api/v1/projects/${projectId}/runs`;
    inspector = new DatabaseSync(join(storage, "platform.sqlite"));
    inspector.exec("PRAGMA busy_timeout=5000");
    const count = table => inspector.prepare(`SELECT count(*) AS n FROM ${table} WHERE projectId=?`).get(projectId).n;
    let firstData, batchData;

    await t.test("parallel sends, reordered object keys and changed payload", async () => {
      const requests = await Promise.all(Array.from({ length: 5 }, () => call(path, body, { key })));
      assert.equal(requests.filter(r => r.replayed === null).length, 1);
      assert.equal(requests.filter(r => r.replayed === "true").length, 4);
      firstData = accepted(requests[0]);
      for (const result of requests) assert.deepEqual(accepted(result), firstData);
      const reordered = { config: { ordering: "exact", device: "robot", domain: "warehouse" }, name: "Run A" };
      assert.deepEqual(accepted(await call(path, reordered, { key })), firstData);
      const changed = await call(path, { ...body, name: "Run B" }, { key });
      assert.equal(changed.status, 409);
      assert.equal(changed.body.error.code, "IDEMPOTENCY_CONFLICT");
      assert.equal(count("runs"), 1);
      assert.equal(count("run_receipts"), 1);
      assert.equal(inspector.prepare("SELECT COUNT(*) AS n FROM audit WHERE projectId=? AND action='run.submit'").get(projectId).n, 1);
    });
    await t.test("batch returns the same ordered run IDs and has its own key namespace", async () => {
      const [a, b] = await Promise.all([call(path + "/batch", batch, { key }), call(path + "/batch", batch, { key })]);
      batchData = accepted(a);
      assert.deepEqual(accepted(b), batchData);
      assert.equal(batchData.runIds.length, 2);
      assert.equal(new Set([firstData.id, ...batchData.runIds]).size, 3);
      const changed = await call(path + "/batch", { ...batch, orderings: [...batch.orderings].reverse() }, { key });
      assert.equal(changed.status, 409);
      assert.equal(count("runs"), 3);
    });
    await t.test("receipt storage failure rolls back the complete batch and allows retry", async () => {
      const before = [count("runs"), count("audit"), count("run_receipts")];
      inspector.exec("CREATE TRIGGER qa_receipt_fault BEFORE INSERT ON run_receipts WHEN NEW.requestKey='try-again' BEGIN SELECT RAISE(ABORT, 'simulated write failure'); END");
      try {
        assert.equal((await call(path + "/batch", batch, { key: "try-again" })).status, 500);
        assert.deepEqual([count("runs"), count("audit"), count("run_receipts")], before);
      } finally {
        inspector.exec("DROP TRIGGER qa_receipt_fault");
      }
      assert.equal(accepted(await call(path + "/batch", batch, { key: "try-again" })).runIds.length, 2);
    });
    await t.test("another project or editor can use the same key; revoked writers cannot replay", async () => {
      const other = await makeProject("Independent scope");
      assert.notEqual(accepted(await call(`/api/v1/projects/${other}/runs`, body, { key })).id, firstData.id);
      const account = { ...credentials, name: "Editor QA", email: "idem-editor@example.test" };
      const user = await call("/api/v1/admin/users", account);
      assert.equal(user.status, 201);
      const editor = await call("/api/auth/sign-in/email", account);
      assert.equal(editor.status, 200);
      const members = `/api/v1/projects/${projectId}/members`;
      const role = permission => call(members, { userId: user.body.data.id, permission }, { method: "PUT" });
      assert.equal((await call(path, body, { key, cookie: editor.cookie })).status, 403);
      assert.equal((await role("editor")).status, 200);
      const owned = accepted(await call(path, body, { key, cookie: editor.cookie }));
      assert.notEqual(owned.id, firstData.id);
      assert.deepEqual(accepted(await call(path, body, { key, cookie: editor.cookie })), owned);
      assert.equal((await role("viewer")).status, 200);
      assert.equal((await call(path, body, { key, cookie: editor.cookie })).status, 403);
      assert.equal((await call(path, body, { key, cookie: "" })).status, 401);
    });
    await t.test("unkeyed legacy clients, key validation and rejected submissions", async () => {
      const before = count("run_receipts");
      assert.notEqual(accepted(await call(path, body)).id, accepted(await call(path, body)).id);
      for (const invalid of ["", "bad,key", "x".repeat(129)]) {
        const result = await call(path, body, { key: invalid });
        assert.equal(result.status, 422);
        assert.equal(result.body.error.code, "INVALID_IDEMPOTENCY_KEY");
      }
      assert.equal((await call(path, { config: {} }, { key: "correctable" })).status, 422);
      assert.equal(count("run_receipts"), before);
      accepted(await call(path, body, { key: "correctable" }));
    });
    await t.test("saved scenario edits and deletion do not change an accepted submission", async () => {
      const scene = await call(`/api/v1/projects/${projectId}/scenarios`, { name: "Source scene", config });
      assert.equal(scene.status, 201);
      const scenarioId = scene.body.data.id;
      const submit = () => call(path, { scenarioId }, { key: "snapshot" });
      const acceptedScene = accepted(await submit());
      assert.equal((await call(`/api/v1/scenarios/${scenarioId}`, { name: "Changed", config: { ...config, speed: 0.5 } }, { method: "PATCH" })).status, 200);
      assert.deepEqual(accepted(await submit()), acceptedScene);
      assert.equal((await call(`/api/v1/scenarios/${scenarioId}`, null, { method: "DELETE" })).status, 200);
      assert.deepEqual(accepted(await submit()), acceptedScene);
    });
    await t.test("a new server process recovers original snapshots; project deletion cleans receipts", async () => {
      const before = count("runs");
      await stop();
      await start();
      const repeated = await call(path, body, { key });
      assert.equal(repeated.replayed, "true");
      assert.deepEqual(accepted(repeated), firstData);
      assert.deepEqual(accepted(await call(path + "/batch", batch, { key })), batchData);
      assert.equal(count("runs"), before);
      assert.equal((await call(`/api/v1/projects/${projectId}`, null, { method: "DELETE" })).status, 200);
      assert.equal(count("run_receipts"), 0);
    });
  } finally {
    inspector?.close();
    await stop();
    rmSync(storage, { recursive: true, force: true });
  }
});
