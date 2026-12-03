import {useMemo} from 'react';
import {Link} from 'react-router-dom';
import {Download} from 'lucide-react';
import {reviewHandovers} from '../../../dist/handover-review.js';
import {recordedFrameTimes,precedingReplayFrame} from '../../../dist/run-diagnostics.js';
import {downloadJSON} from '../api';
import '../itinerary.css';
const labels:Record<string,string>={verified:'各站交接已核对',partial:'仅完成部分工单',inconsistent:'工单与实测记录不一致','short-service':'有站点作业不足',unavailable:'旧记录未保存逐站交接计量'};
const stopPhase:Record<string,string> = {'before-first':'首站发车前','between-stations':'两站交接之间',waiting:'等候发车',assigned:'已分配、尚未到站','at-station':'已到站、交接未完成'};
const auditIssue:Record<string,string> = {totals:'逐段累计与总里程、总工时或停止时刻不符。','stop-frame':'停止帧与交接账本中的时刻、位置、任务或累计读数不符。','station-balance':'停止帧中的剩余作业时间与工单不符。','terminal-state':'终止状态与任务完成记录不符。','pending-station':'未执行站点的工单要求无法核对。'};
export default function HandoverRecord({run}:any){
  const review=useMemo(()=>reviewHandovers(run),[run]);
  const times=useMemo(()=>recordedFrameTimes(run.result?.trajectory),[run]);
  if(review.status==='unsupported')return null;
  const stop='stop' in review ? review.stop : null;
  const problem='problem' in review ? review.problem : null;
  return <details className="handover-record"><summary>逐站交接记录 · {labels[review.status]}</summary>
    <p>工单清单　{review.configured.join(' → ') || '未记录'}</p>
    {problem && auditIssue[problem] && <p role="status">{auditIssue[problem]}</p>}
    {stop && <section className="handover-stop" aria-label="停工交接">
      <h4>{stop.status==='timeout'?'超时':'受阻'} · {stop.time_s.toFixed(2)} s</h4>
      <p>停止阶段　{stopPhase[stop.phase]}{stop.activeId && ' · '+stop.activeId}</p>
      {stop.activeId && <p>{stop.activeId} 剩余作业 {stop.remainingAtActive_s.toFixed(2)} s</p>}
      {!stop.activeId && stop.nextListedId && <p>工单中的下一站　{stop.nextListedId}</p>}
      {stop.events.length ? stop.events.map((e:any,i:number)=><div key={i}><p>终止事件　{e.text}</p>
        {Number.isFinite(e.evidence?.minimum_m) && Number.isFinite(e.evidence?.required_m) && <p>实测包络净距 {e.evidence.minimum_m.toFixed(3)} m，工单要求 {e.evidence.required_m.toFixed(3)} m。</p>}</div>) : <p>当前记录缺少同时刻的终止事件。</p>}
      {stop.terminalFrame_s!==null && <Link to={'/simulate?replay='+encodeURIComponent(run.id)+'&time='+stop.terminalFrame_s}>回放停止帧（{stop.terminalFrame_s.toFixed(2)} s）</Link>}
      {stop.unstarted.length>0 && <><h4>尚未开始的站点</h4><ul>{stop.unstarted.map((g:any)=><li key={g.id}>
        <strong>{g.id} · {g.name}</strong><span>要求作业 {g.required_s.toFixed(2)} s{g.missingPredecessors.length>0 && ' · 等待交接 '+g.missingPredecessors.join('、')}</span>
      </li>)}</ul></>}
    </section>}
    {review.issue && <p role="status">需核查站点　{review.issue}</p>}
    {review.rows.length>0&&<ol>{review.rows.map((leg:any,i:number)=>{
      const frame=typeof leg.end_s==='number'?precedingReplayFrame(times,leg.end_s):null;
      const n=(v:any,d=2)=>Number.isFinite(v)?v.toFixed(d):'—';
      return <li key={i}><strong>{leg.fromId||'起点'} → {leg.toId}　{leg.name}</strong>
        <span>{leg.complete?'完成交接':leg.arrival_s!=null?'作业未交接':'尚未到站'} · 行驶 {n(leg.length_m)} m</span>
        <span>到站 {n(leg.arrival_s)} s · {leg.complete?'交接':'记录截止'} {n(leg.end_s)} s</span>
        <span>实际作业 {n(leg.served_s)} s / 要求 {n(leg.required_s)} s
        {frame!==null&&<Link to={'/simulate?replay='+encodeURIComponent(run.id)+'&time='+frame}>查看轨迹帧</Link>}</span></li>;
    })}</ol>}
    {review.status==='unavailable'?<p>可从原配置复跑，生成到站、停留和交接时刻。</p>:
      <button className="secondary" onClick={()=>downloadJSON(review,'RelVerify3D-逐站交接-'+run.id+'.json')}><Download size={15}/>导出交接记录</button>}
  </details>;
}
