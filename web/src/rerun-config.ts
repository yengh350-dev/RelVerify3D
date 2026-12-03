import { DOMAINS, DEVICES } from "../../dist/mission-engine.js";
import { FACILITIES } from "../../dist/scenario-config.js";
import { OPERATION_PROFILES } from "../../dist/industrial-operations.js";

// Read the run's executed goals when the original request used environment defaults.
export function historicalConfig(run: any) {
  const config = structuredClone(run.config);
  if (config.goals === undefined && run.result?.world?.goals?.length)
    config.goals = structuredClone(run.result.world.goals);
  return config;
}

const labels: Record<string, string> = {
  domain:"场景", layout:"场景布局", facility:"设施布置", operationProfile:"工业工况",
  device:"设备", ordering:"任务排序", dynamic:"移动障碍", margin:"规划间距", speed:"速度倍率", mapId:"BARN 地图",
};
const defaults: Record<string, any> = {layout:"legacy", operationProfile:"baseline", dynamic:false, mapId:0};
const names: Record<string,string> = {
  legacy:"基础布局", "industrial-v1":"工业作业布局",
  listed:"按工单顺序",euclidean:"直线距离",optimal:"整体顺序",exact:"逐点成本",learned:"学习成本",
  pick:"取件",place:"放件",inspect:"检验",
};
function format(key:string, value:any) {
  if (value === undefined) return key === "facility" ? "标准布置" : "未记录";
  if (key === "dynamic") return value ? "开启" : "关闭";
  if (key === "margin") return value + " m";
  if (key === "speed") return value + "×";
  const catalog = key==="domain" ? DOMAINS : key==="facility" ? FACILITIES : key==="operationProfile" ? OPERATION_PROFILES : key==="device" ? DEVICES : null;
  return catalog?.[value]?.name || names[value] || String(value);
}
type Change = {field:string, before:string, after:string};
export function configChanges(before:any, after:any):Change[] {
  const changes: Change[] = [];
  function add(field:string, a:string, b:string) {
    if (a !== b) changes.push({field,before:a,after:b});
  }
  for (const key of Object.keys(labels))
    add(labels[key], format(key,before[key] ?? defaults[key]),format(key,after[key] ?? defaults[key]));
  const arrival = (c:any) => ["robot","drone"].includes(c.device) ? (c.arrivalTolerance_m ?? 0.1)+" m" : "不适用";
  add("到站判定半径",arrival(before),arrival(after));
  const ga=before.goals, gb=after.goals;
  if (!ga || !gb) {
    if (ga || gb) add("任务点", ga ? ga.map((g:any)=>g.id).join(" → ") : "按场景预设", gb ? gb.map((g:any)=>g.id).join(" → ") : "按场景预设");
    return changes;
  }
  const ids=(goals:any[])=>goals.map(g=>g.id).join(" → ");
  add("任务点列表", ids(ga), ids(gb));
  for (const a of ga) {
    const b=gb.find((g:any)=>g.id===a.id);
    if (!b) continue;
    add(a.id+" 名称",a.name,b.name);
    add(a.id+" 坐标 (X / Y / Z)",a.pos.join(" / ")+" m",b.pos.join(" / ")+" m");
    add(a.id+" 前置工序",[...(a.after || [])].sort().join("、") || "无",[...(b.after || [])].sort().join("、") || "无");
    add(a.id+" 作业时长",a.service_s===undefined?"工况默认":a.service_s+" s",b.service_s===undefined?"工况默认":b.service_s+" s");
    add(a.id+" 工位动作",format("action",a.action),format("action",b.action));
  }
  return changes;
}

export function fingerprintStatus(a:unknown,b:unknown) {
  if (![a,b].every(x=>typeof x==="string" && /^[a-f0-9]{64}$/i.test(x))) return "记录不足";
  return String(a).toLowerCase()===String(b).toLowerCase() ? "一致" : "有变化";
}
