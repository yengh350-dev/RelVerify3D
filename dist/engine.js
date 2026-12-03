import { relationLayout, RELATION_SCENE_NAMES, RELATION_TASKS } from './relation-catalog.js';
/** CPU spatial reasoning and simulated sensing. No renderer or hidden-world access in chooseView(). */
import { SENSOR_MODEL, SENSOR_DESCRIPTION, MIN_VISIBLE_FRACTION, pointInView, viewSensor } from './relation-sensor.js';
import { planEvidenceViews } from './relation-view-plan.js';
export {pointInView, visibility} from './relation-sensor.js';
export const VERSION = '1.6.0';
export const RELATION_METRIC_VERSION = 'uniform-evidence-gate-v2';
export const CATEGORY = {chair:'椅子',sofa:'沙发',shelf:'书柜',table:'茶几',desk:'办公桌',plant:'绿植',lamp:'落地灯',cabinet:'储物柜',box:'箱子',bench:'长凳',zone:'标线区',cart:'料车',pallet:'托盘',bin:'周转箱',bollard:'防撞柱',conveyor:'输送机',kiosk:'自助终端',instrument:'仪表',pump:'水泵',screen:'隔板'};
const ALIASES = {chair:['椅子','椅','chair','seat'],sofa:['沙发','sofa','couch'],shelf:['书柜','书架','货架','shelf','shelves','bookcase'],desk:['办公桌','工作台','desk'],table:['茶几','桌子','table'],plant:['绿植','植物','盆栽','plant'],lamp:['落地灯','灯','lamp'],cabinet:['储物柜','柜子','cabinet'],box:['箱子','纸箱','box'],bench:['长凳','bench'],zone:['标线区','划线区','区域','zone'],cart:['料车','推车','cart','trolley'],pallet:['托盘','pallet'],bin:['周转箱','料箱','tote','bin'],bollard:['防撞柱','导流柱','bollard'],conveyor:['输送机','输送带','辊道','conveyor'],kiosk:['自助终端','自助机','kiosk'],instrument:['仪表','量仪','记录仪','instrument','gauge'],pump:['水泵','泵组','pump'],screen:['隔板','隔断','screen','partition']};
export const RELATIONS = {between:'位于两者之间',near:'靠近',left:'位于左侧',right:'位于右侧',front:'位于前方',behind:'位于后方',inside:'外廓完整入区',notInside:'未完整进入任一已知标线区',overlap:'平面外廓部分重叠',gapBelow:'外廓净距小于阈值',gapAtLeast:'外廓净距达到下限',taller:'顶面高于参照物',and:'同时满足两项条件'};
export const STRATEGIES = {joint:'关系联合复核',target:'仅复核目标',coverage:'覆盖优先',random:'随机观察',stale:'沿用旧地图'};
export const VIEWS = [
 {id:'V01',name:'入口全景',pos:[0,3.4],look:[0,-1.4]}, {id:'V02',name:'东南斜视',pos:[3.45,2.6],look:[-.3,-.8]},
 {id:'V03',name:'西南斜视',pos:[-3.45,2.6],look:[.3,-.8]}, {id:'V04',name:'东侧观察',pos:[3.4,0],look:[-.4,0]},
 {id:'V05',name:'西侧观察',pos:[-3.4,0],look:[.4,0]}, {id:'V06',name:'东北斜视',pos:[3.4,-2.7],look:[-.5,.2]},
 {id:'V07',name:'西北斜视',pos:[-3.4,-2.7],look:[.5,.2]}, {id:'V08',name:'后方观察',pos:[0,-3.3],look:[0,.8]},
 {id:'V09',name:'中央向北',pos:[.8,1.1],look:[0,-2]}, {id:'V10',name:'中央向南',pos:[-.5,-.6],look:[.6,2.3]},
 {id:'V11',name:'左侧近景',pos:[-2,1.4],look:[0,-1.5]}, {id:'V12',name:'右侧近景',pos:[2,1.4],look:[.2,-1.5]}
];
const obj=(id,category,label,pos,size,color,extra={})=>({id,category,label,pos,size,color,rotation:0,present:true,...extra});
export function createScene(kind='living') {
 const layout=relationLayout(kind);
 if(layout)return {schema:'relverify3d.scene.v1',name:RELATION_SCENE_NAMES[kind],kind,room:{width:8,depth:8},objects:layout,provenance:'controlled-synthetic',version:1};
 const base=[
  obj('sofa-1','sofa','沙发',[-2,-1.55],[2.05,.87,1.02],'#8caa9e'),
  obj('shelf-1','shelf','书柜',[2.3,-1.7],[1.15,1.88,.48],'#bfa886'),
  obj('chair-a','chair','椅子 A',[.25,-1.5],[.72,.95,.74],'#d79e69'),
  obj('chair-b','chair','椅子 B',[1.6,1.55],[.72,.95,.74],'#7199b1'),
  obj('table-1','table','茶几',[-1.05,.48],[1.5,.43,.82],'#c8b197'),
  obj('plant-1','plant','绿植',[-2.8,1.9],[.65,1.18,.65],'#769783'),
  obj('lamp-1','lamp','落地灯',[2.8,.05],[.38,1.65,.38],'#c2ad78'),
  obj('cabinet-1','cabinet','储物柜',[-2.45,-3.1],[1.5,.9,.42],'#d4c1a4'),
  obj('bench-1','bench','长凳',[.05,2.9],[1.35,.47,.5],'#9b8972')
 ];
 if(kind==='office') {
  base[0]=obj('desk-1','desk','办公桌',[-1.65,-1.55],[2,.78,.92],'#bfa886');
  base[4]=obj('table-1','table','会谈桌',[-1.1,1],[1.2,.76,.8],'#cabba6');
  base.push(obj('box-1','box','设备箱',[2.8,2.8],[.7,.55,.65],'#bc9a71'));
 }
 if(kind==='warehouse') {
  base[0]=obj('shelf-2','shelf','货架 A',[-2.2,-1.6],[1.4,1.9,.65],'#81969c');
  base[1].label='货架 B';base[1].size=[1.4,1.9,.65];
  base[2]=obj('box-a','box','箱子 A',[.1,-1.55],[.75,.6,.7],'#c3a078');
  base[3]=obj('box-b','box','箱子 B',[1.6,1.55],[.75,.6,.7],'#aa8761');
  base[4]=obj('desk-1','desk','工作台',[-1.1,.5],[1.6,.8,.88],'#a6b1ac');
 }
 return {schema:'relverify3d.scene.v1',name:{living:'日光客厅',office:'共享办公室',warehouse:'仓储工作区'}[kind]||'日光客厅',kind,room:{width:8,depth:8},objects:base,provenance:'controlled-synthetic',version:1};
}
export const clone=v=>structuredClone(v);
export const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
export function seededRandom(seed=2026){let a=seed>>>0;return()=>{a+=0x6D2B79F5;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
export function mutateScenario(scene,type,seed=2026,query=null) {
 if (type==='target-turned') {
   const next=clone(scene);
   const target=next.objects.find(o=>o.present!==false && o.category===(query?.target || 'pallet'));
   if(target)target.rotation=(target.rotation||0)+Math.PI/4;
   next.version=scene.version+1;
   return next;
 }
 if(type==='handover'){
   const next=mutateScenario(scene,'both-moved',seed,query);
   next.handover={afterStep:1,before:clone(scene)};
   return next;
 }
 if(Object.hasOwn(RELATION_SCENE_NAMES,scene.kind)&&!['living','office','warehouse'].includes(scene.kind))return mutateWorkCell(scene,type,seed,query);
 const next=clone(scene),rand=seededRandom(seed),targets=next.objects.filter(o=>o.category===(scene.kind==='warehouse'?'box':'chair'));
 const a=targets[0],b=targets[1],anchor=next.objects.find(o=>o.id==='shelf-1');
 if(type==='target-moved'){if(a)a.pos=[-1.05,2.0];if(b)b.pos=[.25,-1.5];}
 if(type==='anchor-moved'&&anchor)anchor.pos=[2.45,2.2];
 if(type==='both-moved'){if(a)a.pos=[-1.0,1.6];if(b)b.pos=[.25,-1.5];if(anchor)anchor.pos=[2.3,-2.5];}
 if(type==='occluded'){next.objects.push(obj('screen-1','screen','临时隔板',[.1,-.52],[1.55,1.75,.24],'#718690'));}
 if(type==='removed'&&a)a.present=false;
 if(type==='random'){
  for(const o of [a,b,anchor].filter(Boolean)){if(rand()<.7)o.pos=[(rand()-.5)*5.8,(rand()-.5)*5.4];}
  if(rand()<.12&&a)a.present=false;
 }
 next.version=scene.version+1;return next;
}
// A change acts on the objects named in the verification question. The old map
// remains immutable. Keep solid footprints distinct when displacing equipment.
function mutateWorkCell(scene,type,seed,query) {
 const next=clone(scene), objects=next.objects, random=seededRandom(seed);
 const targets=objects.filter(o=>o.category===(query?.target||'cart'));
 const anchors=objects.filter(o=>query?.anchors?.includes(o.category)&&!targets.includes(o));
 const collides=(o,at)=>objects.some(other=>other.id!==o.id&&other.category!=='zone'&&other.present&&
   footprintRelation({...o,pos:at},other).overlap);
 const displace=o=>{
   if(!o)return;
   const choices=[[2.65,2.65],[-2.65,2.65],[0.4,2.8],[2.85,-2.6],[-2.85,-2.6],[-.4,-.3]];
   const valid=choices.filter(pos=>dist(o.pos,pos)>1 && (o.category==='zone'||!collides(o,pos)) &&
     rectangle({...o,pos}).points.every(([x,z])=>Math.abs(x)<3.94&&Math.abs(z)<3.94));
   if(valid.length)o.pos=[...valid[Math.floor(random()*valid.length)]];
 };
 if(type==='target-moved'||type==='both-moved') {
   if(targets.length>=2){
     const [a,b]=targets, remainder=objects.filter(o=>o!==a&&o!==b&&o.present&&o.category!=='zone');
     const fits=(o,pos)=>remainder.every(other=>!footprintRelation({...o,pos},other).overlap);
     if(fits(a,b.pos)&&fits(b,a.pos))[a.pos,b.pos]=[b.pos,a.pos];else displace(a);
   }else displace(targets[0]);
 }
 if(type==='anchor-moved'||type==='both-moved')displace(anchors.at(-1));
 if(type==='removed'&&targets[0])targets[0].present=false;
 if(type==='random'){for(const o of [...targets,...anchors])if(random()<.6)displace(o);}
 if(type==='occluded'&&targets[0]){
   const a=targets[0],v=VIEWS[0].pos;
   for(const portion of [.28,.43,.57,.73]){
     const at=a.pos.map((n,i)=>n+(v[i]-n)*portion);
     const screen=obj('screen-1','screen','移动隔板',at,[1.24,1.66,.16],'#7a8c9b');
     if(!collides(screen,at)){objects.push(screen);break;}
   }
 }
 next.version=scene.version+1;return next;
}
// Object slots and complete predicate patterns prevent unsupported qualifiers
// from quietly disappearing. Whitespace, articles and unit spellings may vary.
const aliasEntries = Object.entries(ALIASES).flatMap(([category,words]) =>
 words.flatMap(word => /^[a-z]+$/.test(word) ? [[word,category],[word==='box'?'boxes':word+'s',category]] : [[word,category]]));
const categoryByWord = new Map(aliasEntries);
const objectPattern = new RegExp([...categoryByWord.keys()].sort((a,b)=>b.length-a.length).map(word =>
 /^[a-z]+$/.test(word)?`\\b${word}\\b`:word).join('|'),'gu');
const predicates = [
 ['notInside', /^(?:(?:未|不)(?:完全|完整)(?:位于|进入|包含在)@(?:内|中)?|not(?:fully)?inside@)$/],
 ['inside', /^(?:(?:完全|完整)(?:位于|进入|包含在)@(?:内|中)?|(?:fully)?inside@)$/],
 ['overlap', /^(?:(?:与|和)@(?:部分重叠|跨越边线)|跨越@(?:的)?边线|partiallyoverlaps?@)$/],
 ['taller', /^(?:(?:顶部|顶面)高于@|tallerthan@)$/],
 ['between', /^(?:(?:位于|处于|在)?(?:@(?:和|与)@|(?:两个?|二个?|2个?|两排|两座|两组)@)(?:之间|中间)|between(?:@and@|(?:two|2)@))$/],
 ['near', /^(?:(?:靠近|邻近)@|(?:位于|在)?@(?:的)?(?:附近|旁边)|(?:near|beside|nextto)@)$/],
 ...[['left','左','leftof'],['right','右','rightof'],['front','前','infrontof'],['behind','后','behind']].map(([name,word,en])=>
   [name,new RegExp(`^(?:(?:位于|处于|在)?@(?:的)?${word}(?:侧|边|方|面)?|(?:to(?:the)?)?${en}@)$`)]),
];
const clearancePattern = /^(?:与|到|距|和)?@(?:的)?净距(不足|小于|至少|不小于|低于|不低于|<|>=|≥)(\d+(?:\.\d+)?|\.\d+)(毫米|厘米|米|mm|cm|m)$/;
const queryError = {error:'无法完整解释查询条件。可写“找未完全位于标线区内的托盘”或“找与输送机净距不足 300 mm 的料车”。'};
export function parseQuery(input) {
 const text=String(input||'').normalize('NFKC').trim().toLowerCase().replace(/[。？！!?]$/,'').trim();
 if(!text)return {error:'请输入要寻找的物体和空间关系。'};
 if(text.length>300)return {error:'请将查询控制在 300 字以内。'};
 if(text.includes('@') || /\d\s+[.\d]|\.\s+\d/.test(text))return queryError;
 if(text.includes('且')){
   const parts=text.split(/[,，、]?\s*(?:并且|而且|且)\s*/);
   if(parts.length!==2)return {error:'复合查询支持同一目标的两个条件，用“且”连接。'};
   const right=parseQuery(parts[1]);
   const tail=[...parts[1].matchAll(objectPattern)].at(-1);
   if(right.error || right.relation==='any' || !tail || !/的\s*$/.test(parts[1].slice(0,tail.index)))return {error:right.error || '复合查询请写成“找条件一且条件二的目标”。'};
   const left=parseQuery(parts[0]+'的'+tail[0]);
   if(left.error || left.relation==='any' || left.target!==right.target)return {error:left.error || '两个条件必须指向同一类别的目标。'};
   return {text:input,target:right.target,relation:'and',clauses:[left,right],anchors:[...new Set([...left.anchors,...right.anchors])],frame:'world-XZ',description:[left.description,right.description].join(' 且 ')};
 }
 const categories=[];
 const body=text.replace(/^(?:请)?(?:帮我)?(?:找到|寻找|查找|找出|找)(?:一下)?\s*|^(?:please\s+)?(?:find|locate|show)\s+/,'');
 const slots=body.replace(objectPattern,word=>{categories.push(categoryByWord.get(word));return '@'})
   .replace(/\b(?:the|an?)\s+(?=@)/g,'').replace(/\s+/g,'');
 if(!categories.length)return {error:'未识别到物体类别。可使用料车、托盘、标线区、仪表、输送机、椅子等类别。'};
 let relation='any',threshold;
 const targetLast=slots.endsWith('的@'), target=targetLast?categories.at(-1):categories[0];
 const anchors=targetLast?categories.slice(0,-1):categories.slice(1);
 if(slots!=='@'){
   if(!targetLast && !slots.startsWith('@'))return queryError;
   const term=targetLast?slots.slice(0,-2):slots.slice(1);
   const metric=term.match(clearancePattern);
   if(metric){
     const [,op,value,unit]=metric;
     threshold=Number(value)/({mm:1000,'毫米':1000,cm:100,'厘米':100,m:1,'米':1}[unit]);
     if(!(threshold>0 && threshold<=12))return {error:'净距阈值须大于零且不超过 12 米。'};
     relation=['不足','小于','低于','<'].includes(op)?'gapBelow':'gapAtLeast';
   }else{
     relation=predicates.find(([,pattern])=>pattern.test(term))?.[0];
     if(!relation)return queryError;
   }
   if(relation==='between' && anchors.length===1)anchors.push(anchors[0]);
   if(anchors.length!==(relation==='between'?2:1))return queryError;
   if((relation==='inside'||relation==='notInside') && anchors[0]!=='zone')return {error:'入区查询需要标线区作为参照物。'};
 }
 const predicate=threshold===undefined?RELATIONS[relation]||'任意位置':`与最近参照物的外廓净距 ${relation==='gapBelow'?'<':'≥'} ${threshold} m`;
 return {text:input,target,relation,...(threshold!==undefined?{threshold}:{}),anchors,frame:'world-XZ',description:[CATEGORY[target],predicate,...(anchors.length?[anchors.map(a=>CATEGORY[a]).join(' / ')]:[])].join(' · ')};
}
export function betweenScore(p,a,b) {
 const dx=b[0]-a[0],dz=b[1]-a[1],len2=dx*dx+dz*dz;if(len2<.16)return {defined:false,match:false,score:0,detail:'参照物重合，无法定义之间'};
 const t=((p[0]-a[0])*dx+(p[1]-a[1])*dz)/len2;
 const perpendicular=dist(p,[a[0]+t*dx,a[1]+t*dz]);
 const match=t>.13&&t<.87&&perpendicular<.82;
 return {match,score:match?Math.max(.1,1-perpendicular/.82):0,detail:`投影 t=${t.toFixed(2)} · 离中轴 ${perpendicular.toFixed(2)} m`,t,perpendicular};
}
// Oriented rectangles use the same positive Y rotation as the Three.js view.
function rectangle(o) {
 const theta=o.rotation||0,c=Math.cos(theta),s=Math.sin(theta),axes=[[c,-s],[s,c]];
 const points=[[-1,-1],[-1,1],[1,1],[1,-1]].map(([x,z])=>[
    o.pos[0]+x*o.size[0]*c/2+z*o.size[2]*s/2,o.pos[1]-x*o.size[0]*s/2+z*o.size[2]*c/2]);
 return {axes,points};
}
const dot=(p,q)=>p[0]*q[0]+p[1]*q[1];
function edgeDistance(point,a,b){
 const d=[b[0]-a[0],b[1]-a[1]];
 const t=Math.min(1,Math.max(0,dot([point[0]-a[0],point[1]-a[1]],d)/dot(d,d)));
 return dist(point,[a[0]+t*d[0],a[1]+t*d[1]]);
}
export function footprintRelation(target,anchor){
 const a=rectangle(target),b=rectangle(anchor),epsilon=1e-8;
 let overlap=true,inside=true,contains=true;
 for(const axis of [...a.axes,...b.axes]){
   const p=a.points.map(v=>dot(v,axis)),q=b.points.map(v=>dot(v,axis));
   const p0=Math.min(...p),p1=Math.max(...p),q0=Math.min(...q),q1=Math.max(...q);
   if(Math.min(p1,q1)-Math.max(p0,q0)<=epsilon)overlap=false;
   if(p0<q0-epsilon||p1>q1+epsilon)inside=false;
   if(q0<p0-epsilon||q1>p1+epsilon)contains=false;
 }
 let gap=0;
 if(!overlap){
   const fromEdges=(p,q)=>p.points.flatMap(point=>q.points.map((v,i)=>edgeDistance(point,v,q.points[(i+1)%4])));
   gap=Math.min(...fromEdges(a,b),...fromEdges(b,a));
 }
 return {overlap,inside,partial:overlap&&!inside&&!contains,gap};
}
function relationFor(query,target,anchors) {
 if(query.relation==='any')return {match:true,score:1,detail:'类别匹配'};
 if(query.relation==='between')return betweenScore(target.pos,anchors[0].pos,anchors[1].pos);
 const a=anchors[0],dx=target.pos[0]-a.pos[0],dz=target.pos[1]-a.pos[1],distance=dist(target.pos,a.pos);
 if(query.relation==='taller'){
   const delta=target.size[1]-a.size[1];
   return {match:delta>1e-8,score:delta>1e-8?1:0,detail:`顶面 ${target.size[1].toFixed(2)} m / ${a.size[1].toFixed(2)} m · 高差 ${delta.toFixed(2)} m`,heightDelta:delta};
 }
 if(['inside','overlap','gapBelow','gapAtLeast'].includes(query.relation)){
   const footprint=footprintRelation(target,a);
   // Treat roundoff at an equal positive threshold symmetrically. Do not give
   // touching objects a fixed clearance allowance when the threshold is tiny.
   const tolerance=16*Number.EPSILON*Math.min(footprint.gap,query.threshold);
   const below=footprint.gap<query.threshold && query.threshold-footprint.gap>tolerance;
   const match=query.relation==='inside'?footprint.inside:query.relation==='overlap'?footprint.partial:
     query.relation==='gapBelow'?below:!below;
   const detail=query.threshold!==undefined?
     `外廓净距 ${Number(footprint.gap.toPrecision(12))} m · 阈值 ${query.threshold} m`:
     footprint.inside?'目标四角全部入区':footprint.partial?'边界交叉，有正面积交集':footprint.overlap?'参照物被目标包围':'未发生面积重叠';
   return {match,score:match?1:0,detail,...footprint};
 }
 const match=query.relation==='near'?distance<2.1:query.relation==='left'?dx<-.25:query.relation==='right'?dx>.25:query.relation==='front'?dz>.25:dz<-.25;
 return {match,score:match?query.relation==='near'?1-distance/2.1:.85:0,detail:`距离 ${distance.toFixed(2)} m · ΔX ${dx.toFixed(2)} · ΔZ ${dz.toFixed(2)}`};
}
export function evaluateQuery(query,objects) {
 if(query.error)return {candidates:[],missing:[],matches:[]};
 if(query.relation==='and'){
   const clauses=query.clauses.map(clause=>evaluateQuery(clause,objects));
   const byId=new Map(clauses[1].candidates.map(c=>[c.id,c]));
   const candidates=clauses[0].candidates.map(a=>{
     const b=byId.get(a.id),measures=[a,b],match=measures.every(c=>c.match);
     return {id:a.id,pos:a.pos,label:a.label,match,defined:measures.every(c=>c.defined!==false),
       score:match?Math.min(a.score,b.score):0,anchorIds:[...new Set([...a.anchorIds,...b.anchorIds])],
       clauseEvidence:measures.map(({match,detail,anchorIds},i)=>({relation:query.clauses[i].relation,match,detail,anchorIds})),
       detail:measures.map(c=>(c.match?'满足':'未满足')+' · '+c.detail).join(' / ')};
   });
   return {candidates,missing:[...new Set(clauses.flatMap(c=>c.missing))],matches:candidates.filter(c=>c.match).sort((a,b)=>b.score-a.score)};
 }
 const present=objects.filter(o=>o.present!==false);
 const targets=present.filter(o=>o.category===query.target);
 const anchorSets=query.anchors.map(a=>present.filter(o=>o.category===a));
 const missing=[...new Set(query.anchors.filter((category,i)=>anchorSets[i].length<query.anchors.filter(c=>c===category).length))];
 const combinations=[];
 if(!query.anchors.length)combinations.push([]);
 else if(query.anchors.length===1)anchorSets[0].forEach(a=>combinations.push([a]));
 else for(const a of anchorSets[0])for(const b of anchorSets[1])if(a.id!==b.id)combinations.push([a,b]);
 const candidates=targets.map(t=>{
  if(query.relation==='notInside'){
    const zones=anchorSets[0].filter(a=>a.id!==t.id);
    const containing=zones.filter(a=>footprintRelation(t,a).inside);
    const match=zones.length>0 && !containing.length;
    return {id:t.id,label:t.label,pos:t.pos,match,defined:zones.length>0,score:match?1:0,
      anchorIds:(containing.length?containing:zones).map(a=>a.id),
      detail:!zones.length?'缺少标线区参照物':match?`已检查 ${zones.length} 个区域，无一区域完整包含目标外廓`:'完整位于'+containing.map(a=>a.label||a.id).join('、')};
  }
  let best={defined:false,match:false,score:0,detail:'缺少独立参照物',anchorIds:[]};
  for(const as of combinations){
    if(as.some(a=>a.id===t.id))continue;
    const value=relationFor(query,t,as);
    // A clearance lower bound must hold against the closest reference. A far
    // member of the same equipment class cannot excuse a near infringement.
    const clearanceQuery=query.relation==='gapBelow'||query.relation==='gapAtLeast';
    const improves=clearanceQuery ? best.gap===undefined||value.gap<best.gap :
      !best.anchorIds.length||(best.defined===false&&value.defined!==false)||value.score>best.score||(value.match&&!best.match);
    if(improves)best={defined:true,...value,anchorIds:as.map(a=>a.id)};
  }
  return {id:t.id,label:t.label,pos:t.pos,...best};
 });
 return {candidates,missing,matches:candidates.filter(c=>c.match).sort((a,b)=>b.score-a.score)};
}
export function sense(world,view,step) {
 // Oracle instance identities emulate perfect association; no VLM is connected.
 const measure=viewSensor(world.objects,view);
 return world.objects.filter(o=>o.present!==false).map(o=>({object:o,fraction:measure(o)})).filter(r=>r.fraction>=MIN_VISIBLE_FRACTION).map(r=>({id:r.object.id,category:r.object.category,label:r.object.label,pos:[...r.object.pos],size:[...r.object.size],rotation:r.object.rotation||0,color:r.object.color,fraction:r.fraction,step,viewId:view.id}));
}
export function createSession(memory,query,strategy='joint',budget=4,seed=2026) {
 return {schema:'relverify3d.run.v1',version:VERSION,sensorModel:SENSOR_MODEL,query:clone(query),strategy,budget,seed,steps:[],used:[],beliefs:memory.objects.filter(o=>o.present!==false).map(o=>({...clone(o),status:'memory',lastSeen:0})),coverage:[],memoryVersion:memory.version,sceneVersion:memory.version,revisionNotices:[],status:'ready',createdAt:new Date().toISOString()};
}
const CELLS=Array.from({length:49},(_,i)=>[-3+(i%7),-3+Math.floor(i/7)]);
export function sceneForCapture(world,step) {
 return world.handover && step<=world.handover.afterStep ? world.handover.before : world;
}
export function currentViewIds(session) {
 if(!session.revisionNotices?.length)return session.used;
 return session.steps.filter(s=>s.sceneVersion===session.sceneVersion).map(s=>s.viewId);
}
// The work cell publishes a revision number. Neither altered object identities nor
// new positions are disclosed by that notice. Retain past measurements for audit.
function acceptRevision(run,version) {
 if(!Number.isInteger(version) || run.sceneVersion===version)return;
 if(Number.isInteger(run.sceneVersion) && version<run.sceneVersion)
   throw new RangeError('场地版本倒退，无法将早期采集作为当前观察。');
 if(run.steps.length){
   const invalidated=run.beliefs.filter(b=>b.status==='seen');
   for(const b of invalidated)b.status='previous';
   run.revisionNotices.push({afterStep:run.steps.length,from:run.sceneVersion,to:version,expiredIds:invalidated.map(b=>b.id)});
   run.coverage=[];
 }
 run.sceneVersion=version;
}
export function chooseView(session) {
 const used=currentViewIds(session);
 const views=VIEWS.filter(v=>!used.includes(v.id));if(!views.length)return null;
 const rand=seededRandom(session.seed+session.steps.length*173);
 const query=session.query,relevant=session.beliefs.filter(o=>o.category===query.target||query.anchors.includes(o.category));
 const base=session.steps.length?VIEWS.find(v=>v.id===session.used.at(-1)).pos:[0,3.5];
 const ranking=views.map(view=>{
  let gain=0;const reasons=[],expectedIds=[],measure=viewSensor(session.beliefs,view);
  for(const o of relevant){if(o.status==='seen')continue;if(session.strategy==='target'&&o.category!==query.target)continue;
   const expected=measure(o);const weight=o.category===query.target?1:1.35;
   gain+=expected*weight; if(expected>=MIN_VISIBLE_FRACTION){reasons.push(o.label);expectedIds.push(o.id);}
  }
  const newCells=CELLS.filter((p,i)=>!session.coverage.includes(i)&&pointInView(p,.5,view)).length;
  const cost=dist(base,view.pos);
  const score=session.strategy==='random'?rand():session.strategy==='coverage'?newCells:gain*3+newCells*.06-cost*.025;
  return {view,score,cost,newCells,reasons,expectedIds,expectedGain:gain};
 }).sort((a,b)=>b.score-a.score);
 const plan=session.strategy==='joint'?planEvidenceViews(ranking,session.budget-session.used.length,base):null;
 if(plan){const i=ranking.findIndex(row=>row.view.id===plan.viewIds[0]);ranking.unshift(...ranking.splice(i,1));}
 return {...ranking[0],ranking,plan};
}
export function advanceSession(session,world,forcedViewId=null) {
 const step=session.steps.length+1,capture=sceneForCapture(world,step);
 const changed=Number.isInteger(capture.version) && capture.version!==session.sceneVersion;
 if((session.steps.length>=session.budget || session.strategy==='stale') && !changed)return session;
 const next=clone(session);
 next.revisionNotices ??= [];
 acceptRevision(next,capture.version);
 if(next.steps.length>=next.budget || next.strategy==='stale'){next.status='exhausted';return next;}
 const chosen=forcedViewId?{view:VIEWS.find(v=>v.id===forcedViewId),score:0,reasons:['手动观察'],expectedGain:0}:chooseView(next);
 if(!chosen?.view || currentViewIds(next).includes(chosen.view.id))return changed?next:session;
 const observations=sense(capture,chosen.view,step);
 for(const observation of observations){const b=next.beliefs.find(b=>b.id===observation.id);
  if(b){b.pos=observation.pos;b.size=observation.size;b.rotation=observation.rotation;b.status='seen';b.lastSeen=step;b.viewId=chosen.view.id;b.fraction=observation.fraction;}
  else next.beliefs.push({...observation,present:true,status:'seen',lastSeen:step});
 }
 const observedIds=observations.map(o=>o.id);
 const changes=[];
 for (const o of observations){
   const prior=session.beliefs.find(b=>b.id===o.id);
   if(!prior)continue;
   const displacement=dist(prior.pos,o.pos), delta=o.rotation-(prior.rotation??0);
   const turn_rad=Math.atan2(Math.sin(delta),Math.cos(delta));
   if(displacement>.05 || Math.abs(turn_rad)>Math.PI/180){
     changes.push({id:o.id,label:o.label,from:[...prior.pos],to:[...o.pos],displacement_m:displacement,
       fromHeading_rad:prior.rotation??0,toHeading_rad:o.rotation,headingDelta_rad:turn_rad,
       priorSource:prior.lastSeen>0?'earlier-observation':'map'});
   }
 }
 CELLS.forEach((p,i)=>{if(pointInView(p,.5,chosen.view)&&!next.coverage.includes(i))next.coverage.push(i);});
 next.used.push(chosen.view.id);next.steps.push({index:step,sceneVersion:next.sceneVersion,viewId:chosen.view.id,view:chosen.view,observations,observedIds,changes,...(chosen.plan?{predictedPlan:chosen.plan}:{}),reason:chosen.reasons.join('、')||'扩展尚未观察的区域',score:chosen.score,expectedGain:chosen.expectedGain,beliefs:clone(next.beliefs)});
 if(world.handover?.afterStep===step)acceptRevision(next,world.version);
 next.status='running';const result=conclude(next);if(result.status==='verified'||result.status==='ambiguous'||result.status==='no-match')next.status='finished';else if(step===next.budget)next.status='exhausted';
 return next;
}
export function conclude(session) {
 const result=evaluateQuery(session.query,session.beliefs);
 const dependencies=session.beliefs.filter(o=>o.category===session.query.target||session.query.anchors.includes(o.category));
 const fresh=dependencies.filter(o=>o.status==='seen'),unseen=dependencies.filter(o=>o.status!=='seen');
 const evidence=dependencies.length?fresh.length/dependencies.length:0;
 const selected=result.matches[0]||null;
 const undefinedRelation=result.candidates.some(o=>o.defined===false);
 const fullyObserved=unseen.length===0&&dependencies.length>0&&!result.missing.length&&!undefinedRelation;
 let status='inconclusive',label='等待新观察';
 if(fullyObserved){status=result.matches.length===1?'verified':result.matches.length>1?'ambiguous':'no-match';label=status==='verified'?'关系已复核':status==='ambiguous'?'存在多个符合对象':'已观察对象中无匹配';}
 else if(session.steps.length)label=undefinedRelation&&!unseen.length?'关系几何不足以判定':'证据仍不完整';
 if(session.strategy==='stale'){status='stale';label='旧地图预测';}
 return {...result,selected,status,label,evidence,fresh: fresh.map(o=>o.id),unseen:unseen.map(o=>o.id),dependencyCount:dependencies.length,canClaimUnique:status==='verified',note:result.missing.length?'地图未提供参照物所需的独立实例：'+result.missing.map(c=>CATEGORY[c]).join('、'):undefinedRelation&&!unseen.length?'参照实例数量或几何间隔不足，当前条件不能定义该关系。':status==='no-match'?'仅限地图中已知实例，不构成全空间不存在证明。':unseen.length?'仍未复核：'+unseen.map(o=>o.label).join('、'):'已知候选与参照物均有本次模拟观察。'};
}
export function runEpisode(memory,world,query,strategy,budget,seed=2026,observationViews) {
 let run=createSession(memory,query,strategy,budget,seed);
 if(observationViews!==undefined){
   if(!Array.isArray(observationViews)||!observationViews.length||observationViews.length>budget||strategy==='stale'||
      observationViews.some(id=>!VIEWS.some(v=>v.id===id))){
     throw new RangeError('指定视点须有效且在观察预算之内，旧地图策略不能采集观察。');
   }
   for(const viewId of observationViews){
     if(['verified','ambiguous','no-match'].includes(conclude(run).status))throw new RangeError('指定序列包含得出完整结论后的额外观察。');
     const next=advanceSession(run,world,viewId);
     if(next.steps.length===run.steps.length)throw new RangeError('同一场地版本内不能重复采集同一视点。');
     run=next;
   }
 }else{
   for(let i=0;i<budget&&strategy!=='stale';i++){run=advanceSession(run,world);if(shouldStop(run))break;}
 }
 const truth=evaluateQuery(query,world.objects),pred=evaluateQuery(query,run.beliefs);
 const answer=pred.matches[0]?.id||null,truthIds=truth.matches.map(o=>o.id),outcome=conclude(run);
 const correct=truthIds.length===0?answer===null:truthIds.includes(answer);
 // Separate native decision behavior from a common evidence gate for fair comparison.
 const nativeAnswered=observationViews||strategy==='joint'?outcome.status==='verified':answer!==null;
 const answered=outcome.status==='verified';
 return {metricVersion:RELATION_METRIC_VERSION,engineVersion:VERSION,sensorModel:SENSOR_MODEL,
   policyModel:observationViews?'prescribed-views-v1':strategy==='joint'?'budgeted-cover-route-v1':strategy+'-v1',run,truthIds,answer,correct,answered,acceptedCorrect:answered&&correct,nativeAnswered,nativeAcceptedCorrect:nativeAnswered&&correct,steps:run.steps.length,travel:run.steps.reduce((sum,s,i)=>sum+dist(i?run.steps[i-1].view.pos:[0,3.5],s.view.pos),0),outcome:outcome.status};
}
export function shouldStop(run){
 if(run.strategy==='stale')return true;
 if(run.strategy==='target'){const targets=run.beliefs.filter(o=>o.category===run.query.target);return targets.length>0&&targets.every(o=>o.status==='seen');}
 return ['verified','ambiguous','no-match'].includes(conclude(run).status);
}
export async function benchmark({episodes=60,budget=4,seed=2026,kind='living',onProgress}={}) {
 const memory=createScene(kind);const query=parseQuery(RELATION_TASKS.find(t=>t.config.scene===kind)?.config.query || (kind==='office'?'找办公桌和书柜之间的椅子':kind==='warehouse'?'找两个货架之间的箱子':'找沙发和书柜之间的椅子'));
 if(query.error)throw new Error(query.error);
 const records=[],types=['stable','target-moved','anchor-moved','both-moved','occluded','random'];
 for(let e=0;e<episodes;e++){
  const type=types[e%types.length],world=mutateScenario(memory,type,seed+e*97,query);
  for(const strategy of Object.keys(STRATEGIES)){const r=runEpisode(memory,world,query,strategy,budget,seed+e*97);records.push({episode:e+1,seed:seed+e*97,scenario:type,strategy,truthIds:r.truthIds.join('|'),answer:r.answer||'',correct:r.correct,answered:r.answered,acceptedCorrect:r.acceptedCorrect,nativeAnswered:r.nativeAnswered,nativeAcceptedCorrect:r.nativeAcceptedCorrect,steps:r.steps,travel:r.travel,outcome:r.outcome});}
  if(e%8===0){onProgress?.((e+1)/episodes);await new Promise(resolve=>setTimeout(resolve,0));}
 }
 const summary=Object.keys(STRATEGIES).map(strategy=>{
  const rs=records.filter(r=>r.strategy===strategy),accepted=rs.filter(r=>r.answered),p=rs.filter(r=>r.correct).length/rs.length;
  return {strategy,label:STRATEGIES[strategy],episodes:rs.length,accuracy:p,predictionAccuracy:p,nativeAcceptance:rs.filter(r=>r.nativeAnswered).length/rs.length,acceptance:accepted.length/rs.length,selectiveAccuracy:accepted.length?accepted.filter(r=>r.correct).length/accepted.length:null,success:rs.filter(r=>r.acceptedCorrect).length/rs.length,avgViews:rs.reduce((s,r)=>s+r.steps,0)/rs.length,avgTravel:rs.reduce((s,r)=>s+r.travel,0)/rs.length,ci:wilson(rs.filter(r=>r.correct).length,rs.length)};
 });
 return {schema:'relverify3d.benchmark.v2',version:VERSION,metricVersion:RELATION_METRIC_VERSION,acceptanceRule:'All strategies require complete fresh evidence and exactly one matching known instance. Candidate prediction accuracy is reported separately; native decisions are retained for ablation.',createdAt:new Date().toISOString(),config:{episodes,budget,seed,kind},provenance:'controlled-synthetic',sensor:SENSOR_DESCRIPTION,query,summary,records};
}
export function wilson(k,n){if(!n)return[0,1];const z=1.96,p=k/n,d=1+z*z/n,c=(p+z*z/(2*n))/d,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return[Math.max(0,c-h),Math.min(1,c+h)];}
export function validateScene(data){
 if(!data||data.schema!=='relverify3d.scene.v1'||!Array.isArray(data.objects))throw new Error('需要 relverify3d.scene.v1 格式的场景 JSON。');
 if(data.objects.length<1||data.objects.length>200)throw new Error('场景须包含 1–200 个对象。');
 const ids=new Set();
 const objects=data.objects.map(o=>{
  if(typeof o.id!=='string'||o.id.length>80||ids.has(o.id))throw new Error('对象 ID 不合法或重复。');ids.add(o.id);
  if(!CATEGORY[o.category])throw new Error('对象类别不支持：'+String(o.category));
  if(!Array.isArray(o.pos)||o.pos.length!==2||!o.pos.every(n=>Number.isFinite(n)&&Math.abs(n)<=3.6))throw new Error('坐标须为 [-3.6, 3.6] 米范围内的两个数。');
  if(!Array.isArray(o.size)||o.size.length!==3||!o.size.every(n=>Number.isFinite(n)&&n>.02&&n<=4))throw new Error('对象尺寸须为 0.02–4 米的三个数。');
  return {id:o.id,category:o.category,label:String(o.label||CATEGORY[o.category]).slice(0,80),pos:[...o.pos],size:[...o.size],color:/^#[\da-f]{6}$/i.test(o.color)?o.color:'#93a49a',rotation:Number.isFinite(o.rotation)?o.rotation:0,present:o.present!==false};
 });
 return {schema:'relverify3d.scene.v1',name:String(data.name||'导入场景').slice(0,80),kind:Object.hasOwn(RELATION_SCENE_NAMES,data.kind)?data.kind:'living',room:{width:8,depth:8},objects,provenance:'user-authored',version:1};
}
export function toCSV(records){if(!records.length)return'';const keys=Object.keys(records[0]);const cell=v=>'"'+String(v??'').replaceAll('"','""')+'"';return'\uFEFF'+keys.map(cell).join(',')+'\r\n'+records.map(r=>keys.map(k=>cell(r[k])).join(',')).join('\r\n');}
