import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight, Download, RefreshCw } from "lucide-react";
import { isAxiosError } from "axios";
import { download, errorText } from "../api";
import { Pager, ReadState, useRead } from "./ShiftRead";
import type { Trial } from "./ShiftTrials";

export const reviewLabels = {
  all:"全部班次", overdue:"到期待回填", comparable:"同工况可比", modelFalsePass:"平台误判达标（可比）",
  baselineFalsePass:"原方案误判达标（可比）", changed:"工况变化", demandLimited:"同工况供单限制",
  modelDeliveryMiss:"平台预测达标但交付落空（全部回填）", baselineDeliveryMiss:"原方案预测达标但交付落空（全部回填）",
} as const;
export type Cohort = keyof typeof reviewLabels;
const reviewGroups: {label:string; values:Cohort[]}[] = [
  {label:"班次台账",values:["all","overdue"]},
  {label:"产能复核",values:["comparable","modelFalsePass","baselineFalsePass"]},
  {label:"现场条件",values:["changed","demandLimited"]},
  {label:"交付复核",values:["modelDeliveryMiss","baselineDeliveryMiss"]},
];
export function isCohort(value:string|null): value is Cohort {
  return value !== null && Object.prototype.hasOwnProperty.call(reviewLabels,value);
}

const stamp = (s:string) => new Date(s).toLocaleString("zh-CN",{hour12:false});
const qty = (n:number) => n.toLocaleString("zh-CN");
function evidence(t:Trial,asOf?:string) {
  if (!t.actual) return asOf && t.plannedEnd <= asOf ? "到期待回填" : "待回填";
  if (t.actual.conditions === "changed") return "工况变化";
  return t.comparison?.demandLimited ? "同工况供单限制" : "同工况可比";
}

type Props = {
  base:string; cohort:Cohort; page:number; snapshot:string; pilotId:string; projectName:string;
  onGroup:(c:Cohort)=>void; onPage:(p:number,snapshot:string)=>void; onTrial:(trial:Trial,snapshot:string)=>void;
  onRefresh:()=>void; onBack:()=>void; onPin:(token:string)=>void;
};

export function ShiftReview({base,cohort,page,snapshot,pilotId,projectName,onGroup,onPage,onTrial,onRefresh,onBack,onPin}:Props) {
  const [requestSnapshot,setRequestSnapshot]=useState(snapshot);
  const query=new URLSearchParams({cohort});
  if (pilotId) query.set("pilotId",pilotId);
  if (requestSnapshot) query.set("snapshot",requestSnapshot);
  const rows=useRead<Trial[]>(base+"/shift-trial-review?"+query+"&page="+page);
  const pilot=useRead<{name:string}>(pilotId ? base+"/field-pilots/"+encodeURIComponent(pilotId) : "");
  const meta=rows.result?.meta, result=rows.result?.data;
  const activeSnapshot=meta?.snapshot;
  // Canonicalize fresh results in browser history without repeating the first request.
  // Navigation to a different link at the same page must still read its own snapshot.
  if (snapshot !== requestSnapshot && snapshot !== activeSnapshot) setRequestSnapshot(snapshot);
  useEffect(()=>{
    if (!snapshot && !requestSnapshot && activeSnapshot) onPin(activeSnapshot);
  },[snapshot,requestSnapshot,activeSnapshot,onPin]);
  const [exporting,setExporting]=useState(false), [exportError,setExportError]=useState(""), [exportStale,setExportStale]=useState(false);
  const stale=rows.errorCode==="REVIEW_SNAPSHOT_STALE" || exportStale;
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{heading.current?.focus();},[]);
  async function exportGroup() {
    if (!activeSnapshot || stale || exporting) return;
    setExportError("");setExporting(true);
    const filter=new URLSearchParams(query);
    filter.set("snapshot",activeSnapshot);
    try {await download(base+"/shift-trial-review.csv?"+filter,"验收复核-"+projectName.replace(/[\\/:*?"<>|]/g,"_")+"-"+reviewLabels[cohort]+"-"+(pilotId || "全项目")+".csv");}
    catch(e) {
      if (isAxiosError(e) && e.response?.status===409) setExportStale(true);
      else setExportError(errorText(e));
    } finally {setExporting(false);}
  }
  const missed=["modelDeliveryMiss","baselineDeliveryMiss","modelFalsePass","baselineFalsePass"].includes(cohort);
  return <section className="st-panel st-review" aria-label="验收复核清单">
    <button className="st-return" type="button" onClick={onBack}><ArrowLeft size={15}/>返回验收汇总</button>
    <div className="st-review-head"><div><h1 ref={heading} tabIndex={-1}>验收复核清单</h1>
      <p className="st-muted">{projectName} ／ {pilotId ? (pilot.result?.data.name || "来源归档 "+pilotId) : "本项目全部归档"}</p></div>
      <div className="st-filter"><button type="button" onClick={onRefresh}><RefreshCw size={15}/>刷新清单</button>
        <button type="button" onClick={exportGroup} disabled={!activeSnapshot || exporting || stale || !meta?.total}><Download size={15}/>{exporting ? "正在导出…" : "导出筛选清单 CSV"}</button></div></div>
    <div className="st-review-filter st-filter">
      <label>复核分组<select aria-label="复核分组" value={cohort} onChange={e=>onGroup(e.target.value as Cohort)}>
        {reviewGroups.map(group=><optgroup key={group.label} label={group.label}>{group.values.map(k=><option key={k} value={k}>{reviewLabels[k]}</option>)}</optgroup>)}
      </select></label>
      {meta && !stale && <small role="status">共 {qty(meta.total)} 班{meta.asOf && " · 核对时间 "+stamp(meta.asOf)}</small>}
    </div>
    {stale ? <div className="st-notice" role="alert"><p>台账已更新。重新读取最新清单后可继续翻页或导出。</p><button type="button" onClick={onRefresh}>重新读取第 1 页</button></div> :
      !rows.result ? <ReadState {...rows} label="正在核对匹配的班次…"/> :
      !result?.length ? <div className="st-review-empty" role="status"><h3>{meta?.total ? "这一页没有班次" : "当前分组没有匹配的班次"}</h3>
        <p>可调整复核分组，或返回汇总切换归档范围。</p>{!!meta?.total && <button type="button" onClick={onRefresh}>重新读取第 1 页</button>}</div> :
      <>
        <p className="st-review-order">{missed ? "按交付缺口从大到小排列。缺口为班次目标减实际交付。" : cohort==="overdue" ? "先列最早到期的班次。打开对应记录可核对计划和补录实绩。" : "打开班次编号可核对冻结预测、现场台账和修订记录。"}</p>
        <ul className="st-review-rows">{result.map(t=><li key={t.id}>
          <div><button className="st-review-link" type="button" aria-label={"复核班次 "+t.shiftRef} disabled={!activeSnapshot} onClick={()=>activeSnapshot && onTrial(t,activeSnapshot)}>{t.shiftRef}<ArrowUpRight size={14}/></button>
            <small>{t.pilotName}</small></div>
          <div><span>{evidence(t,meta?.asOf)}{t.actual && " · v"+(t.actualVersion ?? 1)}</span><small>计划结束 {stamp(t.plannedEnd)}</small></div>
          <div className="st-review-qty"><strong>{t.actual ? (missed ? "缺 "+qty(t.targetUnits-t.actual.actualUnits)+" 件" : "交付 "+qty(t.actual.actualUnits)+" 件") : "目标 "+qty(t.targetUnits)+" 件"}</strong>
            {t.actual && <small>{missed ? "实绩 "+qty(t.actual.actualUnits)+" / 目标 "+qty(t.targetUnits) : "目标 "+qty(t.targetUnits)+" / 可供 "+qty(t.actual.availableUnits)}</small>}</div>
        </li>)}</ul>
        <Pager label="复核清单" pages={meta?.pages} page={page} setPage={p=>activeSnapshot && onPage(p,activeSnapshot)}/>
      </>}
    {exportError && <p role="alert" className="st-error">{exportError}</p>}
  </section>;
}
