// Launch a production build with an isolated database. RV_APP_ROOT may select a build directory.
const assert = require("node:assert/strict");
const {fork} = require("node:child_process");
const {once} = require("node:events");
const fs = require("node:fs/promises");
const {join,resolve} = require("node:path");
const {tmpdir} = require("node:os");
const {setTimeout:delay} = require("node:timers/promises");
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || "playwright");

(async()=>{
  const root = process.env.RV_APP_ROOT || resolve(__dirname,"..");
  const port = process.env.RV_QA_PORT || "4856", base="http://127.0.0.1:"+port;
  const storage = await fs.mkdtemp(join(tmpdir(),"rv49-measurement-"));
  const service = fork(join(root,"server/index.mjs"),[],{cwd:root,env:{
    ...process.env,RV_STORAGE:storage,PORT:port,RV_TEST_MODE:"1",RV_ORIGIN:base,
  },stdio:["ignore","ignore","inherit","ipc"]});
  const exit = once(service,"exit");
  let browser;
  async function api(path,data){
    const res=await fetch(base+"/api/v1"+path,data===undefined ? undefined :
      {method:"POST",headers:{"Content-Type":"application/json","X-RV-Client":"web"},body:JSON.stringify(data)});
    const json=await res.json();assert.ok(res.ok,JSON.stringify(json));return json.data;
  }
  try{
    await Promise.race([once(service,"message",{signal:AbortSignal.timeout(90000)}),exit.then(()=>{throw Error("Server exited");})]);
    const {MISSION_TASKS}=await import(join(root,"dist/mission-catalog.js"));
    const t=MISSION_TASKS.find(t=>t.id==="wh-crossdock-merge");
    const project=await api("/projects",{name:"工位误差复判",domain:"warehouse"});
    const row=await api("/projects/"+project.id+"/runs",{name:"西线接货 · 精细进站",config:{...t.config,arrivalTolerance_m:.005}});
    let original;
    for(let i=0;i<100;i++){
      original=await api("/runs/"+row.id);
      if(original.status==="completed")break;
      assert.ok(["queued","running"].includes(original.status));await delay(250);
    }
    assert.equal(original.status,"completed");
    browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
    const page=await browser.newPage({viewport:{width:1440,height:980}}), errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.goto(base+"/experiments?run="+row.id);
    const panel=page.locator(".station-accuracy");
    await panel.getByText("到站位置精度验收",{exact:true}).click();
    const radius=panel.getByLabel("验收半径（mm）"), bound=panel.getByLabel("位置误差上界（mm）");
    const download=panel.getByRole("button",{name:"导出位置验收"});
    async function readReport(){
      const pending=page.waitForEvent("download");await download.click();
      return JSON.parse(await fs.readFile(await (await pending).path(),"utf8"));
    }
    assert.equal(await bound.inputValue(),"0");assert.equal(await radius.inputValue(),"5");
    const nominal=await readReport();assert.equal(nominal.status,"within");
    assert.equal(nominal.measuredCount,4);
    await bound.fill("-1");await panel.getByRole("alert").waitFor();assert.ok(await download.isDisabled());
    await bound.fill("");assert.ok(await download.isDisabled());
    await bound.fill("5");await panel.getByText("存在临界站点，需复测",{exact:true}).waitFor();
    const guarded=await readReport();
    assert.equal(guarded.schema,"relverify3d.station-accuracy.v2");
    assert.deepEqual([guarded.runId,guarded.projectId,guarded.tolerance_mm,guarded.uncertainty_mm],[row.id,project.id,5,5]);
    assert.equal(guarded.indeterminateCount,4);assert.equal(guarded.missingCount,0);
    guarded.rows.forEach((r,i)=>{
      assert.equal(r.lower_mm,0);assert.equal(r.upper_mm,r.error_mm+5);
      assert.equal(r.error_mm,nominal.rows[i].error_mm);assert.equal(r.status,"indeterminate");
    });
    await page.setViewportSize({width:390,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
    const table=panel.getByRole("region",{name:"各站位置验收明细"});await table.focus();assert.ok(await table.evaluate(e=>e.scrollWidth>e.clientWidth));
    if(process.env.RV_QA_SCREENSHOTS){
      await fs.mkdir(process.env.RV_QA_SCREENSHOTS,{recursive:true});
      await panel.screenshot({path:join(process.env.RV_QA_SCREENSHOTS,"arrival-uncertainty-mobile.png")});
    }
    await radius.fill("0.1");await bound.fill("0");await panel.getByText("存在超差站点",{exact:true}).waitFor();
    const strict=await readReport();assert.ok(strict.outsideCount>0);
    assert.deepEqual(await api("/runs/"+row.id),original);assert.deepEqual(errors,[]);
    console.log(JSON.stringify({task:t.id,stations:4,nominal:nominal.status,with5mmBound:guarded.status,
      needsRemeasure:guarded.indeterminateCount,strictVerifiedOutside:strict.outsideCount,invalidBoundBlocked:true,
      originalRecordPreserved:true,exportedIntervals:true,mobileWidth:390,pageErrors:errors}));
  }finally{
    try{await browser?.close();}finally{service.kill("SIGTERM");await exit;await fs.rm(storage,{recursive:true,force:true});}
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
