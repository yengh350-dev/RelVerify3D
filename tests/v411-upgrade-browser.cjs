// Usage: RV_PREVIOUS_ROOT=<archived 4.10 root> RV_APP_ROOT=<built 4.11 root>
// Both launches use the same new temp database. Only executable code and shared
// dependencies are read from the supplied installations.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {DatabaseSync}=require('node:sqlite');
const fs=require('node:fs/promises'),assert=require('node:assert/strict');
const {join,resolve}=require('node:path'),{tmpdir}=require('node:os');
const {createHash}=require('node:crypto'),{pathToFileURL}=require('node:url');
const {fork}=require('node:child_process'),{once}=require('node:events'),{setTimeout:delay}=require('node:timers/promises');

(async()=>{
  const current=resolve(process.env.RV_APP_ROOT||join(__dirname,'..'));
  assert.ok(process.env.RV_PREVIOUS_ROOT,'RV_PREVIOUS_ROOT must point to an archived 4.10.0 project');
  const archive=resolve(process.env.RV_PREVIOUS_ROOT);
  const temp=await fs.mkdtemp(join(tmpdir(),'rv411-upgrade-')),old=join(temp,'v410'),storage=join(temp,'data');
  const port=process.env.RV_QA_PORT||'4917',base='http://127.0.0.1:'+port;
  let service,exited,browser;
  const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
  async function boot(root,version){
    service=fork(join(root,'server/index.mjs'),[],{cwd:root,execArgv:[],env:{...process.env,PORT:port,RV_STORAGE:storage,RV_TEST_MODE:'1',RV_ORIGIN:base},stdio:['ignore','ignore','inherit','ipc']});
    exited=once(service,'exit');
    await Promise.race([once(service,'message',{signal:AbortSignal.timeout(60000)}),exited.then(()=>{throw Error('early service exit')})]);
    assert.equal((await api('/health')).version,version);
  }
  async function stop(){if(service){service.kill('SIGTERM');await exited;service=null;}}
  async function api(path,body){
    const r=await fetch(base+'/api/v1'+path,body===undefined?{}:{method:'POST',headers:{'X-RV-Client':'web','Content-Type':'application/json'},body:JSON.stringify(body)});
    const json=await r.json();assert.ok(r.ok,JSON.stringify(json.error));return json.data;
  }
  async function done(id){
    for(let i=0;i<200;i++){
      const r=await api('/runs/'+id);
      if(r.status==='completed')return r;
      assert.ok(['queued','running'].includes(r.status),r.error);await delay(100);
    }
    throw Error('worker did not finish within 20 s');
  }
  function bytes(id){
    const db=new DatabaseSync(join(storage,'platform.sqlite'),{readOnly:true});
    try{return Buffer.from(db.prepare('SELECT CAST(result AS BLOB) stored FROM runs WHERE id=?').get(id).stored);}
    finally{db.close();}
  }
  try{
    assert.equal(JSON.parse(await fs.readFile(join(archive,'package.json'))).version,'4.10.0');
    await fs.mkdir(old);await fs.cp(join(archive,'server'),join(old,'server'),{recursive:true});
    await fs.copyFile(join(archive,'package.json'),join(old,'package.json'));
    await fs.symlink(join(archive,'dist'),join(old,'dist'),'dir');
    await fs.symlink(join(current,'node_modules'),join(old,'node_modules'),'dir');
    await boot(old,'4.10.0');
    const {MISSION_TASKS}=await import(pathToFileURL(join(archive,'dist/mission-catalog.js')));
    const task=MISSION_TASKS.find(t=>t.id==='cp-counterflow');
    const project=await api('/projects',{name:'版本交接验收',domain:'campus'});
    const queued=await api('/projects/'+project.id+'/runs',{name:'旧版会车记录',config:task.config});
    const historical=await done(queued.id),before=bytes(queued.id);
    assert.equal(historical.result.metrics.collisions,3);assert.ok(historical.result.metrics.minClearance<0);
    await stop();await boot(current,'4.11.0');
    assert.deepEqual(await api('/runs/'+queued.id),historical);assert.ok(bytes(queued.id).equals(before));
    browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const page=await browser.newPage({viewport:{width:1350,height:950}});page.setDefaultTimeout(30000);
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base);await page.evaluate(id=>localStorage.setItem('rv.project',id),project.id);
    await page.goto(base+'/experiments?run='+queued.id);
    const risks=page.locator('details.clearance-review');
    await risks.locator('summary').click();await risks.locator('li').nth(2).waitFor();
    assert.equal(await risks.locator('li').count(),3);
    await page.getByRole('link',{name:'复制配置再运行'}).click();
    await page.getByRole('heading',{name:'复跑条件',exact:true}).waitFor();
    await page.getByRole('button',{name:'提交服务端实验',exact:true}).click();
    await page.waitForURL(u=>u.pathname==='/experiments'&&u.searchParams.has('run')&&u.searchParams.get('run')!==queued.id);
    const child=await done(new URL(page.url()).searchParams.get('run')),r=child.result;
    assert.equal(child.projectId,project.id);assert.equal(child.sourceRunId,historical.id);
    assert.deepEqual(child.config,historical.config);assert.equal(r.metrics.status,'completed');
    assert.equal(r.world.geometryHash,historical.result.world.geometryHash);assert.notEqual(r.engineVersion,historical.result.engineVersion);
    assert.equal(r.metrics.collisions,0);assert.ok(r.metrics.minClearance>=child.config.margin);assert.equal(r.metrics.completed.length,4);
    await page.reload();const lineage=page.locator('details.rerun-evidence');
    await lineage.locator('summary').click();await lineage.getByText(/执行引擎指纹 · 有变化/).waitFor();
    await page.goto(base+'/experiments?run='+queued.id);await risks.locator('summary').click();
    await risks.locator('li').nth(2).waitFor();assert.equal(await risks.locator('li').count(),3);
    assert.deepEqual(await api('/runs/'+queued.id),historical);
    const after=bytes(queued.id);assert.ok(before.equals(after));assert.deepEqual(errors,[]);
    console.log(JSON.stringify({previousVersion:'4.10.0',currentVersion:'4.11.0',isolatedDatabase:true,
      pastResultBytes:before.length,beforeSha256:hash(before),afterSha256:hash(after),originalUnchanged:true,
      oldOverlaps:historical.result.metrics.collisions,newOverlaps:r.metrics.collisions,
      oldMinimum_m:historical.result.metrics.minClearance,newMinimum_m:r.metrics.minClearance,
      requiredMargin_m:child.config.margin,completed:r.metrics.completed,sourceRunIdMatches:true,
      browserRerun:true,preservedConfig:true,sameGeometryHash:true,engineChangeShown:true,pageErrors:errors}));
  }finally{try{await browser?.close()}finally{await stop();await fs.rm(temp,{recursive:true,force:true});}}
})().catch(e=>{console.error(e);process.exitCode=1});
