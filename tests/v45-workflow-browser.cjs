// Run with a local Chrome and Playwright. Each run creates a new, temporary database.
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const {fork} = require("node:child_process");
const {once} = require("node:events");
const {tmpdir} = require("node:os");
const {join, resolve} = require("node:path");

async function main() {
  const storage = await fs.mkdtemp(join(tmpdir(), "rv45-browser-"));
  const root = resolve(__dirname, "..");
  const port = Number(process.env.RV_QA_PORT || 4487);
  const base = "http://127.0.0.1:" + port;
  const service = fork(join(root, "server/index.mjs"), [], {
    cwd: root, env: {...process.env, PORT: String(port), RV_ORIGIN: base, RV_STORAGE: storage, RV_TEST_MODE: "1"},
    stdio: ["ignore", "ignore", "inherit", "ipc"],
  });
  const exited = once(service, "exit");
  let browser;
  try {
    await Promise.race([once(service, "message", {signal: AbortSignal.timeout(45000)}), exited.then(() => {throw Error("Service exited before ready")})]);
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true,
      args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
    const page = await browser.newPage({viewport: {width: 1440, height: 920}});
    page.setDefaultTimeout(45000);
    const sceneDownloads = [], listPaths = [], pageErrors = [], compactRequests = [], fullRequests = [];
    page.on("pageerror", e => pageErrors.push(e.message));
    page.on("request", req => {
      const url = new URL(req.url());
      if (["/data/barn-maps.json", "/data/cost-model.json"].includes(url.pathname)) sceneDownloads.push(url.pathname);
      if (url.pathname === "/api/v1/runs") listPaths.push(url.search);
      if (/^\/api\/v1\/runs\/[^/]+$/.test(url.pathname)) {
        (url.searchParams.get("view") === "comparison" ? compactRequests : fullRequests).push(url.pathname);
      }
    });
    await page.goto(base + "/experiments");
    await page.getByRole("heading", {name:"尚未选择当前项目"}).waitFor();
    assert.equal(listPaths.length, 0, "Empty current-project scope requested an unfiltered list");
    await page.getByRole("button", {name:"查看所有可访问项目"}).click();
    await page.getByText("尚未提交实验", {exact:true}).waitFor();
    const projectResponse = await page.request.post(base + "/api/v1/projects", {headers:{"X-RV-Client":"web"},
      data:{name:"Factory workflow",domain:"warehouse"}});
    assert.equal(projectResponse.status(), 201);
    const project = (await projectResponse.json()).data;
    await page.goto(base + "/simulate");
    await page.locator(".world-canvas canvas").waitFor();
    await page.getByText(project.name, {exact: true}).last().waitFor();
    const single = page.getByRole("button",{name:"提交服务端实验",exact:true});
    const path = base + "/api/v1/projects/" + project.id + "/runs";
    const keys = [];
    let acceptedId;
    await page.route(path, async route => {
      keys.push(route.request().headers()["idempotency-key"]);
      if (keys.length !== 1) return route.continue();
      const accepted = await route.fetch();
      assert.equal(accepted.status(), 202);
      acceptedId = (await accepted.json()).data.id;
      await route.abort("failed");
    });
    await single.click();
    await page.getByText(/尚未收到提交回执/).waitFor();
    await page.reload();
    await single.click();
    await page.waitForURL(url => url.searchParams.get("run") === acceptedId);
    const rows = async () => (await (await page.request.get(base + "/api/v1/runs?projectId=" + project.id)).json()).data;
    assert.equal((await rows()).length, 1);
    assert.ok(keys[0]);
    assert.equal(keys[0], keys[1]);
    await page.goto(base + "/simulate");
    await single.click();
    await page.waitForURL(url => url.pathname === "/experiments" && url.searchParams.has("run"));
    assert.notEqual(keys[2], keys[0]);
    assert.equal((await rows()).length, 2);

    await page.goto(base + "/simulate");
    const fullStart = fullRequests.length;
    await page.getByRole("button",{name:"提交策略对照",exact:true}).click();
    await page.getByRole("heading",{name:"满足同条件策略对照"}).waitFor();
    const ids = new URL(page.url()).searchParams.get("compare").split(",");
    assert.equal(ids.length, 3);
    assert.ok(compactRequests.length >= 3);
    assert.equal(fullRequests.length, fullStart, "Viewing the comparison downloaded full records");
    const downloadReady = page.waitForEvent("download");
    await page.getByRole("button",{name:"导出对照与依据"}).click();
    const download = await downloadReady;
    const exported = JSON.parse(await fs.readFile(await download.path(), "utf8"));
    assert.deepEqual(exported.runs.map(r => r.id), ids);
    assert.ok(exported.runs.every(r => r.result.trajectory.length > 1));
    assert.equal(exported.analysis.ranked, true);
    await page.getByRole("button",{name:"清空选择"}).click();
    await page.goBack();
    await page.getByRole("heading",{name:"满足同条件策略对照"}).waitFor();
    assert.deepEqual(sceneDownloads, []);
    const warehouseBarnOrModelRequests = sceneDownloads.length;
    await page.route("**/data/barn-maps.json", route => route.abort("failed"));
    await page.goto(base + "/simulate?domain=barn&fresh=1");
    const retry = page.getByRole("button", {name:"重试三维视图"});
    await retry.waitFor();
    await page.unroute("**/data/barn-maps.json");
    await retry.click();
    await page.locator(".world-canvas canvas").waitFor();
    assert.equal(sceneDownloads.filter(path => path.includes("cost-model")).length, 0);
    const modelReady = page.waitForResponse(response =>
      new URL(response.url()).pathname === "/data/cost-model.json" && response.ok());
    await page.locator("select").filter({has:page.locator('option[value="learned"]')}).selectOption("learned");
    await modelReady;
    await page.waitForFunction(() => document.querySelector(".world-canvas canvas") && !document.querySelector(".canvas-loading"));
    assert.deepEqual(pageErrors, []);
    console.log(JSON.stringify({version:(await (await page.request.get(base + "/api/v1/health")).json()).data.version,
      retryRecoveredSameId:true, explicitNewRun:true, runsAfterRetry:1, batchSize:ids.length,
      comparisonRequestedFullRecordsBeforeExport:false, framesExported:exported.runs.map(r=>r.result.trajectory.length),
      selectionRestoredOnBack:true, warehouseBarnOrModelRequests, barnRecoveredWithoutReload:true, learnedModelFetchedOnSelection:true, pageErrors}));
  } finally {
    try { await browser?.close(); } finally {
      service.kill("SIGTERM");
      await exited;
      await fs.rm(storage, {recursive:true,force:true});
    }
  }
}
main().catch(e => {console.error(e);process.exitCode=1});
