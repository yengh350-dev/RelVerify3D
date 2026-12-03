// Browser acceptance with a real, isolated account. The normal login and saved
// scenario, run, handover and replay routes all use the cookie from that login.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const fs = require("node:fs/promises"),
  assert = require("node:assert/strict"),
  { randomUUID } = require("node:crypto");
const { resolve, join } = require("node:path"),
  { tmpdir } = require("node:os"),
  { fork } = require("node:child_process"),
  { once } = require("node:events");
const { setTimeout: delay } = require("node:timers/promises");
(async () => {
  const root = process.env.RV_APP_ROOT || resolve(__dirname, ".."),
    store = await fs.mkdtemp(join(tmpdir(), "rv410-shift-ui-"));
  const port = process.env.RV_QA_PORT || "4897",
    base = "http://127.0.0.1:" + port;
  const service = fork(join(root, "server/index.mjs"), [], {
    cwd: root,
    env: {
      ...process.env,
      PORT: port,
      RV_STORAGE: store,
      RV_ORIGIN: base,
      RV_TEST_MODE: "0",
      RV_TEST_ENTRY: "0",
    },
    stdio: ["ignore", "ignore", "inherit", "ipc"],
  });
  const exit = once(service, "exit");
  let browser;
  try {
    for (let i = 0; i < 200; i++) {
      if (service.exitCode !== null) throw Error("service stopped");
      try {
        if ((await fetch(base + "/api/v1/health")).ok) break;
      } catch {}
      await delay(100);
    }
    browser = await chromium.launch({
      executablePath: process.env.CHROME_PATH,
      headless: true,
      args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    });
    const page = await browser.newPage({
        viewport: { width: 1440, height: 960 },
      }),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const headers = { "X-RV-Client": "web", Origin: base },
      post = (path, data) =>
        page.request.post(base + "/api/v1" + path, { headers, data });
    const get = async (path) => {
      const r = await page.request.get(base + "/api/v1" + path);
      assert.equal(r.status(), 200, await r.text());
      return (await r.json()).data;
    };
    const email = "shift@example.test",
      password = randomUUID() + "Z9!";
    assert.equal(
      (
        await post("/setup", { name: "独立排程验收", email, password })
      ).status(),
      200,
    );
    const login = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/auth/sign-in/email") &&
        r.request().method() === "POST",
    );
    await page.goto(base);
    await page.getByLabel("邮箱").fill(email);
    await page.locator("input[type=password]").fill(password);
    await page.getByRole("button", { name: "登录工作空间" }).click();
    assert.equal((await login).status(), 200);
    await page
      .getByRole("button", { name: "退出登录" })
      .waitFor({ state: "attached" });
    const r = await post("/projects", {
      name: "连续交接验收",
      domain: "warehouse",
    });
    assert.equal(r.status(), 201, await r.text());
    const project = (await r.json()).data;
    const { MISSION_TASKS } = await import(
      join(root, "dist/mission-catalog.js")
    );
    const cfg = MISSION_TASKS.find((t) => t.id === "wh-crossdock-merge").config;
    const scenario = await post("/projects/" + project.id + "/scenarios", {
      name: "双线交接原工单",
      config: cfg,
    });
    assert.equal(scenario.status(), 201, await scenario.text());
    const source = (await scenario.json()).data,
      original = await get("/scenarios/" + source.id);
    await page.goto(base + "/simulate?scenario=" + source.id);
    await page.getByRole("button", { name: "工况与校核", exact: true }).click();
    await page.getByLabel("校核方式").selectOption("itinerary");
    const editor = page.getByRole("region", { name: "连续工单校核" });
    const audit = editor.getByRole("button", { name: "校核连续工单" });
    const auditWork = async () => {
      const pending = page.waitForResponse(
        (r) =>
          r.url().endsWith("/simulation/preflight") &&
          r.request().method() === "POST",
      );
      await audit.click();
      const reply = await pending;
      assert.equal(reply.status(), 200, await reply.text());
      return (await reply.json()).data.itinerary;
    };
    // Move T3 before its required T2. A failed second leg may not supply a start pose for T2/tail.
    await editor.getByRole("button", { name: "上移 T3" }).click();
    const blocked = await auditWork();
    assert.equal(blocked.status, "blocked");
    assert.equal(blocked.firstUnfinishedId, "T3");
    assert.equal(blocked.legs[2].status, "skipped");
    assert.equal(blocked.legs[2].from_m, null);
    const apply = editor.getByRole("button", { name: "采用此工单顺序和净距" });
    assert.equal(await apply.count(), 0);
    await editor.getByRole("button", { name: "下移 T3" }).click();
    await editor.getByRole("button", { name: "上移 T2" }).click();
    const stations = ["T2", "T1", "T3", "T4"],
      service_s = [2.73, 0, 1.13, 0.5];
    await editor.getByLabel("T2 作业秒数").fill("121");
    assert.ok(await audit.isDisabled());
    for (const [i, id] of stations.entries())
      await editor.getByLabel(id + " 作业秒数").fill(String(service_s[i]));
    await page.getByLabel("额外包络半径 / mm").fill("50");
    const checked = await auditWork();
    assert.equal(checked.status, "verified");
    assert.deepEqual(checked.goalOrder, stations);
    assert.ok(Math.abs(checked.requiredClearance_m - 0.17) < 1e-9);
    assert.ok(Math.abs(checked.totalRequiredService_s - 4.36) < 1e-8);
    assert.ok(checked.legs.every((l) => l.status === "verified"));
    await editor.getByLabel("查看路段").selectOption("1");
    await editor.getByRole("img", { name: "已核实路线 T2 到 T1" }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    const saveFile = async (el) => {
      const ready = page.waitForEvent("download");
      await el.click();
      return JSON.parse(await fs.readFile(await (await ready).path(), "utf8"));
    };
    const exported = await saveFile(
      editor.getByRole("button", { name: "导出连续校核" }),
    );
    assert.deepEqual(exported.itinerary, checked);
    if (process.env.RV_QA_SCREENSHOTS) {
      await fs.mkdir(process.env.RV_QA_SCREENSHOTS, { recursive: true });
      await editor
        .locator(".itinerary-result")
        .screenshot({
          path: join(process.env.RV_QA_SCREENSHOTS, "itinerary-mobile.png"),
          style: ".sim-controls-heading {position:static !important}",
        });
    }
    await apply.click();
    await page.getByRole("button", { name: "另存为", exact: true }).click();
    await page.waitForURL(
      (u) =>
        u.searchParams.has("scenario") &&
        u.searchParams.get("scenario") !== source.id,
    );
    const sid = new URL(page.url()).searchParams.get("scenario"),
      saved = await get("/scenarios/" + sid);
    assert.deepEqual(
      saved.config.goals.map((g) => g.id),
      stations,
    );
    assert.deepEqual(
      saved.config.goals.map((g) => g.service_s),
      service_s,
    );
    assert.equal(saved.config.ordering, "listed");
    assert.equal(saved.config.margin, 0.17);
    assert.deepEqual(await get("/scenarios/" + source.id), original);
    await page.reload();
    const storedButton = page.getByRole("button", {
      name: "保存修改",
      exact: true,
    });
    await storedButton.waitFor();
    assert.ok(
      await storedButton.isDisabled(),
      "unmodified saved order should be clean",
    );
    const posted = page.waitForRequest(
      (r) => /\/projects\/[^/]+\/runs$/.test(r.url()) && r.method() === "POST",
    );
    await page
      .getByRole("button", { name: "提交服务端实验", exact: true })
      .click();
    const runRequest = (await posted).postDataJSON();
    await page.waitForURL(
      (u) => u.pathname === "/experiments" && !!u.searchParams.get("run"),
    );
    const id = new URL(page.url()).searchParams.get("run");
    let run;
    for (let i = 0; i < 150; i++) {
      run = await get("/runs/" + id);
      if (!["queued", "running"].includes(run.status)) break;
      await delay(100);
    }
    assert.equal(run.status, "completed", run.error);
    assert.deepEqual(run.result.metrics.completed, stations);
    assert.deepEqual(
      run.result.metrics.handovers.map((l) => l.toId),
      stations,
    );
    assert.equal(run.config.ordering, "listed");
    await page.reload();
    await page
      .getByText("逐站交接记录 · 各站交接已核对", { exact: true })
      .click();
    const evidence = page.locator(".handover-record");
    const report = await saveFile(
      evidence.getByRole("button", { name: "导出交接记录" }),
    );
    assert.equal(report.runId, id);
    assert.equal(report.status, "verified");
    assert.deepEqual(report.configured, stations);
    assert.deepEqual(
      report.rows.map((l) => l.toId),
      stations,
    );
    report.rows.forEach((leg, i) => {
      assert.ok(Math.abs(leg.served_s - service_s[i]) < 1e-7);
      assert.equal(leg.required_s, service_s[i]);
      assert.equal(leg.complete, true);
      if (i) {
        assert.deepEqual(leg.start_m, report.rows[i - 1].end_m);
        assert.equal(leg.start_s, report.rows[i - 1].end_s);
      }
    });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    if (process.env.RV_QA_SCREENSHOTS)
      await evidence.screenshot({
        path: join(process.env.RV_QA_SCREENSHOTS, "handovers-mobile.png"),
      });
    await evidence.getByRole("link", { name: "查看轨迹帧" }).nth(1).click();
    await page.waitForURL((u) => u.searchParams.get("replay") === id);
    await page.getByRole("heading", { name: "实验轨迹回放" }).waitFor();
    const replay_s = Number(new URL(page.url()).searchParams.get("time"));
    assert.ok(replay_s > 0 && replay_s <= report.rows[1].end_s + 1e-8);
    assert.deepEqual(runRequest.config, saved.config);
    assert.equal(runRequest.scenarioId, sid);
    assert.equal(run.scenarioId, sid);
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({
        normalLogin: true,
        catalog: "wh-crossdock-merge",
        blockedGoal: blocked.firstUnfinishedId,
        successorSkipped: true,
        persistedOrder: stations,
        persistedDwell_s: service_s,
        requiredMargin_m: saved.config.margin,
        sourceUnchanged: true,
        savedScenarioLinked: true,
        cleanAfterReload: true,
        runResult: run.result.metrics.status,
        recordStatus: report.status,
        measuredDwell_s: report.rows.map((l) => +l.served_s.toFixed(6)),
        replay_s,
        workorderExported: true,
        handoverExported: true,
        mobileWidth: 390,
        pageErrors: errors,
      }),
    );
  } finally {
    try {
      await browser?.close();
    } finally {
      service.kill("SIGTERM");
      await exit;
      await fs.rm(store, { recursive: true, force: true });
    }
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
