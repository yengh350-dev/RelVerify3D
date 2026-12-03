import {useEffect,useRef,useState} from 'react';
import {ArrowUp,ArrowDown,Download} from 'lucide-react';
import {http,errorText,downloadJSON} from '../api';
import '../itinerary.css';
type Any=any;
const statusText:Record<string,string>={verified:'连续路线已核实',blocked:'工单存在确定阻断',unverified:'连续路线待验证',unsupported:'当前设备未建模'};
const legText:Record<string,string>={verified:'可通',blocked:'阻断',unverified:'待验证',skipped:'未检查'};
function why(leg:Any){
  if(leg.reason==='dependency') return '前置站点尚未交接，请调整工单顺序。';
  if(leg.reason==='endpoint') return '起点或目标站的净距不满足工单要求。';
  if(leg.reason==='barrier') return '已有横截面几何证据证明通道无法通过。';
  if(leg.reason==='search') return '在搜索预算内未能证实这段可通。';
  if(leg.reason==='prior-leg') return '前一段未能完成，后段没有可接续的起始位姿。';
  if(leg.method==='via-start') return '沿已核实的路线退回起点，再接续下一段。';
  return '';
}
export default function ItineraryWorkbench({config,world,locked,canAudit,extra,validExtra,onApply}:Any){
  const [order,setOrder]=useState<string[]>(()=>world.goals.map((g:Any)=>g.id));
  const [service,setService]=useState<Record<string,string>>(()=>Object.fromEntries(world.goals.map((g:Any)=>[g.id,String(g.service_s??'')])));
  const [report,setReport]=useState<Any>(null),[selected,setSelected]=useState(0);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const request=useRef<AbortController|null>(null);
  const byId=new Map<string,Any>(world.goals.map((g:Any)=>[g.id,g]));
  const valid=order.every(id=>{const v=service[id];return v==='' || (/^(?:\d+\.?\d*|\.\d+)$/.test(v) && Number(v)<=120);});
  const queryKey=JSON.stringify([order,service,extra,config]);
  useEffect(()=>{setReport(null);setError('');setBusy(false);return ()=>request.current?.abort();},[queryKey]);
  function move(i:number,delta:number){
    const list=order.slice();[list[i],list[i+delta]]=[list[i+delta],list[i]];setOrder(list);
  }
  function goals(){return order.map(id=>{const g={...byId.get(id)};if(service[id]==='')delete g.service_s;else g.service_s=Number(service[id]);return g;});}
  async function audit(){
    request.current?.abort();const controller=new AbortController();request.current=controller;setBusy(true);setError('');
    try{const res=await http.post('/simulation/preflight',{mode:'itinerary',extraRadius_mm:extra,config:{...config,ordering:'listed',goals:goals()}},{signal:controller.signal});
      if(!controller.signal.aborted){const r=res.data.data;setReport(r);setSelected(Math.max(0,r.itinerary.legs.findIndex((l:Any)=>l.status!=='verified')));}
    }catch(e){if(!controller.signal.aborted)setError(errorText(e));}
    finally{if(!controller.signal.aborted)setBusy(false);}
  }
  const r=report?.itinerary,l=r?.legs[selected],canApply=r?.status==='verified' && r.requiredClearance_m<=.6+1e-12;
  return <section className="itinerary-editor" aria-label="连续工单校核">
    <p>编辑待校核的工单，校核通过后点“采用”才会更新仿真配置。上一站的终点和车头朝向会传给下一站。作业秒数留空时沿用工况默认值。</p>
    <ol className="itinerary-rows">{order.map((id,i)=><li key={id}>
      <div><strong>{i+1}. {id} · {byId.get(id)?.name}</strong>{byId.get(id)?.after?.length>0&&<small>前置 {byId.get(id).after.join('、')}</small>}</div>
      <label>作业 / s<input aria-label={id+' 作业秒数'} type="text" inputMode="decimal" placeholder="默认" value={service[id]} disabled={locked||!canAudit} onChange={e=>setService({...service,[id]:e.target.value})}/></label>
      <div className="itinerary-arrows"><button type="button" className="icon" aria-label={'上移 '+id} disabled={!i||locked||!canAudit} onClick={()=>move(i,-1)}><ArrowUp size={14}/></button><button type="button" className="icon" aria-label={'下移 '+id} disabled={i===order.length-1||locked||!canAudit} onClick={()=>move(i,1)}><ArrowDown size={14}/></button></div>
    </li>)}</ol>
    {!valid&&<p role="alert">作业时长须为 0 至 120 秒的数字，或留空。</p>}
    <button type="button" className="secondary" disabled={busy||!valid||!validExtra||locked||!canAudit} onClick={audit}>{busy?'正在校核…':'校核连续工单'}</button>
    {error&&<p role="alert">{error}</p>}
    {r&&<div className="itinerary-result" aria-live="polite">
      <h4>{statusText[r.status]} · {r.completedLegs}/{r.legs.length} 段</h4>
      <p>已证实路程 {r.prefixLength_m.toFixed(2)} m · 要求净距 {Number(r.requiredClearance_m.toFixed(4))} m · 全单要求作业 {Number(r.totalRequiredService_s.toFixed(3))} s</p>
      <label>查看路段<select value={selected} onChange={e=>setSelected(Number(e.target.value))}>{r.legs.map((v:Any,i:number)=><option key={v.toId} value={i}>{v.fromId||'起点'} → {v.toId} · {legText[v.status]}</option>)}</select></label>
      {l&&<>{l.path_m?.length>0&&<svg className="itinerary-map" viewBox={[-world.size[0]/2,-world.size[1]/2,...world.size].join(' ')} role="img" aria-label={'已核实路线 '+(l.fromId||'起点')+' 到 '+l.toId}>
        {world.obstacles.map((o:Any,i:number)=><rect key={i} x={o.x-o.sx/2} y={o.z-o.sz/2} width={o.sx} height={o.sz}/>)}
        <polyline points={l.path_m.map((p:number[])=>p[0]+','+p[2]).join(' ')}/>
        <circle cx={l.from_m[0]} cy={l.from_m[2]} r={world.size[0]*.013}/><circle className="finish" cx={l.to_m[0]} cy={l.to_m[2]} r={world.size[0]*.013}/>
      </svg>}
      {l.length_m!=null&&<p>{l.name} · 路长 {l.length_m.toFixed(2)} m · 净距下界 {l.minimumClearance_m.toFixed(3)} m</p>}
      {world.device==='car' && l.startHeading_rad!=null&&<p>车头 {Math.round(l.startHeading_rad*180/Math.PI)}° → {l.endHeading_rad==null?'待验证':Math.round(l.endHeading_rad*180/Math.PI)+'°'}（+X 为 0°）</p>}
      {why(l)&&<p>{why(l)}</p>}</>}
      <p>这条路线按静态几何校核。人员让行和实际作业时间可在运行后的交接记录中核对。</p>
      <button type="button" className="table-link" onClick={()=>downloadJSON(report,'RelVerify3D-连续工单校核.json')}><Download size={14}/>导出连续校核</button>
      {canApply&&<button type="button" className="secondary" disabled={locked||!canAudit} onClick={()=>onApply(goals(),Number(r.requiredClearance_m.toFixed(12)))}>采用此工单顺序和净距</button>}
      {r.status==='verified' && !canApply && <p>仿真工作净距上限为 0.6 m，可导出本次校核。</p>}
    </div>}
  </section>;
}
