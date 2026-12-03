const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
const { fork } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const { setTimeout:wait } = require("node:timers/promises");
(async()=>{
  const root=resolve(__dirname,".."), store=await fs.mkdtemp(join(tmpdir(),"rv46-ui-")), port=process.env.RV_QA_PORT||"4534", base="http://127.0.0.1:"+port;
  const service=fork(join(root,"server/index.mjs"),[],{cwd:root,env:{...process.env,PORT:port,RV_STORAGE:store,RV_ORIGIN:base,RV_TEST_MODE:"1"},stdio:["ignore","ignore","inherit","ipc"]});
  const exited=once(service,"exit");let browser;
  try {
    await Promise.race([once(service,"message",{signal:AbortSignal.timeout(90000)}),exited.then(()=>{throw Error("Service failed to start")})]);
    browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
    const page=await browser.newPage({viewport:{width:1440,height:980}});
    page.setDefaultTimeout(30000);const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    const get=async(path)=>(await (await page.request.get(base+"/api/v1"+path)).json()).data;
    const project=await page.request.post(base+"/api/v1/projects",{headers:{"X-RV-Client":"web"},data:{name:"工序复核验收",domain:"warehouse"}});assert.equal(project.status(),201);
    async function shot(name){if(process.env.RV_QA_SCREENSHOTS){await fs.mkdir(process.env.RV_QA_SCREENSHOTS,{recursive:true});await page.screenshot({path:join(process.env.RV_QA_SCREENSHOTS,name+".png")});}}
    await page.goto(base+"/tasks?kind=mission&item=wh-crossdock-merge");
    await page.getByRole("link",{name:"进入三维仿真"}).click();
    await page.locator(".world-canvas canvas").waitFor();
    assert.equal(await page.getByLabel("设施布置").inputValue(),"crossdock");
    await page.getByRole("button",{name:"任务点",exact:true}).click();
    const constraints=page.locator(".goal-dependencies");
    assert.equal(await constraints.count(),4);
    await constraints.nth(2).locator("summary").click();
    const required=constraints.nth(2).getByRole("checkbox");
    assert.equal(await required.nth(0).isChecked(),true);assert.equal(await required.nth(1).isChecked(),true);
    await constraints.first().locator("summary").click();
    assert.ok(await constraints.first().getByRole("checkbox").nth(1).isDisabled(),"prerequisite cycle must be blocked");
    await shot("crossdock-workflow");
    await page.getByRole("button",{name:"提交服务端实验"}).click();
    await page.waitForURL(u=>u.pathname==="/experiments"&&u.searchParams.has("run"));
    const runId=new URL(page.url()).searchParams.get("run");let run;
    for(let i=0;i<45;i++){run=await get("/runs/"+runId);if(run?.status==="completed")break;await wait(300);}
    assert.equal(run.config.templateId,"wh-crossdock-merge");assert.equal(run.result.metrics.status,"completed");
    const order=run.result.metrics.completed;
    assert.ok(order.indexOf("T3")>order.indexOf("T1")&&order.indexOf("T3")>order.indexOf("T2")&&order.indexOf("T4")>order.indexOf("T3"));
    await page.goto(base+"/tasks?kind=relation&item=rel-receiving-buffer");
    await page.getByRole("link",{name:"进入关系复核"}).click();
    await page.locator(".verification-canvas canvas").waitFor();
    await page.getByRole("button",{name:"执行下一次观察"}).click();
    const finish=page.getByRole("button",{name:"观察至停止"});if(await finish.isEnabled())await finish.click();
    await page.getByRole("heading",{name:"关系已复核"}).waitFor();
    await page.locator("summary").filter({hasText:"候选几何依据"}).click();
    await page.locator(".relation-ledger .table-link").first().click();
    await page.getByRole("button",{name:"聚焦对象"}).waitFor();
    assert.ok((await page.locator(".spatial-readout").innerText()).includes(" m"));
    const boxes=await page.locator(".verification-canvas .object-label:visible").evaluateAll(tags=>tags.map(tag=>{
      const {left,top,right,bottom}=tag.getBoundingClientRect();return {left,top,right,bottom};
    }));
    assert.ok(boxes.length>0);
    for(let i=0;i<boxes.length;i++)for(const b of boxes.slice(i+1)){
      const a=boxes[i];assert.ok(a.right<=b.left+.5 || b.right<=a.left+.5 || a.bottom<=b.top+.5 || b.bottom<=a.top+.5,"Object names overlap");
    }
    await page.getByRole("button",{name:"显示对象名称"}).click();
    assert.equal(await page.locator(".verification-canvas .object-label:visible").count(),0);
    await page.getByRole("button",{name:"显示对象名称"}).click();
    await shot("receiving-evidence");
    await page.locator("summary").filter({hasText:"同条件观察策略对照"}).click();
    await page.getByRole("button",{name:"运行五种策略"}).click();
    await page.getByRole("button",{name:"导出对照",exact:true}).waitFor();
    assert.equal(await page.locator(".relation-ledger details").last().locator("tbody tr").count(),5);
    await page.getByRole("button",{name:"运行并保存完整回合"}).click();
    await page.getByRole("heading",{name:"已保存的观察证据"}).waitFor();
    const [download]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"导出原始记录"}).click()]);
    const record=JSON.parse(await fs.readFile(await download.path(),"utf8"));
    assert.equal(record.config.templateId,"rel-receiving-buffer");assert.equal(record.result.outcome,"verified");assert.ok(record.result.run.steps.length>0);
    await page.setViewportSize({width:390,height:844});
    await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth+1,null,{timeout:3000}).catch(async()=>{
      const over=await page.evaluate(()=>[...document.querySelectorAll("main *")].filter(el=>el.getBoundingClientRect().right>innerWidth+2).slice(0,15).map(el=>[el.tagName,el.className,Math.round(el.getBoundingClientRect().width)]));
      throw Error("mobile workspace overflow "+JSON.stringify(over));
    });
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({version:(await get("/health")).version,mission:run.config.templateId,completed:order,relation:record.config.templateId,
      verdict:record.result.outcome,observations:record.result.steps,strategies:5,mobileOverflow:false,pageErrors:errors}));
  } finally {
    try{await browser?.close()}finally{service.kill("SIGTERM");await exited;await fs.rm(store,{recursive:true,force:true})}
  }
})().catch(e=>{console.error(e);process.exitCode=1});
