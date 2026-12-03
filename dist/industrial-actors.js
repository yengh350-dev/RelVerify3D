import * as THREE from 'three';

/** The synthetic worker faces the sampled trajectory and settles their limbs
 * at a turn-around. Sampling simulation time also makes paused/replayed poses
 * independent of browser frame rate. Local body forward is +Z.
 */
export function workerMotionFromSamples(before, after, time, sampleSpan = .04) {
 const vx=(after[0]-before[0])/sampleSpan,vz=(after[2]-before[2])/sampleSpan;
 const speed=Math.hypot(vx,vz),stride=Math.min(1,speed/1.2);
 return {speed,heading:speed>1e-5?Math.atan2(vx,vz):null,
  legAngles:[0,1].map(i=>Math.sin(time*5+i*Math.PI)*.25*stride),
  armAngles:[0,1].map(i=>-Math.sin(time*5+i*Math.PI)*.20*stride)};
}

/** Dimensioned, synthetic AMR inside the existing 0.34 m planning radius. */
export function buildIndustrialActor(v,type){
 if(type!=='robot'||v.world?.layout!=='industrial-v1')return false;
 const a=v.actor,box=(...p)=>v.box(a,...p),cylinder=(...p)=>v.cylinder(a,...p);
 box(0,.15,0,.52,.20,.37,0x26323a,.035,.4);
 box(0,.27,0,.50,.12,.37,0xd1d7d5,.035,.45);
 box(0,.34,0,.47,.035,.35,0x687b83,.015,.7);
 for(const x of [-.245,.245])box(x,.14,0,.035,.11,.39,0x20272a,.015);
 for(const z of [-.179,.179])box(.015,.294,z,.35,.009,.009,0x319bb2,.003,.15);
 const wheelGeometry=new THREE.CylinderGeometry(.09,.09,.045,32),hubGeometry=new THREE.CylinderGeometry(.043,.043,.049,24);
 v.parts.amrWheels=[];
 for(const z of [-.215,.215]){
  const wheel=new THREE.Group();wheel.position.set(0,.09,z);a.add(wheel);
  const tire=new THREE.Mesh(wheelGeometry,v.materials.surface('rubber',0x20252a));tire.rotation.x=Math.PI/2;tire.castShadow=true;wheel.add(tire);
  const hub=new THREE.Mesh(hubGeometry,v.mat(0x899aa3,.7,.4));hub.rotation.x=Math.PI/2;wheel.add(hub);
  for(let i=0;i<6;i++){const spoke=v.box(wheel,Math.cos(i*Math.PI/3)*.026,Math.sin(i*Math.PI/3)*.026,z>0?.026:-.026,.032,.008,.004,0xc5d0d1,0,.7);spoke.rotation.z=i*Math.PI/3;}
  v.parts.amrWheels.push(wheel);
 }
 for(const x of [-.19,.19])for(const z of [-.12,.12])cylinder(x,.038,z,.026,.045,0x252b31);
 cylinder(-.12,.40,0,.057,.10,0x303b43,.057,.5);
 cylinder(-.12,.465,0,.062,.035,0x101d28,.062,.35);
 cylinder(-.12,.49,0,.049,.015,0x9cb1b5,.049,.55);
 box(.17,.245,0,.022,.032,.14,0x14212a,.008,.25);
 for(const z of [-.105,.105]){cylinder(.17,.341,z,.014,.016,0xb63a25);box(-.25,.205,z,.012,.02,.035,0xe8d4a8,.003);}
 const id=new THREE.Mesh(new THREE.PlaneGeometry(.18,.055),v.materials.decal('R01  |  AMR',{width:384,height:96,background:'#dce0da',color:'#20333f'}));id.rotation.y=Math.PI/2;id.position.set(.262,.27,0);a.add(id);
 v.modelSource='参数化工业 AMR · 规划包络半径 0.34 m；非实机 CAD';return true;
}

/** PPE worker uses the declared dynamic.height; animation follows simulation time. */
export function buildIndustrialWorker(v){
 if(v.world?.layout!=='industrial-v1')return false;
 const a=v.dynamic,h=v.world.dynamic.height||1.8,scale=h/1.8;
 const body=new THREE.Group();body.scale.setScalar(scale);a.add(body);
 v.box(body,0,1.15,0,.34,.5,.21,0xc9a135,.055);
 v.box(body,0,1.18,.112,.29,.31,.012,0xe6b840,.01);
 for(const y of [1.03,1.22])v.box(body,0,y,.125,.30,.032,.012,0xd6d9ce);
 for(const side of [-1,1]){
  v.box(body,side*.094,1.26,.125,.025,.21,.012,0xd6d9ce);
  v.box(body,side*.087,1.10,.133,.075,.09,.015,0xbb922c,.006);
 }
 v.box(body,-.09,1.36,.129,.055,.08,.022,0x283d47,.008);
 v.box(body,-.075,1.413,.129,.006,.035,.006,0x283d47);
 v.box(body,0,.89,0,.32,.08,.22,0x384751,.025);
 v.cylinder(body,0,1.48,0,.065,.14,0xba9273);
 const head=new THREE.Mesh(new THREE.SphereGeometry(.105,20,16),v.mat(0xbd977b));head.position.y=1.57;body.add(head);
 v.box(body,0,1.585,.097,.165,.034,.025,0x526c78,.009,.3);
 for(const side of [-1,1])v.box(body,side*.087,1.586,.048,.012,.018,.11,0x34434d,.004);
 const helmet=new THREE.Mesh(new THREE.SphereGeometry(.12,24,16,0,Math.PI*2,0,Math.PI/2),v.mat(0xdfb13c,.1,.45));helmet.position.y=1.60;helmet.castShadow=true;body.add(helmet);
 v.cylinder(body,0,1.60,0,.145,.025,0xdcae35);
 v.parts.legs=[];v.parts.workerArms=[];
 for(const side of [-1,1]){
  const leg=new THREE.Group();leg.position.set(side*.095,.87,0);body.add(leg);
  v.box(leg,0,-.32,0,.13,.64,.16,0x344756,.04);v.box(leg,0,-.76,.045,.15,.14,.26,0x20282b,.03);v.parts.legs.push(leg);
  const arm=new THREE.Group();arm.position.set(side*.20,1.35,0);body.add(arm);
  v.box(arm,0,-.22,0,.12,.42,.14,0x344756,.035);v.box(arm,0,-.46,0,.09,.11,.10,0xb7b3a2,.025);v.parts.workerArms.push(arm);
 }
 return true;
}
