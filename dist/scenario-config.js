import { makeWorld, armAction } from './mission-engine.js';
import { applyIndustrialOperations } from './industrial-operations.js';

export const FACILITIES = {
  crossdock: {name:'越库分拨站', domain:'warehouse', layout:'industrial-v1'},
  returns: {name:'逆向物流返检库', domain:'warehouse', layout:'industrial-v1'},
  assembly: {name:'混流装配岛', domain:'factory', layout:'industrial-v1'},
  metrology: {name:'计量与工装车间', domain:'factory', layout:'industrial-v1'},
  'inverter-yard': {name:'逆变器与储能服务区', domain:'solar', layout:'legacy'},
  'parcel-depot': {name:'园区分拨车场', domain:'campus', layout:'legacy'},
};

// All facility equipment uses the same positive-volume solids for picking,
// collision checks, rendering, preflight and the recorded world snapshot.
function configureFacility(world, key) {
  if (!key) return;
  const spec = FACILITIES[key];
  if (!Object.hasOwn(FACILITIES, key) || spec.domain !== world.kind || spec.layout !== world.layout)
    throw Object.assign(new Error('该设施布置与当前场景或布局不匹配'), {status:422, code:'INVALID_FACILITY'});
  const station = (id, type, x, z, sx, sz, h) => world.obstacles.push({id, name:id, type, x,z,sx,sz,h});
  const zone = (id,name,x,z,sx,sz) => ({id,name,center:[x,z],size:[sx,sz]});
  const stops = {
    crossdock: [['西线接货',-16,-6],['东线接货',16,-6],['汇流交接',0,0]],
    returns: [['隔离库接件',-15,-6],['开箱复核',-12,6],['样本柜交接',9,8]],
    assembly: [['备料站',-18,10.5],['装配岛',3.5,-5.4],['出线点',18,-12.5]],
    metrology: [['量具柜',-7,4.2],['准备台',-12,6.2],['测量单元',3.6,-6.2]],
    'inverter-yard': [['西组逆变器',.9,.4],['东组逆变器',13.2,.4],['舱间通道',7,7]],
    'parcel-depot': [['西侧集货',-12,-24],['东门交接',28,-24],['北侧站',28,22]],
  };
  world.goals = stops[key].map(([name,x,z],i) => ({
    id:'T'+(i+1), name, pos:[x, world.device === 'drone' ? 3.2 : world.start[1], z],
  }));
  world.name = spec.name;
  world.source += ' · ' + spec.name;
  if (key === 'crossdock') {
    world.obstacles = world.obstacles.filter(o => !['rack','conveyor'].includes(o.type));
    for (const x of [-12,0,12]) {
      station('入货滚筒线 '+x,'conveyor',x,-6,6,1.8,1.1);
      station('分道缓冲线 '+x,'conveyor',x,3,5,1.5,.95);
      station('周转笼位 '+x,'rack',x+2,6.8,2,2.4,2.8);
    }
    world.zones = [zone('IN','卸货缓冲',0,-7,34,5),zone('SORT','越库分道',0,4,34,8),zone('OUT','重组交接',-4,11,24,5)];
  } else if (key === 'returns') {
    world.obstacles = world.obstacles.filter(o => o.type !== 'rack');
    for (const x of [-12,-4,4,12]) {
      station('隔离退件架 '+x,'rack',x,-6,3.2,4.4,3.7);
      station('开箱检验台 '+x,'packing',x,4,3,2,2);
    }
    station('复检样本柜','cabinet',7,8,1.6,1.5,1.9);
    world.zones = [zone('HOLD','退件隔离',0,-6,32,8),zone('CHECK','开箱复核',0,4,32,5),zone('REPACK','重新包装',-4,11,24,5)];
  } else if (key === 'assembly') {
    world.obstacles = world.obstacles.filter(o => o.type !== 'machine');
    for (const x of [-12,-1,10]) {
      station('装配岛 '+x,'machine',x,-5.4,4.6,4,3);
      station('线边齐套架 '+x,'rack',x,3.2,3.2,4.2,3.6);
    }
    station('成品汇流线','conveyor',6,8,8,1.4,1.1);
    world.zones = [zone('LINE','并行装配岛',0,-5,33,6),zone('KITS','线边齐套',0,3,33,6),zone('QA','终检工段',0,11,34,4)];
  } else if (key === 'metrology') {
    world.obstacles = world.obstacles.filter(o => !['machine','conveyor'].includes(o.type));
    for (const x of [-12,0,12]) {
      station('测量单元 '+x,'machine',x,-6.2,4.8,4,3.1);
      station('校准工装 '+x,'packing',x,3.8,3.6,2.4,1.9);
      station('量具保管柜 '+x,'cabinet',x+3.4,4.2,1.2,1.2,2);
    }
    world.zones = [zone('MEASURE','测量单元区',0,-6,34,7),zone('GAUGE','量具准备区',0,4,35,6),zone('QC','结果交接区',0,11,34,4)];
  } else if (key === 'inverter-yard') {
    world.obstacles = world.obstacles.filter(o => !(o.type === 'solar' && o.x > 0 && o.z > 0));
    for (const x of [3,11]) {
      station('储能设备舱 '+x,'building',x,7,4.2,6.5,3.5);
      station('逆变设备 '+x,'cabinet',x,0.4,2,1.8,2.4);
    }
    world.zones = [zone('ARRAY','发电阵列',-10,1,18,26),zone('PCS','功率转换区',8,4,18,18)];
  } else if (key === 'parcel-depot') {
    world.obstacles = world.obstacles.filter(o => o.id !== '物流中心');
    for (const x of [1,12]) {
      station('分拨作业棚 '+x,'building',x,-7,6,12,5.5);
      station('转运物料区 '+x,'pallet',x,-16,3,3.2,1.8);
    }
    world.zones = [zone('DOCK','分拨作业区',6,-8,23,24),zone('ROAD','东西交接道',0,22,72,7)];
  }
}


/** Validate process constraints before the preview or worker starts. */
export function validateWorkflow(goals, device) {
  const invalid = message => { throw Object.assign(new Error(message), {status:422, code:'INVALID_WORKFLOW'}); };
  if (!goals.some(g => g.after || g.action)) return;
  const ids = new Set(goals.map(g => g.id)), done = new Set();
  if (ids.size !== goals.length) invalid('工序任务点 ID 重复');
  for (const goal of goals) {
    const after = goal.after ?? [];
    if (!Array.isArray(after) || new Set(after).size !== after.length ||
        after.some(id => !ids.has(id) || id === goal.id)) invalid(goal.name + ' 的前置任务无效');
    if (device === 'arm' && after.some(id => !done.has(id))) invalid('机械臂按录入顺序执行，请将前置任务排在前面');
    if (goal.action && (device !== 'arm' || !['pick','place','inspect'].includes(goal.action)))
      invalid('夹持动作仅适用于机械臂的取件、放件与停姿');
    done.add(goal.id);
  }
  done.clear();
  for (let pass = 0; pass < goals.length; pass++) {
    const previous = done.size;
    for (const goal of goals)
      if (!goal.after || goal.after.every(id => done.has(id))) done.add(goal.id);
    if (done.size === goals.length) break;
    if (done.size === previous) invalid('任务前置条件存在循环');
  }
  if (device === 'arm' && goals.some(g => g.action)) {
    let carrying = false, resting = null;
    for (const goal of goals) {
      const action = armAction(goal);
      if (action === 'pick') {
        if (carrying || (resting && resting.some((v,i) => Math.abs(v-goal.pos[i]) > 1e-6)))
          invalid('再次取件必须回到单个零件的上次放置位置');
        carrying = true;
      } else if (action === 'place') {
        if (!carrying) invalid('放件前必须先取件');
        carrying = false;
        resting = goal.pos;
      }
    }
    if (carrying) invalid('完整取放工序需要终点放件');
  }
}

/** One construction path for local preview, preflight, persistence and replay. */
export function configuredWorld(config, map = null, snapshot = null) {
  const world = makeWorld(config.domain, config.device, config.domain === 'barn' ? map : null, config.layout || 'legacy');
  configureFacility(world, config.facility);
  if (config.goals) {
    for (const g of config.goals) {
      if (g.service_s !== undefined && (config.device==='arm' || !Number.isFinite(g.service_s) || g.service_s<0 || g.service_s>120))
        throw Object.assign(Error('移动设备单站作业时长须在 0 至 120 秒之间。'),{status:422,code:'INVALID_SERVICE_DURATION'});
    }
    validateWorkflow(config.goals, config.device);
    world.goals = structuredClone(config.goals);
  }
  world.dynamic.enabled = !!config.dynamic && !['workcell', 'barn'].includes(config.domain);
  applyIndustrialOperations(world, config.operationProfile || 'baseline');
  // Modern replays render recorded geometry/rules rather than current presets.
  if (snapshot?.obstacles) {
    for (const key of ['size', 'height', 'layout', 'obstacles', 'zones', 'operations', 'dynamic', 'start', 'goals', 'gridResolution'])
      if (Object.hasOwn(snapshot, key)) world[key] = structuredClone(snapshot[key]);
  }
  return world;
}
