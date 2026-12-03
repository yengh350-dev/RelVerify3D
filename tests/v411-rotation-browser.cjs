const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs=require('node:fs/promises'),assert=require('node:assert/strict');
const {resolve,join}=require('node:path'),{tmpdir}=require('node:os'),{fork}=require('node:child_process'),{once}=require('node:events');
(async()=>{
 const root=process.env.RV_APP_ROOT || resolve(__dirname,'..'),store=await fs.mkdtemp(join(tmpdir(),'rv411-turn-')),port=process.env.RV_QA_PORT||'4918',base='http://127.0.0.1:'+port;
 const service=fork(join(root,'server/index.mjs'),[],{cwd:root,env:{...process.env,PORT:port,RV_STORAGE:store,RV_ORIGIN:base,RV_TEST_MODE:'1'},stdio:['ignore','ignore','inherit','ipc']});
 const exit=once(service,'exit');let browser;
 try{
  await Promise.race([once(service,'message',{signal:AbortSignal.timeout(90000)}),exit.then(()=>{throw Error('service failed')})]);
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1380,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const headers={'X-RV-Client':'web'};const project=await page.request.post(base+'/api/v1/projects',{headers,data:{name:'轮班场地复核',domain:'warehouse'}});
  assert.equal(project.status(),201);const pid=(await project.json()).data.id;
  const task=base+'/verification?task=rel-receiving-intake';
  await page.goto(base);await page.evaluate(id=>localStorage.setItem('rv.project',id),pid);await page.goto(task);
  const turnPanel=()=>page.locator('details.relation-turn').first();
  const openPanel=async()=>{const el=turnPanel();await el.locator('summary').click();return el;};
  let panel=await openPanel();assert.match(await panel.innerText(),/待观察载物/);
  await page.getByLabel('环境变化').selectOption('none');
  await page.getByRole('button',{name:'观察至停止'}).click();
  await panel.getByLabel('已观测载物').selectOption('p1');
  await panel.getByLabel('要求边距 / mm').fill('300');
  await panel.getByText('转动途中低于要求',{exact:true}).waitFor();
  await panel.getByLabel('绕 +Y 转角 / °').fill('361');await panel.getByRole('alert').waitFor();
  await panel.getByLabel('绕 +Y 转角 / °').fill('90');
  const exportReport=async(el)=>{
    const event=page.waitForEvent('download');await el.getByRole('button',{name:'导出转位校核'}).click();
    return JSON.parse(await fs.readFile(await(await event).path(),'utf8'));
  };
  const example=await exportReport(panel);
  assert.ok(example.start.clearance_m>.3 && example.end.clearance_m>.3 && example.worst.clearance_m<.3);
  assert.ok(Math.abs(example.firstLimit_deg-24.78093639)<1e-6);
  await page.getByLabel('环境变化').selectOption('target-turned');
  await panel.getByText(/待观察载物/).waitFor();await page.getByRole('button',{name:'观察至停止'}).click();
  const posted=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/relation-checks'));
  await page.getByRole('button',{name:'运行并保存完整回合',exact:true}).click();const response=await posted;
  assert.equal(response.status(),201);const record=(await response.json()).data;
  const change=record.result.run.steps.flatMap(s=>s.changes).find(c=>c.id==='p1');
  assert.equal(change.displacement_m,0);assert.ok(Math.abs(change.headingDelta_rad-Math.PI/4)<1e-10);
  await page.goto(base+'/verification?check='+record.id);await page.setViewportSize({width:390,height:844});
  panel=await openPanel();await panel.getByLabel('已观测载物').selectOption('p1');
  await panel.getByLabel('绕 +Y 转角 / °').fill('-90');
  const saved=await exportReport(panel);
  assert.equal(saved.recordId,record.id);assert.equal(saved.turn_deg,-90);
  assert.equal(saved.target.viewId,record.result.run.steps.find(s=>s.observedIds.includes('p1')).viewId);
  assert.equal(saved.status,'contained');assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  if(process.env.RV_QA_SCREENSHOTS){await fs.mkdir(process.env.RV_QA_SCREENSHOTS,{recursive:true});await panel.screenshot({path:join(process.env.RV_QA_SCREENSHOTS,'turn-sweep.png')});}
  assert.deepEqual(errors,[]);console.log(JSON.stringify({preset:record.config.change,stationaryRotationLogged_deg:change.headingDelta_rad*180/Math.PI,scenario:'receiving',reserve_mm:example.reserve_mm,start_mm:example.start.clearance_m*1000,end_mm:example.end.clearance_m*1000,minimum_mm:example.worst.clearance_m*1000,firstLimit_deg:example.firstLimit_deg,unknownBeforeObservation:true,savedReportLinksRecord:true,sourceView:saved.target.viewId,mobileWidth:390,pageErrors:errors}));
 }finally{try{await browser?.close()}finally{service.kill('SIGTERM');await exit;await fs.rm(store,{recursive:true,force:true});}}
})().catch(e=>{console.error(e);process.exitCode=1});
