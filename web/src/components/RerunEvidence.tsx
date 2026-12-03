import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { http,errorText } from "../api";
import { configChanges,historicalConfig,fingerprintStatus } from "../rerun-config";
import "./rerun-evidence.css";

function Changes({rows}:any) {
  if (!rows.length) return <p>与来源实验的执行配置一致。</p>;
  return <div className="rerun-table-wrap"><table><thead><tr><th>执行条件</th><th>来源实验</th><th>本次配置</th></tr></thead>
    <tbody>{rows.map((r:any)=><tr key={r.field}><th scope="row">{r.field}</th><td>{r.before}</td><td>{r.after}</td></tr>)}</tbody></table></div>;
}

export function RerunDraft({source,config,locked,onToggle,onRestore}:any) {
  const original=historicalConfig(source), rows=configChanges(original,config);
  return <section className="rerun-evidence" aria-label="复跑条件">
    <div className="rerun-heading"><div><h2>复跑条件</h2><Link to={"/experiments?run="+encodeURIComponent(source.id)}>{source.name}</Link></div>
      <div className="rerun-actions">{!["barn","workcell"].includes(config.domain) && rows.every(r=>r.field==="移动障碍") &&
        <button className="secondary" disabled={locked} onClick={onToggle}>{config.dynamic?"关闭":"开启"}移动障碍对照</button>}
        {rows.length>0 && <button className="quiet" disabled={locked} onClick={onRestore}>恢复来源条件</button>}</div></div>
    <details><summary>核对执行条件 · {rows.length ? rows.length+" 项变化" : "一致"}</summary>
      <Changes rows={rows}/><p>{!source.config.goals && !source.result?.world?.goals?.length && "来源缺少任务点快照，默认站点将由当前场景生成。"}新实验使用当前引擎和设施数据，运行后可在详情中核对几何与引擎指纹。</p></details>
  </section>;
}

export function RerunHistory({run}:any) {
  const [open,setOpen]=useState(false), [source,setSource]=useState<any>(null), [error,setError]=useState(""), [retry,setRetry]=useState(0);
  useEffect(()=>{
    if(!open || source) return;
    const controller=new AbortController();setError("");
    http.get("/runs/"+encodeURIComponent(run.sourceRunId),{params:{view:"comparison"},signal:controller.signal})
      .then(response=>{if(!controller.signal.aborted)setSource(response.data.data)})
      .catch(e=>{if(!controller.signal.aborted)setError(errorText(e))});
    return ()=>controller.abort();
  },[open,source,run.sourceRunId,retry]);
  return <details className="rerun-evidence" onToggle={e=>setOpen(e.currentTarget.open)}><summary>复跑来源与条件变化</summary>
    <Link to={"/experiments?run="+encodeURIComponent(run.sourceRunId)}>查看来源实验 · {source?.name || run.sourceRunId}</Link>
    {error ? <p role="alert">{error} <button className="quiet" onClick={()=>setRetry(n=>n+1)}>重试</button></p>
      : !source ? <p role="status">正在读取来源配置…</p> : <>
      <Changes rows={configChanges(historicalConfig(source),historicalConfig(run))}/>
      <p>碰撞几何指纹 · {fingerprintStatus(source.result?.world?.geometryHash,run.result?.world?.geometryHash)}　执行引擎指纹 · {fingerprintStatus(source.result?.engineVersion,run.result?.engineVersion)}
      {(source.config.ordering==="learned" || run.config.ordering==="learned") && <>　成本模型指纹 · {fingerprintStatus(source.result?.costModelHash,run.result?.costModelHash)}</>}</p></>}
  </details>;
}
