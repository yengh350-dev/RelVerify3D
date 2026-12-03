// Run from a built local platform; the server and database are isolated from the user's workspace.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const assert=require("node:assert/strict");
const {fork}=require("node:child_process");
const {once}=require("node:events");
const fs=require("node:fs/promises");
const {tmpdir}=require("node:os");
const {join,resolve}=require("node:path");
const {setTimeout:delay}=require("node:timers/promises");
(async()=>{
  const root=resolve(__dirname,".."), store=await fs.mkdtemp(join(tmpdir(),"rv47-rerun-ui-"));
  const port=process.env.RV_QA_PORT||"4591",base="http://127.0.0.1:"+port;
  const child=fork(join(root,"server/index.mjs"),[],{cwd:root,env:{...process.env,PORT:port,RV_STORAGE:store,RV_ORIGIN:base,RV_TEST_MODE:"1"},stdio:["ignore","ignore","inherit","ipc"]});
  const exited=once(child,"exit");let browser;
  try {
    await Promise.race([once(child,"message",{signal:AbortSignal.timeout(45000)}),exited.then(()=>{throw Error("Service exited before ready")})]);
    browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
    const page=await browser.newPage({viewport:{width:1440,height:980}});page.setDefaultTimeout(35000);
    const errors=[];page.on("pageerror",e=>errors.push(e.message));
    const {MISSION_TASKS}=await import("../dist/mission-catalog.js");
    async function post(path,data,status){
      const r=await page.request.post(base+"/api/v1"+path,{headers:{"X-RV-Client":"web"},data});
      assert.equal(r.status(),status,await r.text());return (await r.json()).data;
    }
    async function complete(id){
      for(let i=0;i<110;i++){
        const r=(await (await page.request.get(base+"/api/v1/runs/"+id+"?view=comparison")).json()).data;
        if(r.status==="completed")return r;assert.ok(["queued","running"].includes(r.status),r.error);
        await delay(300);
      }
      throw Error("Run timed out");
    }
    const a=await post("/projects",{name:"来源项目",domain:"warehouse"},201);
    const b=await post("/projects",{name:"其他项目",domain:"warehouse"},201);
    const config=structuredClone(MISSION_TASKS.find(t=>t.id==="wh-crossdock-merge").config);
    config.templateId="wh-crossdock-merge";config.speed=.85;config.goals[0].pos[0]+=.1;config.goals[0].name="西线 B 口";
    const record=await post("/projects/"+a.id+"/runs",{name:"班次原记录",config},202);
    const original=await complete(record.id);
    await page.goto(base+"/simulate?fresh=1");
    const name=page.getByLabel("配置 / 实验名称");
    await page.waitForURL(u=>u.pathname==="/simulate"&&!u.search);
    await name.fill("独立编辑中的配置");
    await page.waitForFunction(()=>Object.values(localStorage).some(s=>s.includes("独立编辑中的配置")));
    await page.goto(base+"/experiments?run="+record.id);
    const copy=page.getByRole("link",{name:"复制配置再运行"});await copy.waitFor();
    const requests=[];page.on("request",r=>{const u=new URL(r.url());if(u.pathname.endsWith("/runs/"+record.id)) requests.push(u.searchParams.get("view"));});
    await copy.click();
    await page.getByRole("heading",{name:"复跑条件",exact:true}).waitFor();
    assert.ok(requests.includes("comparison"));assert.ok(!requests.includes(null));
    assert.equal(await page.getByLabel("设备速度倍率").inputValue(),"0.85");
    const section=page.getByRole("region",{name:"复跑条件"});
    await section.getByText("核对执行条件 · 一致").click();
    await section.getByRole("button",{name:"开启移动障碍对照"}).click();
    await section.getByRole("row",{name:"移动障碍 关闭 开启"}).waitFor();
    await section.getByRole("button",{name:"恢复来源条件"}).click();
    await section.getByText("与来源实验的执行配置一致。").waitFor();
    await section.getByRole("button",{name:"开启移动障碍对照"}).click();
    await name.fill("路口人流复跑");await page.reload();
    await section.getByText("核对执行条件 · 1 项变化").waitFor();
    assert.equal(await name.inputValue(),"路口人流复跑");
    await page.getByLabel("当前项目").selectOption(b.id);
    const submit=page.getByRole("button",{name:"提交服务端实验"});
    assert.equal(await submit.isDisabled(),true);
    await page.getByRole("button",{name:"切回来源项目"}).click();
    await page.getByRole("button",{name:"保存配置",exact:true}).click();
    await page.waitForURL(u=>u.searchParams.has("scenario")&&u.searchParams.get("fromRun")===record.id);
    const sid=new URL(page.url()).searchParams.get("scenario");
    await section.getByText("核对执行条件 · 1 项变化").waitFor();
    await submit.click();
    await page.waitForURL(u=>u.pathname==="/experiments"&&u.searchParams.has("run"));
    const derived=await complete(new URL(page.url()).searchParams.get("run"));
    assert.equal(derived.sourceRunId,record.id);assert.equal(derived.projectId,a.id);assert.equal(derived.scenarioId,sid);
    assert.deepEqual(derived.config,{...original.config,dynamic:true});
    assert.deepEqual((await complete(record.id)).config,original.config);
    // Reload the detail after worker completion to read the immutable final evidence.
    await page.reload();
    const history=page.locator("details").filter({has:page.locator("summary").filter({hasText:"复跑来源与条件变化"})});
    await history.locator("summary").click();
    await history.getByRole("row",{name:"移动障碍 关闭 开启"}).waitFor();
    await history.getByText(/执行引擎指纹 · 一致/).waitFor();
    await page.setViewportSize({width:390,height:844});
    const overflow=await history.evaluate(el=>el.scrollWidth-el.clientWidth);assert.ok(overflow<=1);
    if(process.env.RV_QA_SCREENSHOTS){
      await fs.mkdir(process.env.RV_QA_SCREENSHOTS,{recursive:true});
      await page.setViewportSize({width:1240,height:860});
      await history.screenshot({path:join(process.env.RV_QA_SCREENSHOTS,"rerun-evidence.png")});
    }
    await page.goto(base+"/simulate");await name.waitFor();await page.waitForFunction(()=>!document.querySelector(".simulation-actions [disabled]"));
    assert.equal(await name.inputValue(),"独立编辑中的配置");
    await page.goto(base+"/simulate?copyRun=missing-run");
    await page.getByRole("link",{name:"返回实验记录"}).waitFor();
    assert.equal(await submit.isDisabled(),true);
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({sourceRunPreserved:true,shortSourceRequest:true,independentDraft:true,changedFields:["dynamic"],
      frozenGoals:derived.config.goals.length,recordedSpeed:derived.config.speed,lineageAfterScenarioSave:true,
      crossProjectBlocked:true,missingSourceBlocked:true,currentEngineMatches:true,mobileOverflow:false,pageErrors:errors}));
  } finally {
    try {await browser?.close()}finally{child.kill("SIGTERM");await exited;await fs.rm(store,{recursive:true,force:true})}
  }
})().catch(e=>{console.error(e);process.exitCode=1});
