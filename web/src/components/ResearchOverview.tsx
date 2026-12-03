import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, AlertCircle, Box, ClipboardCheck, FolderKanban, ListTree, Plus, RefreshCw, Scan, SquareChartGantt } from "lucide-react";
import { http, post, errorText } from "../api";
import { DOMAINS, DEVICES } from "../../../dist/mission-engine.js";
import { analyzeRun } from "../../../dist/experiment-analysis.js";
import ShiftHandoff from "./ShiftHandoff";
import { RunStatus } from "./ExperimentWorkspace";
import { missionSceneReference, relationSceneReference } from "../scene-reference";
import "../industrial-home.css";

type Any = any;
const localTime = (s:string) => new Date(s).toLocaleString("zh-CN", {month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false});

export default function ResearchOverview({user, projects, projectId, revision, refresh, notify}:Any) {
  const [snapshot,setSnapshot]=useState<Any>(null);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    setSnapshot(null); setError(""); setLoading(Boolean(projectId));
    async function load() {
      try {
        const {data}=await http.get("/projects/"+encodeURIComponent(projectId)+"/overview",{signal:controller.signal});
        if(controller.signal.aborted)return;
        setSnapshot(data.data); setError(""); setLoading(false);
        if(data.data.counts.active>0)timer=setTimeout(load,1800);
      } catch(e) {
        if(!controller.signal.aborted){setError(errorText(e));setLoading(false);}
      }
    }
    if(projectId)void load();
    return ()=>{controller.abort();clearTimeout(timer);};
  },[projectId,revision,attempt]);

  const project=snapshot?.id===projectId?snapshot:null;
  const current=project || projects.find((p:Any)=>p.id===projectId);
  const writable=user.role!=="viewer" && current?.canEdit!==false;
  const runs:Any[]=project?.runs || [],scenarios:Any[]=project?.scenarios || [];
  const activeId=project?.activeRunId;
  const attention=runs.find(r=>["completed","failed","interrupted","cancelled"].includes(r.status) && ["incomplete","unknown","unsafe"].includes(analyzeRun(r).status));
  const targetRun=activeId || attention?.id || runs[0]?.id;
  const domain=DOMAINS[current?.domain]?.name;
  const projectLink=current?"/projects/"+current.id:"/projects";
  const simLink=scenarios.length?"/simulate?scenario="+scenarios[0].id:"/simulate"+(current?.domain?"?domain="+current.domain:"");
  const relationTask = ["factory","workcell"].includes(current?.domain) ? "rel-assembly-staged-clear" : "rel-receiving-buffer";
  const relationScene = relationTask === "rel-assembly-staged-clear" ? "assembly" : "receiving";
  const projectNext=activeId?{title:"查看进行中的计算",href:"/experiments?run="+activeId}
    :attention?{title:"复查未通过的工单",href:"/experiments?run="+attention.id}
    :runs.length?{title:"打开最近实验",href:"/experiments?run="+runs[0].id}
    :scenarios.length?{title:"继续最近配置",href:simLink}
    :current?{title:"选取第一份工单",href:"/tasks?kind=mission"}
    :writable?{title:"创建第一个项目",href:"/projects?new=1"}:{title:"浏览场景工单",href:"/tasks?kind=mission"};
  async function createExample() {
    setBusy(true);
    try {await post("/examples");refresh();notify("示例项目已创建，五次实验已提交后台。");}
    catch(e){notify(errorText(e));} finally {setBusy(false);}
  }
  return <div className="page industrial-home">
    <section className="home-brief" aria-labelledby="home-title">
      <img className="home-brief-photo" src="/assets/engineering/research-hangar-v4.webp" alt="" fetchPriority="high"/>
      <div className="home-brief-copy">
        <h1 id="home-title">现场作业台</h1>
        <p>为仓储和厂内物流试点核对设备工单、通行净距与班次产能。</p>
        <Link className="home-primary" to="/field-pilot"><ClipboardCheck size={18}/>评估班次产能<ArrowRight size={17}/></Link>
      </div>
      <span className="home-caption">工业场景概念图</span>
    </section>

    <section className="home-project" aria-labelledby="home-project-title">
      <div className="home-project-head"><span><FolderKanban size={17}/>当前项目</span>
        {current && <Link to={projectLink}>项目详情 <ArrowRight size={14}/></Link>}
      </div>
      <div className="home-project-body"><div className="home-project-copy">
        <h2 id="home-project-title">{current?.name||"建立试点项目"}</h2>
        <p>{domain ? domain+" · " : ""}{current?.description || (current?"在这里查看该项目的工单配置、运行结果和交接事项。":"将场景配置和实验结果保存在同一个项目中，供工程师与交接人员复核。")}</p>
        <div className="home-project-actions">{(!projectId || project) && <Link className="home-next" to={projectNext.href}>{projectNext.title}<ArrowRight size={15}/></Link>}
        {!projects.length && writable && <button className="quiet" disabled={busy} onClick={createExample}>{busy?"正在创建示例…":"导入示例研究"}</button>}
        </div>
      </div>
      {project && <dl className="home-counts">
        <div><dt>保存的配置</dt><dd>{project.counts.scenarios}<small>份</small></dd></div>
        <div><dt>实验记录</dt><dd>{project.counts.runs}<small>次</small></dd></div>
        <div><dt>进行中</dt><dd>{project.counts.active}<small>次</small></dd></div>
      </dl>}
      </div>
      {loading && <p className="home-state" role="status">正在读取当前项目…</p>}
      {error && <p className="error-line" role="alert"><AlertCircle size={16}/>{error}<button className="quiet" onClick={()=>setAttempt(a=>a+1)}>重试</button></p>}
    </section>

    <section className="home-workflows" aria-labelledby="home-workflows-title">
      <div className="home-section-title"><h2 id="home-workflows-title">作业入口</h2><Link to="/tasks">场景任务库 <ArrowRight size={14}/></Link></div>
      <div className="home-lanes">
        <Link to={simLink}><div className="home-lane-img"><img src={missionSceneReference(scenarios[0]?.config.domain || current?.domain || "warehouse")} alt="" loading="lazy"/></div>
          <div><Box size={18}/><h3>三维工单试跑</h3><p>检查路线净距、到站时刻与作业停留。</p></div><ArrowRight size={17}/></Link>
        <Link to={"/verification?task="+relationTask}><div className="home-lane-img"><img src={relationSceneReference(relationScene)} alt="" loading="lazy"/></div>
          <div><Scan size={18}/><h3>空间关系复核</h3><p>核对料件是否完整入区，以及物体之间的净距。</p></div><ArrowRight size={17}/></Link>
        <Link to={targetRun?"/experiments?run="+targetRun:"/experiments"}><div className="home-lane-img"><img src="/assets/engineering/scenes/industrial-factory.webp" alt="" loading="lazy"/></div>
          <div><SquareChartGantt size={18}/><h3>实验复盘与导出</h3><p>对照工单与回放，导出本次仿真的执行记录。</p></div><ArrowRight size={17}/></Link>
      </div>
    </section>

    {projectId && <section className="home-ledger" aria-labelledby="home-ledger-title">
      <div className="home-section-title"><h2 id="home-ledger-title">最近实验</h2><div className="home-tools">
        <button type="button" onClick={()=>setAttempt(a=>a+1)} disabled={loading} aria-label="刷新项目概览"><RefreshCw size={15}/></button>
        <Link to="/experiments">全部记录 <ArrowRight size={14}/></Link></div></div>
      {runs.length>0 ? <ul>{runs.map(r=><li key={r.id}><Link to={"/experiments?run="+r.id}>
        <div><strong>{r.name}</strong><small>{DEVICES[r.config?.device]?.name || "设备未记录"} · {localTime(r.createdAt)}</small></div>
        <RunStatus run={r}/><ArrowRight size={16}/></Link></li>)}</ul>
        :project && <p className="home-state">这个项目还没有实验记录。可从三维工作区提交首张工单。</p>}
    </section>}

    {projectId && <ShiftHandoff key={projectId} projectId={projectId}/>}
    <div className="home-bottom">
      <section>
        <div className="home-section-title"><h2>已保存的配置</h2>{writable && <Link to={current?.domain?"/simulate?domain="+current.domain:"/simulate"}><Plus size={15}/>新建配置</Link>}</div>
        {scenarios.length>0 ? <ul>{scenarios.map(s=><li key={s.id}><Link to={"/simulate?scenario="+s.id}><div><strong>{s.name}</strong><small>{DOMAINS[s.config.domain]?.name} · {DEVICES[s.config.device]?.name}</small></div><ArrowRight size={16}/></Link></li>)}</ul>
          : !loading && !error && <p className="home-state">{current?"本项目还没有已保存配置。":"选择项目后可继续已保存的配置。"}</p>}
      </section>
      <section>
        <div className="home-section-title"><h2>项目资源</h2></div>
        <ul>{[
          {name:"场景环境",description:"查看布置、设备和作业尺度",to:"/scenes",Icon:Box},
          {name:"模型与数据来源",description:"核对数据版本、训练与适用范围",to:"/data",Icon:ListTree},
          {name:"项目空间",description:"维护项目和协作成员",to:"/projects",Icon:FolderKanban}
        ].map(({name,description,to,Icon})=><li key={to}><Link to={to}><Icon size={17}/><div><strong>{name}</strong><small>{description}</small></div><ArrowRight size={16}/></Link></li>)}</ul>
      </section>
    </div>
  </div>;
}
