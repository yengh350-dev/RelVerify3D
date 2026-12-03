// Isolated worker runs. Open their saved results in the shipped application and follow the terminal replay link.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert=require('node:assert/strict'), fs=require('node:fs/promises');
const {resolve,join}=require('node:path'), {tmpdir}=require('node:os');
const {fork}=require('node:child_process'), {once}=require('node:events'), {setTimeout:delay}=require('node:timers/promises');
(async()=>{
  const root=process.env.RV_APP_ROOT || resolve(__dirname,'..'),storage=await fs.mkdtemp(join(tmpdir(),'rv411-stop-ui-'));
  const port=process.env.RV_QA_PORT || '4937',base='http://127.0.0.1:'+port;
  const server=fork(join(root,'server/index.mjs'),[],{cwd:root,env:{...process.env,PORT:port,RV_ORIGIN:base,RV_STORAGE:storage,RV_TEST_MODE:'1'},stdio:['ignore','ignore','inherit','ipc']});
  const exited=once(server,'exit');let browser;
  try{
    await Promise.race([once(server,'message',{signal:AbortSignal.timeout(60000)}),exited.then(()=>{throw Error('server stopped')})]);
    browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const post=async(path,body,expected)=>{const response=await page.request.post(base+'/api/v1'+path,{data:body,headers:{'X-RV-Client':'web'}});assert.equal(response.status(),expected);return(await response.json()).data;};
    const {timeoutOrder,stoppedBeforeDispatch}=await import('./v411-handover-benchmark.mjs');
    const project=await post('/projects',{name:'停止工单验收',domain:'warehouse'},201);
    await page.goto(base);await page.evaluate(id=>localStorage.setItem('rv.project',id),project.id);
    const output=[];
    for(const [config,station,expectedPhase] of [[timeoutOrder(),'T3','at-station'],[stoppedBeforeDispatch(),'B','between-stations']]){
      const run=await post('/projects/'+project.id+'/runs',{config,name:'停工演练'},202);
      let record;
      for(let attempt=0;attempt<100;attempt++){
        const row=await page.request.get(base+'/api/v1/runs/'+run.id);
        record=(await row.json()).data;if(record.result)break;await delay(70);
      }
      assert.ok(record.result);await page.goto(base+'/experiments?run='+run.id);
      const handover=page.locator('.handover-record').filter({has:page.getByText('逐站交接记录 · 仅完成部分工单',{exact:true})});await handover.locator('summary').click();
      const stop=handover.getByRole('region',{name:'停工交接'});await stop.waitFor();
      assert.match(await stop.innerText(),new RegExp(station));assert.match(await stop.innerText(),/尚未开始的站点/);
      const ready=page.waitForEvent('download');await handover.getByRole('button',{name:'导出交接记录'}).click();
      const data=JSON.parse(await fs.readFile(await(await ready).path(),'utf8'));assert.equal(data.stop.phase,expectedPhase);
      const width=await page.evaluate(()=>document.documentElement.scrollWidth);assert.ok(width<=390);
      if(process.env.RV_QA_SCREENSHOTS && expectedPhase==='at-station'){
        await fs.mkdir(process.env.RV_QA_SCREENSHOTS,{recursive:true});await stop.screenshot({path:join(process.env.RV_QA_SCREENSHOTS,'stopped-workorder-mobile.png')});
      }
      await stop.getByRole('link',{name:/回放停止帧/}).click();
      await page.waitForURL(u=>u.pathname==='/simulate' && u.searchParams.get('replay')===run.id);
      assert.equal(Number(new URL(page.url()).searchParams.get('time')),record.result.trajectory.at(-1).t);
      output.push({status:record.result.metrics.status,phase:data.stop.phase,activeId:data.stop.activeId,nextListedId:data.stop.nextListedId,
        outstanding_s:data.stop.remainingAtActive_s,replay_s:data.stop.terminalFrame_s,unstarted:data.stop.unstarted.map(g=>({id:g.id,awaits:g.missingPredecessors}))});
    }
    assert.deepEqual(errors,[]);console.log(JSON.stringify({cases:output,mobileWidth:390,pageErrors:errors}));
  }finally{try{await browser?.close()}finally{server.kill('SIGTERM');await exited;await fs.rm(storage,{recursive:true,force:true});}}
})().catch(e=>{console.error(e);process.exitCode=1;});
