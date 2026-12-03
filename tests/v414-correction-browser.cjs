// Real browser, API, worker and SQLite; both clocks advance only in this isolated QA process.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { once } = require('node:events');
const { DatabaseSync } = require('node:sqlite');
const { fork } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { tmpdir } = require('node:os');
const { resolve, join } = require('node:path');
const { setTimeout: pause } = require('node:timers/promises');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

async function main() {
  const root = resolve(__dirname, '..');
  const tmp = await fs.mkdtemp(join(tmpdir(), 'rv414-corrections-'));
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
  const port = process.env.RV_QA_PORT || '4964', base = 'http://127.0.0.1:'+port;
  const service = fork(join(root, 'server/index.mjs'), [], {
    cwd:root, execArgv:['--require',preloader], stdio:['ignore','ignore','inherit','ipc'],
    env:{...process.env, PORT:port, RV_ORIGIN:base, RV_STORAGE:tmp, RV_TEST_MODE:'1', QA_CLOCK_START:clockStart},
  });
  const exited = once(service,'exit');
  let browser;
  const pageErrors = [];
  try {
    const started = await Promise.race([
      once(service,'message',{signal:AbortSignal.timeout(60000)}),
      exited.then(() => { throw Error('Trial service exited before startup'); }),
    ]);
    assert.equal(started[0].type,'test-ready');
    browser = await chromium.launch({executablePath:process.env.CHROME_PATH, headless:true,
      args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const context = await browser.newContext({viewport:{width:1440,height:960},acceptDownloads:true,
      timezoneId:'Asia/Shanghai',reducedMotion:'reduce'});
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    await page.clock.setFixedTime(new Date(clockStart));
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
    const project = (await api('/projects',201,{name:'华东仓 · 收货月台',domain:'warehouse'})).data;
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
    const shiftRef = '月台-0317-复核';
    const frozen = (await api(path, 201, {
      pilotId:pilot.id, shiftRef, plannedStart:'2031-03-17T08:00:00+08:00', basis:'nominal',
      baselineUnits:640, baselineSource:'QA 排班计划 A01', requestKey:randomUUID(),
    })).data;
    assert.ok(Date.parse(frozen.createdAt) < Date.parse(frozen.plannedStart));
    await advance('2031-03-17T16:02:00+08:00');
    const detailPath = path + '/' + frozen.id;
    const before = (await api(detailPath + '/actual', 201, {
      actualUnits:600, availableUnits:900, conditions:'matched', deviationNote:'',
      sourceNote:'QA 收货交接单初版', requestKey:randomUUID(),
    })).data;
    // Recreate v4.13's exact closed-row representation (the original format has no actualVersion).
    // Only this freshly created fixture in the disposable SQLite database is changed.
    const legacy = {...before};
    delete legacy.actualVersion;
    const database = new DatabaseSync(join(tmp, 'platform.sqlite'));
    try {
      assert.equal(database.prepare('UPDATE shift_trials SET record=? WHERE projectId=? AND id=?')
        .run(JSON.stringify(legacy), project.id, frozen.id).changes, 1);
    } finally { database.close(); }
    assert.deepEqual((await api(detailPath)).data, {...legacy, actualVersion:1});
    const baseSummary = scope + '/shift-trial-summary';
    const initial = await api(baseSummary);
    assert.equal(initial.data.model.falsePass, 1);
    assert.equal(initial.data.model.mae, 80);
    const editLog = detailPath + '/corrections';
    const button = (p, name) => p.getByRole('button', {name, exact:true});
    const region = (p, name) => p.getByRole('region', {name, exact:true});
    const form = p => p.getByRole('form', {name:'实绩更正', exact:true});
    const correctionsDir = process.env.RV_QA_SCREENSHOTS;
    if (correctionsDir) await fs.mkdir(correctionsDir, {recursive:true});
    async function photograph(element, name) {
      if (correctionsDir) await element.screenshot({path:join(correctionsDir, name+'.png'), animations:'disabled'});
    }
    async function download(p, name) {
      const event = p.waitForEvent('download');
      await button(p, name).click();
      const file = await event;
      assert.equal(await file.failure(), null);
      return fs.readFile(await file.path());
    }
    async function postForm(p, expected) {
      const response = p.waitForResponse(r => r.request().method() === 'POST' && r.url() === base + '/api/v1' + editLog);
      await button(p, '提交更正').click();
      const result = await response;
      const payload = await result.json();
      assert.equal(result.status(), expected, JSON.stringify(payload));
      return payload;
    }
    async function openStudy(p) {
      await p.goto(base + '/shift-trials?project=' + project.id + '&pilot=' + pilot.id);
      await button(p,'查看班次 '+shiftRef).click();
      await region(p, '班次验收记录').getByText(/实际交付距目标差 80 件/).waitFor();
      await button(p,'更正实绩').click();
      assert.equal(await form(p).getByLabel('实际交付（件）',{exact:true}).inputValue(), '600');
    }
    const second = await page.context().newPage();
    second.setDefaultTimeout(12000);
    second.on('pageerror', e => pageErrors.push(e.message));
    await second.clock.setFixedTime(new Date('2031-03-17T16:02:00+08:00'));
    await openStudy(page);
    await openStudy(second);
    const reason1 = 'WMS 复核发现晚同步的一批 100 件已交付。';
    const reason2 = '派单底表核对后确认，其余 200 件已取消。';
    const revisedSource = 'QA 对账单 WMS-17, 复核人 "B"';
    const lastSource = 'QA 派单底表 WMS-17-C';
    async function fill(p, available, source, reason) {
      const f = form(p);
      await f.getByLabel('实际交付（件）',{exact:true}).fill('700');
      await f.getByLabel('本班可供交付（件）',{exact:true}).fill(available);
      await f.getByLabel('台账来源',{exact:true}).fill(source);
      await f.getByLabel('更正原因',{exact:true}).fill(reason);
    }
    assert.equal(await button(page, '提交更正').isEnabled(), false);
    await form(page).getByLabel('更正原因',{exact:true}).fill(reason1);
    assert.equal(await button(page, '提交更正').isEnabled(), false);
    await form(page).getByLabel('实际交付（件）',{exact:true}).fill('0');
    assert.equal(await button(page, '提交更正').isEnabled(), true);
    await fill(page, '900', revisedSource, reason1);
    await button(page,'刷新记录').click();
    assert.equal(await form(page).getByLabel('实际交付（件）',{exact:true}).inputValue(),'700');
    assert.equal(await form(page).getByLabel('更正原因',{exact:true}).inputValue(),reason1);
    // This operator only reconciles the supply ledger. The actual-delivery field must inherit v2.
    await form(second).getByLabel('本班可供交付（件）',{exact:true}).fill('700');
    await form(second).getByLabel('台账来源',{exact:true}).fill(lastSource);
    await form(second).getByLabel('更正原因',{exact:true}).fill(reason2);
    await photograph(form(page), 'operator-correction');
    await advance('2031-03-17T16:15:00+08:00');
    const corrected = (await postForm(page, 201)).data;
    const frozenFields = ['id','projectId','pilotId','runId','createdAt','plannedStart','plannedEnd','shiftMinutes',
      'targetUnits','predictedUnits','baselineUnits','baselineSource','basis','geometryHash','engineVersion','frozenBy'];
    function checkFreeze(t) {
      for (const field of frozenFields) assert.deepEqual(t[field], frozen[field], field);
    }
    checkFreeze(corrected);
    assert.deepEqual([corrected.actualVersion, corrected.actual.actualUnits, corrected.actual.availableUnits,
      corrected.comparison.modelErrorUnits, corrected.comparison.baselineErrorUnits, corrected.comparison.modelFalsePass],
      [2,700,900,-20,-60,false]);
    const firstSummary = await api(baseSummary);
    assert.deepEqual([firstSummary.data.comparable,firstSummary.data.model.falsePass,firstSummary.data.model.mae,
      firstSummary.data.model.bias, firstSummary.data.baseline.mae,firstSummary.data.baseline.bias], [1,0,20,-20,60,-60]);
    assert.deepEqual(firstSummary.meta.corrections, {revisedTrials:1, entries:1, upgraded:1, downgraded:0});
    const detail = region(page, '班次验收记录');
    await detail.getByText('实际交付达到班次目标。',{exact:true}).waitFor();
    await page.evaluate(()=>window.scrollTo(0,0));
    await photograph(page, 'corrected-trial-desktop');
    const summaryPanel = region(page, '项目验收汇总');
    await summaryPanel.getByText(/更正台账共/).waitFor();
    await photograph(summaryPanel, 'summary-after-delivery');
    const conflict = await postForm(second, 409);
    assert.equal(conflict.error.code, 'TRIAL_VERSION_CONFLICT');
    assert.equal(await form(second).getByLabel('更正原因',{exact:true}).inputValue(), reason2);
    await button(second, '读取最新版本').click();
    await button(second, '已核对，继续编辑').waitFor();
    assert.equal(await button(second, '提交更正').isEnabled(), false);
    await photograph(form(second), 'concurrent-review');
    await button(second,'已核对，继续编辑').click();
    assert.equal(await form(second).getByLabel('实际交付（件）',{exact:true}).inputValue(),'700');
    assert.equal(await form(second).getByLabel('本班可供交付（件）',{exact:true}).inputValue(),'700');
    assert.equal(await form(second).getByLabel('更正原因',{exact:true}).inputValue(),reason2);
    await advance('2031-03-17T16:30:00+08:00');
    const final = (await postForm(second,201)).data;
    checkFreeze(final);
    assert.deepEqual([final.actualVersion,final.actual.actualUnits,final.actual.availableUnits,final.comparison.demandLimited], [3,700,700,true]);
    const last = await api(baseSummary);
    assert.deepEqual([last.data.total,last.data.comparable,last.data.demandLimited,last.data.allRecorded.count,last.data.model.mae,
      last.data.baseline.mae,last.data.allRecorded.modelFalsePass],[1,0,1,1,null,null,0]);
    assert.deepEqual(last.meta.corrections,{revisedTrials:1,entries:2,upgraded:1,downgraded:0});
    // The other operator still has v2 on screen. Its export must remain linked to that exact revision.
    await button(page, '修订记录').click();
    const olderArchive = JSON.parse((await download(page,'导出修订档案')).toString());
    assert.equal(olderArchive.actualVersion,2);
    assert.deepEqual(olderArchive.trial,corrected);
    assert.equal(olderArchive.corrections.length,1);
    assert.equal(olderArchive.corrections[0].version,2);
    assert.deepEqual(olderArchive.original.actual,before.actual);
    const audit = await api(editLog);
    assert.equal(audit.meta.total,2);
    const [v3,v2] = audit.data;
    assert.deepEqual([v3.previousVersion,v3.version,v2.previousVersion,v2.version], [2,3,1,2]);
    assert.deepEqual(v2.before.actual, before.actual);
    assert.deepEqual(v2.before.comparison, before.comparison);
    assert.deepEqual(v2.after, v3.before);
    assert.deepEqual(v3.after.actual, final.actual);
    assert.deepEqual([v2.reason,v3.reason],[reason1,reason2]);
    assert.deepEqual(JSON.parse((await download(second,'导出验收 JSON')).toString()), final);
    await button(second, '修订记录').click();
    const history = region(second, '实绩修订记录');
    await history.getByText(reason1,{exact:false}).first().waitFor();
    await history.getByText(reason2,{exact:false}).first().waitFor();
    const archive = JSON.parse((await download(second,'导出修订档案')).toString());
    assert.equal(archive.schema,'relverify3d.shift-trial-history.v1');
    assert.equal(archive.actualVersion,3);
    assert.deepEqual(archive.trial,final);
    assert.deepEqual(archive.original,v2.before);
    assert.deepEqual(archive.corrections,[v2,v3]);
    const csv = await download(second,'导出更正明细 CSV');
    const csvResponse = await second.request.get(base+'/api/v1'+scope+'/shift-trial-corrections.csv');
    assert.equal(csvResponse.status(),200);
    assert.deepEqual(await csvResponse.body(), csv);
    assert.deepEqual([...csv.subarray(0,3)],[239,187,191]);
    const csvText = csv.subarray(3).toString('utf8');
    assert.equal(csvText.trimEnd().split(/\r?\n/).length,3);
    for (const expected of [reason1,reason2,shiftRef, '"'+revisedSource.replaceAll('"','""')+'"']) assert.ok(csvText.includes(expected),expected);
    await photograph(history, 'correction-history');
    const finalPanel = region(second,'项目验收汇总');
    await finalPanel.getByText(/待同工况且供单充足/).waitFor();
    await photograph(finalPanel,'summary-supply-limited');
    await second.setViewportSize({width:390,height:844});
    await history.scrollIntoViewIfNeeded();
    assert.ok(await second.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'390px viewport overflows');
    await photograph(second, 'mobile-history');
    await second.setViewportSize({width:1440,height:960});
    await second.evaluate(()=>{window.print = ()=>{document.documentElement.dataset.qaPrinted='yes'};});
    await button(second, '打印验收记录').click();
    assert.equal(await second.locator('html').getAttribute('data-qa-printed'),'yes');
    await second.emulateMedia({media:'print'});
    assert.equal(await finalPanel.isVisible(),false);
    assert.equal(await region(second,'班次验收记录').isVisible(),true);
    const printable = second.locator('.st-audit-print');
    await printable.getByText(/实绩版本 v3/).waitFor();
    await printable.getByText(/实绩 600 件 \/ 可供 900 件/).waitFor();
    await printable.getByText(reason2,{exact:false}).waitFor();
    assert.match(await region(second,'班次验收记录').getByRole('row',{name:/现场实绩/}).innerText(),/700/);
    const pdf = await second.pdf({format:'A4',printBackground:true});
    assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
    assert.ok(pdf.length>10000);
    if (correctionsDir) await fs.writeFile(join(correctionsDir,'corrected-acceptance.pdf'),pdf);
    await page.goto(base+'/shift-trials?project='+project.id);
    const lookup = page.getByRole('form',{name:'班次编号查找',exact:true});
    const numberField = lookup.getByLabel('完整班次编号',{exact:true});
    await region(page,'班次验收记录').getByText('当前实绩 v3',{exact:true}).waitFor();
    await numberField.fill('QA-未登记-000');
    await button(page,'查找').click();
    await page.getByRole('heading',{name:'未找到这个班次',exact:true}).waitFor();
    assert.equal(await region(page,'班次验收记录').count(),0);
    assert.equal(await button(page,'查看班次 '+shiftRef).count(),0);
    await numberField.fill(shiftRef);
    await button(page,'查找').click();
    await region(page,'班次验收记录').getByRole('heading',{name:shiftRef,exact:true}).waitFor();
    await region(page,'班次验收记录').getByText('当前实绩 v3',{exact:true}).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('shiftRef'), shiftRef);
    await button(page,'清除查找').click();
    await page.waitForURL(url=>!url.searchParams.has('shiftRef'));
    await button(page,'查看班次 '+shiftRef).waitFor();
    assert.equal(await numberField.inputValue(),'');
    assert.deepEqual(pageErrors,[]);
    const report = {version:(await api('/health')).data.version,
      dataOrigin:'Isolated SQLite and official job worker. Illustrative WMS counts. Controlled QA clock. The original closed row has the v4.13 shape with no actualVersion.',
      run:task.id, predicted:frozen.predictedUnits,target:frozen.targetUnits,baseline:frozen.baselineUnits,
      versions:[before,corrected,final].map(t=>({version:t.actualVersion,delivered:t.actual.actualUnits,available:t.actual.availableUnits,
        supplyLimited:t.comparison.demandLimited,modelFalsePass:t.comparison.modelFalsePass})),
      summaries:[initial,firstSummary,last].map(({data,meta})=>({comparable:data.comparable,modelMAE:data.model.mae,
        modelFalsePass:data.model.falsePass,baselineMAE:data.baseline.mae,limited:data.demandLimited,...meta.corrections})),
      immutablePredictionChecked:frozenFields,staleWrite:conflict.error.code,staleDraftPreserved:true,
      originalPreserved:true,refreshKeepsDraft:true,exactLookupClearsStaleDetails:true,confirmedOlderExportVersion:2,archiveMatchesHistory:true,exportedCorrectionRows:2,mobileWidth:390,printBytes:pdf.length,pageErrors};
    if(process.env.RV_QA_REPORT) await fs.writeFile(process.env.RV_QA_REPORT,JSON.stringify(report,null,2)+'\n');
    console.log(JSON.stringify(report,null,2));
  } catch(error) {
    for (const context of browser?.contexts() ?? []) for (const p of context.pages()) {
      console.error(p.url(), (await p.locator('body').innerText()).slice(-2400));
    }
    console.error(pageErrors);
    throw error;
  } finally {
    try { await browser?.close(); }
    finally {
      if(service.exitCode===null && service.signalCode===null) service.kill('SIGTERM');
      await exited;
      await fs.rm(tmp,{recursive:true,force:true});
    }
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
