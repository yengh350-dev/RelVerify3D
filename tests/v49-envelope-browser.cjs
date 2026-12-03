const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {join,resolve}=require('node:path'),{fork}=require('node:child_process'),{once}=require('node:events'),{tmpdir}=require('node:os');
(async()=>{
  const root=resolve(__dirname,'..'),storage=await fs.mkdtemp(join(tmpdir(),'rv49-load-')),port=process.env.RV_QA_PORT||'4821',base='http://127.0.0.1:'+port;
  const service=fork(join(root,'server/index.mjs'),[],{cwd:root,env:{...process.env,RV_STORAGE:storage,RV_ORIGIN:base,PORT:port,RV_TEST_MODE:'1'},stdio:['ignore','ignore','inherit','ipc']});
  const exited=once(service,'exit');let browser;
  try{
    await Promise.race([once(service,'message',{signal:AbortSignal.timeout(60000)}),exited.then(()=>{throw Error('service stopped')})]);
    browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const page=await browser.newPage({viewport:{width:1400,height:900}}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const post=(path,data)=>page.request.post(base+'/api/v1'+path,{data,headers:{'X-RV-Client':'web'}});
    const project=await post('/projects',{name:'装载校核验收',domain:'warehouse'});assert.equal(project.status(),201);
    const {MISSION_TASKS}=await import('../dist/mission-catalog.js');const cfg=MISSION_TASKS.find(t=>t.id==='wh-crossdock-merge').config;
    const scene=await post('/projects/'+(await project.json()).data.id+'/scenarios',{name:'双线交接',config:cfg});
    assert.equal(scene.status(),201);const sid=(await scene.json()).data.id;
    for(const extra of [-1,'150',1001]) assert.equal((await post('/simulation/preflight',{config:cfg,extraRadius_mm:extra})).status(),422);
    await page.goto(base+'/simulate?scenario='+sid);await page.getByRole('button',{name:'工况与校核',exact:true}).click();
    const input=page.getByLabel('额外包络半径 / mm'),inspect=page.getByRole('button',{name:'校核当前场景'});
    await input.fill('1001');assert.ok(await inspect.isDisabled());await input.fill('150');
    await inspect.click();const panel=page.getByRole('region',{name:'装载余量校核结果'});await panel.waitFor();
    await panel.getByLabel('查看站点').selectOption('T3');await panel.getByRole('img').waitFor();
    assert.ok((await panel.innerText()).includes('找到替代路线 2 站'));
    await panel.getByRole('button',{name:'放大最紧路段'}).click();await panel.getByRole('button',{name:'查看全场'}).click();
    await panel.getByRole('button',{name:'在三维视图定位设施'}).click();
    const ready=page.waitForEvent('download');await page.getByRole('button',{name:'导出校核报告'}).click();
    const result=JSON.parse(await fs.readFile(await (await ready).path(),'utf8'));
    assert.deepEqual(result.tasks.map(t=>t.envelope.status),['original','original','alternative','alternative']);
    await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if(process.env.RV_QA_SCREENSHOTS){await fs.mkdir(process.env.RV_QA_SCREENSHOTS,{recursive:true});await panel.screenshot({path:join(process.env.RV_QA_SCREENSHOTS,'envelope-mobile.png'),style:'.sim-controls-heading {position:static !important}'});}
    await panel.getByRole('button',{name:'将工作净距设为 0.27 m'}).click();await panel.waitFor({state:'detached'});assert.equal(await input.inputValue(),'0');
    await page.getByRole('button',{name:'另存为',exact:true}).click();
    await page.waitForURL(u=>u.searchParams.has('scenario')&&u.searchParams.get('scenario')!==sid);
    const getScene=async id=>(await (await page.request.get(base+'/api/v1/scenarios/'+id)).json()).data.config;
    assert.equal((await getScene(new URL(page.url()).searchParams.get('scenario'))).margin,.27);
    assert.equal((await getScene(sid)).margin,.12);
    assert.deepEqual(errors,[]);console.log(JSON.stringify({extraRadius_mm:150,requiredClearance_m:.27,stations:result.tasks.map(t=>({id:t.id,status:t.envelope.status,nominal_m:t.envelope.nominal.minimum_m,alternative_m:t.envelope.alternative?.minimum_m??null})),originalMargin_m:.12,savedMargin_m:.27,mobileWidth:390,exported:true,pageErrors:errors}));
  } finally {try{await browser?.close()}finally{service.kill('SIGTERM');await exited;await fs.rm(storage,{recursive:true,force:true})}}
})().catch(e=>{console.error(e);process.exitCode=1});
