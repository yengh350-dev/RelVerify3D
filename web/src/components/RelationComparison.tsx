import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import { downloadJSON } from "../api";
import { STRATEGIES } from "../../../dist/engine.js";
import { outcomeText } from "./RelationHistory";

export default function RelationComparison({ config, valid }:any) {
  const [report,setReport]=useState<any>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const worker=useRef<Worker|null>(null);
  const key=JSON.stringify(config);
  useEffect(()=>{setReport(null);setError("");setBusy(false);return ()=>{worker.current?.terminate();worker.current=null}},[key]);
  function compare() {
    worker.current?.terminate();setBusy(true);setError("");
    try {
      const next=new Worker(new URL("../workers/relation-comparison.ts",import.meta.url),{type:"module"});
      worker.current=next;
      const finish=()=>{next.terminate();worker.current=null;setBusy(false)};
      next.onmessage=({data})=>{if(worker.current!==next)return; if(data.error)setError(data.error);else setReport(data.result);finish()};
      next.onerror=()=>{if(worker.current!==next)return;setError("对照计算未完成，可重新运行。");finish()};
      next.postMessage(config);
    } catch {setBusy(false);setError("无法启动计算线程，可重试。")}
  }
  return <details><summary>同条件观察策略对照</summary>
    <p>固定当前几何、环境变化、种子和观察预算，比较五种策略用多少次观察取得足够证据。</p>
    <div className="relation-compare-actions"><button className="secondary" disabled={!valid||busy} onClick={compare}>{busy?"正在计算…":"运行五种策略"}</button>
      {report&&<button className="quiet" onClick={()=>downloadJSON(report,"RelVerify3D-观察策略对照.json")}><Download size={15}/>导出对照</button>}</div>
    {error&&<p role="alert">{error}</p>}
    {report&&<div className="relation-table-scroll"><table className="inspect-table"><thead><tr><th>策略</th><th>结论</th><th>已观察依赖</th><th>观察次数</th><th>视点间路程</th></tr></thead><tbody>
      {report.rows.map((r:any)=><tr key={r.strategy}><td>{STRATEGIES[r.strategy]}</td><td>{outcomeText[r.outcome]||r.outcome}</td><td>{r.fresh} / {r.dependencies}</td><td>{r.steps}</td><td>{r.travel.toFixed(2)} m</td></tr>)}
    </tbody></table><p>路程按观察视点间的直线段累计。本表记录一个合成回合。</p></div>}
  </details>;
}
