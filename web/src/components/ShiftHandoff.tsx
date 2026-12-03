import {useEffect, useRef, useState} from "react";
import {Link} from "react-router-dom";
import {ArrowDownToLine, ArrowRight, ClipboardList, RefreshCw} from "lucide-react";
import {downloadJSON, errorText, http} from "../api";
import "../shift-handoff.css";

type Entry = {id:string;kind:"mission"|"relation";createdAt:string;name:string;status:string;label:string;detail:string;attention:boolean};
type Page = {projectId:string;projectName:string;start:string;end:string;hours:number;readAt:string;rows:Entry[];total:number;nextCursor:string|null};
const route = (row:Entry) => row.kind === "mission" ? "/experiments?run="+encodeURIComponent(row.id) : "/verification?check="+encodeURIComponent(row.id);
const localTime = (value:string) => new Date(value).toLocaleString("zh-CN",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",hour12:false});
export default function ShiftHandoff({projectId}:{projectId:string}) {
  const [hours,setHours] = useState(8);
  const [open,setOpen] = useState(false);
  return <section className="shift-review"><div className="shift-top"><div><h2><ClipboardList size={20}/> 班次交接</h2>
    <p>一起核对本项目的仿真实验与空间复核，带着原记录交接异常。</p></div>
    <button className="secondary" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?"收起交接清单":"查看交接清单"}</button></div>
    {open && <><div className="shift-toolbar"><label>创建时间范围 <select value={hours} onChange={e=>setHours(Number(e.target.value))}>
      {[8,24,72].map(n=><option key={n} value={n}>最近 {n} 小时</option>)}</select></label></div><Entries key={projectId+":"+hours} projectId={projectId} hours={hours}/></>}
  </section>;
}
function Entries({projectId,hours}:{projectId:string;hours:number}) {
  const [page,setPage]=useState<Page|null>(null),[rows,setRows]=useState<Entry[]>([]),[error,setError]=useState(""),
    [busy,setBusy]=useState(false),[onlyAttention,setOnlyAttention]=useState(false);
  const request=useRef<AbortController|null>(null);
  async function load(cursor?:string) {
    request.current?.abort();
    const controller=new AbortController();request.current=controller;setBusy(true);setError("");
    try {
      const response=await http.get("/projects/"+projectId+"/handoff",{signal:controller.signal,params:{hours,cursor}});
      if(controller.signal.aborted)return;
      const next:Page=response.data.data;
      setRows(prev=>cursor?[...prev,...next.rows]:next.rows);
      setPage(next);
    } catch(e) {if(!controller.signal.aborted)setError(errorText(e));}
    finally {if(!controller.signal.aborted)setBusy(false);}
  }
  useEffect(()=>{load();return ()=>request.current?.abort();},[]);
  const displayed=onlyAttention?rows.filter(r=>r.attention):rows;
  return <div aria-busy={busy}>
    <div className="shift-controls"><label><input type="checkbox" checked={onlyAttention} onChange={e=>setOnlyAttention(e.target.checked)}/>仅看需跟进</label>
      <button className="quiet" disabled={busy} onClick={()=>load()}><RefreshCw size={15}/> 刷新清单</button>
      <button className="secondary" disabled={!page||busy||!displayed.length} onClick={()=>{
        if(!page)return;
        downloadJSON({schema:"relverify3d.handoff.v1",projectId,projectName:page.projectName,createdFrom:page.start,
          createdThrough:page.end,lastReadAt:page.readAt,exportedAt:new Date().toISOString(),totalInWindow:page.total,
          loadedCount:rows.length,allPagesLoaded:!page.nextCursor,filter:onlyAttention?"attention":"all",
          entries:displayed.map(row=>({...row,path:route(row)}))},"班次交接-"+projectId+"-"+page.end.slice(0,10)+".json");
      }}><ArrowDownToLine size={16}/> 导出当前清单</button>
    </div>
    {error&&<p role="alert" className="error-line">{error}</p>}
    {page && <p className="shift-caption" role="status">{localTime(page.start)} 至 {localTime(page.end)} · 已载入 {rows.length} / {page.total} 条 · 其中需跟进 {rows.filter(r=>r.attention).length} 条</p>}
    {!page&&!error&&<p role="status">正在读取交接记录…</p>}
    {page && !displayed.length && <p className="shift-empty">{rows.length?"已载入记录中没有需跟进的事项。":"这个时间范围内还没有创建实验或复核记录。"}</p>}
    {!!displayed.length && <ul className="shift-entries" aria-label="交接记录">{displayed.map(row=><li key={row.kind+row.id}>
      <div><small>{row.kind==="mission"?"仿真实验":"空间复核"} · {localTime(row.createdAt)}</small>
      <Link to={route(row)}>{row.name}<ArrowRight size={14}/></Link><span>{row.detail}</span></div>
      <strong data-attention={row.attention}>{row.label}</strong></li>)}</ul>}
    {page?.nextCursor && <button className="secondary" disabled={busy} onClick={()=>load(page.nextCursor!)}>载入更早的记录</button>}
    {busy && page && <span role="status"> 正在读取…</span>}
  </div>;
}
