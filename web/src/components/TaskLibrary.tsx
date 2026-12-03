import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Bot, Cog, Truck, Plane, ChevronLeft, ChevronRight, Layers, ListFilter, Orbit, ScanLine, Search, X } from "lucide-react";
import { MISSION_TASKS } from "../../../dist/mission-catalog.js";
import { RELATION_TASKS } from "../../../dist/relation-catalog.js";
import { DEVICES, DOMAINS } from "../../../dist/mission-engine.js";
import { FACILITIES, configuredWorld } from "../../../dist/scenario-config.js";
import { createScene, parseQuery, STRATEGIES } from "../../../dist/engine.js";
import { createSceneResources } from "../../../dist/scene-resources.js";
import { missionSceneReference, relationSceneReference } from "../scene-reference";
import "../task-library.css";

type Kind = "mission" | "relation";
type Task = {
  kind: Kind; id: string; title: string; group: string; level: string; brief: string;
  steps: string[]; criteria?: string; config: Record<string, any>;
};
const tasks: Task[] = [
  ...MISSION_TASKS.map(t => ({ ...t, kind: "mission" as const })),
  ...(RELATION_TASKS as Omit<Task, "kind">[]).map(t => ({ ...t, kind: "relation" as const })),
];
const label = { mission: "三维仿真", relation: "空间关系复核" };
const changes: Record<string, string> = {none:"保持原布局", "target-moved":"目标移动", "anchor-moved":"参照物移动", "both-moved":"目标与参照物移动", occluded:"新增遮挡", removed:"目标移除", random:"随机变化"};
const orderings: Record<string, string> = {optimal:"整体任务排序", exact:"逐点规划成本", euclidean:"直线距离排序", learned:"BARN 学习成本"};
const pageSize = 8;
const resources = createSceneResources(async (name: string) => {
  const r = await fetch("/data/" + name);
  if (!r.ok) throw Error("地图文件暂时无法读取");
  return r.json();
});
const deviceIcons = {robot:Bot, car:Truck, drone:Plane, arm:Cog};
function searchable(t: Task) {
  const c = t.config;
  return [t.title, t.id, t.group, t.level, t.brief, t.criteria, ...t.steps,
    DEVICES[c.device]?.name, DOMAINS[c.domain]?.name, FACILITIES[c.facility]?.name, c.domain, c.device,
    c.query, changes[c.change], ...(c.goals || []).map(g => g.name)].filter(Boolean).join(" ").toLowerCase();
}
const searchIndex = new Map(tasks.map(t => [t, searchable(t)]));

type Footprint = { x:number; z:number; w:number; d:number; yaw?:number; role:"object"|"target"|"anchor"|"zone" };
type Plan = { width:number; depth:number; footprints:Footprint[]; points:{x:number;z:number;start:boolean}[] };
function makePlan(task:Task, map?:any):Plan {
  if (task.kind === "mission") {
    const w = configuredWorld(task.config, map);
    return {
      width:w.size[0], depth:w.size[1],
      footprints:w.obstacles.map(o => ({x:o.x,z:o.z,w:o.sx,d:o.sz,role:"object"})),
      points:[w.start, ...w.goals.map(g => g.pos)].map((p,i) => ({x:p[0],z:p[2],start:i === 0})),
    };
  }
  const scene = createScene(task.config.scene), q = parseQuery(task.config.query);
  return {
    width:scene.room.width, depth:scene.room.depth, points:[],
    footprints:scene.objects.filter(o => o.present !== false).map(o => ({
      x:o.pos[0], z:o.pos[1], w:o.size[0], d:o.size[2], yaw:o.rotation,
      role:"target" in q && o.category === q.target ? "target" : "anchors" in q && q.anchors?.includes(o.category) ? "anchor" : o.category === "zone" ? "zone" : "object",
    })),
  };
}
function drawPlan(canvas:HTMLCanvasElement, plan:Plan) {
  const {width,height} = canvas.getBoundingClientRect(), ctx = canvas.getContext("2d");
  if (!ctx || width < 32 || height < 32) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width*ratio); canvas.height = Math.round(height*ratio);
  ctx.setTransform(ratio,0,0,ratio,0,0);
  ctx.clearRect(0,0,width,height);
  const scale = Math.min((width-48)/plan.width, (height-28)/plan.depth);
  const center = [width/2,height/2];
  ctx.save(); ctx.translate(center[0],center[1]); ctx.scale(scale,scale);
  ctx.lineWidth = .7/scale;
  const left = -plan.width/2, top = -plan.depth/2;
  const practicalGrid = Math.pow(10, Math.floor(Math.log10(Math.max(plan.width,plan.depth)/4)));
  ctx.strokeStyle = "#364853"; ctx.beginPath();
  for (let x = Math.ceil(left/practicalGrid)*practicalGrid; x <= -left; x += practicalGrid) { ctx.moveTo(x,top); ctx.lineTo(x,-top); }
  for (let z = Math.ceil(top/practicalGrid)*practicalGrid; z <= -top; z += practicalGrid) { ctx.moveTo(left,z); ctx.lineTo(-left,z); }
  ctx.stroke(); ctx.strokeStyle = "#71838d"; ctx.strokeRect(left,top,plan.width,plan.depth);
  const fills = {object:"#6a808d",target:"#f5b565",anchor:"#8fc6e8",zone:"#4a626e"};
  for (const o of plan.footprints) {
    ctx.save(); ctx.translate(o.x,o.z); ctx.rotate(-(o.yaw || 0)); ctx.fillStyle = fills[o.role];
    ctx.fillRect(-o.w/2,-o.d/2,o.w,o.d); ctx.restore();
  }
  for (const p of plan.points) {
    ctx.beginPath(); ctx.fillStyle = p.start ? "#a1d4d2" : "#f5b565";
    if (p.start) ctx.rect(p.x-3.2/scale,p.z-3.2/scale,6.4/scale,6.4/scale);
    else ctx.arc(p.x,p.z,3.3/scale,0,2*Math.PI);
    ctx.fill(); ctx.lineWidth=1.1/scale; ctx.strokeStyle="#172731"; ctx.stroke();
  }
  ctx.restore();
  const borderX=center[0]+left*scale, borderY=center[1]+top*scale;
  ctx.fillStyle="#c5d1d9"; ctx.font="10px system-ui";
  ctx.fillText("+X",center[0]-left*scale+3,borderY+7);
  ctx.fillText("+Z",borderX-17,center[1]-top*scale-2);
}
function TaskPlan({task}:{task:Task}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [barn, setBarn] = useState<{map?:any; error?:boolean; loading?:boolean}>({});
  const isBarn = task.config.domain === "barn";
  const plan = useMemo(() => isBarn && !barn.map ? null : makePlan(task, barn.map), [task,barn.map,isBarn]);
  useEffect(() => {
    if (!canvas.current || !plan) return;
    const el = canvas.current;
    drawPlan(el,plan);
    const observer = new ResizeObserver(() => drawPlan(el,plan));
    observer.observe(el); return () => observer.disconnect();
  }, [plan]);
  async function loadMap() {
    setBarn({loading:true});
    try { const {map} = await resources.load(task.config,{geometryOnly:true}); setBarn({map}); }
    catch { setBarn({error:true}); }
  }
  const relation = task.kind === "relation";
  return <figure className="tl-plan">
    <div className="tl-plan-caption">
      <span>{relation ? "先验布局" : "任务平面图"} · XZ</span>
      {plan && <span>{plan.width} × {plan.depth} m</span>}
    </div>
    {plan ? <>
      <canvas ref={canvas} role="img" aria-label={task.title + (relation ? "的先验布局投影" : "的障碍、起点及目标点投影")}/>
      <figcaption><span><i className={"tl-mark "+(relation?"target-object":"target")}/>{relation ? "候选目标" : "任务点"} <b>{relation ? plan.footprints.filter(o=>o.role==="target").length : plan.points.filter(p=>!p.start).length}</b></span>
        <span><i className={"tl-mark "+(relation?"anchor":"start")}/>{relation?"参照物":"起点"} <b>{relation ? plan.footprints.filter(o=>o.role==="anchor").length : 1}</b></span>
        <span><i className="tl-mark object"/>{relation?"其他对象":"障碍"} <b>{relation ? plan.footprints.filter(o=>o.role!=="target" && o.role!=="anchor").length : plan.footprints.length}</b></span>
      </figcaption>
    </> : <div className="tl-load-map">
      <span>{barn.error ? "地图读取失败" : "BARN 地图 world_" + task.config.mapId}</span>
      <button type="button" onClick={loadMap} disabled={barn.loading}>{barn.loading?"正在读取地图…":barn.error?"重新读取地图":"加载地图预览"}</button>
    </div>}
  </figure>;
}

function Brief({task, onBack}:{task:Task;onBack:()=>void}) {
  const c = task.config, mission = task.kind === "mission", goals = c.goals || [];
  const reference = mission ? missionSceneReference(c.domain, c.layout) : relationSceneReference(c.scene);
  const facts: [string,string][] = mission ? [
    ["场地", FACILITIES[c.facility]?.name || DOMAINS[c.domain]?.name], ["设备", DEVICES[c.device]?.name || c.device], ["任务排序", orderings[c.ordering] || c.ordering],
    ...(c.device !== "arm" && Number.isFinite(c.margin) ? [["要求间距", c.margin+" m"] as [string,string]] : []),
    ...(Number.isFinite(c.speed) ? [["速度倍率", c.speed+" ×"] as [string,string]] : []),
  ] : [["变化条件", changes[c.change] || c.change],["策略", STRATEGIES[c.strategy] || c.strategy],["观察预算", c.budget+" 次"],["随机种子", String(c.seed)]];
  return <article className="tl-brief" aria-label="任务简报">
    <button className="tl-back secondary" onClick={onBack}><ArrowLeft size={16}/>返回任务清单</button>
    <div className={"tl-brief-intro"+(reference?" tl-with-reference":"")}><div className="tl-brief-head"><span>{task.group} <span aria-hidden="true">/</span> {task.level}</span>
      <h2>{task.title}</h2><p>{task.brief}</p></div>
    <Link className="button primary tl-open" to={(mission ? "/simulate" : "/verification") + "?task=" + encodeURIComponent(task.id)}>
      {mission ? "进入三维仿真" : "进入关系复核"}<ArrowRight size={16}/>
    </Link>
    {reference && <figure className="tl-scene-reference">
      <img src={reference} alt={mission ? DOMAINS[c.domain].name+"仿真环境参考" : task.group+"初始布局三维视图"} decoding="async" loading="lazy"/>
      <figcaption>{mission ? "标准场景参考" : "复核前的场地布局"}</figcaption>
    </figure>}</div>
    <TaskPlan task={task}/>
    {!mission && <div className="tl-query"><h3>复核问题</h3><p>{c.query}</p></div>}
    <dl className="tl-facts">{facts.filter(([,v]) => v).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <section className="tl-steps"><h3>{mission ? "任务流程" : "复核步骤"}</h3>
      <ol>{task.steps.map((step,i)=><li key={i}>{step}</li>)}</ol></section>
    {task.criteria && <div className="tl-criteria"><h3>验收依据</h3><p>{task.criteria}</p></div>}
    {mission && goals.length>0 && <details className="tl-goals"><summary>任务点与坐标（{goals.length}）</summary><ul>{goals.map(g=>
      <li key={g.id}><span>{g.name || g.id}{g.after?.length>0 && <small>前置任务 {g.after.join("、")}</small>}</span>
        <span className="tl-coords">[{g.pos.join(", ")}] m</span></li>)}</ul></details>}
  </article>;
}

export default function TaskLibrary() {
  const [params, setParams] = useSearchParams();
  const kindParam=params.get("kind"), kind=kindParam==="mission" || kindParam==="relation" ? kindParam : "all";
  const group=params.get("group") || "", level=params.get("level") || "", query=params.get("q") || "";
  const available=tasks.filter(t=> kind==="all" || t.kind===kind);
  const words=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches=available.filter(t=>(!group || t.group===group) && (!level || t.level===level) && words.every(word=>searchIndex.get(t)!.includes(word)));
  const selectedIndex=matches.findIndex(t=>t.id===params.get("item"));
  const pageCount=Math.max(1,Math.ceil(matches.length/pageSize));
  const requestedPage=Math.floor(Number(params.get("page"))) || 1;
  const page=selectedIndex>=0 ? Math.floor(selectedIndex/pageSize)+1 : Math.min(pageCount,Math.max(1,requestedPage));
  const rows=matches.slice((page-1)*pageSize,page*pageSize);
  const selected=selectedIndex>=0 ? matches[selectedIndex] : rows[0];
  const hasFilters=Boolean(group||level||query);
  const groupOptions=[...new Set(available.map(t=>t.group))], levelOptions=[...new Set(available.map(t=>t.level))];
  const resultsTitle = useRef<HTMLHeadingElement>(null);
  const briefContainer = useRef<HTMLDivElement>(null);
  const previousItem = useRef<string | null>(null);
  const currentItem = params.get("item");
  const pendingFocus = useRef<"list"|"brief"|null>(null);
  function change(values: Record<string,string>, replace=false) {
    // BrowserRouter updates history before concurrent rendering commits. Merge
    // into the live URL so a fast second filter cannot undo the first.
    const next=new URLSearchParams(window.location.search);
    for (const [k,v] of Object.entries(values)) if(v) next.set(k,v); else next.delete(k);
    setParams(next,{replace,preventScrollReset:true});
  }
  function filter(values:Record<string,string>,replace=false) {change({item:"",page:"",...values},replace);}
  function back() {
    previousItem.current = selected?.id || null; pendingFocus.current = "list";
    change({item:"",page:page>1?String(page):""});
  }
  useEffect(()=>{
    if (pendingFocus.current === "brief" && window.matchMedia("(max-width: 900px)").matches) briefContainer.current?.focus();
    if (pendingFocus.current === "list" || (!currentItem && previousItem.current && window.matchMedia("(max-width: 900px)").matches && document.activeElement === document.body)) {
      const btn=document.getElementById("tl-entry-"+previousItem.current);
      (btn || resultsTitle.current)?.focus();
    }
    previousItem.current=currentItem;
    pendingFocus.current=null;
  },[params]);
  return <div className={"page task-library"+(selectedIndex>=0?" tl-show-detail":"")}>
    <header className="tl-heading"><h1>任务库</h1><p>按工况选择任务，核对配置后进入工作区。</p></header>
    <div className="tl-catalog">
      <div className="tl-modes" role="group" aria-label="任务类型">
        {([["all","全部任务",Layers],["mission",label.mission,Orbit],["relation",label.relation,ScanLine]] as const).map(([id,name,Icon])=>
          <button type="button" key={id} aria-pressed={kind===id} onClick={()=>filter({kind:id==="all"?"":id,group:"",level:""})}>
            <Icon size={16}/>{name}<span>{id==="all"?tasks.length:tasks.filter(t=>t.kind===id).length}</span>
          </button>)}
      </div>
      <div className="tl-filters">
        <label className="tl-search"><span className="sr-only">搜索任务</span><Search size={17}/>
          <input type="search" value={query} placeholder="搜索任务、设备或复核问题" onChange={e=>filter({q:e.target.value},true)}/></label>
        <label><span>业务领域</span><select aria-label="业务领域" value={group} onChange={e=>filter({group:e.target.value})}><option value="">全部领域</option>{groupOptions.map(g=><option key={g}>{g}</option>)}</select></label>
        <label><span>难度</span><select aria-label="难度" value={level} onChange={e=>filter({level:e.target.value})}><option value="">全部难度</option>{levelOptions.map(l=><option key={l}>{l}</option>)}</select></label>
        {hasFilters && <button className="tl-clear" type="button" onClick={()=>filter({group:"",level:"",q:""})}><X size={14}/>清除筛选</button>}
      </div>
      <div className="tl-body">
        <section className="tl-ledger" aria-label="任务清单">
          <div className="tl-ledger-title"><h2 tabIndex={-1} ref={resultsTitle}>任务清单</h2><span aria-live="polite">共 {matches.length} 项</span></div>
          {rows.length>0 ? <><ul className="tl-rows">{rows.map(t=>{
            const Icon = t.kind === "relation" ? ScanLine : deviceIcons[t.config.device] || Orbit;
            return <li key={t.kind+t.id}>
            <button id={"tl-entry-"+t.id} type="button" aria-controls="tl-current-brief" aria-pressed={selected===t} className={selected===t?"tl-selected":""}
              onClick={()=>{pendingFocus.current="brief";change({item:t.id,page:page>1?String(page):""});}}>
              <span className={"tl-glyph "+t.kind} aria-hidden="true"><Icon size={18}/></span>
              <span className="tl-entry-text"><strong>{t.title}</strong><span>{t.group}{t.kind==="mission" && DEVICES[t.config.device] ? " · "+DEVICES[t.config.device].name : ""} · {t.level}</span></span>
              <ChevronRight size={15} className="tl-chevron"/>
            </button></li>;})}</ul>
            {pageCount>1 && <nav className="tl-pages" aria-label="任务分页">
              <button aria-label="上一页" disabled={page<=1} onClick={()=>change({page:String(page-1),item:""})}><ChevronLeft size={16}/></button>
              <span>第 {page} / {pageCount} 页</span>
              <button aria-label="下一页" disabled={page>=pageCount} onClick={()=>change({page:String(page+1),item:""})}><ChevronRight size={16}/></button>
            </nav>}
          </> : <div className="tl-empty" role="status"><ListFilter size={26}/><h3>没有匹配的任务</h3><p>调整关键字或移除筛选条件。</p><button type="button" className="secondary" onClick={()=>filter({q:"",group:"",level:""})}>重置筛选</button></div>}
        </section>
        {selected && <div id="tl-current-brief" ref={briefContainer} tabIndex={-1} className="tl-detail"><Brief key={selected.kind+selected.id} task={selected} onBack={back}/></div>}
      </div>
    </div>
  </div>;
}
