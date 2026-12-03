import RelationTurn from "./RelationTurn";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Download } from "lucide-react";
import { http, errorText, downloadJSON } from "../api";
import { VIEWS, STRATEGIES } from "../../../dist/engine.js";
import { queryMeaningChange } from "../../../dist/relation-query-history.js";
import { RELATION_SCENE_NAMES } from "../../../dist/relation-catalog.js";

export const changeText: Record<string,string> = {
  none:"没有变化", "target-turned":"目标原地转位 45°", handover:"首轮观察后交班转场", "target-moved":"目标移动", "anchor-moved":"参照物移动", "both-moved":"目标与参照物移动",
  occluded:"遮挡", removed:"目标移除", random:"随机变化",
};
function coordinates(pos:any) {
  return Array.isArray(pos) && pos.length===2 && pos.every(Number.isFinite)
    ? pos.map(n=>n.toFixed(2)).join(" / ") : "未记录";
}

export const outcomeText: Record<string,string> = {
  verified:"唯一匹配已复核", ambiguous:"多个对象符合", "no-match":"已知对象无匹配", inconclusive:"证据不足", stale:"旧地图预测",
};

export function RelationRecord({record,standalone=false}:any) {
  const cfg = record.config || {}, result = record.result || {}, steps = result.run?.steps;
  const explicit = Array.isArray(cfg.observationViews);
  const change = queryMeaningChange(result.run?.query,cfg.query);
  return <article className="selected-record relation-record">
    <h3>已保存的观察证据</h3><p>{record.name}</p>
    {change && <aside className="relation-followup" aria-label="历史查询的判读差异">
      <strong>{change.kind==="changed"?"当前版本对此查询的判读已改变":"当前版本无法完整执行原查询"}</strong>
      <p>记录当时执行　{change.previous}</p><p>当前版本　{change.current}</p>
      <p>下方结论与观察来自原始回合。使用“用此配置新建回合”可在独立记录中{change.kind==="changed"?"重新复核。":"修改查询后复核。"}</p>
    </aside>}
    <dl className="relation-record-facts">
      {result.run?.query?.description && <div><dt>保存的判读条件</dt><dd>{result.run.query.description}</dd></div>}
      <div><dt>结论</dt><dd>{outcomeText[result.outcome] || result.outcome || "未记录"}</dd></div>
      <div><dt>复核引擎</dt><dd>{result.engineVersion || result.run?.version || "版本未记录"}</dd></div>
      <div><dt>传感模型</dt><dd>{result.sensorModel==="oriented-first-hit-27-v1"?"朝向包围盒 · 27 探针 / 至少 8 条可见":result.sensorModel || "旧记录未标注"}</dd></div>
      {result.policyModel&&<div><dt>选点方法</dt><dd>{result.policyModel==="budgeted-cover-route-v1"?"预算内最大覆盖与最短视点序列":result.policyModel==="prescribed-views-v1"?"按指定序列重放":STRATEGIES[cfg.strategy] || result.policyModel}</dd></div>}
      <div><dt>语义场景</dt><dd>{RELATION_SCENE_NAMES[cfg.scene] || cfg.scene || "未记录"}</dd></div>
      {result.run?.revisionNotices?.length>0 && <div><dt>判定的场地版本</dt><dd>{result.run.sceneVersion}</dd></div>}
      <div><dt>配置的环境变化</dt><dd>{changeText[cfg.change] || cfg.change || "未记录"}</dd></div>
      <div><dt>采集方式</dt><dd>{explicit?"按指定视点":STRATEGIES[cfg.strategy] || "未记录"}</dd></div>
      <div><dt>观察次数 / 预算</dt><dd>{result.steps??"—"} / {cfg.budget??"—"}</dd></div>
      <div><dt>变化种子</dt><dd>{cfg.seed??"未记录"}</dd></div>
      <div><dt>保存时间</dt><dd>{new Date(record.createdAt).toLocaleString("zh-CN")}</dd></div>
    </dl>
    {result.run?.revisionNotices?.map((n:any)=><p key={n.afterStep} className="relation-followup">第 {n.afterStep} 次观察后交班 · 版本 {n.from} → {n.to}。{n.expiredIds.length} 个旧观测已归档，本次判定只采纳当前版本的观测。</p>)}
    {cfg.sourceCheckId&&<p><Link to={"/verification?check="+encodeURIComponent(cfg.sourceCheckId)}>查看来源复核记录</Link></p>}
    {result.run?.beliefs && <p>依赖依据　{result.run.beliefs.filter((o:any)=>o.category===result.run.query?.target || result.run.query?.anchors?.includes(o.category)).map((o:any)=>
      <span key={o.id} className={o.status==="seen"?"observed-dependency":"pending-dependency"}>{o.label} · {o.status==="seen"?"已观察":o.status==="previous"?"仅有交班前观察":"待补证"}</span>)}</p>}
    {Array.isArray(steps) && steps.length>0 ? <ol className="history-entries">{steps.map((s:any)=>
      <li key={s.index}><details><summary>{s.view?.name||VIEWS.find(v=>v.id===s.viewId)?.name||s.viewId} · {s.observations?.length||0} 个观察对象{result.run?.revisionNotices?.length>0 && ` · 场地版本 ${s.sceneVersion}`}</summary>
        {s.predictedPlan && <p>该步观察前预计可覆盖 {s.predictedPlan.expectedCoverage} 个依赖对象。计划视点 {s.predictedPlan.viewIds.join(" → ")}。</p>}
        {s.observations?.length>0 && <div className="relation-table-scroll"><table className="inspect-table">
          <caption className="sr-only">第 {s.index} 次观察记录</caption><thead><tr><th>对象</th><th>模拟观测 X / Z（m）</th><th>参考位置 X / Z（m）</th><th>朝向变化</th></tr></thead>
          <tbody>{s.observations.map((o:any)=>{const moved=s.changes?.find((c:any)=>c.id===o.id);return <tr key={o.id}><td>{o.label}</td>
            <td>{coordinates(o.pos)}</td><td>{moved?coordinates(moved.from):"—"}</td><td>{Number.isFinite(moved?.headingDelta_rad)?(moved.headingDelta_rad*180/Math.PI).toFixed(1)+"° · 相对"+(moved.priorSource==="map"?"地图":"前次观察"):"—"}</td></tr>})}</tbody></table></div>}
        {!s.observations?.length&&<p>该视点没有采集到实例。</p>}</details></li>)}</ol>:
      <p>{result.steps===0?"这次回合使用了零次观察。":"这条记录缺少逐次观察明细。"}</p>}
    {standalone && <RelationTurn run={result.run} recordId={record.id}/>}
    <div className="relation-record-actions">{!standalone&&<Link className="secondary" to={"/verification?check="+encodeURIComponent(record.id)}>打开交接详情</Link>}
      <Link className="secondary" to={"/verification?recheck="+encodeURIComponent(record.id)}>用此配置新建回合</Link>
      <button className="quiet" onClick={()=>downloadJSON(record,"RelVerify3D-复核-"+record.id+".json")}><Download size={15}/>导出原始记录</button></div>
  </article>;
}

export function RecordGate({id,fork,projectId,setProjectId,children}:any) {
  const [record,setRecord]=useState<any>(null),[error,setError]=useState(""),[retry,setRetry]=useState(0);
  useEffect(()=>{
    const ctrl=new AbortController();setRecord(null);setError("");
    http.get("/relation-checks/"+encodeURIComponent(id),{signal:ctrl.signal}).then(({data})=>{
      if(!ctrl.signal.aborted) setRecord(data.data);
    }).catch(e=>{if(!ctrl.signal.aborted)setError(errorText(e))});
    return ()=>ctrl.abort();
  },[id,retry]);
  if (!error && record?.id===id && fork && record.projectId===projectId) return children(record);
  return <div className="page relation-work relation-handoff"><div className="page-heading"><div><h1>复核交接详情</h1>
    <p>按记录编号读取项目里保存的原始回合。</p></div><Link className="secondary" to="/verification">返回空间关系复核</Link></div>
    {error?<p role="alert">{error} <button className="quiet" onClick={()=>setRetry(n=>n+1)}>重试读取</button></p>:
      record?.id!==id?<p role="status">正在读取复核记录…</p>:<>
        {record.projectId!==projectId&&<div className="relation-fork-note"><p>这条记录属于另一个项目。切换到所属项目后可使用其配置继续复核。</p>
          <button className="secondary" onClick={()=>setProjectId(record.projectId)}>切换到记录所属项目</button></div>}
        <RelationRecord record={record} standalone/></>}
  </div>;
}
