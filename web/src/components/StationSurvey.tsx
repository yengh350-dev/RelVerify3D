import {MapPin} from "lucide-react";
import {displayCoordinate,inspectStations,type StationDrafts,type SurveyUnit} from "../station-survey";
import CoordinateInput from "./CoordinateInput";
import {GoalDependencies} from "./TaskContext";
import "../station-survey.css";
type Props={
  world:any;unit:SurveyUnit;setUnit:(u:SurveyUnit)=>void;
  drafts:StationDrafts;setDrafts:(s:StationDrafts)=>void;locked:boolean;
  result:ReturnType<typeof inspectStations>;commit:(goals:any[])=>void;apply:()=>void;
  focus:(id:string)=>void;inspectObstacle:(index:number)=>void;restore:()=>void;canRestore:boolean;
};
export default function StationSurvey({world,unit,setUnit,drafts,setDrafts,locked,result,commit,apply,focus,inspectObstacle,restore,canRestore}:Props){
  const ground=["robot","car"].includes(world.device);
  const changed=Object.keys(drafts);
  function edit(goal:any,k:number,raw:string) {
    const rows:StationDrafts=Object.assign(Object.create(null),drafts);
    const row={...(Object.hasOwn(rows,goal.id)?rows[goal.id]:{})};
    if(raw===displayCoordinate(goal.pos[k],unit)) delete row[k];
    else row[k]=raw;
    if(Object.keys(row).length) rows[goal.id]=row; else delete rows[goal.id];
    setDrafts(rows);
  }
  return <div className="goal-editor station-survey">
    <div className="survey-unit"><strong>任务点坐标</strong><label>录入单位
      <select aria-label="坐标录入单位" value={unit} disabled={!!changed.length} onChange={e=>setUnit(e.target.value as SurveyUnit)}>
        <option value="m">米 (m)</option><option value="mm">毫米 (mm)</option></select></label></div>
    <p className="survey-note">Y 轴向上。{ground?"地面设备高度固定。":""}可连续修改多个点，按 Enter 应用整组坐标，Esc 撤回当前轴。</p>
    {world.goals.map((g:any)=>{
      const edited=Object.hasOwn(drafts,g.id), detail=result.details[g.id],issue=result.issues[g.id];
      const hintId="survey-hint-"+g.id;
      return <div key={g.id} className="survey-station">
        <div className="goal-heading"><strong>{g.id}</strong><span>{g.name}</span>
          <button className="icon" type="button" aria-label={"定位 "+g.id} onClick={()=>focus(g.id)}><MapPin size={16}/></button></div>
        {g.action && <small className="control-note">工位动作 · {{pick:"取件",place:"放件",inspect:"检查"}[g.action]||g.action}</small>}
        <GoalDependencies goal={g} goals={world.goals} editable={!locked && !changed.length && world.device!=="arm"} change={commit}/>
        <div className="coordinates">{["X","Y","Z"].map((a,k)=>{
          const fixed=ground&&k===1;
          const original=displayCoordinate(g.pos[k],unit);
          return <label key={a}><span>{a} / {unit}{fixed?" · 固定":""}</span>
            <CoordinateInput id={"survey-edit-"+g.id+"-"+a} label={g.id+" "+a+" 坐标"} title={fixed?"地面运动平面高度":undefined} disabled={locked||fixed}
              value={(edited?drafts[g.id][k]:undefined)??original} invalid={!!issue} describedBy={hintId}
              onChange={v=>edit(g,k,v)} onCancel={()=>edit(g,k,original)} onApply={apply}/></label>;
        })}</div>
        <small id={hintId} className={"survey-feedback"+(issue?" issue":"")}>
          {edited?"待应用 · ":""}{issue||detail?.text}</small>
        {issue && detail?.obstacleIndex!=null && <button type="button" className="table-link" onClick={()=>inspectObstacle(detail.obstacleIndex!)}>定位限制障碍</button>}
      </div>;
    })}
    {!!result.workflowError && <div className="survey-feedback issue"><p role="alert">{result.workflowError}</p>
      {result.fixturePair && <button type="button" className="secondary" disabled={locked} onClick={()=>{
        const {source,target}=result.fixturePair!;
        const row=Object.fromEntries(source.pos.map((v:number,i:number)=>[i,displayCoordinate(v,unit)]));
        setDrafts({...drafts,[target.id]:row});
      }}>将 {result.fixturePair.target.id} 对齐到 {result.fixturePair.source.id}</button>}</div>}
    {changed.length>0 && <div className="survey-actions">
      <button type="button" className="primary" disabled={locked||!result.valid} onClick={apply}>应用 {changed.length} 个站点坐标</button>
      <button type="button" className="secondary" disabled={locked} onClick={()=>setDrafts({})}>撤回坐标修改</button></div>}
    <button type="button" className="secondary" disabled={locked||!!changed.length||!canRestore} onClick={restore}>恢复默认任务点</button>
    <p className="survey-note">{world.device==="arm"?"机械臂校核末端逆运动学及取放工序。":"此处按静态几何校核站点净距。路径可达性请在工况与校核中检查。"}</p>
  </div>;
}
