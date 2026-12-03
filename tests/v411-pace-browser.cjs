const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {resolve,join}=require('node:path'),{tmpdir}=require('node:os'),{fork}=require('node:child_process'),{once}=require('node:events');
(async()=>{
  const root=resolve(__dirname,'..'),storage=await fs.mkdtemp(join(tmpdir(),'rv411-pace-'));
  const base='http://127.0.0.1:'+(process.env.RV_QA_PORT||'4915');
  const service=fork(join(root,'server/index.mjs'),[],{cwd:root,env:{...process.env,RV_STORAGE:storage,RV_ORIGIN:base,PORT:new URL(base).port,RV_TEST_MODE:'1'},stdio:['ignore','ignore','inherit','ipc']});
  const exited=once(service,'exit');let browser;
  try {
    await Promise.race([once(service,'message',{signal:AbortSignal.timeout(60000)}),exited.then(()=>{throw Error('service stopped');})]);
    browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const page=await browser.newPage({viewport:{width:1380,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
    const post=(path,data)=>page.request.post(base+'/api/v1'+path,{data,headers:{'X-RV-Client':'web'}});
    const get=async path=>(await (await page.request.get(base+'/api/v1'+path)).json()).data;
    const proj=await post('/projects',{name:'开工速度试跑验收',domain:'warehouse'});assert.equal(proj.status(),201);
    const pid=(await proj.json()).data.id, cfg=(await import('../dist/mission-catalog.js')).MISSION_TASKS.find(t=>t.id==='wh-crossdock-merge').config;
    const s=await post('/projects/'+pid+'/scenarios',{name:'双线合流速度复核',config:cfg});assert.equal(s.status(),201);
    const sid=(await s.json()).data.id;
    for(const body of [{config:cfg,extraRadius_mm:50},{config:{domain:'workcell',device:'arm',ordering:'exact'}},{config:{...cfg,speed:.15}}])
      assert.equal((await post('/simulation/preflight',{...body,mode:'pace'})).status(),422);
    await page.goto(base+'/simulate?scenario='+sid);await page.getByRole('button',{name:'工况与校核',exact:true}).click();
    await page.getByLabel('校核方式').selectOption('pace');
    const panel=page.getByRole('region',{name:'速度试跑'});await panel.getByRole('button',{name:'试跑候选速度'}).click();
    await panel.getByText(/本组通过约束且用时最短/).waitFor();
    assert.equal((await get('/projects/'+pid+'/overview')).counts.runs,0);
    const ready=page.waitForEvent('download');await panel.getByRole('button',{name:'下载试跑单'}).click();
    const downloaded=await fs.readFile(await(await ready).path()),study=JSON.parse(downloaded);
    assert.deepEqual(study.rows.map(r=>r.speed),[.75,1,1.25]);assert.equal(study.bestSpeed,1.25);
    await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    if(process.env.RV_QA_SCREENSHOTS){await fs.mkdir(process.env.RV_QA_SCREENSHOTS,{recursive:true});await panel.screenshot({path:join(process.env.RV_QA_SCREENSHOTS,'pace-mobile.png'),style:'.sim-controls-heading {position:static!important}'});}
    await panel.getByRole('button',{name:'采用 1.25×'}).click();
    await page.getByRole('button',{name:'提交服务端实验',exact:true}).click();await page.waitForURL(u=>u.pathname==='/experiments'&&!!u.searchParams.get('run'));
    const id=new URL(page.url()).searchParams.get('run');await page.getByText('核对开工前速度试跑',{exact:true}).click();
    const input=page.getByLabel('选择试跑单');
    const upload=data=>input.setInputFiles({name:'study.json',mimeType:'application/json',buffer:Buffer.from(data)});
    await upload(downloaded);await page.getByText('试跑与本次执行记录一致',{exact:true}).waitFor();
    const changed=structuredClone(study);changed.rows[2].facts.simTime_s+=1;
    await upload(JSON.stringify(changed));await page.getByText(/相同条件下的执行记录有差异.*仿真用时/).waitFor();
    changed.config.margin=.4;await upload(JSON.stringify(changed));await page.getByText(/执行条件有变化.*margin/).waitFor();
    await upload('{bad');await page.getByText(/无法解析试跑单/).waitFor();
    assert.equal((await get('/projects/'+pid+'/overview')).counts.runs,1);
    assert.equal((await get('/runs/'+id)).config.speed,1.25);assert.equal((await get('/scenarios/'+sid)).config.speed,1);
    // Change one intermediate sample in the isolated browser response; preserve all database rows.
    await page.route('**/api/v1/runs/'+id,async route=>{
      const response=await route.fetch(),body=await response.json();
      body.data.result.trajectory[1].pos[0]+=.25;
      await route.fulfill({response,json:body});
    });
    await page.reload();await page.getByText('核对开工前速度试跑',{exact:true}).click();
    await upload(downloaded);await page.getByText(/原始轨迹帧与保存的指纹不符/).waitFor();
    assert.deepEqual(errors,[]);console.log(JSON.stringify({version:(await get('/health')).version,candidates:study.rows.map(r=>({speed:r.speed,time_s:r.facts.simTime_s,verdict:r.facts.assessment})),adopted:1.25,projectRunsBeforeSubmission:0,projectRunsAfterSubmission:1,sourcePreserved:true,matched:true,intermediateFrameDriftDetected:true,metricDriftDetected:true,changedConfigDetected:true,invalidFileRejected:true,mobileWidth:390,pageErrors:errors}));
  } finally {try{await browser?.close();}finally{service.kill('SIGTERM');await exited;await fs.rm(storage,{recursive:true,force:true});}}
})().catch(e=>{console.error(e);process.exitCode=1;});
