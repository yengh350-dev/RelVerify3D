import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, LocateFixed } from 'lucide-react';
import { diagnoseRun, diagnosticEventMatches, recordedFrameTimes, precedingReplayFrame } from '../../../dist/run-diagnostics.js';
import { downloadJSON } from '../api';
import '../clearance-review.css';
type Any = any;
export default function RunDiagnostics({run}: Any) {
  const report=useMemo(()=>diagnoseRun(run),[run]);
  const [filter,setFilter]=useState('all'),[limit,setLimit]=useState(40);
  const [riskLimit,setRiskLimit]=useState(8);
  const risk=report.clearance;
  const events=report.events.filter((e: Any)=>diagnosticEventMatches(e.kind,filter));
  const times=useMemo(()=>recordedFrameTimes(run.result?.trajectory),[run.result?.trajectory]);
  const replay=(t:number, label:string, compact=false)=>{
    const frame=precedingReplayFrame(times,t);
    if(frame===null)return compact?<time>{label}</time>:null;
    const to='/simulate?replay='+encodeURIComponent(run.id)+'&time='+frame;
    const frameText=`轨迹帧 ${frame.toFixed(2)} s`;
    return <Link className={compact?undefined:'table-link'} to={to} aria-label={label+' · '+frameText} title={frameText}>
      {!compact&&<LocateFixed size={14}/>} {label}{!compact&&Math.abs(t-frame)>.005?`（${frameText}）`:''}</Link>;
  };
  return <section className="run-diagnostics" aria-label="复查与事件定位">
    <div className="section-heading"><div><h3>复查与事件定位</h3><p>{report.summary}</p></div>
      <button className="secondary" onClick={()=>downloadJSON(report,'RelVerify3D-复查报告-'+run.id+'.json')}><Download size={16}/>导出复查报告</button></div>
    {report.findings.length>0 && <ul className="diagnostic-findings">{report.findings.map((f:Any)=><li key={f.id}><strong>{f.title}</strong><p>{f.evidence}</p><p className="muted">建议：{f.next}</p>{f.time!==null&&replay(f.time,`查看 ${f.time.toFixed(2)} s 附近记录`)}</li>)}</ul>}
    {(risk.episodes.length>0 || risk.onsetTimes_s.length>0 || risk.count>0) &&
      <details className="clearance-review">
        <summary>包络风险片段{risk.count!==null?` · ${risk.count} 段`:''}</summary>
        {risk.basis==='swept-intervals' ? <>
          <p>每段覆盖连续出现负净距下界的仿真步。位置取最低下界所在步的设备终点，单位为米。</p>
          <ol>{risk.episodes.slice(0,riskLimit).map((e:Any,i:number)=>{
            const proxy=e.proxy.kind==='dynamic'?'移动障碍':e.proxy.kind==='boundary'?'场景边界':e.proxy.id||'静态障碍';
            const goal=report.tasks.find((g:Any)=>g.id===e.targetId);
            return <li key={i}>
              <header><strong>片段 {i+1} · {proxy}</strong><span>{e.start_s.toFixed(2)}–{e.end_s.toFixed(2)} s</span></header>
              <div>最低下界 <b>{e.minimum_m.toFixed(3)} m</b>{goal||e.targetId?` · 前往 ${goal?.name || e.targetId}`:''}</div>
              <div>设备位置 X / Y / Z　{e.to_m.map((v:number)=>v.toFixed(2)).join(' / ')} m</div>
              <div className="muted">{typeof e.nextNonnegativeStepEnd_s==='number'?`随后在 ${e.nextNonnegativeStepEnd_s.toFixed(2)} s 记录到非负下界。`:'现有记录中未确认后续下界恢复。'}</div>
              {replay(e.worstTo_s,`定位最低下界步 · ${e.worstFrom_s.toFixed(2)}–${e.worstTo_s.toFixed(2)} s`)}
            </li>;
          })}</ol>
          {risk.episodes.length>riskLimit&&<button className="secondary" onClick={()=>setRiskLimit(v=>v+8)}>再显示 8 段</button>}
        </> : <>
          <p>这份记录可核对{risk.onsetTimes_s.length?'风险起始事件':'累计次数'}。片段结束时间、限制净距的对象和步内位置均未记录。</p>
          <ul>{risk.onsetTimes_s.slice(0,riskLimit).map((t:number,i:number)=><li key={i}>{replay(t,`查看起始事件 · ${t.toFixed(2)} s`) || <time>起始事件 {t.toFixed(2)} s</time>}</li>)}</ul>
          {risk.onsetTimes_s.length>riskLimit&&<button className="secondary" onClick={()=>setRiskLimit(v=>v+8)}>再显示 8 段</button>}
        </>}
      </details>}
    {report.tasks.length>0&&<details className="diagnostic-tasks"><summary>逐项任务清单（{report.tasks.filter((t:Any)=>t.completed).length} / {report.tasks.length} 完成）</summary><ul>{report.tasks.map((t:Any)=><li key={t.id}><span>{t.name}</span><span>{t.completed?'已完成':'未完成'}{t.requiredService_s!==null?` · 要求作业 ${t.requiredService_s} s`:''}</span></li>)}</ul></details>}
    <div className="event-controls"><label>事件筛选 <select value={filter} onChange={e=>{setFilter(e.target.value);setLimit(40);}}><option value="all">全部事件</option><option value="issues">问题、等待与重规划</option><option value="tasks">任务与到站作业</option></select></label><span>{events.length} 条记录</span></div>
    <ol className="recorded-events">{events.slice(0,limit).map((e:Any)=><li key={e.index}>{replay(e.t,`${e.t.toFixed(1)} s`,true)}<strong>{e.label}</strong><p>{e.text}</p></li>)}</ol>
    {!events.length&&<p className="muted">当前筛选下没有事件记录。</p>}
    {events.length>limit&&<button className="secondary" onClick={()=>setLimit(v=>v+40)}>再显示 40 条</button>}
    <p className="muted">回放按已保存的轨迹帧定位。风险列表保留校核步的原始时间窗。</p>
  </section>;
}
