const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { once } = require('node:events');
const { fork } = require('node:child_process');
const { tmpdir } = require('node:os');
const { resolve, join } = require('node:path');
const { setTimeout:pause } = require('node:timers/promises');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

(async () => {
  const root=resolve(__dirname,'..');
  const tmp=await fs.mkdtemp(join(tmpdir(),'rv412-field-browser-'));
  const port=process.env.RV_QA_PORT || '4972', base='http://127.0.0.1:'+port;
  const service=fork(join(root,'server/index.mjs'),[],{
    cwd:root,execArgv:[],stdio:['ignore','ignore','inherit','ipc'],
    env:{...process.env,RV_ORIGIN:base,PORT:port,RV_STORAGE:tmp,RV_TEST_MODE:'1'},
  });
  const exited=once(service,'exit');
  let browser;
  try {
    await Promise.race([once(service,'message',{signal:AbortSignal.timeout(60000)}),exited.then(()=>{throw Error('startup failed');})]);
    browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const page=await browser.newPage({viewport:{width:1440,height:980},acceptDownloads:true,reducedMotion:'reduce'});
    page.setDefaultTimeout(12000);
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    async function request(path, status, body) {
      const response=body ? await page.request.post(base+'/api/v1'+path,{data:body,headers:{'X-RV-Client':'web'}}) : await page.request.get(base+'/api/v1'+path);
      const json=await response.json();assert.equal(response.status(),status,path+' '+JSON.stringify(json.error));return json;
    }
    const task=(await import('../dist/mission-catalog.js')).MISSION_TASKS.find(t=>t.id==='wh-crossdock-merge');
    const project=(await request('/projects',201,{name:'越库线试点验收',domain:'warehouse'})).data.id;
    const emptyProject=(await request('/projects',201,{name:'第二条试验线',domain:'warehouse'})).data.id;
    const prefix='/projects/'+project;
    const source=(await request(prefix+'/runs',202,{name:task.title,config:task.config})).data.id;
    let savedRun;
    const until=Date.now()+40000;
    do {
      savedRun=(await request('/runs/'+source+'?view=comparison',200)).data;
      if (!['queued','running'].includes(savedRun.status)) break;
      await pause(150);
    } while(Date.now()<until);
    assert.equal(savedRun.status,'completed',savedRun.error);
    const url=base+'/field-pilot?project='+project+'&run='+source;
    await page.goto(base+'/experiments?run='+source);
    await page.getByRole('link',{name:'评估本次工单的班次产能',exact:true}).click();
    await page.waitForURL(url);
    await page.getByRole('heading',{name:'班次试点评估',exact:true}).waitFor();
    const sourceSelect=page.getByLabel('来源实验',{exact:true});
    await page.waitForFunction(id=>Array.from(document.querySelectorAll('select')).some(el=>el.value===id),source);
    assert.equal(await sourceSelect.inputValue(),source);
    const photo=page.getByAltText('标准仓储场景的三维仿真视图');
    await photo.waitFor();
    assert.ok(await photo.evaluate(async img=>{await img.decode();return img.naturalWidth>0;}),'warehouse preview could not be decoded');
    const shots=process.env.RV_QA_SCREENSHOTS;
    if(shots){await fs.mkdir(shots,{recursive:true});await page.screenshot({path:join(shots,'field-pilot-entry.png'),animations:'disabled'});}
    const name='四站越库 · 早班复核';
    const input=label=>page.getByLabel(label,{exact:true});
    const button=label=>page.getByRole('button',{name:label,exact:true});
    for(const [label,value] of [
      ['评估名称',name],['班次时长（分钟）','480'],['预留时间（分钟）','45'],
      ['每单件数','4'],['班次目标（件）','680'],['批间复位（秒）',''],['耗时上浮（%）','20'],
    ]) await input(label).fill(value);
    const report=page.getByRole('region',{name:'班次评估结果',exact:true});
    async function action(label,path) {
      const pending=page.waitForResponse(r=>r.url()===base+'/api/v1'+prefix+path && r.request().method()==='POST');
      await button(label).click();
      const result=await pending,json=await result.json();
      assert.ok(result.ok(),JSON.stringify(json.error));return json.data;
    }
    const initial=await action('计算班次产能','/field-pilots/preview');
    assert.equal(initial.capacity.status,'needs-reset');
    await report.waitFor();assert.equal((await request(prefix+'/field-pilots',200)).meta.total,0);
    await input('批间复位（秒）').fill('45');
    const estimate=await action('计算班次产能','/field-pilots/preview');
    assert.equal(estimate.capacity.status,'sensitive');assert.equal(estimate.field.status,'empty');
    assert.equal(estimate.capacity.nominal.units,680);assert.equal(estimate.capacity.conservative.units,568);
    await page.getByText('录入现场计时',{exact:true}).click();
    await input('现场计时（秒）').fill('125,50\n119,55');
    await input('计时来源').fill('验收用假设计时 · 包装区 A / 记录 QA-02');
    assert.equal(await button('归档评估').count(),0,'stale preview may not be archived');
    const measured=await action('计算班次产能','/field-pilots/preview');
    assert.equal(measured.field.slowCase.units,580);
    for(const label of ['名义工况','耗时上浮 20%','现场样本慢端']) await report.getByText(label,{exact:true}).waitFor();
    await report.getByText('缺 112 件',{exact:false}).waitFor();
    const archived=await action('归档评估','/field-pilots');
    assert.ok(archived.id);assert.equal(archived.field.slowCase.units,580);
    await button('打开归档 '+name).waitFor();
    await page.reload();
    await button('打开归档 '+name).click();
    await report.waitFor();await report.getByText('已归档',{exact:true}).waitFor();
    assert.equal(await input('班次目标（件）').inputValue(),'680');
    assert.equal(await input('批间复位（秒）').inputValue(),'45');
    const event=page.waitForEvent('download');await button('导出 JSON').click();
    const downloaded=JSON.parse(await fs.readFile(await(await event).path(),'utf8'));
    assert.deepEqual(downloaded,archived);
    await page.emulateMedia({media:'print'});
    assert.ok(await report.isVisible());
    assert.equal(await page.getByRole('button',{name:'计算班次产能',includeHidden:true}).isVisible(),false);
    const printed=await page.pdf({format:'A4',printBackground:true});
    assert.equal(printed.subarray(0,5).toString(),'%PDF-');assert.ok(printed.length>1000);
    await page.emulateMedia({media:'screen'});
    if(shots){
      await page.evaluate(()=>window.scrollTo(0,0));
      await page.screenshot({path:join(shots,'field-pilot-desktop.png'),animations:'disabled'});
      await report.screenshot({path:join(shots,'field-pilot-report.png'),animations:'disabled'});
    }
    await page.setViewportSize({width:390,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'390px layout overflows horizontally');
    if(shots) await report.screenshot({path:join(shots,'field-pilot-mobile.png'),animations:'disabled'});
    await page.goto(base+'/field-pilot?project='+emptyProject+'&run='+source);
    await page.getByRole('heading',{name:'班次试点评估',exact:true}).waitFor();
    await page.waitForLoadState('networkidle');
    assert.equal(await button('打开归档 '+name).count(),0);
    assert.equal(await report.count(),0);
    const otherHistory=await request('/projects/'+emptyProject+'/field-pilots',200);
    assert.equal(otherHistory.meta.total,0);assert.equal((await request(prefix+'/field-pilots',200)).meta.total,1);
    // Fifty rows exercise the printed handover packet past the first sheet.
    const appendixName='长样本归档打印验收';
    const longSamples=Array.from({length:50},(_,i)=>({orderSeconds:201+i,resetSeconds:1101+i}));
    await request(prefix+'/field-pilots',201,{name:appendixName,runId:source,inputs:archived.capacity.inputs,
      sourceNote:'自动化样例，为检查分页而生成',samples:longSamples,requestKey:require('node:crypto').randomUUID()});
    await page.setViewportSize({width:1440,height:980});
    await page.goto(url);await button('打开归档 '+appendixName).click();
    await report.getByText('已归档',{exact:true}).waitFor();
    await page.emulateMedia({media:'print'});
    const rows=report.locator('tbody tr');
    assert.equal(await rows.count(),50);
    assert.ok(await rows.last().evaluate(el=>el.getBoundingClientRect().height>0),'print CSS clips the final sample');
    const longPDF=await page.pdf({format:'A4',printBackground:true});
    if(process.env.RV_QA_PRINT_PDF)await fs.writeFile(process.env.RV_QA_PRINT_PDF,longPDF);
    const totalArchives=(await request(prefix+'/field-pilots',200)).meta.total;
    assert.equal(totalArchives,2);
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({
      version:(await request('/health',200)).data.version,route:'/field-pilot',template:task.id,modelOrderSeconds:estimate.capacity.orderSeconds,
      nominalUnits:estimate.capacity.nominal.units,stressedUnits:estimate.capacity.conservative.units,
      hypotheticalObservedSlowUnits:archived.field.slowCase.units,absentReturn:initial.capacity.status,
      sampleCount:archived.field.count,createdArchives:totalArchives,reopenedExportMatches:true,projectIsolation:true,
      mobileWidth:390,printPDFBytes:printed.length,appendixRows:longSamples.length,appendixPDFBytes:longPDF.length,pageErrors:errors,
    },null,2));
  } finally {
    try { await browser?.close(); }
    finally {if(service.exitCode===null && service.signalCode===null)service.kill('SIGTERM');await exited;await fs.rm(tmp,{force:true,recursive:true});}
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
