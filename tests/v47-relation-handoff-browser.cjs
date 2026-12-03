// Production UI and local API, temporary workspace only.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const {fork} = require("node:child_process");
const {once} = require("node:events");
const {join,resolve} = require("node:path");
const {tmpdir} = require("node:os");
async function main() {
  const root=resolve(__dirname,".."),storage=await fs.mkdtemp(join(tmpdir(),"rv47-handoff-"));
  const port=process.env.RV_QA_PORT || "4569",base="http://127.0.0.1:"+port;
  const service=fork(join(root,"server/index.mjs"),[],{cwd:root,env:{...process.env,RV_STORAGE:storage,RV_ORIGIN:base,PORT:port,RV_TEST_MODE:"1"},stdio:["ignore","ignore","inherit","ipc"]});
  const exit=once(service,"exit");let browser;
  try {
    await Promise.race([once(service,"message",{signal:AbortSignal.timeout(60000)}),exit.then(()=>{throw Error("Service failed to start")})]);
    browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
    const page=await browser.newPage({viewport:{width:1440,height:960}}),errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    const read=async path=>(await (await page.request.get(base+"/api/v1"+path)).json()).data;
    async function write(path,body,status=201) {
      const r=await page.request.post(base+"/api/v1"+path,{headers:{"X-RV-Client":"web"},data:body});
      const payload=await r.json();assert.equal(r.status(),status,JSON.stringify(payload));return payload;
    }
    const first=(await write("/projects",{name:"复核交班原站",domain:"factory"})).data;
    const second=(await write("/projects",{name:"复核交班邻站",domain:"warehouse"})).data;
    const list="/projects/"+first.id+"/relation-checks",other="/projects/"+second.id+"/relation-checks";
    const {RELATION_TASKS}=await import("../dist/relation-catalog.js");
    const task=RELATION_TASKS.find(t=>t.id==="rel-pumpbay-blind");
    const config={...task.config,templateId:task.id,budget:1},original=(await write(list,config)).data;
    await write(other,{...config,sourceCheckId:original.id},422);
    for(const seq of [["V13"],["V02","V03"],["V02","V02"]])await write(list,{...config,observationViews:seq},422);
    await page.goto(base);await page.evaluate(id=>localStorage.setItem("rv.project",id),second.id);
    await page.goto(base+"/verification?check="+original.id);
    await page.getByRole("heading",{name:"已保存的观察证据"}).waitFor();
    await page.getByRole("link",{name:"用此配置新建回合"}).click();
    await page.getByRole("button",{name:"切换到记录所属项目"}).click();
    await page.getByText("从已存复核记录新建",{exact:true}).waitFor();
    await page.locator("summary").filter({hasText:"补证建议"}).click();
    const partial=page.getByRole("button",{name:"在此视点观察"});
    const v1=await page.getByLabel("补证视点").inputValue();await partial.click();
    await page.getByRole("button",{name:"增加一次预算并保留已观测证据"}).click();
    const v2=await page.getByLabel("补证视点").inputValue();assert.notEqual(v1,v2);await partial.click();
    const response=page.waitForResponse(r=>r.request().method()==="POST" && r.url().endsWith(list));
    await page.getByRole("button",{name:"保存当前观察记录"}).click();
    const saved=(await (await response).json()).data;
    assert.equal(saved.config.sourceCheckId,original.id);
    assert.deepEqual(saved.config.observationViews,[v1,v2]);assert.equal(saved.config.budget,2);
    assert.equal(saved.result.outcome,"inconclusive");assert.deepEqual(saved.result.run.used,[v1,v2]);
    const unchanged=await read("/relation-checks/"+original.id);assert.deepEqual(unchanged,original);
    await page.goto(base+"/verification?check="+saved.id);
    await page.getByRole("link",{name:"查看来源复核记录"}).waitFor();
    await page.getByRole("link",{name:"用此配置新建回合"}).click();
    await page.getByRole("button",{name:"按原视点序列重放"}).click();
    await page.getByText("2 / 2 次",{exact:true}).waitFor();
    await page.setViewportSize({width:390,height:844});
    await page.goto(base+"/verification?check="+saved.id);
    await page.getByRole("heading",{name:"已保存的观察证据"}).waitFor();
    await page.locator(".history-entries summary").first().click();
    const observation=await page.locator(".history-entries details[open] tbody tr").first().innerText();
    assert.match(observation,/-?\d+\.\d{2} \/ -?\d+\.\d{2}/);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    assert.deepEqual(errors,[]);console.log(JSON.stringify({sourcePreserved:true,savedViews:[v1,v2],budget:saved.config.budget,outcome:saved.result.outcome,crossProjectWriteRejected:true,originalViewsRestored:true,savedCoordinatesDisplayed:true,mobileWidth:390,pageErrors:errors}));
  } finally {try{await browser?.close()}finally{service.kill("SIGTERM");await exit;await fs.rm(storage,{recursive:true,force:true});}}
}
main().catch(e=>{console.error(e);process.exitCode=1});
