import { armAction, armIK, clearance } from "../../dist/mission-engine.js";
import { validateWorkflow } from "../../dist/scenario-config.js";

export type SurveyUnit = "m" | "mm";
export type StationDrafts = Record<string, Record<number,string>>;
const axes = ["X","Y","Z"];

export function displayCoordinate(metres:number, unit:SurveyUnit) {
  return unit === "m" ? String(metres) : String(Number((metres*1000).toPrecision(15)));
}
export function surveyMetres(raw:string, unit:SurveyUnit):number|null {
  const text = raw.normalize("NFKC").trim().replace(/^−/,"-");
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) return null;
  const value = Number(text) / (unit === "mm" ? 1000 : 1);
  return Number.isFinite(value) ? value : null;
}

export function stationConstraint(world:any, pos:number[], margin:number) {
  if (world.device === "arm") {
    const valid = !!armIK(pos);
    return {valid, text:valid ? "末端位置运动学可达" : "末端位置超出连杆长度或关节角允许范围", gap:null, obstacleIndex:null};
  }
  const witness = {kind:"", id:null as string|null, obstacleIndex:null as number|null};
  const gap = clearance(world, pos, world.device, 0, false, witness);
  const obstacle = witness.obstacleIndex === null ? null : world.obstacles[witness.obstacleIndex];
  const limiting = witness.kind === "boundary" ? "场地边界 " + (witness.id ?? "") :
    obstacle?.id || witness.id || (obstacle ? "障碍 "+(witness.obstacleIndex!+1) : "静态包络");
  const size = (v:number) => Number(v.toPrecision(5)).toString();
  const text = limiting+" · 净距 "+size(gap)+" m，要求 "+size(margin)+" m";
  return {valid:gap>=margin, text:gap<margin ? text+"，差 "+size(margin-gap)+" m" : text, gap, obstacleIndex:witness.obstacleIndex};
}
export function inspectStations(world:any, margin:number, drafts:StationDrafts, unit:SurveyUnit) {
  const issues:Record<string,string> = Object.create(null);
  const details:Record<string,ReturnType<typeof stationConstraint>> = Object.create(null);
  const goals = world.goals.map((goal:any) => {
    const edits = Object.hasOwn(drafts,goal.id) ? drafts[goal.id] : {};
    const pos = goal.pos.slice();
    for (const [axis,raw] of Object.entries(edits)) {
      const k=Number(axis),value=surveyMetres(raw,unit);
      if (value===null) {issues[goal.id]=axes[k]+" 坐标需要完整的有限数值";continue;}
      pos[k]=value;
    }
    if (!issues[goal.id]) {
      const result = stationConstraint(world,pos,margin);
      if (!result.valid) issues[goal.id] = result.text;
      details[goal.id] = result;
    }
    return {...goal,pos};
  });
  let workflowError = "";
  if (!Object.keys(issues).length) {
    try { validateWorkflow(goals,world.device); }
    catch(error) {workflowError=error instanceof Error ? error.message : "工序关系无效";}
  }
  let fixturePair:{source:any;target:any}|null = null;
  if (workflowError && world.device==="arm") {
    let resting:any = null;
    for (const g of goals) {
      if (armAction(g)==="place") resting=g;
      if (armAction(g)!=="pick" || !resting) continue;
      if (resting.pos.some((v:number,i:number)=>Math.abs(v-g.pos[i])>1e-6)) {
        const movedPickOnly = Object.hasOwn(drafts,g.id) && !Object.hasOwn(drafts,resting.id);
        fixturePair=movedPickOnly?{source:g,target:resting}:{source:resting,target:g};
        break;
      }
      resting=null;
    }
  }
  return {goals,details,issues,workflowError,fixturePair,valid:!workflowError&&!Object.keys(issues).length};
}
