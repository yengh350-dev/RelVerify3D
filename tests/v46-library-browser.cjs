// Validate the catalog against the production bundle with an isolated database.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
const { fork } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");

async function main() {
  const root = resolve(__dirname, ".."), port = process.env.RV_QA_PORT || "4517";
  const storage = await fs.mkdtemp(join(tmpdir(), "rv46-library-"));
  const base = "http://127.0.0.1:" + port;
  const child = fork(join(root, "server/index.mjs"), [], {
    cwd: root, env: {...process.env, PORT:port, RV_ORIGIN:base, RV_STORAGE:storage, RV_TEST_MODE:"1"},
    stdio:["ignore","ignore","inherit","ipc"],
  });
  const exited = once(child, "exit");
  const {MISSION_TASKS} = await import("../dist/mission-catalog.js");
  const {RELATION_TASKS} = await import("../dist/relation-catalog.js");
  let browser;
  try {
    await Promise.race([once(child,"message",{signal:AbortSignal.timeout(60000)}),exited.then(()=>{throw Error("Service exited before ready");})]);
    browser = await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,
      args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
    const page = await browser.newPage({viewport:{width:1440,height:980}});
    const errors=[], datasets=[];
    page.on("pageerror", err=>errors.push(err.message));
    page.on("request", req=>{if (/\/data\/(barn-maps|cost-model)\.json$/.test(req.url())) datasets.push(new URL(req.url()).pathname);});
    async function shot(name) {
      if (!process.env.RV_QA_SCREENSHOTS) return;
      await fs.mkdir(process.env.RV_QA_SCREENSHOTS,{recursive:true});
      await page.screenshot({path:join(process.env.RV_QA_SCREENSHOTS, name+".png")});
    }
    async function fits() { assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true); }
    await page.goto(base+"/tasks");
    await page.getByRole("heading",{name:"任务库",exact:true}).waitFor();
    const total = MISSION_TASKS.length+RELATION_TASKS.length;
    assert.equal(await page.locator(".tl-rows button").count(),8);
    assert.equal(await page.locator(".tl-ledger-title>span").innerText(),"共 "+total+" 项");
    await page.getByRole("button",{name:"下一页",exact:true}).click();
    assert.equal(new URL(page.url()).searchParams.get("page"),"2");
    await page.locator(".tl-rows button").nth(1).click();
    const chosen = new URL(page.url()).searchParams.get("item");
    const item = MISSION_TASKS.find(t=>t.id===chosen);
    await page.getByRole("heading",{name:item.title,exact:true}).waitFor();
    await fits();await shot("task-library-desktop");
    await page.getByRole("link",{name:"进入三维仿真"}).click();
    await page.waitForURL(u=>u.pathname==="/simulate"&&u.searchParams.get("task")===chosen);
    await page.goBack();await page.getByRole("heading",{name:item.title,exact:true}).waitFor();

    await page.getByRole("button",{name:/空间关系复核/}).click();
    const example = RELATION_TASKS.find(t=>t.level==="基础")||RELATION_TASKS[0];
    await page.getByLabel("业务领域").selectOption(example.group);
    await page.getByLabel("难度",{exact:true}).selectOption(example.level);
    await page.getByRole("searchbox",{name:"搜索任务"}).fill(example.title);
    await page.waitForFunction(()=>document.querySelectorAll(".tl-rows button").length===1);
    await page.locator(".tl-rows button").click();
    assert.equal(await page.locator(".tl-query p").innerText(),example.config.query);
    assert.equal(new URL(await page.getByRole("link",{name:"进入关系复核"}).getAttribute("href"),base).searchParams.get("task"),example.id);
    await shot("task-library-relation");
    await page.getByRole("searchbox",{name:"搜索任务"}).fill("找不到的工艺QA-94838");
    await page.getByRole("heading",{name:"没有匹配的任务"}).waitFor();
    await page.getByRole("button",{name:"重置筛选"}).click();
    await page.getByText("共 "+RELATION_TASKS.length+" 项",{exact:true}).waitFor();

    const barn = MISSION_TASKS.find(t=>t.config.domain==="barn");
    assert.deepEqual(datasets,[]);
    await page.goto(base+"/tasks?kind=mission&item="+barn.id);
    const data = page.waitForResponse(r=>r.url().endsWith("/data/barn-maps.json")&&r.ok());
    await page.getByRole("button",{name:"加载地图预览"}).click();
    await data;await page.locator(".tl-plan canvas").waitFor();
    assert.deepEqual(datasets,["/data/barn-maps.json"]);

    await page.setViewportSize({width:390,height:844});
    await page.goto(base+"/tasks?kind=relation");
    await page.locator(".tl-rows button").first().waitFor();
    assert.equal(await page.locator(".tl-detail").isVisible(),false);
    await fits();await shot("task-library-mobile-list");
    const entry=page.locator(".tl-rows button").nth(2);
    const entryId=await entry.getAttribute("id");
    await entry.focus();await page.keyboard.press("Enter");
    await page.getByRole("button",{name:"返回任务清单"}).waitFor();
    assert.equal(await page.locator(".tl-ledger").isVisible(),false);
    assert.equal(await page.locator(".tl-open").isVisible(),true);
    await fits();await shot("task-library-mobile-brief");
    await page.getByRole("button",{name:"返回任务清单"}).click();
    await page.waitForFunction(id=>document.activeElement.id===id,entryId);
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({taskCount:total,missionCount:MISSION_TASKS.length,relationCount:RELATION_TASKS.length,
      filteredQueries:true,previewDataRequests:datasets,desktopWidth:1440,mobileWidth:390,keyboardFocusRestored:true,pageErrors:errors}));
  } finally {
    try { await browser?.close(); } finally {child.kill("SIGTERM"); await exited; await fs.rm(storage,{recursive:true,force:true});}
  }
}
main().catch(err=>{console.error(err);process.exitCode=1;});
