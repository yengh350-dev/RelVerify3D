const {chromium}=require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert=require("node:assert/strict"), fs=require("node:fs/promises"), {fork}=require("node:child_process"),{once}=require("node:events");
const {join,resolve}=require("node:path"),{tmpdir}=require("node:os");
(async()=>{
 const root=resolve(__dirname,".."), port=process.env.RV_QA_PORT||4591,base="http://127.0.0.1:"+port;
 const store=await fs.mkdtemp(join(tmpdir(),"rv47-shift-ui-"));
 const service=fork(join(root,"server/index.mjs"),[],{cwd:root,env:{...process.env,PORT:String(port),RV_ORIGIN:base,RV_STORAGE:store,RV_TEST_MODE:"1"},stdio:["ignore","ignore","inherit","ipc"]});
 const exited=once(service,"exit");let browser;
 try {
  await Promise.race([once(service,"message",{signal:AbortSignal.timeout(45000)}),exited.then(()=>{throw Error("service exited")})]);
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  const page=await browser.newPage({viewport:{width:1400,height:930}});const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  const api=async(path,data)=>{const r=await page.request.post(base+"/api/v1"+path,{headers:{"X-RV-Client":"web"},data});assert.ok(r.ok(),await r.text());return (await r.json()).data;};
  const p=await api("/projects",{name:"夜班交接",domain:"campus"});
  const {RELATION_TASKS}=await import("../dist/relation-catalog.js");
  const t=RELATION_TASKS.find(t=>t.config.change==="removed");
  const check=await api("/projects/"+p.id+"/relation-checks",t.config);
  const normal=RELATION_TASKS.find(t=>t.id==="rel-receiving-buffer");
  await api("/projects/"+p.id+"/relation-checks",normal.config);
  await page.goto(base);await page.getByRole("button",{name:"查看交接清单"}).click();
  const list=page.getByRole("list",{name:"交接记录"});
  await list.locator("li").nth(1).waitFor();
  await page.getByLabel("仅看需跟进").check();
  assert.equal(await list.locator("li").count(),1);
  const downloadReady=page.waitForEvent("download");await page.getByRole("button",{name:"导出当前清单"}).click();
  const download=await downloadReady, saved=JSON.parse(await fs.readFile(await download.path(),"utf8"));
  assert.equal(saved.totalInWindow,2);assert.equal(saved.entries.length,1);assert.equal(saved.entries[0].id,check.id);
  await page.getByLabel("仅看需跟进").uncheck();
  await page.getByLabel("创建时间范围").selectOption("24");
  await list.locator("li").nth(1).waitFor();
  await page.locator(".shift-review").scrollIntoViewIfNeeded();
  if(process.env.RV_QA_SCREENSHOTS){await fs.mkdir(process.env.RV_QA_SCREENSHOTS,{recursive:true});await page.locator(".shift-review").screenshot({path:join(process.env.RV_QA_SCREENSHOTS,"shift-review.png")});}
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await list.getByRole("link",{name:t.config.query}).click();
  await page.getByRole("heading",{name:"复核交接详情"}).waitFor();await page.getByRole("heading",{name:"已保存的观察证据"}).waitFor();
  assert.ok(page.url().includes(check.id));
  const {MISSION_TASKS}=await import("../dist/mission-catalog.js");
  const t2=MISSION_TASKS.find(t=>t.id==="cp-counterflow");
  // Reopen actual archived risk evidence even as current controllers improve.
  const result=JSON.parse(require('node:zlib').gunzipSync(await fs.readFile(join(__dirname,'v411-motion-legacy.json.gz'))));
  const db=new (require('node:sqlite').DatabaseSync)(join(store,'platform.sqlite'));
  const submitted={id:'archived-counterflow-410'},now=new Date().toISOString();
  try {db.prepare('INSERT INTO runs(id,projectId,name,config,status,progress,result,createdAt,finishedAt) VALUES(?,?,?,?,?,?,?,?,?)').run(
    submitted.id,p.id,t2.title,JSON.stringify(result.config),'completed',1,JSON.stringify(result),now,now);
  } finally {db.close();}
  await page.setViewportSize({width:1400,height:930});
  await page.goto(base+"/experiments?run="+submitted.id);
  const risks=page.locator("details.clearance-review");
  await risks.locator("summary").click();await risks.locator("li").nth(2).waitFor();
  assert.equal(await risks.locator("li").count(),3);
  await page.getByLabel("事件筛选").selectOption("issues");
  assert.ok((await page.locator(".recorded-events").innerText()).includes("包络重叠风险"));
  const severe=risks.locator("li").nth(2);
  assert.ok((await severe.innerText()).includes("-1.435 m"));
  const reportReady=page.waitForEvent("download");await page.getByRole("button",{name:"导出复查报告"}).click();
  const reportDownload=await reportReady, report=JSON.parse(await fs.readFile(await reportDownload.path(),"utf8"));
  assert.equal(report.clearance.episodes.length,3);
  if(process.env.RV_QA_SCREENSHOTS) await risks.screenshot({path:join(process.env.RV_QA_SCREENSHOTS,"clearance-episodes.png")});
  await severe.getByRole("link").click();
  await page.waitForURL(u=>u.pathname==="/simulate" && u.searchParams.get("replay")===submitted.id && Number(u.searchParams.get("time"))>67);
  await page.locator(".world-canvas canvas").waitFor();assert.deepEqual(errors,[]);
  console.log(JSON.stringify({windowHours:24,projectRecords:2,attentionExported:saved.entries.length,linkedOriginal:true,riskEpisodes:report.clearance.episodes,linkedReplayFrame:Number(new URL(page.url()).searchParams.get("time")),mobileWidth:390,pageErrors:errors}));
 }finally{await browser?.close();service.kill("SIGTERM");await exited;await fs.rm(store,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
