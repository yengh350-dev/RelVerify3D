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
  const tmp = await fs.mkdtemp(join(tmpdir(), 'rv415-review-'));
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
  const port = process.env.RV_QA_PORT || '4965', base = 'http://127.0.0.1:'+port;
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
    const pilotOf = async name => (await api(scope+'/field-pilots',201,{name,runId:run.id,
      inputs:{mode:'repeat',shiftMinutes:480,reserveMinutes:45,unitsPerOrder:4,targetUnits:680,resetSeconds:45,delayPercent:20},requestKey:randomUUID()})).data;
    const pilot = await pilotOf('越库一线 · 早班交接'), otherPilot = await pilotOf('越库二线 · 临时工位');
    assert.equal(pilot.capacity.nominal.units,680);
    const shifts = [];
    async function register(ref, archive, units, available, conditions='matched', hour=8) {
      const time = '2031-03-17T'+String(hour).padStart(2,'0')+':00:00+08:00';
      const t = (await api(path,201,{pilotId:archive.id,shiftRef:ref,plannedStart:time,basis:'nominal',
        baselineUnits:archive===pilot?640:700,baselineSource:'排班表 D17',requestKey:randomUUID()})).data;
      shifts.push({t,units,available,conditions});
      return t;
    }
    // Thirteen comparable misses in one archive, with unique deficits, force a second page.
    const normal = [];
    for (let i=0;i<13;i++) normal.push(await register('一线-0317-'+String(i+1).padStart(2,'0'),pilot,520+i*10,900));
    const limited = await register('一线-0317-断料',pilot,300,300);
    const changed = await register('一线-0317-临时换线',pilot,450,900,'changed');
    const early = await register('一线-0317-夜班待交单',pilot,null,null,'matched',3);
    const late = await register('一线-0317-早班待交单',pilot,null,null,'matched',6);
    const separate = await register('二线-0317-临时支援',otherPilot,530,950);
    await advance('2031-03-17T17:00:00+08:00');
    for (const {t,units,available,conditions} of shifts.filter(s=>s.units!==null)) {
      await api(path+'/'+t.id+'/actual',201,{actualUnits:units,availableUnits:available,conditions,
        deviationNote:conditions==='changed'?'午后检修，临时换线':'',sourceNote:'交接单 '+t.shiftRef,requestKey:randomUUID()});
    }
    const cohortPath=scope+'/shift-trial-review';
    const ids = items => items.map(t=>t.id);
    async function cases(cohort,pilotId,pageNo=1) {
      const params=new URLSearchParams({cohort,page:String(pageNo)});
      if(pilotId) params.set('pilotId',pilotId);
      return api(cohortPath+'?'+params);
    }
    const first = await cases('modelFalsePass',pilot.id);
    assert.equal(first.meta.total,13);
    assert.equal(first.meta.pages,2);
    assert.deepEqual(ids(first.data),ids(normal.slice(0,12)));
    assert.deepEqual(ids((await cases('modelFalsePass',pilot.id,2)).data),[normal[12].id]);
    assert.equal((await cases('modelFalsePass')).meta.total,14);
    assert.equal((await cases('baselineFalsePass',pilot.id)).meta.total,0);
    assert.deepEqual(ids((await cases('overdue',pilot.id)).data),[early.id,late.id]);
    assert.deepEqual(ids((await cases('demandLimited',pilot.id)).data),[limited.id]);
    assert.deepEqual(ids((await cases('changed',pilot.id)).data),[changed.id]);
    const allMiss=await cases('modelDeliveryMiss',pilot.id);
    assert.equal(allMiss.meta.total,15);
    assert.deepEqual(ids(allMiss.data.slice(0,2)),[limited.id,changed.id]);
    const shots=process.env.RV_QA_SCREENSHOTS;
    if(shots) await fs.mkdir(shots,{recursive:true});
    const button=(name,scope=page)=>scope.getByRole('button',{name,exact:true});
    const region=name=>page.getByRole('region',{name,exact:true});
    const detail=region('班次验收记录'), summary=region('项目验收汇总');
    await page.goto(base+'/shift-trials?project='+project.id+'&trial='+normal[0].id);
    await detail.getByRole('heading',{name:normal[0].shiftRef,exact:true}).waitFor();
    const openModel = '查看平台误判达标（可比）班次';
    const panel=region('验收复核清单');
    const openShift=t=>button('复核班次 '+t.shiftRef,panel);
    const group=panel.getByLabel('复核分组',{exact:true});
    const pager=panel.getByRole('navigation',{name:'复核清单分页'});
    async function change(code) {
      const pending=page.waitForResponse(r=>{
        const u=new URL(r.url());
        return u.pathname.endsWith('/shift-trial-review') && u.searchParams.get('cohort')===code;
      });
      await group.selectOption(code);
      const response=await pending;
      assert.equal(response.status(),200);
      return response.json();
    }
    async function getCSV() {
      const event=page.waitForEvent('download');
      await button('导出筛选清单 CSV',panel).click();
      const file=await event;
      assert.equal(await file.failure(),null);
      const bytes=await fs.readFile(await file.path());
      assert.deepEqual([...bytes.subarray(0,3)],[239,187,191]);
      return bytes.subarray(3).toString('utf8');
    }
    async function revise(t, actualUnits) {
      const patch=await api(path+'/'+t.id+'/corrections',201,{actualUnits,availableUnits:950,conditions:'matched',
        sourceNote:'复核签收单 '+t.shiftRef,reason:'班末签收单合并后补录交付',expectedVersion:1,requestKey:randomUUID()});
      assert.equal(patch.data.actualVersion,2);
    }
    await button(openModel,summary).click();
    await openShift(separate).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('review'),'modelFalsePass');
    await button('返回验收汇总',panel).click();
    await summary.getByLabel('统计范围',{exact:true}).selectOption('pilot');
    await button(openModel,summary).click();
    await openShift(normal[0]).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('reviewPilot'),pilot.id);
    assert.equal(await openShift(separate).count(),0);
    assert.equal(await openShift(limited).count(),0);
    // A browser Back or a bookmarked first-page URL must keep the operator's review clock.
    await page.waitForURL(url=>!!url.searchParams.get('reviewSnapshot'));
    const pinnedLink=page.url();
    await openShift(normal[0]).click();
    await detail.getByRole('heading',{name:normal[0].shiftRef,exact:true}).waitFor();
    await page.goBack();
    await openShift(normal[0]).waitFor();
    assert.equal(page.url(),pinnedLink);
    await page.reload();
    await openShift(normal[0]).waitFor();
    assert.equal(page.url(),pinnedLink);
    const filtered=await getCSV();
    assert.equal(filtered.trimEnd().split(/\r?\n/).length,14);
    for(const item of normal) assert.ok(filtered.includes(item.id),'missing trial '+item.shiftRef);
    for(const item of [separate,limited,changed]) assert.ok(!filtered.includes(item.id),'stray trial '+item.shiftRef);
    await button('复核清单下一页',pager).click();
    await openShift(normal[12]).waitFor();
    assert.equal(await openShift(normal[0]).count(),0);
    await openShift(normal[12]).click();
    await detail.getByRole('heading',{name:normal[12].shiftRef,exact:true}).waitFor();
    assert.match(await detail.getByRole('row',{name:/现场实绩/}).innerText(),/640/);
    await page.reload();
    await detail.getByRole('heading',{name:normal[12].shiftRef,exact:true}).waitFor();
    await button('返回筛选清单').click();
    await openShift(normal[12]).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('reviewPage'),'2');

    // Changes in another archive may not invalidate a scoped queue.
    await revise(separate,700);
    assert.equal(await getCSV(),filtered);
    // Another operator fixes the last missed shift. Stale exports must not silently mix versions.
    await revise(normal[12],700);
    const staleResponse=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/shift-trial-review.csv'));
    await button('导出筛选清单 CSV',panel).click();
    const expired=await staleResponse;
    assert.equal(expired.status(),409);
    assert.equal((await expired.json()).error.code,'REVIEW_SNAPSHOT_STALE');
    await button('重新读取第 1 页',panel).click();
    await openShift(normal[0]).waitFor();
    assert.equal(await openShift(normal[12]).count(),0);
    assert.equal((await cases('modelFalsePass',pilot.id)).meta.total,12);
    assert.equal(await pager.count(),0);
    const after=await getCSV();
    assert.equal(after.trimEnd().split(/\r?\n/).length,13);
    assert.ok(!after.includes(normal[12].id));
    const none=await change('baselineFalsePass');
    assert.equal(none.meta.total,0);
    await panel.getByRole('heading',{name:'当前分组没有匹配的班次',exact:true}).waitFor();
    assert.equal(await button('导出筛选清单 CSV',panel).isEnabled(),false);
    await openShift(normal[0]).waitFor({state:'detached'});
    const misses=await change('modelDeliveryMiss');
    assert.equal(misses.meta.total,14);
    await openShift(limited).waitFor();
    const top=panel.getByRole('button',{name:/^复核班次 /});
    assert.match(await top.first().getAttribute('aria-label'),new RegExp(limited.shiftRef));
    const missCSV=await getCSV();
    assert.ok(missCSV.includes(changed.id) && missCSV.includes(limited.id) && !missCSV.includes(separate.id));
    const overdue=await change('overdue');
    assert.deepEqual(ids(overdue.data),[early.id,late.id]);
    await openShift(early).waitFor();
    if(shots) await panel.screenshot({path:join(shots,'overdue-review.png'),animations:'disabled'});
    await page.setViewportSize({width:390,height:844});
    await change('demandLimited');
    await openShift(limited).waitFor();
    await panel.scrollIntoViewIfNeeded();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal page overflow at 390 px');
    if(shots) await panel.screenshot({path:join(shots,'mobile-demand-review.png'),animations:'disabled'});
    await openShift(limited).click();
    await detail.getByRole('heading',{name:limited.shiftRef,exact:true}).waitFor();
    await detail.getByText(/本班可供工单已全部交付/).waitFor();
    await button('返回筛选清单').click();
    await openShift(limited).waitFor();
    // Resolve a real item from inside the outstanding handover queue.
    await change('overdue');
    await openShift(early).click();
    await detail.getByLabel('实际交付件数',{exact:true}).fill('690');
    await detail.getByLabel('可供交付件数',{exact:true}).fill('890');
    await detail.getByLabel('工况对照',{exact:true}).selectOption('matched');
    await detail.getByLabel('台账来源',{exact:true}).fill('月台夜班交接单 0317');
    await button('提交实际结果',detail).click();
    await detail.getByText('当前实绩 v1',{exact:true}).waitFor();
    await button('返回筛选清单').click();
    const refreshStale=button('重新读取第 1 页',panel);
    await openShift(late).or(refreshStale).first().waitFor();
    if(await refreshStale.isVisible()) await refreshStale.click();
    await openShift(late).waitFor();
    assert.equal(await openShift(early).count(),0);
    assert.equal((await cases('overdue',pilot.id)).meta.total,1);
    await button('返回验收汇总',panel).click();
    assert.equal(await summary.getByLabel('统计范围',{exact:true}).inputValue(),'pilot');
    assert.deepEqual(pageErrors,[]);
    const report={version:(await api('/health')).data.version,
      fixture:'Official warehouse worker, isolated SQLite, controlled test clocks and synthetic shift ledgers.',
      task:task.id,archives:2,frozenShifts:shifts.length,comparableModelMissesBefore:{project:14,archive:13},
      archiveMissesAfter:12,archiveDeliveryMissesAfter:14,
      overdueOrder:[early.shiftRef,late.shiftRef],firstPage:12,pageTwo:1,filteredCSVRows:13,
      staleCSVStatus:expired.status(),revisedTrialRemoved:true,otherArchiveEditKeepsSnapshot:true,
      mobileWidth:390,firstPageBackAndReloadKeepSnapshot:true,detailReturnKeepsPageAndScope:true,emptyComparableBaseline:true,overdueRefillRemovesOnlyResolvedShift:true,pageErrors};
    if(process.env.RV_QA_REPORT) await fs.writeFile(process.env.RV_QA_REPORT,JSON.stringify(report,null,2)+'\n');
    console.log(JSON.stringify(report,null,2));
  } catch(error) {
    for(const context of browser?.contexts()??[]) for(const p of context.pages())
      console.error(p.url(),(await p.locator('body').innerText()).slice(-3300));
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
