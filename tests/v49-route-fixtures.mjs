// Synthetic cross-aisles. Each dividing wall touches both room boundaries;
// the only crossing is its aperture. A constructive witness joins the apertures.
import {makeWorld} from '../dist/mission-engine.js';

export function aisleFixture(seed, {closed = false, bays, reported = false} = {}) {
  let state = seed + 91;
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2**32);
  const count = reported ? 2 : bays ?? 2 + seed % 4;
  const spacing = reported ? 3 : 2.45 + random() * 1.5;
  const halfX = reported ? 5 : ((count-1)*spacing)/2 + 3.15;
  const halfZ = reported ? 5 : 5.45;
  const margin = reported ? .12 : [.08,.12,.17,.21][seed % 4];
  const radius = .34, r = radius + margin;
  const w = makeWorld('warehouse', 'robot');
  Object.assign(w,{size:[2*halfX,2*halfZ],height:5,gridResolution:1,obstacles:[],
    dynamic:{enabled:false},start:[reported ? -3.6 : -halfX+1,.35,2.1],operations:null});
  const goal = [reported ? 3.8 : halfX-1,.35,-2];
  const witness = [w.start];
  for (let i = 0; i < count; i++) {
    const x = (i-(count-1)/2)*spacing;
    const z = (i%2 ? 1 : -1) * (reported ? 1 : .65 + 1.1*random());
    const depth = reported ? .28 : .21 + .48*random();
    const width = reported ? .97 : 2*r + .008 + random()*.13;
    const actualWidth = closed && i === Math.floor(count/2) ? 2*r-.016 : width;
    const lower = z-actualWidth/2, upper = z+actualWidth/2;
    w.obstacles.push({id:'wall-'+i+'-a',x,z:(lower-halfZ)/2,sx:depth,sz:lower+halfZ,h:2},
      {id:'wall-'+i+'-b',x,z:(upper+halfZ)/2,sx:depth,sz:halfZ-upper,h:2});
    witness.push([x-depth/2-r,.35,z],[x+depth/2+r,.35,z]);
  }
  witness.push(goal);
  if (!reported && seed%2) {
    w.size.reverse();for (const p of witness) p.reverse();
    w.obstacles = w.obstacles.map(o=>({...o,x:o.z,z:o.x,sx:o.sz,sz:o.sx}));
  }
  if (!reported && seed%3===0) witness.reverse();
  w.start = witness[0];
  w.goals = [{id:'dock',name:'转运位',pos:witness.at(-1)}];
  return {w,margin,radius,witness};
}

function pointSegment(p,a,b) {
  const dx=b[0]-a[0], dz=b[1]-a[1], den=dx*dx+dz*dz;
  const t=den ? Math.min(1,Math.max(0,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/den)) : 0;
  return Math.hypot(p[0]-a[0]-dx*t,p[1]-a[1]-dz*t);
}

// Independent 2D oracle: Liang–Barsky clipping for penetration and closest
// endpoint/corner projections for two disjoint convex sets.
function distanceToBox(a,b,o) {
  const lo=[o.x-o.sx/2,o.z-o.sz/2],hi=[o.x+o.sx/2,o.z+o.sz/2];
  let enter=0,leave=1, possible=true;
  for(let i=0;i<2;i++){
    const delta=b[i]-a[i];
    if(delta===0){if(a[i]<lo[i]||a[i]>hi[i])possible=false;continue;}
    const t0=(lo[i]-a[i])/delta, t1=(hi[i]-a[i])/delta;
    enter=Math.max(enter,Math.min(t0,t1));leave=Math.min(leave,Math.max(t0,t1));
  }
  if(possible && enter<=leave)return 0;
  const gap=p=>Math.hypot(...p.map((x,i)=>Math.max(lo[i]-x,0,x-hi[i])));
  let best=Math.min(gap(a),gap(b));
  for(const x of [lo[0],hi[0]])for(const z of [lo[1],hi[1]])
    best=Math.min(best,pointSegment([x,z],a,b));
  return best;
}

export function routeGap(w,path,radius) {
  let minimum=Infinity;
  for(let i=1;i<path.length;i++){
    const a=[path[i-1][0],path[i-1][2]], b=[path[i][0],path[i][2]];
    for(const p of [a,b])minimum=Math.min(minimum,w.size[0]/2-Math.abs(p[0]),w.size[1]/2-Math.abs(p[1]));
    for(const o of w.obstacles)minimum=Math.min(minimum,distanceToBox(a,b,o));
  }
  return minimum-radius;
}
