// Exercise the public UI path, including a project switch before opening the assessment.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const { fork } = require("node:child_process");
const { once } = require("node:events");

async function main() {
  const root = resolve(__dirname, "..");
  const storage = await fs.mkdtemp(join(tmpdir(), "rv412-flow-"));
  const port = process.env.RV_QA_PORT || "4946", base = "http://127.0.0.1:" + port;
  const service = fork(join(root, "server/index.mjs"), [], {
    cwd: root, env: {...process.env, PORT: port, RV_STORAGE: storage, RV_ORIGIN: base, RV_TEST_MODE: "1"},
    stdio: ["ignore", "ignore", "inherit", "ipc"]
  });
  const exited = once(service, "exit");
  let browser;
  try {
    await Promise.race([once(service, "message", {signal: AbortSignal.timeout(60000)}), exited.then(() => {throw Error("Service stopped");})]);
    browser = await chromium.launch({executablePath: process.env.CHROME_PATH, args: ["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
    const page = await browser.newPage({viewport:{width:1440,height:980}});
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    async function project(name, domain) {
      const res = await page.request.post(base+"/api/v1/projects", {headers:{"X-RV-Client":"web"}, data:{name,domain}});
      assert.equal(res.status(),201);
      return (await res.json()).data.id;
    }
    async function shot(name) {
      if (!process.env.RV_QA_SCREENSHOTS) return;
      await fs.mkdir(process.env.RV_QA_SCREENSHOTS,{recursive:true});
      await page.screenshot({path:join(process.env.RV_QA_SCREENSHOTS,name+".png")});
    }
    const warehouse = await project("越库班次试点","warehouse");
    const factory = await project("装配交接试点","factory");
    await page.goto(base+"/");
    await page.locator("#active-project").selectOption(factory);
    const workcell = page.locator(".home-lanes a[href*='rel-assembly-staged-clear']");
    await workcell.waitFor();
    await workcell.locator("img").evaluate(img => img.decode());
    assert.equal(await workcell.locator("img").evaluate(img => img.naturalWidth),640);
    await workcell.click();
    await page.locator(".verification-canvas canvas").waitFor();
    assert.equal(new URL(page.url()).searchParams.get("task"),"rel-assembly-staged-clear");
    await page.goto(base+"/tasks?kind=mission&item=wh-crossdock-merge");
    await page.locator("#active-project").selectOption(warehouse);
    await page.locator(".tl-scene-reference img").evaluate(img => img.decode());
    await shot("catalog-crossdock");
    await page.getByRole("link",{name:"进入三维仿真"}).click();
    await page.getByRole("button",{name:"提交服务端实验",exact:true}).click();
    await page.waitForURL(u => u.pathname === "/experiments" && u.searchParams.has("run"));
    const id = new URL(page.url()).searchParams.get("run");
    const assess = page.getByRole("link",{name:"评估本次工单的班次产能"});
    await assess.waitFor();
    await page.locator("#active-project").selectOption(factory);
    const link = new URL(await assess.getAttribute("href"),base);
    assert.equal(link.searchParams.get("project"),warehouse);
    assert.equal(link.searchParams.get("run"),id);
    await assess.click();
    await page.getByRole("heading",{name:"班次试点评估"}).waitFor();
    await page.waitForFunction(({warehouse,id}) => document.querySelector("#active-project")?.value === warehouse &&
      [...document.querySelectorAll("select")].some(s=>s.value===id),{warehouse,id});
    await page.setViewportSize({width:390,height:844});
    await page.goto(base+"/tasks?kind=relation&item=rel-receiving-buffer");
    const ref = page.locator(".tl-scene-reference img");
    await ref.evaluate(img => img.decode());
    assert.equal(await ref.evaluate(img => img.naturalWidth),640);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1));
    await shot("catalog-receiving-mobile");
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({submitted:"wh-crossdock-merge",industrialHomeRelation:"rel-assembly-staged-clear",sourceProjectRestored:true,deepLinkedRunSelected:true,desktopWidth:1440,mobileWidth:390,sceneImagesDecoded:true,errors}));
  } finally {
    try {await browser?.close();} finally {service.kill("SIGTERM");await exited;await fs.rm(storage,{recursive:true,force:true});}
  }
}
main().catch(error => {console.error(error);process.exitCode=1;});
