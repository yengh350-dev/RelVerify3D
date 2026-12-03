const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {resolve,join}=require('node:path');
const {tmpdir}=require('node:os');
const {fork}=require('node:child_process');
const {once}=require('node:events');
(async()=>{
  const root=resolve(__dirname,'..'),store=await fs.mkdtemp(join(tmpdir(),'rv49-query-'));
  const port=process.env.RV_QA_PORT||'4843',base='http://127.0.0.1:'+port;
  const child=fork(join(root,'server/index.mjs'),[],{cwd:root,env:{...process.env,PORT:port,RV_ORIGIN:base,RV_STORAGE:store,RV_TEST_MODE:'1'},stdio:['ignore','ignore','inherit','ipc']});
  const exited=once(child,'exit');let browser;
  try{
    await Promise.race([once(child,'message',{signal:AbortSignal.timeout(90000)}),exited.then(()=>{throw Error('Service exited before ready')})]);
    browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const page=await browser.newPage({viewport:{width:1330,height:860}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
    const headers={'X-RV-Client':'web'};
    const p=await page.request.post(base+'/api/v1/projects',{headers,data:{name:'收货违规核查',domain:'warehouse'}});
    assert.equal(p.status(),201);const project=(await p.json()).data;
    await page.goto(base);await page.evaluate(id=>localStorage.setItem('rv.project',id),project.id);
    await page.goto(base+'/verification?task=rel-receiving-intake');
    await page.getByText('查询写法与单位',{exact:true}).click();await page.getByRole('button',{name:'检查未完整入区的托盘'}).click();
    const input=page.getByLabel('关系查询',{exact:true}),save=page.getByRole('button',{name:'运行并保存完整回合'});
    const query=await input.inputValue();assert.equal(query,'找未完全位于标线区内的托盘');
    await page.getByText(/判读条件.*未完整进入任一已知标线区/).waitFor();
    const returned=page.waitForResponse(r=>r.url().endsWith('/relation-checks')&&r.request().method()==='POST');
    await save.click();const saved=(await (await returned).json()).data;assert.equal(saved.result.answer,'p2');assert.equal(saved.result.outcome,'verified');
    await input.fill('找与输送机净距不足 300 mm 的料车');await page.getByText(/判读条件.*0\.3 m/).waitFor();
    const unsupported='找红色的托盘';await input.fill(unsupported);
    assert.equal(await input.getAttribute('aria-invalid'),'true');assert.ok(await save.isDisabled());assert.match(await page.getByRole('alert').innerText(),/无法完整解释/);
    const invalid=await page.request.post(base+'/api/v1/projects/'+project.id+'/relation-checks',{headers,data:{...saved.config,query:unsupported}});assert.equal(invalid.status(),422);
    await page.goto(base+'/verification?check='+saved.id);await page.getByText('保存的判读条件',{exact:true}).waitFor();await page.getByText(saved.result.run.query.description,{exact:true}).waitFor();
    await page.setViewportSize({width:390,height:844});const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);assert.ok(overflow<=1);
    assert.deepEqual(errors,[]);console.log(JSON.stringify({template:'rel-receiving-intake',text:query,verifiedObject:saved.result.answer,recordedCondition:saved.result.run.query.description,unitNormalized_m:.3,unsupportedBlockedInUI:true,unsupportedApiStatus:invalid.status(),archiveShowsSavedCondition:true,mobileWidth:390,mobileOverflow_px:overflow,pageErrors:errors}));
  }finally{try{await browser?.close()}finally{child.kill('SIGTERM');await exited;await fs.rm(store,{recursive:true,force:true})}}
})().catch(e=>{console.error(e);process.exitCode=1});
