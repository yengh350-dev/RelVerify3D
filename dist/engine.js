/** CPU spatial reasoning and simulated sensing. No renderer or hidden-world access in chooseView(). */
export const VERSION = '1.1.0';
export const RELATION_METRIC_VERSION = 'uniform-evidence-gate-v2';
export const CATEGORY = {chair:'椅子',sofa:'沙发',shelf:'书柜',table:'茶几',desk:'办公桌',plant:'绿植',lamp:'落地灯',cabinet:'储物柜',box:'箱子',bench:'长凳'};
const ALIASES = {chair:['椅子','椅','chair','seat'],sofa:['沙发','sofa','couch'],shelf:['书柜','书架','货架','shelf','shelves','bookcase'],desk:['办公桌','工作台','desk'],table:['茶几','桌子','table'],plant:['绿植','植物','盆栽','plant'],lamp:['落地灯','灯','lamp'],cabinet:['储物柜','柜子','cabinet'],box:['箱子','纸箱','box'],bench:['长凳','bench']};
export const RELATIONS = {between:'位于两者之间',near:'靠近',left:'位于左侧',right:'位于右侧',front:'位于前方',behind:'位于后方'};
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
export function mutateScenario(scene,type,seed=2026) {
 const next=clone(scene),rand=seededRandom(seed),targets=next.objects.filter(o=>o.category===(scene.kind==='warehouse'?'box':'chair'));
 const a=targets[0],b=targets[1],anchor=next.objects.find(o=>o.id==='shelf-1');
 if(type==='target-moved'){if(a)a.pos=[-1.05,2.0];if(b)b.pos=[.25,-1.5];}
 if(type==='anchor-moved'&&anchor)anchor.pos=[2.45,2.2];
 if(type==='both-moved'){if(a)a.pos=[-1.0,1.6];if(b)b.pos=[.25,-1.5];if(anchor)anchor.pos=[2.3,-2.5];}
 if(type==='occluded'){next.objects.push(obj('screen-1','cabinet','临时隔板',[.1,-.52],[1.55,1.75,.24],'#718690'));}
 if(type==='removed'&&a)a.present=false;
 if(type==='random'){
  for(const o of [a,b,anchor].filter(Boolean)){if(rand()<.7)o.pos=[(rand()-.5)*5.8,(rand()-.5)*5.4];}
  if(rand()<.12&&a)a.present=false;
 }
 next.version=scene.version+1;return next;
}
function mentions(text) {
 const all=[];
 for(const [category,words] of Object.entries(ALIASES))for(const word of words){
  let start=0,i;while((i=text.indexOf(word,start))!==-1){all.push({category,index:i,length:word.length});start=i+word.length;}
 }
 all.sort((a,b)=>a.index-b.index||b.length-a.length);
 return all.filter((m,i)=>!all.slice(0,i).some(p=>p.index<=m.index&&p.index+p.length>=m.index+m.length));
}
export function parseQuery(input) {
 const text=String(input||'').trim().toLowerCase();if(!text)return {error:'请输入要寻找的物体和空间关系。'};
 if(text.length>300)return {error:'请将查询控制在 300 字以内。'};
 let relation;
 if(/之间|中间|between/.test(text))relation='between';
 else if(/左|left/.test(text))relation='left';else if(/右|right/.test(text))relation='right';
 else if(/前|front/.test(text))relation='front';else if(/后|behind/.test(text))relation='behind';
 else if(/附近|靠近|旁边|near|beside|next to/.test(text))relation='near';
 const ms=mentions(text);if(!ms.length)return {error:'未识别到物体类别。支持椅子、沙发、书柜、茶几、办公桌、箱子等。'};
 // “沙发和书柜之间的椅子” puts the target last; English “chair between…” puts it first.
 const relationIndex=text.search(/之间|中间|between|左|右|前|后|附近|靠近|旁边|near|beside|next to|left|right|front|behind/);
 const english=/\b(chair|box|sofa|shelf|desk|table|plant|lamp|cabinet|bench)\b/.test(text);
 const last=ms[ms.length-1],after=last.index>relationIndex;
 const target=relation&&after&&!english?last.category:ms[0].category;
 let targetMention=relation&&after&&!english?ms.length-1:0;
 const anchorMentions=ms.filter((_,i)=>i!==targetMention);
 const anchors=anchorMentions.map(m=>m.category);
 // A quantified category supplies two distinct instances, not one repeated object.
 if(relation==='between'&&anchors.length===1&&/(?:两|二|2|two)\s*(?:个|座|组|排)?\s*$/.test(text.slice(0,anchorMentions[0].index)))anchors.push(anchors[0]);
 if(relation==='between'&&anchors.length<2)return {error:'“之间”需要两个参照物，例如：找沙发和书柜之间的椅子。'};
 if(relation&&relation!=='between'&&!anchors.length)return {error:'请补充参照物，例如：找靠近茶几的椅子。'};
 const wanted=relation==='between'?anchors.slice(0,2):anchors.slice(0,1);
 return {text:input,target,relation:relation||'any',anchors:wanted,frame:'world-XZ',description:`${CATEGORY[target]} · ${relation?RELATIONS[relation]:'任意位置'}${wanted.length?' · '+wanted.map(a=>CATEGORY[a]).join(' / '):''}`};
}
export function betweenScore(p,a,b) {
 const dx=b[0]-a[0],dz=b[1]-a[1],len2=dx*dx+dz*dz;if(len2<.16)return {match:false,score:0,detail:'参照物重合，无法定义之间'};
 const t=((p[0]-a[0])*dx+(p[1]-a[1])*dz)/len2;
 const perpendicular=dist(p,[a[0]+t*dx,a[1]+t*dz]);
 const match=t>.13&&t<.87&&perpendicular<.82;
 return {match,score:match?Math.max(.1,1-perpendicular/.82):0,detail:`投影 t=${t.toFixed(2)} · 离中轴 ${perpendicular.toFixed(2)} m`,t,perpendicular};
}
function relationFor(query,target,anchors) {
 if(query.relation==='any')return {match:true,score:1,detail:'类别匹配'};
 if(query.relation==='between')return betweenScore(target.pos,anchors[0].pos,anchors[1].pos);
 const a=anchors[0],dx=target.pos[0]-a.pos[0],dz=target.pos[1]-a.pos[1],distance=dist(target.pos,a.pos);
 const match=query.relation==='near'?distance<2.1:query.relation==='left'?dx<-.25:query.relation==='right'?dx>.25:query.relation==='front'?dz>.25:dz<-.25;
 return {match,score:match?query.relation==='near'?1-distance/2.1:.85:0,detail:`距离 ${distance.toFixed(2)} m · ΔX ${dx.toFixed(2)} · ΔZ ${dz.toFixed(2)}`};
}
export function evaluateQuery(query,objects) {
 if(query.error)return {candidates:[],missing:[],matches:[]};
 const present=objects.filter(o=>o.present!==false);
 const targets=present.filter(o=>o.category===query.target);
 const anchorSets=query.anchors.map(a=>present.filter(o=>o.category===a));
 const missing=query.anchors.filter((_,i)=>!anchorSets[i].length);
 const combinations=[];
 if(!query.anchors.length)combinations.push([]);
 else if(query.anchors.length===1)anchorSets[0].forEach(a=>combinations.push([a]));
 else for(const a of anchorSets[0])for(const b of anchorSets[1])if(a.id!==b.id)combinations.push([a,b]);
 const candidates=targets.map(t=>{
  let best={match:false,score:0,detail:'缺少参照物',anchorIds:[]};
  for(const as of combinations){if(as.some(a=>a.id===t.id))continue;const value=relationFor(query,t,as);if(!best.anchorIds.length||value.score>best.score||(value.match&&!best.match))best={...value,anchorIds:as.map(a=>a.id)};}
  return {id:t.id,label:t.label,pos:t.pos,...best};
 });
 return {candidates,missing,matches:candidates.filter(c=>c.match).sort((a,b)=>b.score-a.score)};
}
export function pointInView(pos,height,view,fov=84,maxDistance=8.5) {
 const dx=pos[0]-view.pos[0],dz=pos[1]-view.pos[1],d=Math.hypot(dx,dz);if(d>maxDistance||d<.12)return false;
 const fx=view.look[0]-view.pos[0],fz=view.look[1]-view.pos[1],l=Math.hypot(fx,fz);
 const cos=(dx*fx+dz*fz)/(d*l);return cos>Math.cos(fov*Math.PI/360);
}
function boxIntersectsRay(origin,end,o) {
 const center=[o.pos[0],o.size[1]/2,o.pos[1]],half=[o.size[0]/2,o.size[1]/2,o.size[2]/2];
 let lo=0,hi=1;
 for(let k=0;k<3;k++){
  const delta=end[k]-origin[k];
  if(Math.abs(delta)<1e-8){if(origin[k]<center[k]-half[k]||origin[k]>center[k]+half[k])return false;}
  else {let a=(center[k]-half[k]-origin[k])/delta,b=(center[k]+half[k]-origin[k])/delta;if(a>b)[a,b]=[b,a];lo=Math.max(lo,a);hi=Math.min(hi,b);if(lo>hi)return false;}
 }
 return lo<.985&&hi>.015;
}
export function visibility(o,objects,view) {
 const points=[[0,0],[.35,0],[-.35,0],[0,.35],[0,-.35],[.25,.25],[-.25,-.25]];
 let visible=0;const origin=[view.pos[0],1.6,view.pos[1]];
 for(const [x,z] of points){const p=[o.pos[0]+x*o.size[0],o.pos[1]+z*o.size[2]];
  if(!pointInView(p,o.size[1]*.7,view))continue;
  const end=[p[0],Math.min(o.size[1]*.8,1.35),p[1]];
  if(!objects.some(b=>b.id!==o.id&&b.present!==false&&boxIntersectsRay(origin,end,b)))visible++;
 }
 return visible/points.length;
}
export function sense(world,view,step) {
 // Oracle instance identities emulate perfect association; no VLM is connected.
 return world.objects.filter(o=>o.present!==false).map(o=>({object:o,fraction:visibility(o,world.objects,view)})).filter(r=>r.fraction>=2/7).map(r=>({id:r.object.id,category:r.object.category,label:r.object.label,pos:[...r.object.pos],size:[...r.object.size],fraction:r.fraction,step,viewId:view.id}));
}
export function createSession(memory,query,strategy='joint',budget=4,seed=2026) {
 return {schema:'relverify3d.run.v1',version:VERSION,query:clone(query),strategy,budget,seed,steps:[],used:[],beliefs:memory.objects.filter(o=>o.present!==false).map(o=>({...clone(o),status:'memory',lastSeen:0})),coverage:[],memoryVersion:memory.version,status:'ready',createdAt:new Date().toISOString()};
}
const CELLS=Array.from({length:49},(_,i)=>[-3+(i%7),-3+Math.floor(i/7)]);
export function chooseView(session) {
 const views=VIEWS.filter(v=>!session.used.includes(v.id));if(!views.length)return null;
 const rand=seededRandom(session.seed+session.steps.length*173);
 const query=session.query,relevant=session.beliefs.filter(o=>o.category===query.target||query.anchors.includes(o.category));
 const ranking=views.map(view=>{
  let gain=0;const reasons=[];
  for(const o of relevant){if(o.status==='seen')continue;if(session.strategy==='target'&&o.category!==query.target)continue;
   const expected=visibility(o,session.beliefs,view);const weight=o.category===query.target?1:1.35;
   gain+=expected*weight; if(expected>=2/7)reasons.push(o.label);
  }
  const newCells=CELLS.filter((p,i)=>!session.coverage.includes(i)&&pointInView(p,.5,view)).length;
  const base= session.steps.length?VIEWS.find(v=>v.id===session.used.at(-1)).pos:[0,3.5];
  const cost=dist(base,view.pos);
  const score=session.strategy==='random'?rand():session.strategy==='coverage'?newCells:gain*3+newCells*.06-cost*.025;
  return {view,score,cost,newCells,reasons,expectedGain:gain};
 }).sort((a,b)=>b.score-a.score);
 return {...ranking[0],ranking};
}
export function advanceSession(session,world,forcedViewId=null) {
 if(session.steps.length>=session.budget||session.strategy==='stale')return session;
 const next=clone(session),chosen=forcedViewId?{view:VIEWS.find(v=>v.id===forcedViewId),score:0,reasons:['手动观察'],expectedGain:0}:chooseView(session);
 if(!chosen?.view)return session;
 if(next.used.includes(chosen.view.id))return session;
 const step=next.steps.length+1,observations=sense(world,chosen.view,step);
 for(const observation of observations){const b=next.beliefs.find(b=>b.id===observation.id);
  if(b){b.pos=observation.pos;b.size=observation.size;b.status='seen';b.lastSeen=step;b.viewId=chosen.view.id;b.fraction=observation.fraction;}
  else next.beliefs.push({...observation,present:true,status:'seen',lastSeen:step});
 }
 const observedIds=observations.map(o=>o.id);
 const changes=observations.filter(o=>{const prior=session.beliefs.find(b=>b.id===o.id);return prior&&dist(prior.pos,o.pos)>.05;}).map(o=>({id:o.id,label:o.label,from:session.beliefs.find(b=>b.id===o.id).pos,to:o.pos}));
 CELLS.forEach((p,i)=>{if(pointInView(p,.5,chosen.view)&&!next.coverage.includes(i))next.coverage.push(i);});
 next.used.push(chosen.view.id);next.steps.push({index:step,viewId:chosen.view.id,view:chosen.view,observations,observedIds,changes,reason:chosen.reasons.join('、')||'扩展尚未观察的区域',score:chosen.score,expectedGain:chosen.expectedGain,beliefs:clone(next.beliefs)});
 next.status='running';const result=conclude(next);if(result.status==='verified'||result.status==='ambiguous'||result.status==='no-match')next.status='finished';else if(step===next.budget)next.status='exhausted';
 return next;
}
export function conclude(session) {
 const result=evaluateQuery(session.query,session.beliefs);
 const dependencies=session.beliefs.filter(o=>o.category===session.query.target||session.query.anchors.includes(o.category));
 const fresh=dependencies.filter(o=>o.status==='seen'),unseen=dependencies.filter(o=>o.status!=='seen');
 const evidence=dependencies.length?fresh.length/dependencies.length:0;
 const selected=result.matches[0]||null;
 const fullyObserved=unseen.length===0&&dependencies.length>0&&!result.missing.length;
 let status='inconclusive',label='等待新观察';
 if(fullyObserved){status=result.matches.length===1?'verified':result.matches.length>1?'ambiguous':'no-match';label=status==='verified'?'关系已复核':status==='ambiguous'?'存在多个符合对象':'已观察对象中无匹配';}
 else if(session.steps.length)label='证据仍不完整';
 if(session.strategy==='stale'){status='stale';label='旧地图预测';}
 return {...result,selected,status,label,evidence,fresh: fresh.map(o=>o.id),unseen:unseen.map(o=>o.id),dependencyCount:dependencies.length,canClaimUnique:status==='verified',note:result.missing.length?'地图未提供参照物实例：'+result.missing.map(c=>CATEGORY[c]).join('、'):status==='no-match'?'仅限地图中已知实例，不构成全空间不存在证明。':unseen.length?'仍未复核：'+unseen.map(o=>o.label).join('、'):'已知候选与参照物均有本次模拟观察。'};
}
export function runEpisode(memory,world,query,strategy,budget,seed=2026) {
 let run=createSession(memory,query,strategy,budget,seed);
 for(let i=0;i<budget&&strategy!=='stale';i++) {run=advanceSession(run,world);if(shouldStop(run))break;}
 const truth=evaluateQuery(query,world.objects),pred=evaluateQuery(query,run.beliefs);
 const answer=pred.matches[0]?.id||null,truthIds=truth.matches.map(o=>o.id),outcome=conclude(run);
 const correct=truthIds.length===0?answer===null:truthIds.includes(answer);
 // Separate native decision behavior from a common evidence gate for fair comparison.
 const nativeAnswered=strategy==='joint'?outcome.status==='verified':answer!==null;
 const answered=outcome.status==='verified';
 return {metricVersion:RELATION_METRIC_VERSION,run,truthIds,answer,correct,answered,acceptedCorrect:answered&&correct,nativeAnswered,nativeAcceptedCorrect:nativeAnswered&&correct,steps:run.steps.length,travel:run.steps.reduce((sum,s,i)=>sum+dist(i?run.steps[i-1].view.pos:[0,3.5],s.view.pos),0),outcome:outcome.status};
}
export function shouldStop(run){
 if(run.strategy==='stale')return true;
 if(run.strategy==='target'){const targets=run.beliefs.filter(o=>o.category===run.query.target);return targets.length>0&&targets.every(o=>o.status==='seen');}
 return ['verified','ambiguous','no-match'].includes(conclude(run).status);
}
export async function benchmark({episodes=60,budget=4,seed=2026,kind='living',onProgress}={}) {
 const memory=createScene(kind);const query=parseQuery(kind==='office'?'找办公桌和书柜之间的椅子':kind==='warehouse'?'找两个货架之间的箱子':'找沙发和书柜之间的椅子');
 if(query.error)throw new Error(query.error);
 const records=[],types=['stable','target-moved','anchor-moved','both-moved','occluded','random'];
 for(let e=0;e<episodes;e++){
  const type=types[e%types.length],world=mutateScenario(memory,type,seed+e*97);
  for(const strategy of Object.keys(STRATEGIES)){const r=runEpisode(memory,world,query,strategy,budget,seed+e*97);records.push({episode:e+1,seed:seed+e*97,scenario:type,strategy,truthIds:r.truthIds.join('|'),answer:r.answer||'',correct:r.correct,answered:r.answered,acceptedCorrect:r.acceptedCorrect,nativeAnswered:r.nativeAnswered,nativeAcceptedCorrect:r.nativeAcceptedCorrect,steps:r.steps,travel:r.travel,outcome:r.outcome});}
  if(e%8===0){onProgress?.((e+1)/episodes);await new Promise(resolve=>setTimeout(resolve,0));}
 }
 const summary=Object.keys(STRATEGIES).map(strategy=>{
  const rs=records.filter(r=>r.strategy===strategy),accepted=rs.filter(r=>r.answered),p=rs.filter(r=>r.correct).length/rs.length;
  return {strategy,label:STRATEGIES[strategy],episodes:rs.length,accuracy:p,predictionAccuracy:p,nativeAcceptance:rs.filter(r=>r.nativeAnswered).length/rs.length,acceptance:accepted.length/rs.length,selectiveAccuracy:accepted.length?accepted.filter(r=>r.correct).length/accepted.length:null,success:rs.filter(r=>r.acceptedCorrect).length/rs.length,avgViews:rs.reduce((s,r)=>s+r.steps,0)/rs.length,avgTravel:rs.reduce((s,r)=>s+r.travel,0)/rs.length,ci:wilson(rs.filter(r=>r.correct).length,rs.length)};
 });
 return {schema:'relverify3d.benchmark.v2',version:VERSION,metricVersion:RELATION_METRIC_VERSION,acceptanceRule:'All strategies require complete fresh evidence and exactly one matching known instance. Candidate prediction accuracy is reported separately; native decisions are retained for ablation.',createdAt:new Date().toISOString(),config:{episodes,budget,seed,kind},provenance:'controlled-synthetic',sensor:'84° horizontal FOV, 8.5 m range, 7 AABB occlusion rays; oracle instance association',query,summary,records};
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
 return {schema:'relverify3d.scene.v1',name:String(data.name||'导入场景').slice(0,80),kind:['living','office','warehouse'].includes(data.kind)?data.kind:'living',room:{width:8,depth:8},objects,provenance:'user-authored',version:1};
}
export function toCSV(records){if(!records.length)return'';const keys=Object.keys(records[0]);const cell=v=>'"'+String(v??'').replaceAll('"','""')+'"';return'\uFEFF'+keys.map(cell).join(',')+'\r\n'+records.map(r=>keys.map(k=>cell(r[k])).join(',')).join('\r\n');}
