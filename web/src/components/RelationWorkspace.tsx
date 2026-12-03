import { useState, useMemo, useEffect, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Save, Scan, RotateCcw, ShieldCheck } from "lucide-react";
import { createScene, mutateScenario, parseQuery, createSession, conclude, chooseView, advanceSession, shouldStop, sceneForCapture, currentViewIds, VIEWS, STRATEGIES, CATEGORY } from "../../../dist/engine.js";
import { RELATION_TASKS, RELATION_SCENE_NAMES } from "../../../dist/relation-catalog.js";
import { post, errorText } from "../api";
import { TaskContext } from "./TaskContext";
import RelationHistory, {outcomeText} from "./RelationHistory";
import RelationTurn from "./RelationTurn";
import RelationComparison from "./RelationComparison";
import { RecordGate, changeText } from "./RelationRecord";
import { suggestEvidenceViews } from "../../../dist/relation-followup.js";
import "./relation-handoff.css";
type Any=any;
const initial = { scene:"living", change:"anchor-moved", query:"找沙发和书柜之间的椅子", strategy:"joint", budget:4, seed:2026 };
const path="/legacy/view.js";

export default function RelationWorkspace(props:Any) {
  const [params]=useSearchParams(), id=params.get("task"), task=RELATION_TASKS.find(t=>t.id===id);
  const check=params.get("check"), recheck=params.get("recheck");
  if(check || recheck) return <RecordGate key={check||recheck} id={check||recheck} fork={!check} {...props}>
    {(record:Any)=><Workspace key={record.id} {...props} record={record}/>}
  </RecordGate>;
  if(id && !task) return <div className="page"><h1>复核任务不存在</h1><Link to="/tasks?kind=relation">返回空间复核任务库</Link></div>;
  return <Workspace key={id||"custom"} {...props} task={task}/>;
}
function Workspace({task,record,projectId,canEdit,notify}:Any) {
  const original=record?.config;
  const preset=original ? {...original,observationViews:undefined,sourceCheckId:record.id} : task ? {...task.config,templateId:task.id} : initial;
  const [cfg,setCfg]=useState<Any>(()=>structuredClone(preset)), [progress,setProgress]=useState<Any>(null);
  const [mode,setMode]=useState("belief"), [selected,setSelected]=useState(""), [labels,setLabels]=useState(true), [busy,setBusy]=useState(false);
  const [saved,setSaved]=useState<Any>(null), [viewer,setViewer]=useState<Any>(null), [viewError,setViewError]=useState(""), [retry,setRetry]=useState(0);
  const mount=useRef<HTMLDivElement>(null), submitting=useRef(false);
  const query=useMemo(()=>parseQuery(cfg.query),[cfg.query]);
  const memory=useMemo(()=>createScene(cfg.scene),[cfg.scene]);
  const world=useMemo(()=>cfg.change==="none" || "error" in query && query.error ? memory:mutateScenario(memory,cfg.change,cfg.seed,query),[memory,cfg.change,cfg.seed,query]);
  const base=useMemo(()=>query.error?null:createSession(memory,query,cfg.strategy,cfg.budget,cfg.seed),[memory,query,cfg]);
  const configKey=JSON.stringify(cfg);
  const session=progress?.key===configKey?progress.session:base;
  const prescribed=!!(progress?.key===configKey && progress.prescribed);
  const verdict=useMemo(()=>session?conclude(session):null,[session]);
  const missing=useMemo(()=>session && verdict?suggestEvidenceViews(session,verdict):[],[session,verdict]);
  const [viewId,setViewId]=useState("");
  const suggested=missing.find(row=>row.view.id===viewId)||missing[0];
  const remainingBudget=session?cfg.budget-session.steps.length:0;
  const references=(session?.beliefs||[]).filter((o:Any)=>session.query.anchors.includes(o.category));
  const observedReferences=references.filter((o:Any)=>o.status==="seen").length;
  const stopped=!session || shouldStop(session) || session.steps.length>=cfg.budget;
  const next=useMemo(()=>stopped?null:chooseView(session),[session,stopped]);
  const site=sceneForCapture(world,(session?.steps.length||0)+1);
  const objects=mode==="world"?site.objects:mode==="memory"?memory.objects:session?.beliefs||memory.objects;
  const inspect=objects.find((o:Any)=>o.id===selected && o.present!==false);
  useEffect(()=>{
    let cancelled=false, instance:Any; const host=mount.current;
    if(!host)return;
    setViewError("");setViewer(null);
    import(/* @vite-ignore */ path).then(m=>{
      if(cancelled)return;
      instance=new m.SpatialView(host,{onSelect:setSelected,onError:(msg:string)=>{if(!cancelled)setViewError(msg)}});
      setViewer(instance);
    }).catch(e=>{if(!cancelled)setViewError(errorText(e))});
    return ()=>{cancelled=true;instance?.destroy();host.replaceChildren()};
  },[retry]);
  const marks=useMemo(()=>({
    memory:mode==="memory", fresh:mode==="belief"?verdict?.fresh:[],
    targetId:mode==="belief" && verdict?.status==="verified"?verdict.selected?.id:undefined,
    anchorIds:(session?.beliefs||[]).filter((o:Any)=>"anchors" in query && query.anchors.includes(o.category)).map((o:Any)=>o.id),
    changedIds:mode==="belief"?(session?.steps||[]).flatMap((s:Any)=>s.changes.map((c:Any)=>c.id)):[],
    candidateIds:verdict?.candidates.map((o:Any)=>o.id)||[],
    connectAnchors:"relation" in query && query.relation==="between",
    sceneKind:cfg.scene,
  }),[session,mode,verdict,query,cfg.scene]);
  useEffect(()=>{if(viewer)viewer.setObjects(objects,marks)},[viewer,objects,marks]);
  useEffect(()=>{viewer?.drawHighlights({...marks,selectedId:selected})},[viewer,marks,selected,objects]);
  useEffect(()=>{viewer?.setLabels(labels)},[viewer,labels]);
  useEffect(()=>{viewer?.setViews(VIEWS,session?currentViewIds(session):[],next?.view.id,session?.used?.at(-1))},[viewer,session,next]);
  function edit(key:string,value:Any){setCfg((prev:Any)=>({...prev,[key]:value}));setProgress(null);setViewId("")}
  function observeHere(){
    if(!suggested || !remainingBudget || cfg.strategy==="stale")return;
    const current=advanceSession(session,world,suggested.view.id);
    setProgress({key:configKey,session:current,prescribed:true});setViewId("");
  }
  function extendBudget(){
    if(remainingBudget!==0 || cfg.budget>=12 || cfg.strategy==="stale")return;
    const nextCfg={...cfg,budget:cfg.budget+1};
    setCfg(nextCfg);
    setProgress({key:JSON.stringify(nextCfg),session:{...session,budget:nextCfg.budget,status:"running"},prescribed});
  }
  function restoreViews(){
    let current=base;
    for(const view of original.observationViews) current=advanceSession(current,world,view);
    setProgress({key:configKey,session:current,prescribed:true});
  }
  function step(all=false) {
    if(stopped)return;
    let current=session;
    do {current=advanceSession(current,world)}
    while(all && current.steps.length<cfg.budget && !shouldStop(current));
    setProgress({key:configKey,session:current,prescribed});
  }
  async function save(exact=false){
    if(!projectId || !canEdit || !session || submitting.current || (exact && !session.used.length))return;
    submitting.current=true;setBusy(true);
    try {const record=await post("/projects/"+encodeURIComponent(projectId)+"/relation-checks",exact?{...cfg,observationViews:session.used}:cfg);
      setSaved(record);notify((exact?"当前观察已保存 · ":"完整回合已保存 · ")+(outcomeText[record.result.outcome]||record.result.outcome));}
    catch(e){notify(errorText(e))}finally{submitting.current=false;setBusy(false)}
  }
  const source=RELATION_TASKS.find(t=>t.id===cfg.templateId);
  const configureScene=(scene:string)=>{
    const example=RELATION_TASKS.find(t=>t.config.scene===scene);
    setCfg((prev:Any)=>({...prev,scene,templateId:undefined,query:example?.config.query||({office:"找办公桌和书柜之间的椅子",warehouse:"找两个货架之间的箱子"}[scene])||initial.query}));
    setSelected("");setMode("belief");setViewId("");setProgress(null);
  };
  return <div className="page verification-page relation-work">
    <div className="page-heading"><div><h1>空间关系复核</h1><p>在旧地图上提出查询，用有限视点逐次检查候选对象和参照物。</p></div>
      <div className="heading-actions">{!source&&<TaskContext kind="relation"/>}
        <button className="primary" onClick={()=>save(prescribed)} disabled={!canEdit||!!query.error||busy}><Save size={16}/>{busy?"正在保存…":prescribed?"保存当前观察记录":"运行并保存完整回合"}</button></div></div>
    {record&&<div className="relation-fork-note"><div><strong>从已存复核记录新建</strong><p>已带入场景、查询、环境变化、策略、种子和预算。观察将在当前版本引擎中重新计算。</p></div>
      <Link to={"/verification?check="+encodeURIComponent(record.id)}>查看原始证据</Link>
      {base && original.observationViews?.length>0 && configKey===JSON.stringify(preset) && !session?.steps.length &&
        <button className="secondary" onClick={restoreViews}>按原视点序列重放</button>}</div>}
    {source&&<TaskContext kind="relation" task={source} onReset={()=>{setCfg({...structuredClone(source.config),templateId:source.id,...(record ? {sourceCheckId:record.id} : {})});setProgress(null);setSelected("");setMode("belief")}}/>}
    <div className="verification-layout"><aside className="verification-controls">
      <label className="field-label"><span>语义场景</span><select value={cfg.scene} onChange={e=>configureScene(e.target.value)}>{Object.entries(RELATION_SCENE_NAMES).map(([k,v])=><option key={k} value={k}>{String(v)}</option>)}</select></label>
      <label className="field-label"><span id="spatial-query-label">关系查询</span><textarea aria-labelledby="spatial-query-label" rows={3} maxLength={200} aria-invalid={!!query.error} aria-describedby="query-reading" value={cfg.query} onChange={e=>edit("query",e.target.value)}/></label>
      {query.error?<p id="query-reading" className="error-line" role="alert">{query.error}</p>:<p id="query-reading" className="muted">判读条件　{"description" in query ? query.description : ""}</p>}
      <details className="relation-advanced"><summary>查询写法与单位</summary>
        <p>“找未完全位于标线区内的托盘”会选出跨线或完全在区外的托盘。场景有多个标线区时逐一核对。</p>
        {(query.relation==="inside" || query.relation==="notInside") && <button type="button" className="quiet"
          onClick={()=>edit("query",`找${query.relation==="inside"?"未完全":"完全"}位于标线区内的${CATEGORY[query.target]}`)}>
          {query.relation==="inside"?"检查未完整入区的":"检查完整入区的"}{CATEGORY[query.target]}</button>}
        <p>净距按最近参照物的平面外廓计算。支持 m、cm、mm 和中文单位。例如“找与输送机净距不足 300 mm 的料车”。</p>
      </details>
      <label className="field-label"><span>环境变化</span><select value={cfg.change} onChange={e=>edit("change",e.target.value)}>{Object.entries(changeText).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <label className="field-label"><span>观察策略</span><select value={cfg.strategy} onChange={e=>edit("strategy",e.target.value)}>{Object.entries(STRATEGIES).map(([k,v])=><option key={k} value={k}>{String(v)}</option>)}</select></label>
      <details className="relation-advanced"><summary>回合参数 · 预算 {cfg.budget}</summary>
        <label className="field-label"><span>观察预算</span><input type="number" min={1} max={12} value={cfg.budget} onChange={e=>edit("budget",Math.max(1,Math.min(12,Math.floor(+e.target.value))))}/></label>
        <label className="field-label"><span>变化种子</span><input type="number" min={0} max={2147483647} value={cfg.seed} onChange={e=>edit("seed",Math.max(0,Math.min(2147483647,Math.floor(+e.target.value))))}/></label>
        <p>修改这些参数会开始新回合。指定视点后，保存会按本次实际视点顺序重算。</p></details>
      {!projectId?<Link to="/projects?new=1">创建项目以保存回合</Link>:!canEdit?<small>当前项目只读，可在本页观察与对照。</small>:null}
    </aside><section className="verification-world"><div className="world-toolbar"><span>观察工作区</span>
      <select aria-label="显示空间状态" value={mode} onChange={e=>setMode(e.target.value)}>
        <option value="belief">当前信念</option><option value="memory">旧地图</option><option value="world">模拟真值（仅展示）</option></select>
      <div className="observation-layers"><button className="quiet" disabled={!viewer} onClick={()=>viewer.resetCamera()}>总览</button>
        <button className="quiet" disabled={!viewer} onClick={()=>viewer.topCamera()}>俯视</button>
        <button className="quiet" disabled={!viewer} aria-pressed={labels} aria-label="显示对象名称" onClick={()=>setLabels(v=>!v)}>{labels?"隐藏名称":"显示名称"}</button></div></div>
      {viewError&&<div className="error-line" role="alert">{viewError}<button className="quiet" onClick={()=>setRetry(n=>n+1)}>重试三维视图</button></div>}
      <div className="verification-canvas" ref={mount}/>
      <div className="spatial-readout">{inspect?<><strong>{inspect.label}</strong><span>X {inspect.pos[0].toFixed(2)} m · Z {inspect.pos[1].toFixed(2)} m</span>
        <span>宽 × 高 × 深　{inspect.size.join(" × ")} m</span><button className="quiet" disabled={!viewer} onClick={()=>viewer.focus(inspect.id)}>聚焦对象</button></>:<span>点选场内对象可查看坐标与尺寸。</span>}</div>
      <div className="verification-actions"><button className="primary" disabled={stopped} onClick={()=>step()}><Scan size={16}/>执行下一次观察</button>
        <button className="secondary" disabled={stopped} onClick={()=>step(true)}>观察至停止</button>
        <button className="quiet" disabled={!session?.steps.length} onClick={()=>setProgress(null)}><RotateCcw size={15}/>重置回合</button><span>{session?.steps.length||0} / {cfg.budget} 次</span></div>
      {cfg.change==="handover" && <section className="relation-followup" aria-label="交班版本与观察">
        <strong>场地版本 {site.version} · {session?.revisionNotices?.length?"交班后":"交班前"}</strong>
        <p>{session?.revisionNotices?.length?
          `第 1 次观察后收到场地版本更新。已归档 ${session.revisionNotices[0].expiredIds.length} 个对象的交班前观测。可返回同一视点重新采集，剩余 ${remainingBudget} 次。`:
          "第 1 次观察后场地会重新布置。交班前后的视点可相同，两次采集各计一次预算。"}</p>
      </section>}
      <div className="relation-outcome" aria-live="polite"><ShieldCheck size={21}/><div><h3>{verdict?.label||"等待有效查询"}</h3><p>{verdict?.note}</p></div>
        <strong>{verdict?.fresh.length||0} / {verdict?.dependencyCount||0}<small>已观察依赖对象</small></strong></div>
      {session?.strategy==="stale" && <div className="relation-followup"><p>此回合只依据旧地图。切换到采集观察的策略可核对当前场景。</p>
        <button className="quiet" onClick={()=>edit("strategy","joint")}>改用联合观察</button></div>}
      {session && verdict?.status==="inconclusive" && currentViewIds(session).length===VIEWS.length && <p className="relation-followup">所有视点均已采样。仍未看到的对象需要独立观测或更新场地图才能确认。</p>}
      {session && verdict?.status==="inconclusive" && missing.length>0 && <details className="relation-followup">
        <summary>补证建议 · {verdict.unseen.length} 个依赖对象待观察</summary>
        <p>按当前信念图估算尚未使用的视点。视野和遮挡会影响实际观察结果。</p>
        <label className="field-label"><span>补证视点</span><select value={suggested?.view.id||""} onChange={e=>setViewId(e.target.value)}>
          {missing.map(row=><option key={row.view.id} value={row.view.id}>{row.view.name} · 预计可见 {row.expected.length} 个</option>)}</select></label>
        <p>{suggested?.expected.length?"预计可见："+suggested.expected.map((o:Any)=>o.label).join("、"):"此处预计看不到待补证对象，可检查其他视角或更新地图依据。"}</p>
        <div className="relation-record-actions">{remainingBudget>0?<button className="secondary" onClick={observeHere}>在此视点观察</button>:
          cfg.budget<12?<button className="secondary" onClick={extendBudget}>增加一次预算并保留已观测证据</button>:<span>已用完 12 个视点，请核对场景与查询条件。</span>}
        {session.used.length>0 && !prescribed && canEdit && <button className="quiet" disabled={busy} onClick={()=>save(true)}>保存当前观察记录</button>}</div>
      </details>}
      {next&&<div className="next-observation"><h3>下一观察 · {next.view.name}</h3><p>{next.reasons?.join("、")||"扩展尚未观察的区域"}</p>
        {next.plan&&<p>预算内预计覆盖 {next.plan.expectedCoverage} 个待复核对象 · {next.plan.viewIds.join(" → ")} · 视点直线总长 {next.plan.travel.toFixed(2)} m。每次观察后按新证据重新选点。</p>}</div>}
    </section></div>
    <section className="relation-ledger" aria-label="判定与观察依据"><details><summary>候选几何依据（{verdict?.candidates.length||0}）</summary>
      <p>按当前信念计算。尚未观察的对象仍使用旧地图位置。</p><div className="relation-table-scroll"><table className="inspect-table"><thead><tr><th>候选对象</th><th>匹配条件</th><th>几何量</th><th>证据状态</th></tr></thead><tbody>
        {verdict?.candidates.map((c:Any)=><tr key={c.id}><td><button className="table-link" onClick={()=>{setMode("belief");setSelected(c.id)}}>{c.label}</button></td><td>{c.defined===false?"无法判定":c.match?"符合":"不符合"}</td><td>{c.detail}</td><td>{verdict.fresh.includes(c.id)?"本体已观察":session?.beliefs.find((b:Any)=>b.id===c.id)?.status==="previous"?"仅有交班前观察":"本体为旧地图"}<br/>参照已观察 {observedReferences} / {references.length}</td></tr>)}</tbody></table></div></details>
      <details><summary>逐次观察记录（{session?.steps.length||0}）</summary>{session?.steps.length?session.steps.map((s:Any)=><p key={s.index}><b>{s.index} · {s.view.name}{cfg.change==="handover" && ` · 场地版本 ${s.sceneVersion}`}</b>　{s.observations.map((o:Any)=>o.label).join("、")||"未观察到对象"}。{s.changes.length?"位姿变化："+s.changes.map((c:Any)=>c.label+(c.headingDelta_rad && Math.abs(c.headingDelta_rad)>Math.PI/180?"（转角 "+(c.headingDelta_rad*180/Math.PI).toFixed(1)+"°）":"")).join("、"):"未记录超过阈值的位姿变化。"}</p>):<p>执行观察后可复查视点、对象和位置变化。</p>}</details>
      <RelationTurn run={session}/>
      <RelationComparison config={cfg} valid={!query.error}/>
    </section>
    <RelationHistory key={projectId||"none"} projectId={projectId} saved={saved}/>
  </div>;
}
