import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
const port = 4392,
  base = `http://localhost:${port}`,
  storage = mkdtempSync(join(tmpdir(), "rv-api-"));
const child = spawn(process.execPath, ["server/index.mjs"], {
  env: { ...process.env, PORT: String(port), RV_STORAGE: storage },
  stdio: ["ignore", "pipe", "pipe"],
});
let log = "";
child.stderr.on("data", (v) => (log += v));
child.stdout.on("data", (v) => (log += v));
child.on("exit", (code) => { if (code) console.error("API fixture server exited:", log); });
async function call(path, method = "GET", body, ck = "", headers = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      "X-RV-Client": "web",
      Origin: base,
      ...(body instanceof FormData
        ? {}
        : body
          ? { "Content-Type": "application/json" }
          : {}),
      ...(ck ? { Cookie: ck } : {}),
      ...headers,
    },
    body:
      body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
  });
  let json;
  try {
    json = await response.json();
  } catch {
    json = null;
  }
  return {
    status: response.status,
    body: json,
    cookie: response.headers
      .getSetCookie()
      .map((v) => v.split(";")[0])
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
  "full-stack security, persistence, assets and actual worker experiment",
  async (t) => {
    try {
      for (let i = 0; i < 100; i++) {
        try {
          const r = await call("/api/v1/setup");
          if (r.status === 200) break;
        } catch {}
        await delay(100);
      }
      assert.equal((await call("/api/v1/me")).status, 401, log);
      const headers = (await fetch(base + "/api/v1/health")).headers;
      assert.ok(
        headers.get("content-security-policy").includes("wasm-unsafe-eval"),
      );
      assert.ok(
        headers
          .get("content-security-policy")
          .includes("connect-src 'self' blob:"),
      );
      assert.equal(headers.get("x-content-type-options"), "nosniff");
      const credentials = {
        name: "QA Admin",
        email: "admin@qa.invalid",
        password: "QA-Only-Password-2026!",
      };
      assert.equal(
        (await call("/api/v1/setup", "POST", credentials)).status,
        200,
      );
      assert.equal(
        (await call("/api/v1/setup", "POST", credentials)).status,
        409,
      );
      const login = await call("/api/auth/sign-in/email", "POST", credentials);
      assert.equal(login.status, 200, JSON.stringify(login.body));
      const ck = login.cookie;
      assert.ok(ck.includes("session_token"));
      const me = await call("/api/v1/me", "GET", null, ck);
      assert.equal(me.body.data.user.role, "admin");
      await t.test("origin and CSRF protections", async () => {
        assert.equal(
          (
            await call(
              "/api/v1/projects",
              "POST",
              { name: "x", domain: "warehouse" },
              ck,
              { Origin: "https://evil.invalid" },
            )
          ).status,
          403,
        );
        const r = await fetch(base + "/api/v1/projects", {
          method: "POST",
          headers: { Cookie: ck, "Content-Type": "application/json" },
          body: "{}",
        });
        assert.equal(r.status, 403);
      });
      await t.test(
        "registration is closed outside administrator control",
        async () => {
          assert.equal(
            (
              await call("/api/auth/sign-up/email", "POST", {
                name: "x",
                email: "x@qa.invalid",
                password: credentials.password,
              })
            ).status,
            403,
          );
        },
      );
      const p = (
        await call(
          "/api/v1/projects",
          "POST",
          {
            name: "Actual QA navigation",
            domain: "warehouse",
            description:
              "Temporary fixture. Server worker output, not fabricated.",
          },
          ck,
        )
      ).body.data;
      assert.ok(p.id);
      const scenario = (
        await call(
          "/api/v1/projects/" + p.id + "/scenarios",
          "POST",
          { name: "Global ordering fixture", config },
          ck,
        )
      ).body.data;
      assert.ok(scenario.id);
      await t.test("configuration validation", async () => {
        assert.equal(
          (
            await call(
              "/api/v1/projects/" + p.id + "/runs",
              "POST",
              { config: { ...config, device: "arm" } },
              ck,
            )
          ).status,
          422,
        );
        assert.equal(
          (
            await call(
              "/api/v1/projects/" + p.id + "/runs",
              "POST",
              { config: { ...config, margin: -1 } },
              ck,
            )
          ).status,
          422,
        );
        assert.equal(
          (
            await call(
              "/api/v1/projects/" + p.id + "/runs",
              "POST",
              {
                config: {
                  ...config,
                  goals: [{ id: "a", name: "outside", pos: [100, 0, 100] }],
                },
              },
              ck,
            )
          ).status,
          422,
        );
      });
      let asset;
      await t.test(
        "uploads reject false formats and preserve hashes",
        async () => {
          let f = new FormData();
          f.append("file", new Blob(["not glb"]), "broken.glb");
          assert.equal(
            (await call("/api/v1/projects/" + p.id + "/assets", "POST", f, ck))
              .status,
            422,
          );
          f = new FormData();
          f.append("file", new Blob(['{"source":"QA"}']), "fixture.json");
          const r = await call(
            "/api/v1/projects/" + p.id + "/assets",
            "POST",
            f,
            ck,
          );
          assert.equal(r.status, 201);
          asset = r.body.data;
          assert.equal(asset.hash.length, 64);
          assert.equal(
            (
              await call(
                "/api/v1/assets/" + asset.id + "/file",
                "GET",
                null,
                ck,
              )
            ).status,
            200,
          );
        },
      );
      await t.test(
        "real worker computes reproducible experiment and export",
        async () => {
          const submit = await call(
            "/api/v1/projects/" + p.id + "/runs",
            "POST",
            { name: "Actual server simulation", scenarioId: scenario.id },
            ck,
          );
          assert.equal(submit.status, 202, JSON.stringify(submit.body));
          let run;
          for (let i = 0; i < 300; i++) {
            run = (
              await call("/api/v1/runs/" + submit.body.data.id, "GET", null, ck)
            ).body.data;
            if (!["queued", "running"].includes(run.status)) break;
            await delay(100);
          }
          assert.equal(run.status, "completed", JSON.stringify(run));
          assert.equal(run.result.source, "server-worker");
          assert.equal(run.result.trajectory[0].t, 0);
          assert.equal(run.result.trajectory[0].distance, 0);
          assert.equal(
            run.result.trajectory.at(-1).distance,
            run.result.metrics.distance,
          );
          assert.ok(run.result.trajectory.length > 10);
          assert.ok(run.result.metrics.distance > 0);
          assert.ok(run.result.metrics.completed.length > 0);
          assert.equal(
            (await call("/api/v1/runs/" + run.id + "/export", "GET", null, ck))
              .body.data.result.metrics.distance,
            run.result.metrics.distance,
          );
        },
      );
      await t.test("role isolation and revocation", async () => {
        const account = {
          name: "Other Researcher",
          email: "other@qa.invalid",
          password: credentials.password,
        };
        const u = (await call("/api/v1/admin/users", "POST", account, ck)).body
          .data;
        const other = (await call("/api/auth/sign-in/email", "POST", account))
          .cookie;
        assert.equal(
          (await call("/api/v1/projects/" + p.id, "GET", null, other)).status,
          403,
        );
        assert.equal(
          (await call("/api/v1/admin/users", "GET", null, other)).status,
          403,
        );
        assert.equal(
          (
            await call(
              "/api/v1/assets/" + asset.id + "/file",
              "GET",
              null,
              other,
            )
          ).status,
          403,
        );
        await call(
          "/api/v1/projects/" + p.id + "/members",
          "PUT",
          { userId: u.id, permission: "viewer" },
          ck,
        );
        assert.equal(
          (await call("/api/v1/projects/" + p.id, "GET", null, other)).status,
          200,
        );
        assert.equal(
          (
            await call(
              "/api/v1/projects/" + p.id,
              "PATCH",
              { name: "denied" },
              other,
            )
          ).status,
          403,
        );
        await call(
          "/api/v1/projects/" + p.id + "/members",
          "PUT",
          { userId: u.id, permission: "editor" },
          ck,
        );
        assert.equal(
          (
            await call(
              "/api/v1/projects/" + p.id,
              "PATCH",
              { name: "Shared QA project" },
              other,
            )
          ).status,
          200,
        );
        assert.equal(
          (await call("/api/v1/projects/" + p.id, "DELETE", null, other))
            .status,
          403,
        );
        await call(
          "/api/v1/admin/users/" + u.id,
          "PATCH",
          { role: "viewer" },
          ck,
        );
        assert.equal(
          (await call("/api/v1/me", "GET", null, other)).status,
          401,
        );
        const viewer = (await call("/api/auth/sign-in/email", "POST", account))
          .cookie;
        assert.equal(
          (
            await call(
              "/api/v1/projects",
              "POST",
              { name: "denied", domain: "barn" },
              viewer,
            )
          ).status,
          403,
        );
      });
      await t.test(
        "relation verification persists actual server evidence",
        async () => {
          const c = {
            scene: "living",
            change: "anchor-moved",
            query: "找沙发和书柜之间的椅子",
            strategy: "joint",
            budget: 4,
            seed: 2026,
          };
          const r = await call(
            "/api/v1/projects/" + p.id + "/relation-checks",
            "POST",
            c,
            ck,
          );
          assert.equal(r.status, 201);
          assert.ok(r.body.data.result.run.steps.length > 0);
          assert.equal(r.body.data.result.run.strategy, "joint");
          assert.equal(
            (
              await call(
                "/api/v1/projects/" + p.id + "/relation-checks",
                "GET",
                null,
                ck,
              )
            ).body.data.length,
            1,
          );
          assert.equal(
            (
              await call(
                "/api/v1/projects/" + p.id + "/relation-checks",
                "POST",
                { ...c, query: "未知对象" },
                ck,
              )
            ).status,
            422,
          );
        },
      );
      await t.test("catalog evidence and audit persist", async () => {
        const c = (await call("/api/v1/catalog", "GET", null, ck)).body.data;
        assert.equal(
          c.datasets.filter((d) => d.status === "installed").length,
          1,
        );
        assert.ok(
          (await call("/api/v1/activity", "GET", null, ck)).body.data.some(
            (a) => a.action === "run.submit",
          ),
        );
      });
      await t.test("project deletion cascades stored records", async () => {
        assert.equal(
          (await call("/api/v1/projects/" + p.id, "DELETE", null, ck)).status,
          200,
        );
        assert.equal(
          (await call("/api/v1/assets/" + asset.id + "/file", "GET", null, ck))
            .status,
          404,
        );
      });
      await t.test(
        "example research creates real queued jobs once per account",
        async () => {
          const r = await call("/api/v1/examples", "POST", {}, ck);
          assert.equal(r.status, 201);
          assert.equal(r.body.data.created.length, 5);
          assert.equal(
            (await call("/api/v1/examples", "POST", {}, ck)).status,
            409,
          );
        },
      );
      await t.test(
        "local password recovery revokes sessions and accepts the replacement",
        async () => {
          const recovered = spawn(
            process.execPath,
            ["server/recover-password.mjs", credentials.email],
            {
              env: { ...process.env, RV_STORAGE: storage },
              stdio: ["pipe", "pipe", "pipe"],
            },
          );
          let text = "";
          recovered.stdout.on("data", (x) => (text += x));
          recovered.stderr.on("data", (x) => (text += x));
          recovered.stdin.end("QA-Recovery-Only-2026!\n");
          const code = await new Promise((resolve) =>
            recovered.on("exit", resolve),
          );
          assert.equal(code, 0, text);
          assert.equal((await call("/api/v1/me", "GET", null, ck)).status, 401);
          await delay(11000);
          /* Honor Better Auth's stricter sign-in window; do not weaken production limits for tests. */ assert.equal(
            (
              await call("/api/auth/sign-in/email", "POST", {
                email: credentials.email,
                password: "QA-Recovery-Only-2026!",
              })
            ).status,
            200,
          );
        },
      );
    } finally {
      child.kill("SIGTERM");
      await delay(400);
      rmSync(storage, { recursive: true, force: true });
    }
  },
  { timeout: 60000 },
);
