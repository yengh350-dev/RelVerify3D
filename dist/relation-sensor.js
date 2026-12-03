// Metric, closed oriented boxes are the sensor's geometric proxies. Probe points
// lie inside the target. Compare the first surface hit, not the probe endpoint.
export const SENSOR_MODEL = 'oriented-first-hit-27-v1';
export const MIN_VISIBLE_FRACTION = 8 / 27;
export const SENSOR_DESCRIPTION = '84° horizontal FOV, 8.5 m horizontal range, camera height 1.6 m; 27 oriented-box probes, first surface hit, at least 8 visible; oracle instance association';
const EYE = 1.6, EPS = 1e-9, COS_HALF_FOV = Math.cos(42*Math.PI/180);
const OFFSETS = [-.4,0,.4], LEVELS = [.15,.5,.85];

export function pointInView(pos,height,view,fov=84,maxDistance=8.5) {
  const dx=pos[0]-view.pos[0], dz=pos[1]-view.pos[1], d=Math.hypot(dx,dz);
  if(d>maxDistance || d<.12)return false;
  const fx=view.look[0]-view.pos[0], fz=view.look[1]-view.pos[1];
  return (dx*fx+dz*fz)/(d*Math.hypot(fx,fz)) > (fov===84?COS_HALF_FOV:Math.cos(fov*Math.PI/360));
}

function boxFor(object,view) {
  const c=Math.cos(object.rotation||0),s=Math.sin(object.rotation||0);
  const dx=view.pos[0]-object.pos[0],dz=view.pos[1]-object.pos[1];
  return {object,c,s,ox:c*dx-s*dz,oz:s*dx+c*dz,hx:object.size[0]/2,hz:object.size[2]/2,h:object.size[1]};
}
function firstHit(box,dx,dy,dz) {
  const vx=box.c*dx-box.s*dz, vz=box.s*dx+box.c*dz;
  let lo=0, hi=1;
  const slab=(origin,dir,min,max)=>{
    if(Math.abs(dir)<EPS)return origin>=min-EPS && origin<=max+EPS;
    const p=(min-origin)/dir, q=(max-origin)/dir;
    lo=Math.max(lo,Math.min(p,q));hi=Math.min(hi,Math.max(p,q));
    return lo<=hi+EPS;
  };
  return slab(box.ox,vx,-box.hx,box.hx) && slab(box.oz,vz,-box.hz,box.hz) && slab(EYE,dy,0,box.h) ? lo : Infinity;
}
export function viewSensor(objects,view) {
  const boxes=new Map(objects.filter(o=>o.present!==false).map(o=>[o.id,boxFor(o,view)]));
  const solids=[...boxes.values()].filter(b=>b.object.category!=='zone');
  const blockedCamera=solids.some(b=>EYE<=b.h && Math.abs(b.ox)<=b.hx && Math.abs(b.oz)<=b.hz);
  return (object)=>{
    const target=boxes.get(object.id);
    if(!target || blockedCamera)return 0;
    let visible=0;
    for(const x of OFFSETS)for(const z of OFFSETS){
      const px=object.pos[0]+x*2*target.hx*target.c+z*2*target.hz*target.s;
      const pz=object.pos[1]-x*2*target.hx*target.s+z*2*target.hz*target.c;
      if(!pointInView([px,pz],0,view))continue;
      const dx=px-view.pos[0],dz=pz-view.pos[1];
      for(const level of LEVELS){
        const dy=level*target.h-EYE, surface=firstHit(target,dx,dy,dz);
        // A touching/coplanar blocker cannot reveal the target at the tie.
        if(Number.isFinite(surface) && !solids.some(b=>b!==target && firstHit(b,dx,dy,dz)<=surface+EPS))visible++;
      }
    }
    return visible/27;
  };
}
export function visibility(object,objects,view){return viewSensor(objects,view)(object);}
