import {useState} from 'react';
import {Download} from 'lucide-react';
import {auditTurn, turnSources} from '../../../dist/relation-turn.js';
import {downloadJSON} from '../api';

const statusText:Record<string,string>={contained:'全程满足边距','insufficient-at-start':'起始姿态已低于要求','insufficient-on-turn':'转动途中低于要求'};
const points=(pose:any)=>pose.corners_zoneXZ_m.map((p:number[])=>p.join(',')).join(' ');
const decimal=(v:number,n:number)=>Number(v.toFixed(n));

export default function RelationTurn({run,recordId}:any) {
  const [targetId,setTarget]=useState(''),[zoneId,setZone]=useState('');
  const [angle,setAngle]=useState('90'),[reserve,setReserve]=useState('0');
  if (!run?.beliefs?.some((o:any)=>o?.category==='zone')) return null;
  const observed=turnSources(run),loads=observed.filter(o=>o.category!=='zone'),zones=observed.filter(o=>o.category==='zone');
  const load=loads.find(o=>o.id===targetId)??loads[0],zone=zones.find(o=>o.id===zoneId)??zones[0];
  const degrees=Number(angle), mm=Number(reserve);
  const valid=angle.trim()!=='' && reserve.trim()!=='' && Number.isFinite(degrees) && Math.abs(degrees)<=360 && Number.isFinite(mm) && mm>=0 && mm<=1000;
  const r=load&&zone&&valid?auditTurn(load,zone,degrees,mm):null;
  const width=zone?.size[0]??0,depth=zone?.size[2]??0;
  const extreme=r?[r.start,r.end,r.worst].flatMap(p=>p.corners_zoneXZ_m):[];
  const xs=[-width/2,width/2,...extreme.map(p=>p[0])],zs=[-depth/2,depth/2,...extreme.map(p=>p[1])];
  const pad=.08*Math.max(width,depth),view=[Math.min(...xs)-pad,Math.min(...zs)-pad,Math.max(...xs)-Math.min(...xs)+2*pad,Math.max(...zs)-Math.min(...zs)+2*pad];
  return <details className="relation-turn"><summary>载物原地转位校核</summary>
    <p>按当前场地版本的观测，检查载物以自身中心转动时，四角距选定标线边界还能留出多少空间。</p>
    {(!load||!zone)?<p className="turn-empty" role="status">需要本版本的载物和标线区位姿记录。{!load?'待观察载物。':''}{!zone?'待观察标线区。':''}</p>:<>
      <div className="turn-inputs">
        <label>已观测载物<select value={load.id} onChange={e=>setTarget(e.target.value)}>{loads.map(o=><option key={o.id} value={o.id}>{o.label}</option>)}</select></label>
        <label>已观测标线区<select value={zone.id} onChange={e=>setZone(e.target.value)}>{zones.map(o=><option key={o.id} value={o.id}>{o.label}</option>)}</select></label>
        <label>绕 +Y 转角 / °<input type="number" min="-360" max="360" step="any" value={angle} onChange={e=>setAngle(e.target.value)}/></label>
        <label>要求边距 / mm<input type="number" min="0" max="1000" step="any" value={reserve} onChange={e=>setReserve(e.target.value)}/></label>
      </div>
      {!r?<p role="alert">请输入 −360 至 360 度的转角，以及 0 至 1000 mm 的边距。</p>:<section aria-label="连续转位结果" aria-live="polite">
        <strong>{statusText[r.status]}</strong>
        <p>起始 {decimal(r.start.clearance_m*1000,2)} mm　结束 {decimal(r.end.clearance_m*1000,2)} mm　全程最小 <b>{decimal(r.worst.clearance_m*1000,2)} mm</b></p>
        <svg role="img" aria-label="标线区与起始、最紧姿态俯视图" viewBox={view.join(' ')}>
          <rect className="turn-zone" x={-width/2} y={-depth/2} width={width} height={depth}/>
          {mm>0&&width>2*mm/1000&&depth>2*mm/1000&&<rect className="turn-inset" x={-width/2+mm/1000} y={-depth/2+mm/1000} width={width-2*mm/1000} height={depth-2*mm/1000}/>}
          <polygon className="turn-start" points={points(r.start)}/><polygon className="turn-worst" points={points(r.worst)}/>
        </svg>
        <p>蓝色虚线为起始外廓，琥珀色为最紧姿态。转至 {decimal(r.worst.turn_deg,3)}° 时最接近区域局部 {r.worst.edge} 边。负边距表示外廓越线。</p>
        {r.firstLimit_deg!==null && <p>{r.status==='insufficient-at-start'?'开始转动前边距已经不足。':'沿指定方向首次耗尽要求边距的转角约为 '+decimal(r.firstLimit_deg,3)+'°。'}</p>}
        <p>场地版本 {run.sceneVersion} · 载物 {load.viewId} / 第 {load.step} 次 · 标线区 {zone.viewId} / 第 {zone.step} 次。计算假设中心固定、载物和区域呈刚性矩形，周围设施及设备运动学需另行核对。</p>
        <button className="quiet" onClick={()=>downloadJSON({...r,recordId:recordId??null,sceneVersion:run.sceneVersion},'RelVerify3D-原地转位校核.json')}><Download size={14}/>导出转位校核</button>
      </section>}
    </>}
  </details>;
}
