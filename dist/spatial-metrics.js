/** Local right-handed coordinates: X east, Y up, Z south; metres, not geolocation. */
export const distance3=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
export function niceScale(length){if(!Number.isFinite(length)||length<=0)return null;const p=10**Math.floor(Math.log10(length));return (length/p>=5?5:length/p>=2?2:1)*p;}
export function obstacleBounds(o){return {min:[o.x-o.sx/2,0,o.z-o.sz/2],max:[o.x+o.sx/2,o.h,o.z+o.sz/2],size:[o.sx,o.h,o.sz],center:[o.x,o.h/2,o.z]};}
export function headingDegrees(h){return ((h*180/Math.PI)%360+360)%360;}
export function projectClearanceSegment(w,p,r,time,dynamicPosition){let best={distance:Infinity,a:p.slice(),b:p.slice(),name:'场景边界'};const consider=(q,name)=>{const d=distance3(p,q)-r;if(d<best.distance){const len=distance3(p,q),a=p.map((v,i)=>v+(q[i]-v)*Math.min(1,r/Math.max(1e-9,len)));best={distance:d,a,b:q,name};}};
 for(const o of w.obstacles){const q=[Math.max(o.x-o.sx/2,Math.min(o.x+o.sx/2,p[0])),w.device==='drone'?Math.max(0,Math.min(o.h,p[1])):p[1],Math.max(o.z-o.sz/2,Math.min(o.z+o.sz/2,p[2]))];consider(q,o.id);}
 for(const axis of [0,2])for(const sign of [-1,1]){const q=p.slice();q[axis]=sign*w.size[axis===0?0:1]/2;consider(q,'场景边界');}
 if(w.device==='drone')for(const y of [0,w.height]){const q=p.slice();q[1]=y;consider(q,'高度边界');}
 if(w.dynamic.enabled&&dynamicPosition){const c=dynamicPosition(w,time),dy=w.device==='drone'?Math.max(0,p[1]-(w.dynamic.height??2*w.dynamic.radius)):0,v=[c[0]-p[0],-dy,c[2]-p[2]],len=Math.hypot(...v);if(len>1e-9){const q=p.map((u,i)=>u+v[i]*(1-w.dynamic.radius/len));consider(q,'移动障碍');}}
 return best;
}
