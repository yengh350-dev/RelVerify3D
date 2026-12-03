import { useEffect, useState } from "react";
import { RelationRecord, outcomeText } from "./RelationRecord";
export {outcomeText} from "./RelationRecord";
import { http, errorText } from "../api";
import { STRATEGIES } from "../../../dist/engine.js";

export default function RelationHistory({projectId, saved}:any) {
  const [open,setOpen] = useState(false), [page,setPage] = useState(1), [retry,setRetry] = useState(0);
  const [items,setItems] = useState<any>(null), [id,setId] = useState(""), [record,setRecord] = useState<any>(null);
  const [error,setError] = useState(""), [detailError,setDetailError] = useState("");
  useEffect(() => {
    if (saved?.projectId === projectId) { setOpen(true); setPage(1); setId(saved.id); }
  }, [saved,projectId]);
  useEffect(() => {
    setItems(null); setError("");
    if (!open || !projectId) return;
    const controller = new AbortController();
    http.get("/projects/"+encodeURIComponent(projectId)+"/relation-checks",{params:{view:"summary",page},signal:controller.signal})
      .then(({data})=>{if (!controller.signal.aborted) setItems({rows:data.data,total:data.meta.total})})
      .catch(e=>{if (!controller.signal.aborted) setError(errorText(e))});
    return ()=>controller.abort();
  },[projectId,open,page,saved,retry]);
  useEffect(() => {
    setRecord(null); setDetailError("");
    if (!open || !id) return;
    const controller=new AbortController();
    http.get("/relation-checks/"+encodeURIComponent(id),{signal:controller.signal}).then(({data})=>{
      if (!controller.signal.aborted && data.data.projectId===projectId) setRecord(data.data);
    }).catch(e=>{if (!controller.signal.aborted) setDetailError(errorText(e))});
    return ()=>controller.abort();
  },[projectId,id,open,retry]);
  const visibleRecord=record?.id===id && record?.projectId===projectId ? record : null;
  return <details className="relation-history" open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>项目复核记录</summary>
    {!projectId ? <p>选择项目后可查看已保存的回合。</p> : error ? <p role="alert">{error} <button className="quiet" onClick={()=>setRetry(n=>n+1)}>重试</button></p>
    : !items ? <p role="status">正在读取记录…</p> : !items.rows.length ? <p>当前项目还没有复核记录。</p> : <>
      <div className="history-controls"><span>{items.total} 个回合</span>{items.total>12 && <div>
        <button className="quiet" disabled={page<=1} onClick={()=>{setId("");setPage(p=>p-1)}}>上一页</button>
        {page} / {Math.ceil(items.total/12)}
        <button className="quiet" disabled={page*12>=items.total} onClick={()=>{setId("");setPage(p=>p+1)}}>下一页</button></div>}</div>
      <div className="relation-table-scroll"><table className="inspect-table"><thead><tr><th>查询</th><th>观察策略</th><th>结论</th><th>记录时间</th><th>证据</th></tr></thead><tbody>
        {items.rows.map((r:any)=><tr key={r.id}><td>{r.name}</td><td>{r.config.observationViews ? "按指定视点" : STRATEGIES[r.config.strategy]}</td><td>{outcomeText[r.outcome]||r.outcome}</td>
          <td>{new Date(r.createdAt).toLocaleString("zh-CN")}</td><td><button className="table-link" aria-expanded={r.id===id} onClick={()=>setId(r.id===id?"":r.id)}>{r.id===id?"收起":"复查"}</button></td></tr>)}
      </tbody></table></div>
      {id && (detailError ? <p role="alert">{detailError} <button className="quiet" onClick={()=>setRetry(n=>n+1)}>重试</button></p> : !visibleRecord ? <p role="status">正在读取原始观察…</p> :
      <RelationRecord record={visibleRecord}/>)}</>}
  </details>;
}
