// A ground robot crossing a separating plane must find a transverse coordinate
// on that plane outside every inflated obstacle and within the room boundaries.
import {DEVICES} from './mission-engine.js';

const MAX_FIXTURES = 96;

function coveringChain(intervals, half) {
  intervals.sort((a,b)=>a.low-b.low || b.high-a.high || a.index-b.index);
  let edge=-half, i=0;
  const selected=[];
  while(edge<half){
    let furthest=edge, chosen;
    while(i<intervals.length && intervals[i].low<=edge){
      const interval=intervals[i++];
      if(interval.high>furthest){furthest=interval.high;chosen=interval.index;}
    }
    if(chosen===undefined)return null;
    selected.push(chosen);
    edge=furthest;
  }
  return selected;
}

/** Sufficient static blockage certificate for ground discs against the model's
 * axis-aligned proxies. A missing certificate leaves connectivity undetermined. */
export function sectionBarrier(world, goal, margin) {
  if (!['robot','car'].includes(world.device) || world.obstacles.length<2 ||
      world.obstacles.length>MAX_FIXTURES) return null;
  const radius=(world.device==='robot' && world.kind==='barn' ? .14 : DEVICES[world.device].radius)+margin;
  // Shrink the forbidden set only. A centre exactly tangent to a fixture or the
  // room wall is admissible and must never disappear through rounding.
  const inner=radius-1e-9;
  if(!(inner>0))return null;
  for (const axis of [0,2]) {
    const x=axis===0, half=world.size[x?1:0]/2-radius;
    if(half<=0)continue;
    const from=Math.min(world.start[axis],goal[axis]), to=Math.max(world.start[axis],goal[axis]);
    if(from===to)continue;
    const slabs=world.obstacles.map((o,index)=>{
      const a=x?o.x:o.z, b=x?o.z:o.x, da=(x?o.sx:o.sz)/2, db=(x?o.sz:o.sx)/2;
      return {low:a-da, high:a+da, left:b-db, right:b+db, index};
    });
    // Test fixture faces and midplanes between consecutive faces. This covers
    // staggered fence segments as well as a split wall in a common slab.
    const cuts=[...new Set(slabs.flatMap(s=>[s.low,s.high]))].sort((a,b)=>a-b);
    const planes=[];
    for(let i=0;i<cuts.length;i++){
      planes.push(cuts[i]);
      if(i+1<cuts.length)planes.push((cuts[i]+cuts[i+1])/2);
    }
    for(const plane of planes){
      if(plane<=from || plane>=to)continue;
      const intervals=[];
      for(const slab of slabs){
        const d=Math.max(0,slab.low-plane,plane-slab.high);
        if(d>=inner)continue;
        const extension=Math.sqrt((inner-d)*(inner+d));
        intervals.push({low:slab.left-extension,high:slab.right+extension,index:slab.index});
      }
      const chain=coveringChain(intervals,half);
      if(chain && chain.length>=2)return {kind:'section-barrier',axis:x?'X':'Z',plane_m:plane,
        obstacles:chain.map(obstacleIndex=>({id:world.obstacles[obstacleIndex].id??null,obstacleIndex}))};
    }
  }
  return null;
}
