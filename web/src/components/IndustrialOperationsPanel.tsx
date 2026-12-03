import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, Download, LoaderCircle, MapPin } from 'lucide-react';
import { http, errorText, downloadJSON } from '../api';
import { OPERATION_PROFILES, operationalSummary } from '../../../dist/industrial-operations.js';
import '../industrial-operations.css';
import PaceStudy from './PaceStudy';
import ItineraryWorkbench from './ItineraryWorkbench';
import EnvelopeReview from './EnvelopeReview';
type Any = any;

export default function IndustrialOperationsPanel({ config, world, locked, canAudit, stationIssues = {}, onEditStation, onChange, onInspect, onLocateObstacle, onApplyMargin, onApplySpeed, onApplyOrder }: Any) {
  const [report, setReport] = useState<Any>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [mode,setMode]=useState('stations');
  const pace=mode==='pace' && config.device!=='arm';
  const chained=mode==='itinerary' && config.device!=='arm';
  const [extra,setExtra] = useState('0');
  const allowance = config.device==='arm' ? 0 : Number(extra);
  const validAllowance = config.device==='arm' || (extra.trim()!=='' && Number.isFinite(allowance) && allowance>=0 && allowance<=1000);
  const request = useRef<AbortController | null>(null);
  const reportElement = useRef<HTMLDivElement | null>(null);
  const key = JSON.stringify(config), supported = config.layout === 'industrial-v1';
  const summary = world ? operationalSummary(world) : null;
  const unverifiedCount = report?.unverifiedGoalCount ?? report?.tasks.filter((t:Any)=>t.staticReachable===null).length ?? 0;
  const qualified = report?.valid && unverifiedCount>0;
  useEffect(() => { request.current?.abort(); setReport(null); setError(''); setBusy(false);
    return () => request.current?.abort(); }, [key, extra, mode]);
  useEffect(() => { if (report) reportElement.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' }); }, [report]);
  async function inspect() {
    request.current?.abort();
    const controller = new AbortController(); request.current = controller; setBusy(true); setError('');
    try {
      const result = await http.post('/simulation/preflight', { config, extraRadius_mm:allowance }, { signal: controller.signal });
      if (!controller.signal.aborted) setReport(result.data.data);
    } catch (e) { if (!controller.signal.aborted) setError(errorText(e)); }
    finally { if (!controller.signal.aborted) setBusy(false); }
  }
  return <div className="operations-panel">
    <label className="field-label" htmlFor="operation-profile">工业工况</label>
    <select id="operation-profile" value={config.operationProfile || 'baseline'} disabled={locked || !supported}
      onChange={e => onChange(e.target.value)}>
      {Object.entries(OPERATION_PROFILES).map(([id, item]: Any) => <option key={id} value={id}>{item.name}</option>)}
    </select>
    <p className="operations-description">{supported ? OPERATION_PROFILES[config.operationProfile || 'baseline'].description : '当前场景使用几何基线；切换到工业仓储或加工车间可启用作业规则。'}</p>
    {summary && <dl className="operations-dimensions">
      <div><dt>可规划场地</dt><dd>{world.size.join(' × ')} m</dd></div>
      <div><dt>实体 / 禁入区</dt><dd>{summary.physicalObstacles} / {summary.keepoutZones}</dd></div>
      <div><dt>任务作业时间</dt><dd>{summary.serviceSeconds} s</dd></div>
      {world.dynamic.enabled && <div><dt>人员轨迹</dt><dd>{world.dynamic.route?.maxSpeed ? `最高 ${world.dynamic.route.maxSpeed.toFixed(1)} m/s` : '基础合成轨迹'}</dd></div>}
    </dl>}
    {!!world?.operations?.zones.length && <section className="operation-rules" aria-label="生效的区域规则">
      <h3>生效的区域规则</h3>
      {world.operations.zones.map((zone: Any) => <button type="button" key={zone.id} onClick={() => onInspect(zone.id)}
        className={'operation-rule ' + zone.kind} aria-label={'定位规则 ' + zone.name}>
        <span><strong>{zone.name}</strong><small>{zone.size.join(' × ')} m · {zone.kind === 'keepout' ? '路径必须绕行' : '入区前减速'}</small></span>
        <span>{zone.kind === 'speed' ? <>{zone.speedLimit.toFixed(2)}<small>m/s</small></> : '禁入'}<MapPin size={14}/></span>
      </button>)}
      <p className="operations-footnote">限速按设备参考点的地面投影、全高度生效。参数为研究设定，不是安全认证值。</p>
    </section>}
    <section className="preflight-panel" aria-label="运行前校核">
      <h3>运行前校核</h3>
      {config.device!=='arm'&&<label className="itinerary-mode">校核方式<select value={mode} onChange={e=>setMode(e.target.value)}><option value="stations">从同一起点分别到站</option><option value="itinerary">按工单连续交接</option><option value="pace">开工前速度试跑</option></select></label>}
      {!chained&&!pace&&<p>核查起点、任务点、静态可达性与人员路线。</p>}
      {config.device!=='arm'&&!pace&&<div className="envelope-control">
        <label htmlFor="envelope-extra">额外包络半径 / mm</label>
        <input id="envelope-extra" aria-describedby="envelope-help" aria-invalid={!validAllowance} type="number" min="0" max="1000" step="any" value={extra}
          disabled={locked || !canAudit} onChange={e=>setExtra(e.target.value)}/>
        <small id="envelope-help">{validAllowance?'填入货物单侧外伸量或定位偏差上界。填 0 仅检查原设备。':'请输入 0 至 1000 之间的毫米数。'}</small>
      </div>}
      {pace ? <PaceStudy config={config} locked={locked||!canAudit||!world} onApply={onApplySpeed}/> : chained && world ? <ItineraryWorkbench key={key} config={config} world={world} locked={locked} canAudit={canAudit} extra={allowance} validExtra={validAllowance}
        onApply={(goals:Any[],margin:number)=>{setExtra('0');onApplyOrder(goals,margin);}}/> : <>
      {!!Object.keys(stationIssues).length && <div className="station-failures" aria-label="待校正的站点">
        {Object.entries(stationIssues).map(([id,message])=><p key={id}>{id} · {String(message)}
          <button type="button" className="table-link" onClick={()=>onEditStation(id)}>校正 {id} 坐标</button></p>)}</div>}
      <button type="button" className="secondary" disabled={busy || !world || locked || !canAudit || !validAllowance} onClick={inspect}>
        {busy ? <LoaderCircle className="spin" size={16}/> : <CheckCircle2 size={16}/>} {busy ? '正在校核…' : '校核当前场景'}
      </button>
      {!canAudit && <p>只读账号可查看已保存结果；新校核需研究成员权限。</p>}
      {error && <p className="operations-error" role="alert">{error}</p>}
      {report && <div ref={reportElement} className="preflight-results" aria-live="polite">
        <div className={'preflight-verdict ' + (qualified ? 'partial' : report.valid ? 'pass' : 'fail')}>
          {qualified ? <Info size={17}/> : report.valid ? <CheckCircle2 size={17}/> : <AlertCircle size={17}/>}
          <strong>{qualified ? '未发现确定阻断 · 仍有站点待验证' : report.valid ? '静态校核通过' : '存在阻断问题'}</strong>
          <button className="icon" type="button" title="导出校核报告" aria-label="导出校核报告"
            onClick={() => downloadJSON(report, 'RelVerify3D-场景校核.json')}><Download size={16}/></button>
        </div>
        {qualified && <p>限额内尚未证实 {unverifiedCount} 个站点的可达性。请查看对应站点，再核对实际执行记录。</p>}
        {report.envelopeCheck && <EnvelopeReview key={report.checkedAt} report={report} world={world} locked={locked || !canAudit} onLocate={onLocateObstacle} onApply={(value:number)=>{setExtra('0');onApplyMargin(value);}}/>}
        <ul>{report.checks.map((check:Any)=>{
          const task=report.tasks.find((t:Any)=>"goal-"+t.id===check.id);
          const unknown=task?.staticReachable===null && check.status!=="fail";
          const status=unknown?"info":check.status;
          return <li key={check.id} data-state={status}>
            {status==="pass"?<CheckCircle2 size={15}/>:status==="fail"?<AlertCircle size={15}/>:<Info size={15}/>}
            <div><strong>{check.label}{unknown?" · 可达性待验证":""}</strong><p>{check.message}</p>
              {task && (unknown || status==="fail") && <button type="button" className="table-link" onClick={()=>onEditStation(task.id)}>检查此站点</button>}
            </div></li>;
        })}</ul>
        <small>校核针对当前配置；修改参数后需重新校核。动态执行结果以实验记录为准。</small>
      </div>}
      </>}
    </section>
  </div>;
}
