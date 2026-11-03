import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { DatabaseSync } from "node:sqlite";
const port = 4408,
  base = `http://localhost:${port}`;
const storage = mkdtempSync(join(tmpdir(), "rv-research-api-"));
const child = spawn(process.execPath, ["server/index.mjs"], {
  env: {
    ...process.env,
    PORT: String(port),
    RV_ORIGIN: base,
    RV_STORAGE: storage,
    RV_TEST_MODE: "0",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let log = "";
child.stdout.on("data", (b) => (log += b));
child.stderr.on("data", (b) => (log += b));
async function call(path, method = "GET", body, cookie = "") {
  const r = await fetch(base + path, {
    method,
    headers: {
      Origin: base,
      "X-RV-Client": "web",
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return {
    status: r.status,
    body: await r.json(),
    cookie: r.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; "),
  };
}
const config = {
  domain: "warehouse",
  device: "robot",
  speed: 1,
  margin: 0.12,
  ordering: "optimal",
  dynamic: false,
  mapId: 0,
};
test(
  "research workflow API preserves evidence, project scope and recoverable examples",
  async (t) => {
    try {
      for (let i = 0; i < 100; i++) {
        try {
          if ((await call("/api/v1/health")).status === 200) break;
        } catch {}
        await delay(100);
      }
      const credentials = {
        name: "Research API QA",
        email: "research-api@qa.invalid",
        password: "Research-QA-Only-2026!",
      };
      assert.equal(
        (await call("/api/v1/setup", "POST", credentials)).status,
        200,
        log,
      );
      const cookie = (
        await call("/api/auth/sign-in/email", "POST", credentials)
      ).cookie;
      const makeProject = async (name) =>
        (
          await call(
            "/api/v1/projects",
            "POST",
            { name, domain: "warehouse" },
            cookie,
          )
        ).body.data;
      const p = await makeProject("Target project"),
        other = await makeProject("Newer project");
      assert.equal(p.canEdit, true);
      assert.equal(p.canManage, true);
      const scenario = (
        await call(
          `/api/v1/projects/${p.id}/scenarios`,
          "POST",
          { name: "Saved conditions", config },
          cookie,
        )
      ).body.data;
      await t.test(
        "scene deep links are scoped; explicit run snapshots retain their source",
        async () => {
          const fetched = await call(
            `/api/v1/scenarios/${scenario.id}`,
            "GET",
            null,
            cookie,
          );
          assert.equal(fetched.body.data.projectId, p.id);
          const mismatch = await call(
            `/api/v1/projects/${other.id}/runs`,
            "POST",
            { scenarioId: scenario.id },
            cookie,
          );
          assert.equal(mismatch.status, 422);
          assert.equal(mismatch.body.error.code, "PROJECT_MISMATCH");
        },
      );
      await t.test(
        "ground goals and unsupported strategies are rejected before a run is recorded",
        async () => {
          const before = (
            await call(`/api/v1/runs?projectId=${p.id}`, "GET", null, cookie)
          ).body.meta.total;
          const invalid = await call(
            `/api/v1/projects/${p.id}/runs`,
            "POST",
            {
              config: {
                ...config,
                goals: [{ id: "T1", name: "Wrong height", pos: [-9, 20, 1] }],
              },
            },
            cookie,
          );
          assert.equal(invalid.status, 422);
          assert.equal(invalid.body.error.code, "GROUND_HEIGHT_MISMATCH");
          for (const c of [
            {
              ...config,
              domain: "workcell",
              device: "arm",
              ordering: "optimal",
            },
            { ...config, domain: "campus", device: "car", ordering: "optimal" },
          ])
            assert.equal(
              (
                await call(
                  `/api/v1/projects/${p.id}/runs`,
                  "POST",
                  { config: c },
                  cookie,
                )
              ).status,
              422,
            );
          assert.equal(
            (await call(`/api/v1/runs?projectId=${p.id}`, "GET", null, cookie))
              .body.meta.total,
            before,
          );
          const normalized = await call(
            `/api/v1/projects/${p.id}/scenarios`,
            "POST",
            {
              name: "Height tolerance",
              config: {
                ...config,
                goals: [
                  { id: "T1", name: "Rounded height", pos: [-9, 0.3505, 1] },
                ],
              },
            },
            cookie,
          );
          assert.equal(normalized.status, 201);
          assert.equal(normalized.body.data.config.goals[0].pos[1], 0.35);
        },
      );
      let batch;
      await t.test(
        "strategy batch is atomic and uses one explicit normalized configuration",
        async () => {
          batch = await call(
            `/api/v1/projects/${p.id}/runs/batch`,
            "POST",
            {
              config: { ...config, speed: 0.75 },
              scenarioId: scenario.id,
              name: "Matched conditions",
              orderings: ["euclidean", "exact", "optimal"],
            },
            cookie,
          );
          assert.equal(batch.status, 202, JSON.stringify(batch.body));
          assert.equal(batch.body.data.runIds.length, 3);
          const configs = batch.body.data.runs.map((r) => {
            const c = { ...r.config };
            delete c.ordering;
            return c;
          });
          assert.deepEqual(configs[0], configs[1]);
          assert.deepEqual(configs[1], configs[2]);
          assert.equal(configs[0].speed, 0.75);
          assert.ok(
            batch.body.data.runs.every((r) => r.scenarioId === scenario.id),
          );
          for (const orderings of [
            ["euclidean", "learned"],
            ["exact", "exact"],
          ]) {
            const rejected = await call(
              `/api/v1/projects/${p.id}/runs/batch`,
              "POST",
              { config, orderings },
              cookie,
            );
            assert.equal(rejected.status, 422);
          }
          assert.equal(
            (
              await call(
                `/api/v1/projects/${p.id}/runs/batch`,
                "POST",
                {
                  config: {
                    ...config,
                    domain: "campus",
                    device: "car",
                    ordering: "exact",
                  },
                  orderings: ["exact", "euclidean"],
                },
                cookie,
              )
            ).status,
            422,
          );
          assert.equal(
            (await call(`/api/v1/runs?projectId=${p.id}`, "GET", null, cookie))
              .body.meta.total,
            3,
          );
          for (let i = 0; i < 100; i++) {
            const rows = (
              await call(`/api/v1/runs?projectId=${p.id}`, "GET", null, cookie)
            ).body.data;
            if (rows.every((r) => !["queued", "running"].includes(r.status)))
              break;
            await delay(100);
          }
          const rows = (
            await call(`/api/v1/runs?projectId=${p.id}`, "GET", null, cookie)
          ).body.data;
          assert.ok(rows.every((r) => r.status === "completed"));
          assert.ok(
            rows.every((r) =>
              /^[a-f0-9]{64}$/.test(r.result.world.geometryHash),
            ),
          );
          assert.equal(
            new Set(rows.map((r) => r.result.world.geometryHash)).size,
            1,
          );
          assert.ok(
            rows.every((r) => /^[a-f0-9]{64}$/.test(r.result.engineVersion)),
          );
          assert.equal(
            new Set(rows.map((r) => r.result.engineVersion)).size,
            1,
          );
          assert.ok(
            rows.every((r) => !r.result.trajectory && !r.result.telemetry),
          );
          const detail = (
            await call(`/api/v1/projects/${p.id}`, "GET", null, cookie)
          ).body.data;
          assert.ok(detail.runs.every((r) => r.result.metrics.distance > 0));
          assert.ok(
            detail.runs.every(
              (r) => r.result.world.geometryHash && r.result.engine,
            ),
          );
        },
      );
      await t.test(
        "short concurrent database writes wait instead of failing the user request",
        async () => {
          const locker = spawn(
            process.execPath,
            [
              "--input-type=module",
              "-e",
              `
        import { DatabaseSync } from 'node:sqlite';
        const db = new DatabaseSync(process.argv[1]);
        db.exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE');
        process.send({locked:true});
        setTimeout(()=>{db.exec('COMMIT');db.close();process.exit(0);},250);
      `,
              join(storage, "platform.sqlite"),
            ],
            { stdio: ["ignore", "ignore", "ignore", "ipc"] },
          );
          await new Promise((resolve, reject) => {
            locker.once("message", resolve);
            locker.once("error", reject);
          });
          const saved = await call(
            `/api/v1/projects/${p.id}`,
            "PATCH",
            { description: "Saved after competing local writer" },
            cookie,
          );
          assert.equal(saved.status, 200, JSON.stringify(saved.body));
          assert.equal(
            saved.body.data.description,
            "Saved after competing local writer",
          );
          if (locker.exitCode === null)
            await new Promise((resolve) => locker.once("exit", resolve));
        },
      );
      await t.test(
        "server filters before pagination, retains older projects and literal search",
        async () => {
          const db = new DatabaseSync(join(storage, "platform.sqlite"));
          try {
            const insert = db.prepare(
              "INSERT INTO runs(id,projectId,name,status,config,createdAt) VALUES(?,?,?,'completed',?,?)",
            );
            db.exec("BEGIN");
            for (let i = 0; i < 205; i++)
              insert.run(
                `fixture-${i}`,
                other.id,
                i === 204 ? "Literal%Query" : `Filler ${i}`,
                JSON.stringify(config),
                `2099-01-01T00:${String(Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}.000Z`,
              );
            db.exec("COMMIT");
          } finally {
            db.close();
          }
          const all = await call("/api/v1/runs", "GET", null, cookie);
          assert.equal(all.body.data.length, 200);
          const target = await call(
            `/api/v1/runs?projectId=${p.id}&page=1&limit=25`,
            "GET",
            null,
            cookie,
          );
          assert.equal(target.body.data.length, 3);
          assert.equal(target.body.meta.total, 3);
          const second = await call(
            `/api/v1/runs?projectId=${other.id}&page=2&limit=25`,
            "GET",
            null,
            cookie,
          );
          assert.equal(second.body.data.length, 25);
          assert.deepEqual(second.body.meta, {
            page: 2,
            limit: 25,
            total: 205,
            pages: 9,
          });
          assert.equal(
            (
              await call(
                `/api/v1/runs?projectId=${other.id}&q=%25`,
                "GET",
                null,
                cookie,
              )
            ).body.meta.total,
            1,
          );
          assert.equal(
            (await call("/api/v1/runs?page=0", "GET", null, cookie)).status,
            422,
          );
        },
      );
      await t.test(
        "effective permissions match project scope and global readonly policy",
        async () => {
          const account = {
            name: "QA Reader",
            email: "reader-research@qa.invalid",
            password: credentials.password,
          };
          const user = (
            await call("/api/v1/admin/users", "POST", account, cookie)
          ).body.data;
          let readerCookie = (
            await call("/api/auth/sign-in/email", "POST", account)
          ).cookie;
          assert.equal(
            (
              await call(
                `/api/v1/scenarios/${scenario.id}`,
                "GET",
                null,
                readerCookie,
              )
            ).status,
            403,
          );
          await call(
            `/api/v1/projects/${p.id}/members`,
            "PUT",
            { userId: user.id, permission: "editor" },
            cookie,
          );
          let project = (
            await call(`/api/v1/projects/${p.id}`, "GET", null, readerCookie)
          ).body.data;
          assert.equal(project.canEdit, true);
          assert.equal(project.canManage, false);
          await call(
            `/api/v1/admin/users/${user.id}`,
            "PATCH",
            { role: "viewer" },
            cookie,
          );
          readerCookie = (
            await call("/api/auth/sign-in/email", "POST", account)
          ).cookie;
          project = (
            await call(`/api/v1/projects/${p.id}`, "GET", null, readerCookie)
          ).body.data;
          assert.equal(project.canEdit, false);
          assert.equal(project.canManage, false);
          assert.equal(
            (
              await call(
                `/api/v1/runs?projectId=${other.id}`,
                "GET",
                null,
                readerCookie,
              )
            ).status,
            403,
          );
          assert.equal(
            (
              await call(
                `/api/v1/projects/${p.id}/runs/batch`,
                "POST",
                { config, orderings: ["exact", "optimal"] },
                readerCookie,
              )
            ).status,
            403,
          );
        },
      );
      await t.test(
        "examples can be recreated once every previous example project is deleted",
        async () => {
          const imported = await call("/api/v1/examples", "POST", {}, cookie);
          assert.equal(imported.status, 201);
          assert.equal(
            (await call("/api/v1/examples", "POST", {}, cookie)).status,
            409,
          );
          for (const pid of new Set(
            imported.body.data.created.map((r) => r.projectId),
          ))
            assert.equal(
              (await call(`/api/v1/projects/${pid}`, "DELETE", null, cookie))
                .status,
              200,
            );
          assert.equal(
            (await call("/api/v1/examples", "POST", {}, cookie)).status,
            201,
          );
        },
      );
    } finally {
      child.kill("SIGTERM");
      await new Promise((resolve) => {
        if (child.exitCode !== null) resolve();
        else child.once("exit", resolve);
      });
      rmSync(storage, { recursive: true, force: true });
    }
  },
  { timeout: 60000 },
);
