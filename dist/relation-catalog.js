// Each layout is a synthetic 8 × 8 m work cell. Positions are X/Z in metres.
// Paint represents a floor footprint and is intentionally non-occluding.
export const RELATION_SCENE_NAMES = Object.freeze({
  living:'日光客厅',office:'共享办公室',warehouse:'仓储工作区',
  receiving:'收货与验收月台',coldstore:'冷链交接间',assembly:'装配备料岛',
  pumpbay:'泵房检修单元',concourse:'车站服务前厅',baggage:'行李分拣单元',metrology:'精密计量室',
});
const items = (rows) => rows.map(([id,category,label,x,z,w,h,d,color,rotation=0]) =>
  ({id,category,label,pos:[x,z],size:[w,h,d],color,rotation,present:true}));
export function relationLayout(kind) {
  // Object footprints include the complete mobile or fixed assembly.
  const steel='#718396',blue='#6689aa',amber='#c29156',teal='#669696',paint='#8caec2',gray='#acb6be',green='#92ad96';
  switch (kind) {
    case 'receiving': return items([
      ['bay','zone','待验区',-1.4,-1.35,2.45,.032,2.05,paint],['p1','pallet','冷件托盘',-1.6,-1.45,1.05,.28,.8,amber,.16],
      ['p2','pallet','越线托盘',-.14,-.9,.95,.3,.78,amber,-.18],['belt','conveyor','入库辊道',2,-1.2,1.05,.86,2.3,steel],
      ['c1','cart','验收料车',1.05,-1.4,.62,.98,.82,teal],['c2','cart','返空料车',1.7,1.5,.7,1.1,.86,blue],
      ['dock1','bollard','左防撞柱',-2.35,1.75,.22,.95,.22,amber],['dock2','bollard','右防撞柱',-.55,1.75,.22,.95,.22,amber],
      ['bin','bin','周转箱',-1.45,1.63,.58,.52,.5,green],['terminal','kiosk','签收终端',-2.95,.22,.62,1.45,.45,blue],
    ]);
    case 'coldstore': return items([
      ['zone','zone','冷链交接区',.45,-1.7,2.5,.032,1.6,paint,.1],['b1','bin','已复温周转箱',.35,-1.7,.68,.55,.55,green],
      ['b2','bin','候检周转箱',1.15,1.5,.7,.55,.55,blue],['cold','cabinet','保温柜',-2.05,-1.65,1.25,1.7,.85,gray],
      ['c1','cart','接驳料车',-1.05,-1.55,.56,.98,.82,teal],['c2','cart','清洗料车',2.65,.25,.68,.98,.84,blue],
      ['desk','desk','登记台',-1.4,1.45,1.4,.9,.8,amber],['rack','shelf','保温罩货架',2.65,-2.05,.95,1.9,.65,steel],
      ['logger','instrument','温度记录仪',-.15,.4,.48,1.28,.45,gray],
    ]);
    case 'assembly': return items([
      ['line','conveyor','上线辊道',1.95,-.85,.92,.85,2.65,steel],['zone','zone','配套区',-.85,-1.25,1.9,.032,2.1,paint,-.28],
      ['bin1','bin','紧固件周转箱',-.75,-1.25,.65,.45,.5,green,-.28],['bin2','bin','退料周转箱',-2.65,.85,.75,.52,.6,blue],
      ['cart1','cart','上线料车',1.12,-1,.62,1.18,.85,amber],['cart2','cart','工具料车',-.4,1.6,.7,.94,.8,teal],
      ['table','desk','装配工作台',-2.6,-1.55,1.4,.9,.82,gray],['cab','cabinet','扭矩工具柜',1.8,2.15,.88,1.45,.55,steel],
      ['met','instrument','扭矩校核仪',.7,.48,.38,1,.46,blue],
    ]);
    case 'pumpbay': return items([
      ['pump1','pump','循环泵 A',-2.05,-1.4,1.26,1.08,.78,teal],['pump2','pump','循环泵 B',1.15,-1.4,1.26,1.08,.78,teal],
      ['instrument','instrument','压差仪',-.45,-1.35,.42,1.45,.38,blue],['zone','zone','检修边界',1.55,1.38,2.25,.032,1.55,paint],
      ['c1','cart','检修料车',.47,1.3,.62,.95,.74,amber],['c2','cart','清洁料车',-2.15,.85,.6,.95,.78,teal],
      ['cab','cabinet','控制柜',-1.2,2.7,1.1,1.8,.6,gray],['bin','bin','备件周转箱',2.35,-.4,.55,.46,.48,green],
      ['post','bollard','管道防撞柱',2.4,-2.32,.22,.9,.22,amber],
    ]);
    case 'concourse': return items([
      ['k1','kiosk','西侧自助终端',-2,-1.65,.77,1.65,.65,blue],['k2','kiosk','东侧自助终端',1.8,-1.65,.77,1.65,.65,blue],
      ['bench','bench','候乘长凳',-.1,-1.62,1.45,.48,.52,amber],['zone','zone','无障碍等候区',1.65,1.45,1.65,.032,1.9,paint],
      ['c1','cart','服务料车',2.39,1.48,.63,.99,.83,teal],['c2','cart','清洁料车',-2.25,1.05,.61,.92,.8,green],
      ['post1','bollard','导流柱 A',-.94,.55,.24,.95,.24,amber],['post2','bollard','导流柱 B',.35,.55,.24,.95,.24,amber],
      ['cab','cabinet','应急用品柜',-2.7,-.25,.71,1.5,.48,gray],
    ]);
    case 'baggage': return items([
      ['b1','conveyor','主分拣带',-2.1,-1.22,.85,.82,2.7,steel],['b2','conveyor','复核输送机',1.95,-1.15,.85,.82,2.26,steel],
      ['bin1','bin','转运周转箱',-.05,-1.25,.7,.5,.62,green],['bin2','bin','空周转箱',2.62,1.45,.72,.5,.6,gray],
      ['zone','zone','人工复核区',-.55,1.6,2.15,.032,1.3,paint,.16],['cart1','cart','复核料车',-.55,1.6,.63,1.02,.82,amber,.16],
      ['cart2','cart','取件料车',-1.25,-.4,.63,.98,.8,blue],['station','kiosk','行李查询终端',1.45,.65,.52,1.46,.48,blue],
      ['post','bollard','端头防撞柱',-2.7,.55,.23,.9,.23,amber],
    ]);
    case 'metrology': return items([
      ['bench1','desk','检测工作台 A',-2,-1.68,1.55,.92,.78,steel],['bench2','desk','检测工作台 B',1.85,-1.68,1.55,.92,.78,steel],
      ['gauge','instrument','立柱量仪',-.15,-1.65,.61,1.52,.52,gray],['zone','zone','样品交接区',-.8,1.5,1.85,.032,1.25,paint,-.18],
      ['bin1','bin','送检周转箱',-.8,1.5,.55,.42,.48,green],['bin2','bin','留样周转箱',.13,1.65,.6,.45,.48,blue,-.18],
      ['cart','cart','防振料车',1.33,-.52,.68,.86,.72,teal],['cab','cabinet','基准件柜',2.62,1.5,.98,1.65,.55,gray],
      ['terminal','kiosk','读数终端',-2.65,.45,.48,1.25,.42,blue],
    ]);
    default: return null;
  }
}

// Scenario specifics are explicit to keep author intent and geometry reviewable.
const tasks=[
 ['receiving','intake','到货托盘收线','找完全位于标线区内的托盘','区分完整入区和仅跨过边线的托盘。','none',4],
 ['receiving','encroach','验收区越线盘点','找与标线区部分重叠的托盘','检查外廓跨线情况，托盘中心位置不足以决定是否合规。','none',4],
 ['receiving','rollers','辊道旁最小间隔','找与输送机净距不足 0.3 米的料车','复测料车外边缘与入库辊道之间的平面净距。','none',3],
 ['receiving','bollards','防撞柱间物料复核','找两个防撞柱之间的周转箱','用两柱的连线验证周转箱是否进入通道中段。','occluded',5],
 ['receiving','lost','撤走托盘后的库存依据','找完全位于标线区内的托盘','已知托盘被撤走，检查能否凭剩余对象宣布唯一。','removed',6],
 ['coldstore','handoff','冷链箱交接边界','找完全位于标线区内的周转箱','两只箱体相似，核验交接区域内的完整占地。','none',4],
 ['coldstore','door','保温柜前通道','找与储物柜净距不足 0.25 米的料车','检验靠柜料车的最近边缘是否超过通道阈值。','none',4],
 ['coldstore','logger','温度记录仪视线','找储物柜和货架之间的仪表','临时遮挡后从其他视点核验参照物和仪表。','occluded',3],
 ['coldstore','recheck','交接箱调位复核','找完全位于标线区内的周转箱','调换箱位后重新确认交接身份，比较旧地图与当前观察。','target-moved',5],
 ['assembly','kit','配套工位收料','找完全位于标线区内的周转箱','在旋转标线内核验料箱四角，识别完整收料。','none',3],
 ['assembly','feed','供料车移位复查','找与输送机净距不足 0.25 米的料车','供料车调位后，保存辊道间隙的重新测量。','target-moved',5],
 ['assembly','height','工作台与料车顶高','找顶部高于工作台的料车','按对象包络顶面标高筛选料车，保留多个候选的可能。','none',4],
 ['assembly','bench','退料通道方位','找工作台右侧的周转箱','用房间 X 轴校核工位侧向位置，不随相机旋转。','both-moved',4],
 ['pumpbay','gauge','双泵之间的压差表','找两个水泵之间的仪表','同时复核两台泵和压差仪，检查投影参数及偏轴距离。','none',3],
 ['pumpbay','boundary','检修边界侵入','找与标线区部分重叠的料车','检修区边缘可能被轮廓占用，比较完整包含与局部侵入。','none',4],
 ['pumpbay','remote','备件运输空间','找与储物柜净距至少 1.0 米的周转箱','用外廓距离复核远端备件箱是否跨过指定阈值。','occluded',4],
 ['pumpbay','blind','仪表缺失核验','找两个水泵之间的仪表','保留未见仪表的旧信念，核查观察预算耗尽时的结论。','removed',4],
 ['concourse','seating','终端之间的等候座位','找两个自助终端之间的长凳','现场复核两台终端和长凳的共线关系。','none',3],
 ['concourse','access','无障碍区边线检查','找与标线区部分重叠的料车','核验地面标线与服务车外廓的相交关系。','none',4],
 ['concourse','posts','导流柱与服务车间距','找与防撞柱净距不足 0.2 米的料车','要求逐个复核同类导流柱后再报告有无近距离目标。','none',5],
 ['concourse','counter','终端移动后的等候区','找两个自助终端之间的长凳','移动一个终端后再检查等候座位是否仍在两者之间。','anchor-moved',4],
 ['baggage','transfer','两段输送带间交接箱','找两个输送机之间的周转箱','分别采集两段输送带与候选箱，复核交接位置。','none',4],
 ['baggage','manual','人工复核区车辆','找完全位于标线区内的料车','旋转边界内的料车四角均须在区内。','none',3],
 ['baggage','distance','输送机与空车缓冲','找与自助终端净距至少 1.8 米的料车','根据最短包络距离核验远端车辆。','occluded',3],
 ['baggage','moved','复核区调车后的定位','找完全位于标线区内的料车','比较之前的待检位置与调车后观察到的占地。','target-moved',5],
 ['metrology','datum','双台基准量仪位置','找两个工作台之间的仪表','采集两工位及立柱量仪，核验工位基线上的投影。','none',3],
 ['metrology','sample','样品交接箱越线','找与标线区部分重叠的周转箱','用量具交接区实际旋转边界检验箱体跨线。','none',4],
 ['metrology','height','量仪顶高复核','找顶部高于工作台的仪表','检查立柱量仪与工作台的顶高差，以米报告结果。','occluded',4],
 ['receiving','buffer','托盘双项放行复核','找完全位于标线区内且与输送机净距至少 1.2 米的托盘','同一托盘必须完整收线，并留足到辊道的平面净距。逐项保存参照物和测量依据。','none',4],
 ['assembly','staged-clear','周转箱上线双条件','找完全位于标线区内且与工作台净距至少 0.5 米的周转箱','复核供料箱的区域归属及距工位边缘的缓冲。两个条件须落在同一个箱号上。','occluded',5],
 ['pumpbay','interlock','检修车边界与柜前净距','找与标线区部分重叠且与储物柜净距不足 0.35 米的料车','区分跨线车辆与占用柜前空间的车辆，避免把不同车辆的证据合并。','none',5],
 ['metrology','sample-clear','样品收件双项复核','找完全位于标线区内且与储物柜净距至少 1.5 米的周转箱','跨视点核验收样箱四角并保留最近柜边间隔，再决定可否放行。','target-moved',5],
 ['metrology','cab','精密柜防碰缓冲','找与储物柜净距不足 0.25 米的料车','短观察预算下检查是否已有足够依据排除近距离冲突。','none',1],
];
const procedure = {
 'compound':['追踪同一目标实例，观察两组参照物','分别记录两项几何量并取同一实例的交集'],
 'between':['观察两件不同的参照物','复核候选对象的投影与偏轴距离'],
 'inside':['观察标线四角和候选对象','逐件检查完整轮廓是否落在区域内'],
 'overlap':['观察区域及候选对象外廓','检查是否跨边且存在正面积交集'],
 'gap':['采集候选和参照物的新观察','比较最短外廓净距与任务阈值'],
 'height':['观察目标与参照物的顶面','比较记录尺寸并计算顶高差'],
 'direction':['在世界坐标中定位参照物','比较候选中心的有符号坐标差'],
};
export const RELATION_TASKS = tasks.map(([scene,id,title,query,brief,change,budget])=>{
 const key=query.includes('且')?'compound':query.includes('之间')?'between':query.includes('完全位于')?'inside':query.includes('部分重叠')?'overlap':query.includes('净距')?'gap':query.includes('顶部')?'height':'direction';
 return {id:'rel-'+scene+'-'+id,title,group:RELATION_SCENE_NAMES[scene],level:['removed','both-moved'].includes(change)||budget===1||key==='compound'?'挑战':change==='none'?'基础':'进阶',brief,steps:[...procedure[key],'按证据覆盖判断能否给出唯一结论'],config:{scene,query,change,budget,strategy:'joint',seed:2026}};
});
