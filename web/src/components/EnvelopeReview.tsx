import {useState} from 'react';
import {LocateFixed} from 'lucide-react';
type Any = any;
const labels:Record<string,string> = {original:'原路可用',alternative:'找到替代路线',blocked:'几何阻断',unverified:'可达性待验证'};
const fmt = (m:number) => Number(m.toFixed(3));
function Plan({world, nominal, alternative}:Any) {
  const [width,depth]=world.size;
  const points=(route:Any)=>route.path_m.map((p:number[])=>p[0]+','+p[2]).join(' ');
  const end=(alternative || nominal).path_m.at(-1);
  const limit=(alternative || nominal).bottleneck;
  const [zoom,setZoom]=useState(false);
  const obstacle=world.obstacles[limit?.proxy.obstacleIndex];
  const mid=limit.from_m.map((v:number,i:number)=>(v+limit.to_m[i])/2);
  const cx=obstacle?.x ?? mid[0], cz=obstacle?.z ?? mid[2];
  const span=Math.min(Math.max(width,depth),Math.max(4,(obstacle?.sx||0)*2,(obstacle?.sz||0)*2,Math.min(width,depth)/3));
  const bounds=zoom?[cx-span/2,cz-span/2,span,span]:[-width/2,-depth/2,width,depth];
  const unit=Math.max(bounds[2],bounds[3])/100;
  return <figure className="envelope-plan">
    <svg viewBox={bounds.join(' ')} role="img" aria-label="路线与设施的 X、Z 米制等比例俯视图">
      {world.obstacles.map((o:Any,i:number)=><rect key={i} x={o.x-o.sx/2} y={o.z-o.sz/2} width={o.sx} height={o.sz} className={i===limit?.proxy.obstacleIndex?"facility limiting":"facility"}/>)}
      {nominal&&<polyline points={points(nominal)} className="nominal"/>}
      {alternative&&<polyline points={points(alternative)} className="alternative"/>}
      <circle cx={world.start[0]} cy={world.start[2]} r={unit*1.35} className="start"/>
      <rect x={end[0]-unit*1.45} y={end[2]-unit*1.45} width={unit*2.9} height={unit*2.9} className="end"/>
    </svg>
    <figcaption><span>○ 起点　■ 站点</span><span>X 向右 · Z 向下　{fmt(bounds[2])} × {fmt(bounds[3])} m</span></figcaption>
    <button className="table-link" type="button" aria-pressed={zoom} onClick={()=>setZoom(v=>!v)}>{zoom?'查看全场':'放大最紧路段'}</button>
  </figure>;
}
export default function EnvelopeReview({report,world,onLocate,onApply,locked}:Any) {
  const {tasks,envelopeCheck:check}=report;
  const initial=tasks.find((t:Any)=>t.envelope.status!=='original') ?? tasks[0];
  const [id,setId]=useState(initial.id);
  const station=tasks.find((t:Any)=>t.id===id) ?? initial;
  const {nominal,alternative,proof}=station.envelope;
  const active=alternative || nominal;
  const bottleneck=active?.bottleneck;
  const proxy=proof ? proof.proxy : bottleneck?.proxy;
  const proxyName = proxy?.kind==='boundary'?'场地边界':proxy?.id ?? (Number.isInteger(proxy?.obstacleIndex)?'设施 #'+(proxy.obstacleIndex+1):'静态设施');
  const counts=(status:string)=>tasks.filter((t:Any)=>t.envelope.status===status).length;
  const stats = Object.entries(labels).map(([key,label])=>({label,n:counts(key)})).filter(a=>a.n);
  return <section className="envelope-review" aria-label="装载余量校核结果">
    <h4>装载余量校核</h4>
    <p>半径增加 <b>{check.extraRadius_mm} mm</b>，原模型路线所需净距为 <b>{fmt(check.requiredClearance_m)} m</b>。{stats.map(a=>a.label+' '+a.n+' 站').join('，')}。</p>
    <label className="field-label">查看站点<select value={station.id} onChange={e=>setId(e.target.value)}>
      {tasks.map((t:Any)=><option key={t.id} value={t.id}>{t.id} · {t.name} · {labels[t.envelope.status]}</option>)}
    </select></label>
    {active&&<Plan key={station.id} world={world} nominal={nominal} alternative={alternative}/>}
    {nominal&&<p className="route-readout"><i className="nominal"/>原路　{fmt(nominal.length_m)} m · 最小净距下界 {fmt(nominal.minimum_m)} m</p>}
    {alternative&&<p className="route-readout"><i className="alternative"/>改道　{fmt(alternative.length_m)} m · 最小净距下界 {fmt(alternative.minimum_m)} m</p>}
    {proof?.kind==='endpoint'?<p>{proof.at==='start'?'起点':'目标站'}受{proxyName}限制，原模型净距 {fmt(proof.minimum_m)} m，低于本次要求。</p>
      :proof?.kind==='section-barrier'?<p>设施联合封闭 {proof.axis} = {fmt(proof.plane_m)} m 的截面。{proof.obstacles.map((o:Any)=><button key={o.obstacleIndex} type="button" className="table-link" onClick={()=>onLocate(o.obstacleIndex)}>{o.id || '设施 #'+(o.obstacleIndex+1)}</button>)}</p>
      :proof?<p>{proxyName} 在 {proxy.axis} = {fmt(proxy.plane_m)} m 的截面阻断通路。</p>
      :bottleneck&&<p>{alternative?'改道':'原路'}最紧路段靠近{proxyName}。{world.device==='drone'&&'该段高度 '+fmt(bottleneck.from_m[1])+' 至 '+fmt(bottleneck.to_m[1])+' m。'}</p>}
    {Number.isInteger(proxy?.obstacleIndex)&&<button type="button" className="table-link" onClick={()=>onLocate(proxy.obstacleIndex)}><LocateFixed size={14}/>在三维视图定位设施</button>}
    {station.envelope.status==='unverified'&&<p>本次搜索未证实满足余量的路线；可调整站位或减小额外半径后再检查。</p>}
    <p className="muted">按各站从同一起点单独检查静态路线。单侧增加值用于包住外伸货物，执行时的转向、人员交会和装载动力学需另外核验。</p>
    {report.valid && check.status==='verified' && check.requiredClearance_m<=.6+1e-12 &&
      <button type="button" className="secondary" disabled={locked} onClick={()=>onApply(Number(check.requiredClearance_m.toFixed(12)))}>将工作净距设为 {Number(check.requiredClearance_m.toFixed(6))} m</button>}
  </section>;
}
