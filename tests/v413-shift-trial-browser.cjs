// Real browser, API, worker and SQLite; both clocks advance only in this isolated QA process.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { once } = require('node:events');
const { fork } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { tmpdir } = require('node:os');
const { resolve, join } = require('node:path');
const { setTimeout: pause } = require('node:timers/promises');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

async function main() {
  const root = resolve(__dirname, '..');
  const tmp = await fs.mkdtemp(join(tmpdir(), 'rv413-trial-'));
  const preloader = join(tmp, 'test-clock.cjs');
  const clockStart = '2031-03-17T00:00:00+08:00';
  await fs.writeFile(preloader, [
    "const { mock } = require('node:test');",
    "const { isMainThread } = require('node:worker_threads');",
    "if (isMainThread && process.send) {",
    "  mock.timers.enable({apis:['Date'], now:Date.parse(process.env.QA_CLOCK_START)});",
    "  process.on('message', message => {",
    "    if (message.type !== 'qa-clock') return;",
    "    mock.timers.setTime(Date.parse(message.iso));",
    "    process.send({type:'qa-clock-applied',iso:new Date().toISOString()});",
    "  });",
    "}",
  ].join('\n'));
  const port = process.env.RV_QA_PORT || '4957', base = 'http://127.0.0.1:'+port;
  const service = fork(join(root, 'server/index.mjs'), [], {
    cwd:root, execArgv:['--require',preloader], stdio:['ignore','ignore','inherit','ipc'],
    env:{...process.env, PORT:port, RV_ORIGIN:base, RV_STORAGE:tmp, RV_TEST_MODE:'1', QA_CLOCK_START:clockStart},
  });
  const exited = once(service,'exit');
  let browser;
  try {
    const started = await Promise.race([
      once(service,'message',{signal:AbortSignal.timeout(60000)}),
      exited.then(() => { throw Error('Trial service exited before startup'); }),
    ]);
    assert.equal(started[0].type,'test-ready');
    browser = await chromium.launch({executablePath:process.env.CHROME_PATH, headless:true,
      args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const page = await browser.newPage({viewport:{width:1440,height:960},acceptDownloads:true,
      timezoneId:'Asia/Shanghai',reducedMotion:'reduce'});
    page.setDefaultTimeout(12000);
    await page.clock.setFixedTime(new Date(clockStart));
    const pageErrors = [];
    page.on('pageerror',e=>pageErrors.push(e.message));

    async function advance(iso) {
      const ack = once(service,'message',{signal:AbortSignal.timeout(8000)});
      service.send({type:'qa-clock',iso});
      assert.deepEqual((await ack)[0],{type:'qa-clock-applied',iso:new Date(iso).toISOString()});
      await page.clock.setFixedTime(new Date(iso));
    }
    async function api(path, status=200, body) {
      const endpoint=base+'/api/v1'+path;
      const res=body ? await page.request.post(endpoint,{headers:{'X-RV-Client':'web'},data:body}) : await page.request.get(endpoint);
      const data=await res.json();
      assert.equal(res.status(),status,path+' '+JSON.stringify(data.error));
      return data;
    }
    const label = name => page.getByLabel(name,{exact:true});
    const button = name => page.getByRole('button',{name,exact:true});
    async function submit(name,path,status) {
      const pending=page.waitForResponse(r=>r.request().method()==='POST' && r.url()===base+'/api/v1'+path);
      await button(name).click();
      const res=await pending;const data=await res.json();
      assert.equal(res.status(),status,name+' '+JSON.stringify(data.error));
      return data.data;
    }
    async function shot(name) {
      if (!process.env.RV_QA_SCREENSHOTS) return;
      await fs.mkdir(process.env.RV_QA_SCREENSHOTS,{recursive:true});
      await page.screenshot({path:join(process.env.RV_QA_SCREENSHOTS,name+'.png'),animations:'disabled'});
    }
    const project = (await api('/projects',201,{name:'华东仓 · 收货月台',domain:'warehouse'})).data;
    const other = (await api('/projects',201,{name:'线边备料 · 独立项目',domain:'factory'})).data;
    const scope='/projects/'+project.id, path=scope+'/shift-trials';
    const task=(await import('../dist/mission-catalog.js')).MISSION_TASKS.find(t=>t.id==='wh-crossdock-merge');
    const run=(await api(scope+'/runs',202,{name:'四站越库搬运',config:task.config})).data;
    let recorded;
    for(let i=0;i<200;i++) {
      recorded=(await api('/runs/'+run.id+'?view=comparison')).data;
      if (!['queued','running'].includes(recorded.status)) break;
      await pause(150);
    }
    assert.equal(recorded.status,'completed',recorded.error);
    const archiveName='仓储越库 · 单机早班';
    const pilot=(await api(scope+'/field-pilots',201,{name:archiveName,runId:run.id,
      inputs:{mode:'repeat',shiftMinutes:480,reserveMinutes:45,unitsPerOrder:4,targetUnits:680,resetSeconds:45,delayPercent:20},requestKey:randomUUID()})).data;
    assert.equal(pilot.capacity.nominal.units,680);
    assert.equal(pilot.capacity.conservative.units,568);
    await page.goto(base+'/field-pilot?project='+project.id+'&run='+run.id);
    await button('打开归档 '+archiveName).click();
    await page.getByRole('link',{name:'登记验证班次',exact:true}).click();
    await page.waitForURL(url=>url.pathname==='/shift-trials' && url.searchParams.get('project')===project.id && url.searchParams.get('pilot')===pilot.id);
    await page.waitForFunction(pid=>Array.from(document.querySelectorAll('select')).some(s=>s.value===pid),pilot.id);
    const shiftRef='月台-0317-早班';
    await label('班次编号').fill(shiftRef);
    await label('计划开班时间').fill('2031-03-17T08:00');
    await label('预测依据').selectOption('nominal');
    await label('原方案预计交付件数').fill('640');
    await label('原方案来源').fill('配车 Excel · QA 第四版');
    const frozen=await submit('冻结班次预测',path,201);
    assert.equal(frozen.status,'frozen');
    assert.equal(frozen.predictedUnits,680);assert.equal(frozen.baselineUnits,640);
    assert.equal(Date.parse(frozen.plannedStart),Date.parse('2031-03-17T08:00:00+08:00'));
    assert.equal(Date.parse(frozen.plannedEnd),Date.parse('2031-03-17T16:00:00+08:00'));
    assert.equal(frozen.actual,null);
    const actual={actualUnits:600,availableUnits:900,sourceNote:'QA模拟台账，月台 A, 柜位 "西"',conditions:'matched',deviationNote:''};
    const actualPath=path+'/'+frozen.id+'/actual';
    const retry=()=>({...actual,requestKey:randomUUID()});
    await api(actualPath,409,retry());
    const register=(ref,time,basis='nominal')=>api(path,201,{pilotId:pilot.id,shiftRef:ref,plannedStart:time,
      basis,baselineUnits:690,baselineSource:'集成商原估算 · QA 样例',requestKey:randomUUID()});
    const changed=(await register('月台-0318-早班','2031-03-18T08:00:00+08:00')).data;
    const demand=(await register('月台-0319-早班','2031-03-19T08:00:00+08:00')).data;
    await register('月台-0320-早班','2031-03-20T08:00:00+08:00','conservative');

    // One second before the registered end, even a valid quantity still belongs to an open shift.
    await advance('2031-03-17T15:59:59+08:00');
    await api(actualPath,409,retry());
    await advance('2031-03-17T16:00:00+08:00');
    // A handheld terminal can lag the server at shift change. The unlock decision
    // must use server time while still displaying the operator's selected time zone.
    await page.clock.setFixedTime(new Date('2031-03-17T15:50:00+08:00'));
    await page.reload();
    await button('查看班次 '+shiftRef).click();
    await label('实际交付件数').fill('600');
    await label('可供交付件数').fill('900');
    await label('台账来源').fill(actual.sourceNote);
    await label('工况对照').selectOption('matched');
    const closed=await submit('提交实际结果',actualPath,201);
    assert.equal(closed.actual.actualUnits,600);assert.equal(closed.actual.sourceNote,actual.sourceNote);
    assert.equal(closed.comparison.modelErrorUnits,80);assert.equal(closed.comparison.baselineErrorUnits,40);
    assert.equal(closed.comparison.modelFalsePass,true);assert.equal(closed.comparison.baselineFalsePass,false);
    await api(actualPath,409,{...retry(),actualUnits:681});

    await advance('2031-03-21T07:00:00+08:00');
    await api(path+'/'+changed.id+'/actual',201,{actualUnits:0,availableUnits:900,conditions:'changed',
      sourceNote:'QA 模拟停线记录',deviationNote:'月台暂停接货，设备改派其他工位。',requestKey:randomUUID()});
    const supplyLimited=(await api(path+'/'+demand.id+'/actual',201,{actualUnits:300,availableUnits:300,
      conditions:'matched',sourceNote:'QA 模拟订单台账 · 可供 300 件',deviationNote:'',requestKey:randomUUID()})).data;
    assert.equal(supplyLimited.comparison.demandLimited,true);
    const overview=(await api(scope+'/shift-trial-summary')).data;
    assert.deepEqual([overview.total,overview.open,overview.overdue,overview.comparable,overview.changed,overview.demandLimited],[4,1,1,1,1,1]);
    assert.deepEqual([overview.model.mae,overview.model.bias,overview.model.falsePass,overview.model.falsePassDenominator],[80,80,1,1]);
    assert.deepEqual([overview.baseline.mae,overview.baseline.bias,overview.baseline.falsePass,overview.baseline.falsePassDenominator],[40,40,0,0]);
    assert.deepEqual([overview.allRecorded.count,overview.allRecorded.modelFalsePass,overview.allRecorded.baselineFalsePass],[3,3,2]);

    const ledger=await page.request.get(base+'/api/v1'+scope+'/shift-trial-ledger.csv?pilotId='+pilot.id);
    assert.equal(ledger.status(),200);assert.match(ledger.headers()['content-type'],/text\/csv/i);
    const bytes=await ledger.body();assert.deepEqual([...bytes.subarray(0,3)],[239,187,191]);
    const csv=bytes.subarray(3).toString('utf8');
    assert.ok(csv.includes('实绩来源'));assert.ok(csv.includes('"' + actual.sourceNote.replaceAll('"','""') + '"'));
    assert.ok(csv.includes(shiftRef));assert.ok(csv.includes(demand.shiftRef));
    await page.reload();
    await button('查看班次 '+shiftRef).click();
    const detailed=page.getByRole('region',{name:'班次验收记录'});
    await detailed.getByText(/实际交付距目标差 80 件/).waitFor();
    await detailed.getByText(/平台预测曾判定达标/).waitFor();
    const event=page.waitForEvent('download');
    await button('导出验收 JSON').click();
    const downloaded=JSON.parse(await fs.readFile(await(await event).path(),'utf8'));
    assert.deepEqual(downloaded,closed);
    await page.evaluate(()=>window.scrollTo(0,0));
    await shot('shift-trial-desktop');
    await page.emulateMedia({media:'print'});
    const pdf=await page.pdf({format:'A4',printBackground:true});
    assert.equal(pdf.subarray(0,5).toString(),'%PDF-');assert.ok(pdf.length>10000);
    if (process.env.RV_QA_PRINT_PDF) await fs.writeFile(process.env.RV_QA_PRINT_PDF,pdf);
    await page.emulateMedia({media:'screen'});
    await page.setViewportSize({width:390,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'390px layout overflow');
    await page.evaluate(()=>window.scrollTo(0,0));
    await shot('shift-trial-mobile');
    await page.setViewportSize({width:1440,height:960});
    const summaryPanel=page.getByRole('region',{name:'项目验收汇总',exact:true});
    const summaryLoaded=page.waitForResponse(r=>r.url()===base+'/api/v1'+scope+'/shift-trial-summary?pilotId='+pilot.id);
    await label('统计范围').selectOption('pilot');
    await summaryLoaded;await summaryPanel.getByText('平均绝对误差（件）',{exact:true}).waitFor();
    const exportEvent=page.waitForEvent('download');
    await button('导出班次对账 CSV').click();
    const ledgerFile=await exportEvent;
    assert.deepEqual(await fs.readFile(await ledgerFile.path()),bytes);
    if(process.env.RV_QA_SCREENSHOTS) await summaryPanel.screenshot({path:join(process.env.RV_QA_SCREENSHOTS,'shift-trial-summary.png')});
    const lowDemand=button('查看班次 '+demand.shiftRef);
    await lowDemand.getByText('已回填 · 供单限制',{exact:true}).waitFor();
    await lowDemand.click();
    await detailed.getByText(/本班可供工单已全部交付/).waitFor();
    await detailed.getByText('供单限制，单列于全部回填记录',{exact:true}).waitFor();
    await detailed.getByRole('link',{name:archiveName,exact:true}).click();
    await page.getByRole('region',{name:'班次评估结果'}).getByText('已归档',{exact:true}).waitFor();
    assert.equal(await label('班次目标（件）').inputValue(),'680');
    await page.goto(base+'/shift-trials?project='+other.id);
    await page.waitForLoadState('networkidle');
    assert.equal(await button('查看班次 '+shiftRef).count(),0);
    assert.equal((await api('/projects/'+other.id+'/shift-trial-summary')).data.total,0);
    await api('/projects/'+other.id+'/shift-trials/'+frozen.id,404);
    assert.deepEqual(pageErrors,[]);
    console.log(JSON.stringify({version:(await api('/health')).data.version,template:task.id,
      dataOrigin:'Real worker run and isolated SQLite, illustrative shift counts and ledger, controlled test clocks.',
      nominal:680,baseline:640,actual:600,target:680,checkedAtPlannedEnd:true,tenMinuteTerminalLag:true,earlyResultBlocked:true,
      quotedLedgerVerified:true,orderLimitedExcluded:true,immutableClosure:true,crossProjectIsolation:true,reopenedExportMatches:true,summary:overview,
      printBytes:pdf.length,mobileWidth:390,pageErrors},null,2));
  } finally {
    try {await browser?.close();}
    finally {
      if(service.exitCode===null && service.signalCode===null) service.kill('SIGTERM');
      await exited;
      await fs.rm(tmp,{recursive:true,force:true});
    }
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
