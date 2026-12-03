// RV_PREVIOUS_ROOT selects the archived 4.8 program (same dependencies). Both
// versions operate only on one newly created and disposable SQLite workspace.
const fs=require('node:fs/promises'),{tmpdir}=require('node:os'),{resolve,join}=require('node:path');
const {fork}=require('node:child_process'),{once}=require('node:events'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
  const current=resolve(__dirname,'..'),previous=process.env.RV_PREVIOUS_ROOT;
  assert.ok(previous,'Set RV_PREVIOUS_ROOT to a runnable 4.8.0 server directory');
  const storage=await fs.mkdtemp(join(tmpdir(),'rv49-historical-')),port=process.env.RV_QA_PORT||'4865',base='http://127.0.0.1:'+port;
  let service,exit,browser;
  async function start(root) {
    service=fork(join(root,'server/index.mjs'),[],{cwd:root,env:{...process.env,PORT:port,RV_STORAGE:storage,RV_ORIGIN:base,RV_TEST_MODE:'1'},stdio:['ignore','ignore','inherit','ipc']});
    exit=once(service,'exit');await Promise.race([once(service,'message',{signal:AbortSignal.timeout(60000)}),exit.then(()=>{throw Error('early exit')})]);
  }
  async function stop(){if(service){service.kill('SIGTERM');await exit;service=null;}}
  async function api(path,body){
    const response=await fetch(base+'/api/v1'+path,body===undefined?{}:{method:'POST',headers:{'X-RV-Client':'web','Content-Type':'application/json'},body:JSON.stringify(body)});
    const data=await response.json();assert.ok(response.ok,JSON.stringify(data));return data.data;
  }
  try{
    await start(previous);assert.equal((await api('/health')).version,'4.8.0');
    const project=await api('/projects',{name:'原始收货记录',domain:'warehouse'});
    const {RELATION_TASKS}=await import(join(previous,'dist/relation-catalog.js'));
    const template=RELATION_TASKS.find(t=>t.id==='rel-receiving-intake'),path='/projects/'+project.id+'/relation-checks';
    const query='找未完全位于标线区内的托盘',cfg={...template.config,templateId:template.id,query};
    const old=await api(path,cfg),unchanged=await api(path,{...template.config,templateId:template.id});
    assert.equal(old.result.answer,'p1');await stop();
    await start(current);assert.equal((await api('/health')).version,'4.9.0');
    assert.deepEqual(await api('/relation-checks/'+old.id),old);
    browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const page=await browser.newPage({viewport:{width:1300,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base);await page.evaluate(id=>localStorage.setItem('rv.project',id),project.id);
    await page.goto(base+'/verification?check='+old.id);
    const record=page.locator('.relation-record');await record.getByText('保存的判读条件',{exact:true}).waitFor();
    await record.getByRole('complementary',{name:'历史查询的判读差异'}).waitFor();
    await record.getByRole('link',{name:'用此配置新建回合',exact:true}).click();
    const response=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/relation-checks'));
    await page.getByRole('button',{name:'运行并保存完整回合'}).click();
    const derived=(await (await response).json()).data;
    assert.equal(derived.config.sourceCheckId,old.id);assert.equal(derived.result.answer,'p2');
    assert.deepEqual(await api('/relation-checks/'+old.id),old);
    await page.goto(base+'/verification?check='+unchanged.id);await record.getByText('保存的判读条件',{exact:true}).waitFor();assert.equal(await record.getByRole('complementary',{name:'历史查询的判读差异'}).count(),0);
    assert.deepEqual(errors,[]);console.log(JSON.stringify({originalVersion:old.result.engineVersion,derivedVersion:derived.result.engineVersion,oldAnswer:old.result.answer,newAnswer:derived.result.answer,sourcePreserved:true,sourceLinked:true,driftShown:true,equivalentHistoricalQueryQuiet:true,pageErrors:errors}));
  }finally{try{await browser?.close()}finally{await stop();await fs.rm(storage,{recursive:true,force:true});}}
})().catch(e=>{console.error(e);process.exitCode=1});
