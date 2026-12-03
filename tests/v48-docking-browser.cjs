// Exercise a standard catalog task, persisted simulation evidence and replay.
const { chromium }=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const { fork }=require("node:child_process"),{once}=require("node:events");
const fs=require("node:fs/promises"),{join,resolve}=require("node:path"),{tmpdir}=require("node:os"), assert=require("node:assert/strict");
(async()=>{
 const root=resolve(__dirname,".."),port=process.env.RV_QA_PORT||4703,base="http://127.0.0.1:"+port,storage=await fs.mkdtemp(join(tmpdir(),"rv48-docking-"));
 const service=fork(join(root,"server/index.mjs"),[],{cwd:root,env:{...process.env,PORT:String(port),RV_ORIGIN:base,RV_STORAGE:storage,RV_TEST_MODE:"1"},stdio:["ignore","ignore","inherit","ipc"]});
 const exit=once(service,"exit");let browser;
 try{
  await Promise.race([once(service,"message",{signal:AbortSignal.timeout(90000)}),exit.then(()=>{throw Error("Service terminated")})]);
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  const page=await browser.newPage({viewport:{width:1440,height:960}}),errors=[];page.on("pageerror",e=>errors.push(e.message));
  const response=await page.request.post(base+"/api/v1/projects",{headers:{"X-RV-Client":"web"},data:{name:"精度验收",domain:"campus"}});assert.equal(response.status(),201);
  await page.goto(base+"/tasks?kind=mission&item=cp-depot-dispatch");
  await page.getByRole("link",{name:"进入三维仿真"}).click();
  await page.getByRole("button",{name:"提交服务端实验"}).click();
  await page.waitForURL(u=>u.pathname==="/experiments" && u.searchParams.has("run"));
  const runId=new URL(page.url()).searchParams.get("run");
  const accuracy=page.locator(".station-accuracy");await accuracy.locator("summary").first().click();
  await accuracy.getByLabel("验收半径（mm）").fill("1");
  await accuracy.getByText("全部站点在半径内").waitFor();
  await accuracy.getByLabel("验收半径（mm）").fill("0");
  await accuracy.getByRole("alert").waitFor();assert.ok(await accuracy.getByRole("button",{name:"导出位置验收"}).isDisabled());
  await accuracy.getByLabel("验收半径（mm）").fill("1");await accuracy.locator("td summary").first().click();
  const ready=page.waitForEvent("download");await accuracy.getByRole("button",{name:"导出位置验收"}).click();
  const data=JSON.parse(await fs.readFile(await (await ready).path(),"utf8"));assert.equal(data.runId,runId);assert.equal(data.totalCount,4);assert.equal(data.measuredCount,4);assert.equal(data.status,"within");
  assert.ok(data.rows.every(r=>r.error_mm<1 && r.position_m.length===3));
  if(process.env.RV_QA_SCREENSHOTS){await fs.mkdir(process.env.RV_QA_SCREENSHOTS,{recursive:true});await accuracy.screenshot({path:join(process.env.RV_QA_SCREENSHOTS,"station-accuracy.png")});}
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"Mobile overflow");
  await accuracy.getByRole("link",{name:/回放 .*轨迹帧/}).first().click();await page.waitForURL(u=>u.searchParams.get("replay")===runId);await page.locator(".world-canvas canvas").waitFor();
  assert.deepEqual(errors,[]);console.log(JSON.stringify({kind:"cp-depot-dispatch",at1mm:data.status,measured:data.measuredCount,maxError_mm:data.max_mm,exported:true,replayed:true,mobileWidth:390,pageErrors:errors}));
 }finally{try{await browser?.close()}finally{service.kill("SIGTERM");await exit;await fs.rm(storage,{recursive:true,force:true})}}
})().catch(e=>{console.error(e);process.exitCode=1});
