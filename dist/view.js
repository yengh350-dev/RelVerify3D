import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';

const materials=new Map();
function material(color,roughness=.8){const key=color+roughness;if(!materials.has(key))materials.set(key,new THREE.MeshStandardMaterial({color,roughness}));return materials.get(key);}
function box(parent,size,pos,color,radius=0){const geometry=new THREE.BoxGeometry(...size);const mesh=new THREE.Mesh(geometry,material(color));mesh.position.set(...pos);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;}
function cylinder(parent,radius,height,pos,color){const mesh=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,height,24),material(color));mesh.position.set(...pos);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;}
function dispose(group){group.traverse(o=>{o.geometry?.dispose();if(o.material){for(const m of Array.isArray(o.material)?o.material:[o.material]){if(![...materials.values()].includes(m)){m.map?.dispose();m.dispose?.();}}}});}

const surfaces={
 receiving:['#bac3c8','#6e8394','#c79d56'],coldstore:['#ced8d8','#a6bfc7','#4f879d'],
 assembly:['#aeb9bb','#819898','#cc9f57'],pumpbay:['#a0acaf','#72898e','#599395'],
 concourse:['#cec9bd','#a1adb8','#688ea7'],baggage:['#b5bfc3','#7c909d','#cc9c55'],
 metrology:['#c3ced0','#a0b4bf','#648b9e'],
};
function buildCellShell(group,kind){
 const [floor,panel,accent]=surfaces[kind];
 box(group,[8.12,.18,8.12],[0,-.096,0],floor);
 const pitch=kind==='concourse'?.8:1;
 for(let u=-4+pitch;u<3.99;u+=pitch){
   box(group,[.012,.004,8],[u,-.004,0],'#8c989c');
   box(group,[8,.004,.012],[0,-.004,u],'#8c989c');
 }
 for(let i=0;i<8;i++){
   box(group,[.976,2.5,.08],[i-3.5,1.22,-4.04],panel);
   box(group,[.08,2.5,.976],[-4.04,1.22,i-3.5],panel);
 }
 for(const y of [.14,1.48]){
   box(group,[8,.075,.08],[0,y,-3.98],accent);box(group,[.08,.075,8],[-3.98,y,0],accent);
 }
 if(kind==='receiving'||kind==='baggage'){
   for(let i=0;i<15;i++)box(group,[2.15,.12,.07],[-.85,.08+i*.14,-3.95],i%2?'#97a2a7':'#aeb8ba');
 }else if(kind==='pumpbay'||kind==='assembly'){
   for(const y of [1.8,2.04]){const pipe=cylinder(group,.06,7.76,[0,y,-3.89],accent);pipe.rotation.z=Math.PI/2;}
 }else{
   for(const x of [-2.65,-.35,1.95]){
     box(group,[1.38,.69,.035],[x,1.73,-3.96],'#485f71');
     box(group,[1.29,.6,.035],[x,1.73,-3.93],kind==='coldstore'?'#d6e3e6':'#a9c0ca');
   }
 }
}
function buildEquipment(g,o,cell){
 const [w,h,d]=o.size,c=o.color,steel='#596874',trim='#c8d0d1',dark='#394956';
 const slab=(a,b,e,x,y,z,coat)=>box(g,[a,b,e],[x,y,z],coat);
 function legs(top,foot=0){for(const x of [-w*.4,w*.4])for(const z of [-d*.38,d*.38])slab(w*.055,top-foot,d*.055,x,(top+foot)/2,z,steel);}
 switch(o.category){
   case 'zone':
     slab(w,h*.18,d,0,h*.09,0,'#b7cbd1');
     for(const x of [-1,1])slab(.055,h*.3,d,x*(w-.055)/2,h*.83,0,c);
     for(const z of [-1,1])slab(w,h*.3,.055,0,h*.83,z*(d-.055)/2,c);
     for(let i=0;i<4;i++)slab(w*.08,.003,.045,-w*.31+i*w*.2,h*.4,-d*.36,'#f2e8bc');
     break;
   case 'pallet':
     for(const z of [-d*.38,0,d*.38])slab(w,h*.20,d*.18,0,h*.1,z,'#866849');
     for(const x of [-w*.38,0,w*.38])slab(w*.13,h*.6,d,x,h*.5,0,c);
     for(let i=0;i<6;i++)slab(w*.14,h*.2,d,w*(i/6-5/12),h*.9,0,c);
     break;
   case 'cart':
     for(const x of [-w*.37,w*.37])for(const z of [-d*.34,d*.34]){
       const r=Math.min(w,d)*.095;const wheel=cylinder(g,r,w*.08,[x,r,z],dark);wheel.rotation.z=Math.PI/2;
     }
     legs(h*.9,h*.14);
     for(const y of [.19,.59,.88])slab(w,h*.045,d,0,h*y,0,c);
     slab(w*.94,h*.07,d*.055,0,h*.965,-d*.41,steel);break;
   case 'bin':
     slab(w,.06,d,0,.03,0,c);
     for(const x of [-1,1])slab(w*.07,h,d,x*w*.465,h/2,0,c);
     for(const z of [-1,1]){
       slab(w,h*.8,d*.065,0,h*.4,z*d*.465,c);
       slab(w*.26,h*.17,.012,0,h*.46,z*d*.499,trim);
     }
     break;
   case 'bollard':{
     const r=Math.min(w,d)*.36;cylinder(g,Math.min(w,d)/2,.05,[0,.025,0],steel);
     cylinder(g,r,h-.05,[0,(h+.05)/2,0],c);
     cylinder(g,r*1.01,.09,[0,h*.76,0],dark);break;
   }
   case 'conveyor':
     legs(h*.83);for(const x of [-1,1])slab(w*.065,h*.13,d,x*w*.466,h*.89,0,steel);
     for(let i=0;i<14;i++){
       const radius=Math.min(d*.025,h*.05);
       const roller=cylinder(g,radius,w*.88,[0,h-radius,d*(i+.5)/14-d/2],i%2?trim:'#a7b5ba');roller.rotation.z=Math.PI/2;
     } break;
   case 'instrument':
     slab(w,h*.13,d,0,h*.065,0,c);slab(w*.18,h*.68,d*.24,0,h*.45,-d*.23,steel);
     slab(w*.88,h*.24,d*.56,0,h*.84,-d*.12,c);slab(w*.59,h*.14,.018,0,h*.85,d*.17,dark);
     slab(w*.53,h*.035,d*.51,0,h*.65,d*.14,trim);break;
   case 'kiosk':
     slab(w*.98,h*.045,d,0,h*.023,0,steel);slab(w*.70,h*.90,d*.63,0,h*.49,-d*.06,c);
     slab(w,h*.43,d*.36,0,h*.785,d*.12,steel);slab(w*.82,h*.26,.018,0,h*.80,d*.31,'#496e86');
     slab(w*.52,.022,d*.24,0,h*.58,d*.32,trim);break;
   case 'pump':{
     slab(w,.085,d,0,.043,0,steel);
     const motor=cylinder(g,d*.30,w*.56,[-w*.17,h*.43,0],c);motor.rotation.z=Math.PI/2;
     const casing=cylinder(g,d*.39,w*.26,[w*.25,h*.44,0],c);casing.rotation.z=Math.PI/2;
     for(const x of [-.37,-.28,-.19,-.1]){const fin=cylinder(g,d*.33,.025,[x*w,h*.43,0],steel);fin.rotation.z=Math.PI/2;}
     cylinder(g,d*.10,h*.37,[w*.25,h*.79,0],c);cylinder(g,d*.19,.048,[w*.25,h-.024,0],trim);
     break;
   }
   case 'shelf':
     if(!cell)return false;
     legs(h);for(const y of [.08,.42,.75,.98])slab(w,h*.035,d,0,h*y,0,c);break;
   case 'desk':
     if(!cell)return false;
     legs(h*.93);slab(w,h*.07,d,0,h*.965,0,c);slab(w*.6,h*.16,d*.64,0,h*.84,-d*.08,trim);break;
   default:return false;
 }
 return true;
}

// Positions are CSS pixels relative to the canvas. Reserve space for the
// selected instance and its query dependencies before placing context labels.
export function placeSpatialLabels(items,width,height){
 const boxes=[],placements=new Map(),padding=4;
 for(const item of [...items].sort((a,b)=>b.priority-a.priority)){
   const {x,y,w,h}=item;
   if(w+2*padding>width||h+2*padding>height)continue;
   const step=h+padding;
   const offsets=[[0,0],[0,-step],[0,step],[-w*.42,-step*.5],[w*.42,-step*.5],
     [-w*.42,step*.5],[w*.42,step*.5]];
   for(const [dx,dy] of offsets){
     const left=Math.max(padding,Math.min(width-w-padding,x-w/2+dx));
     const top=Math.max(padding,Math.min(height-h-padding,y-h/2+dy));
     if(Math.abs(left+w/2-x)>w*.60+padding||Math.abs(top+h/2-y)>step+padding)continue;
     if(boxes.some(b=>left<b.left+b.w+padding&&left+w+padding>b.left&&top<b.top+b.h+padding&&top+h+padding>b.top))continue;
     const box={left,top,w,h};
     boxes.push(box);placements.set(item.id,box);break;
   }
 }
 return placements;
}
export class SpatialView {
 constructor(container,{onSelect,onStats,onError}={}){
  this.container=container;this.onSelect=onSelect;this.onStats=onStats;this.objects=new Map();this.labels=new Map();this.mode='world';this.selected=null;this.showLabels=true;this.showViews=true;this.asset=null;this.lastStats=0;this.frames=0;
  this.scene=new THREE.Scene();this.scene.background=new THREE.Color('#e9eef0');
  try{this.renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});}catch(e){onError?.('浏览器无法启动 WebGL 2。空间查询和实验仍可使用；请换用支持 WebGL 2 的浏览器。');throw e;}
  this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.8));this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.35;
  this.renderer.domElement.setAttribute('aria-label','可旋转的三维房间：拖动旋转，滚轮缩放，点击对象选择。');this.renderer.domElement.tabIndex=0;container.append(this.renderer.domElement);
  this.camera=new THREE.PerspectiveCamera(38,1,.05,200);this.camera.position.set(8.6,8.3,10.4);
  this.controls=new OrbitControls(this.camera,this.renderer.domElement);this.controls.target.set(0,.35,0);this.controls.enableDamping=true;this.controls.dampingFactor=.08;this.controls.minDistance=2;this.controls.maxDistance=24;this.controls.maxPolarAngle=Math.PI*.49;
  this.scene.add(new THREE.HemisphereLight('#eaf5ff','#b9ab96',2.1));const sun=new THREE.DirectionalLight('#fff4db',3.4);sun.position.set(-3,10,5);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-7,right:7,top:7,bottom:-7,near:.1,far:24});sun.shadow.bias=-.0002;sun.shadow.normalBias=.035;this.scene.add(sun);this.sun=sun;
  this.base=new THREE.Group();this.furniture=new THREE.Group();this.overlays=new THREE.Group();this.viewMarkers=new THREE.Group();this.scene.add(this.base,this.furniture,this.overlays,this.viewMarkers);this.buildRoom();
  this.labelsDirty=true;this.labelSizesDirty=true;
  this.controls.addEventListener('change',()=>{this.labelsDirty=true;});
  this.onFontsLoaded=()=>{this.labelsDirty=true;this.labelSizesDirty=true;};
  document.fonts?.addEventListener('loadingdone',this.onFontsLoaded);
  this.labelLayer=document.createElement('div');this.labelLayer.className='scene-labels';container.append(this.labelLayer);
  this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(container);this.resize();
  this.raycaster=new THREE.Raycaster();let pointerStart;
  this.renderer.domElement.addEventListener('pointerdown',e=>{pointerStart=[e.clientX,e.clientY];});
  this.renderer.domElement.addEventListener('pointerup',e=>{if(!pointerStart||Math.hypot(e.clientX-pointerStart[0],e.clientY-pointerStart[1])>6)return;const rect=this.renderer.domElement.getBoundingClientRect();this.raycaster.setFromCamera(new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1),this.camera);const hits=this.raycaster.intersectObjects([...this.objects.values()],true);if(hits.length){let n=hits[0].object;while(n&&!n.userData.objectId)n=n.parent;if(n?.userData.objectId)this.onSelect?.(n.userData.objectId);}});
  this.renderer.domElement.addEventListener('keydown',e=>{const keys=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-','Home'];if(!keys.includes(e.key))return;e.preventDefault();if(e.key==='Home')this.resetCamera();else if(e.key==='+'||e.key==='-'){const direction=this.camera.position.clone().sub(this.controls.target).multiplyScalar(e.key==='+'?.9:1.1);this.camera.position.copy(this.controls.target).add(direction);}else{const d=this.camera.position.clone().sub(this.controls.target);if(e.key==='ArrowLeft'||e.key==='ArrowRight')d.applyAxisAngle(new THREE.Vector3(0,1,0),e.key==='ArrowLeft'?.12:-.12);else d.y=Math.max(1,d.y+(e.key==='ArrowUp'?.5:-.5));this.camera.position.copy(this.controls.target).add(d);}});
  this.renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();onError?.('三维渲染上下文丢失，请刷新页面恢复。已保存的场景可从本地存档恢复。');});
  this.renderer.setAnimationLoop(()=>{if(document.hidden||container.clientWidth===0)return;this.controls.update();this.renderer.render(this.scene,this.camera);this.updateLabels();this.frames++;const now=performance.now();if(now-this.lastStats>1200){this.onStats?.({fps:Math.round(this.frames*1000/(now-this.lastStats)),calls:this.renderer.info.render.calls,triangles:this.renderer.info.render.triangles});this.lastStats=now;this.frames=0;}});
  this.loadChair();
 }
 buildRoom(){
  box(this.base,[8.16,.18,8.16],[0,-.13,0],'#ded5c8');
  for(let i=0;i<20;i++){box(this.base,[.394,.025,8],[i*.4-3.8,-.025,0],i%3===0?'#d8c4a8':i%3===1?'#e1cdb1':'#dbc7ab');}
  box(this.base,[8.18,2.65,.13],[0,1.23,-4.04],'#ecede6');box(this.base,[.13,2.65,8.18],[-4.04,1.23,0],'#e7e9e2');
  box(this.base,[8.1,.14,.06],[0,.04,-3.93],'#bac1b8');box(this.base,[.06,.14,8.1],[-3.93,.04,0],'#bac1b8');
  // Window and mullions; geometry remains genuinely three dimensional.
  box(this.base,[2.65,1.52,.04],[-.9,1.6,-3.96],'#abc8d1');box(this.base,[2.85,.09,.12],[-.9,.82,-3.86],'#fcfaf4');box(this.base,[2.85,.09,.12],[-.9,2.39,-3.86],'#fcfaf4');
  for(const x of [-2.26,-.9,.46])box(this.base,[.075,1.55,.10],[x,1.6,-3.86],'#fcfaf4');box(this.base,[2.8,.055,.09],[-.9,1.6,-3.85],'#fcfaf4');
  box(this.base,[3.8,.014,3.6],[-.5,.001,-.2],'#ece9df');
  for(let i=0;i<22;i++)box(this.base,[3.7,.008,.018],[-.5,.012,-1.9+i*.16],i%2?'#e0ddd3':'#e8e5da');
  const grid=new THREE.GridHelper(8,8,'#768890','#98aaa9');grid.position.y=.028;grid.material.transparent=true;grid.material.opacity=.16;this.base.add(grid);
 }
 async loadChair(){
  try{const result=await new GLTFLoader().loadAsync('/assets/SheenChair.glb');this.chairTemplate=result.scene;this.chairTemplate.traverse(m=>{if(m.isMesh){m.castShadow=true;m.receiveShadow=true;}});if(this.lastData&&!this.asset)this.setObjects(this.lastData,this.lastOptions);}catch(e){console.warn('开放椅子素材未载入，使用内置三维几何。',e.message);}
 }
 buildObject(o){
  const g=new THREE.Group();const [w,h,d]=o.size,c=o.color;
  if(buildEquipment(g,o,Boolean(surfaces[this.roomKind]))){
   // Equipment meshes use the same local dimensions and axes as the evidence engine.
  }else if(o.category==='chair'&&this.chairTemplate){
   const model=this.chairTemplate.clone(true);const bb=new THREE.Box3().setFromObject(model),size=bb.getSize(new THREE.Vector3()),center=bb.getCenter(new THREE.Vector3());const scale=Math.min(w/size.x,h/size.y,d/size.z);model.scale.setScalar(scale);model.position.set(-center.x*scale,-bb.min.y*scale,-center.z*scale);g.add(model);
  }else if(o.category==='sofa'){
   box(g,[w,.22,d],[0,.32,0],c);box(g,[w,.54,.18],[0,.60,-d/2+.08],c);box(g,[.18,.47,d],[-w/2+.09,.46,0],c);box(g,[.18,.47,d],[w/2-.09,.46,0],c);
   for(const x of [-w*.24,w*.24]){box(g,[w*.42,.13,d*.74],[x,.48,.07],'#9fbaae');box(g,[w*.37,.35,.1],[x,.7,-d*.33],'#aec3b6');}
   for(const x of [-w*.38,w*.38])for(const z of [-d*.33,d*.33])cylinder(g,.045,.2,[x,.12,z],'#715c47');
  }else if(o.category==='chair'){
   box(g,[w,.12,d*.8],[0,.47,0],c);box(g,[w*.95,h*.46,.12],[0,h*.77,-d*.35],c);for(const x of [-w*.37,w*.37])for(const z of [-d*.28,d*.28])cylinder(g,.028,.45,[x,.23,z],'#655c53');
  }else if(o.category==='shelf'){
   box(g,[w,.06,d],[0,.03,0],c);box(g,[.055,h,d],[-w/2+.027,h/2,0],c);box(g,[.055,h,d],[w/2-.027,h/2,0],c);box(g,[w,h,.045],[0,h/2,-d/2],c);
   for(let i=1;i<5;i++){const y=h*i/4;box(g,[w,.04,d],[0,y,0],c);if(i<4){for(let j=0;j<6;j++){const colors=['#8e9f91','#b2846c','#d1c5ad','#8c9eaa','#b0a17d','#e2d8c2'];box(g,[.07+(j%2)*.025,.20+(j%3)*.035,d*.55],[-w*.36+j*w*.13,y+.13,d*.12],colors[j]);}}}
  }else if(['table','desk','bench'].includes(o.category)){
   box(g,[w,.065,d],[0,h-.04,0],c);for(const x of [-w*.4,w*.4])for(const z of [-d*.34,d*.34])box(g,[.055,h-.08,.055],[x,(h-.08)/2,z],'#8e806f');
   if(o.category==='table'){cylinder(g,.15,.018,[.3,h+.015,.05],'#8d9c91');cylinder(g,.035,.08,[.28,h+.065,.05],'#f4f0e5');box(g,[.3,.035,.2],[-.35,h+.02,0],'#a4a99c');}
   if(o.category==='desk'){box(g,[.65,.38,.04],[0,h+.23,-.12],'#61737b');box(g,[.025,.18,.025],[0,h+.10,-.12],'#839194');box(g,[.25,.02,.18],[0,h+.02,-.12],'#687e83');}
  }else if(o.category==='plant'){
   cylinder(g,w*.29,h*.28,[0,h*.14,0],'#d3bda4');cylinder(g,.02,h*.65,[0,h*.55,0],'#63805e');
   for(let i=0;i<9;i++){const a=i*2.399,r=w*.28;const leaf=new THREE.Mesh(new THREE.SphereGeometry(.18,10,8),material(i%2?'#6d8e6c':'#87a27b'));leaf.scale.set(1.1,.45,.65);leaf.position.set(Math.sin(a)*r,h*.43+i*.055,Math.cos(a)*r);leaf.rotation.z=Math.sin(a)*.5;g.add(leaf);leaf.castShadow=true;}
  }else if(o.category==='lamp'){
   cylinder(g,w*.5,.035,[0,.025,0],'#8c8373');cylinder(g,.018,h*.91,[0,h*.46,0],'#9a8d6d');const shade=new THREE.Mesh(new THREE.ConeGeometry(w*.7,.22,24,1,true),material('#e0cfac'));shade.position.y=h-.12;g.add(shade);
  }else{
   box(g,[w,h,d],[0,h/2,0],c);if(o.category==='box'){box(g,[w,.012,d*.10],[0,h+.008,0],'#d9bd92');box(g,[w*.42,h*.22,.008],[0,h*.55,d/2+.004],'#e3d2b9');}else if(o.id!=='screen-1'){box(g,[.02,h*.7,.016],[0,h*.5,d/2+.015],'#a08d76');for(const x of [-w*.08,w*.08])box(g,[.025,.04,.03],[x,h*.5,d/2+.03],'#7f837b');}
  }
  g.position.set(o.pos[0],0,o.pos[1]);g.rotation.y=o.rotation||0;g.userData.objectId=o.id;g.userData.data=o;return g;
 }
 setObjects(data,options={}){
  this.lastData=data;this.lastOptions=options;if(this.asset)return;
  const roomKind=surfaces[options.sceneKind]?options.sceneKind:'legacy';
  if(roomKind!==(this.roomKind||'legacy')){
   dispose(this.base);this.base.clear();
   if(roomKind==='legacy')this.buildRoom();else buildCellShell(this.base,roomKind);
  }
  this.roomKind=roomKind;
  const focusId=this.labelLayer.contains(document.activeElement)?document.activeElement.dataset.objectId:null;
  for(const g of [...this.furniture.children]){this.furniture.remove(g);dispose(g);}this.objects.clear();this.labelLayer.replaceChildren();this.labels.clear();
  for(const o of data.filter(o=>o.present!==false)){
   const g=this.buildObject(o);this.furniture.add(g);this.objects.set(o.id,g);
   const label=document.createElement('button');label.className='object-label';label.type='button';label.textContent=o.label;label.dataset.objectId=o.id;label.style.left='0';label.style.top='0';label.style.whiteSpace='nowrap';label.setAttribute('aria-label','选择'+o.label);label.addEventListener('click',()=>this.onSelect?.(o.id));this.labelLayer.append(label);this.labels.set(o.id,label);
   if(options.memory){g.traverse(mesh=>{if(mesh.isMesh){mesh.material=mesh.material.clone();mesh.material.transparent=true;mesh.material.opacity=.58;}});label.classList.add('memory-label');}
   if(options.fresh?.includes(o.id))label.classList.add('fresh-label');
  }
  this.drawHighlights(options);
  this.labelsDirty=true;this.labelSizesDirty=true;this.pendingLabelFocus=focusId;

 }
 drawHighlights(options={}){
  this.lastOptions={...this.lastOptions,...options};
  this.labelsDirty=true;
  const {targetId,anchorIds=[],selectedId,changedIds=[],connectAnchors=true}=this.lastOptions;
  for(const o of [...this.overlays.children]){this.overlays.remove(o);dispose(o);}
  for(const [id,g] of this.objects){const isTarget=id===targetId,isAnchor=anchorIds.includes(id),isSelected=id===selectedId,isChanged=changedIds.includes(id);
   this.labels.get(id)?.classList.toggle('target-label',isTarget);this.labels.get(id)?.classList.toggle('selected-label',isSelected);
   if(isTarget||isAnchor||isSelected||isChanged){const color=isTarget?'#087e66':isAnchor?'#5783aa':isSelected?'#bb873e':'#c58255';const bounds=new THREE.Box3().setFromObject(g);bounds.expandByScalar(.06);const helper=new THREE.Box3Helper(bounds,new THREE.Color(color));helper.material.depthTest=false;helper.renderOrder=2;this.overlays.add(helper);
    const ring=new THREE.Mesh(new THREE.RingGeometry(.46,.49,48),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.75,side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;ring.position.set(g.position.x,.055,g.position.z);this.overlays.add(ring);
   }
  }
  if(connectAnchors&&targetId&&anchorIds.length===2){const t=this.objects.get(targetId),a=this.objects.get(anchorIds[0]),b=this.objects.get(anchorIds[1]);if(t&&a&&b){const points=[a.position.clone().setY(.09),t.position.clone().setY(.09),b.position.clone().setY(.09)],line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineDashedMaterial({color:'#087e66',dashSize:.12,gapSize:.09,depthTest:false}));line.computeLineDistances();this.overlays.add(line);}}
 }
 setViews(views,used=[],nextId=null,activeId=null){
  this.lastViews={views,used,nextId,activeId};for(const o of [...this.viewMarkers.children]){this.viewMarkers.remove(o);dispose(o);}if(this.asset)return;
  for(const v of views){const color=v.id===activeId?'#e2a05e':v.id===nextId?'#167e68':used.includes(v.id)?'#416b85':'#71858d';const ring=new THREE.Mesh(new THREE.RingGeometry(.105,.13,28),new THREE.MeshBasicMaterial({color,side:THREE.DoubleSide,transparent:true,opacity:used.includes(v.id)||v.id===nextId?.95:.45}));ring.rotation.x=-Math.PI/2;ring.position.set(v.pos[0],.06,v.pos[1]);this.viewMarkers.add(ring);
   if(used.includes(v.id)||v.id===nextId||v.id===activeId){const direction=new THREE.Vector3(v.look[0]-v.pos[0],0,v.look[1]-v.pos[1]).normalize();const arrow=new THREE.ArrowHelper(direction,new THREE.Vector3(v.pos[0],.13,v.pos[1]),.65,new THREE.Color(color),.15,.10);this.viewMarkers.add(arrow);}
  }
  if(used.length>1){const pts=used.map(id=>views.find(v=>v.id===id)).filter(Boolean).map(v=>new THREE.Vector3(v.pos[0],.1,v.pos[1]));const path=new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineDashedMaterial({color:'#507a8d',dashSize:.16,gapSize:.09}));path.computeLineDistances();this.viewMarkers.add(path);}
  this.viewMarkers.visible=this.showViews;
 }
 updateLabels(){
  if(this.asset||!this.labelsDirty||!this.labelViewport)return;
  this.labelsDirty=false;
  this.labelLayer.hidden=!this.showLabels;
  if(!this.showLabels)return;
  const {width,height}=this.labelViewport,options=this.lastOptions||{};
  if(this.labelSizesDirty){
    // Batch all writes, then all reads. Fit tests never measure DOM geometry
    // while orbiting, and static frames perform no projection or layout.
    for(const label of this.labels.values()){label.hidden=false;label.style.display='';}
    this.labelSizes=new Map([...this.labels].map(([id,label])=>[id,{w:label.offsetWidth,h:label.offsetHeight}]));
    this.labelSizesDirty=false;
  }
  const items=[],point=new THREE.Vector3(),focused=this.pendingLabelFocus||document.activeElement?.dataset?.objectId;
  for(const [id,obj] of this.objects){
    const data=obj.userData.data;
    point.set(data.pos[0],data.size[1]+.17,data.pos[1]).project(this.camera);
    if(point.z>1||point.z< -1||Math.abs(point.x)>1||Math.abs(point.y)>1)continue;
    const priority=id===focused?5:id===options.selectedId?4:id===options.targetId?3:
      options.anchorIds?.includes(id)||options.candidateIds?.includes(id)?2:0;
    items.push({id,priority,x:(point.x*.5+.5)*width,y:(-point.y*.5+.5)*height,...this.labelSizes.get(id)});
  }
  const placed=placeSpatialLabels(items,width,height);
  for(const [id,label] of this.labels){
    const pos=placed.get(id);
    label.hidden=!pos;label.style.display=pos?'':'none';
    if(pos)label.style.transform=`translate(${pos.left}px,${pos.top}px)`;
  }
  if(this.pendingLabelFocus&&placed.has(this.pendingLabelFocus)){
    this.labels.get(this.pendingLabelFocus).focus({preventScroll:true});
  }
  this.pendingLabelFocus=null;
 }
 resize(){
   const width=this.container.clientWidth,height=this.container.clientHeight;if(!width||!height)return;
   this.renderer.setSize(width,height,false);this.camera.aspect=width/height;this.camera.updateProjectionMatrix();
   this.labelViewport={width,height};this.labelsDirty=true;this.labelSizesDirty=true;
 }
 resetCamera(){this.controls.target.set(0,.35,0);this.camera.position.set(8.6,8.3,10.4);this.camera.up.set(0,1,0);this.controls.update();}
 topCamera(){this.controls.target.set(0,0,0);this.camera.position.set(.001,12,.001);this.camera.up.set(0,0,-1);this.controls.update();}
 focus(id){const o=this.objects.get(id);if(!o)return;this.controls.target.set(o.position.x,.5,o.position.z);this.camera.position.set(o.position.x+3.2,3.1,o.position.z+4);this.camera.up.set(0,1,0);this.controls.update();}
 sensorSnapshot(view){
  const cam=new THREE.PerspectiveCamera(84,this.camera.aspect,.05,100);cam.position.set(view.pos[0],1.6,view.pos[1]);cam.lookAt(view.look[0],.65,view.look[1]);const ov=this.overlays.visible,mv=this.viewMarkers.visible;this.overlays.visible=false;this.viewMarkers.visible=false;this.renderer.render(this.scene,cam);const url=this.renderer.domElement.toDataURL('image/jpeg',.62);this.overlays.visible=ov;this.viewMarkers.visible=mv;this.renderer.render(this.scene,this.camera);return url;
 }
 sensorCamera(view){this.camera.position.set(view.pos[0],1.6,view.pos[1]);this.camera.up.set(0,1,0);this.controls.target.set(view.look[0],.65,view.look[1]);this.controls.update();}
 screenshot(){this.renderer.render(this.scene,this.camera);return this.renderer.domElement.toDataURL('image/png');}
 setLabels(value){this.showLabels=value;this.labelLayer.hidden=!value||Boolean(this.asset);this.labelsDirty=true;}
 setViewMarkers(value){this.showViews=value;this.viewMarkers.visible=value;}
 async loadAsset(file,{sample=false}={}){
  if(file.size>120*1024*1024)throw new Error('请使用 120 MB 以下的文件。更大的模型可先压缩或采样。');
  const ext=file.name.split('.').pop().toLowerCase();const bytes=await file.arrayBuffer();let group,type,detail;
  if(ext==='glb'){
   const manager=new THREE.LoadingManager();manager.setURLModifier(url=>{if(url.startsWith('blob:')||url.startsWith('data:'))return url;throw new Error('请使用包含全部纹理的自包含 GLB，外部资源请求已禁用。');});
   const gltf=await new GLTFLoader(manager).parseAsync(bytes,'');group=gltf.scene;type='GLB 网格';let triangles=0;group.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;triangles+=(o.geometry.index?o.geometry.index.count:o.geometry.attributes.position.count)/3;}});detail=Math.round(triangles).toLocaleString()+' 个三角形';
  }else if(['splat','spz','ksplat','sog'].includes(ext)||(ext==='ply'&&new TextDecoder().decode(bytes.slice(0,10000)).includes('scale_0'))){
   const {SparkRenderer,SplatMesh}=await import('@sparkjsdev/spark');if(!this.spark){this.spark=new SparkRenderer({renderer:this.renderer});this.scene.add(this.spark);}
   group=new SplatMesh({fileBytes:new Uint8Array(bytes),fileName:file.name});await group.initialized;type='3D Gaussian Splat';detail=Number(group.numSplats||group.packedSplats?.numSplats||0).toLocaleString()+' 个高斯';
  }else if(ext==='ply'){
   const geometry=new PLYLoader().parse(bytes);const hasColor=!!geometry.getAttribute('color');if(geometry.index){geometry.computeVertexNormals();group=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:hasColor,color:hasColor?'#ffffff':'#8caa9e',side:THREE.DoubleSide}));type='PLY 网格';}else{group=new THREE.Points(geometry,new THREE.PointsMaterial({size:.025,vertexColors:hasColor,color:hasColor?'#ffffff':'#699d95'}));type='PLY 点云';}detail=geometry.getAttribute('position').count.toLocaleString()+' 个顶点';
  }else throw new Error('支持自包含 .glb、.ply 点云/高斯、.splat、.spz、.ksplat、.sog 文件。');
  // Load and validate before replacing an existing asset.
  let bb;if(group.getBoundingBox)bb=group.getBoundingBox();else bb=new THREE.Box3().setFromObject(group);
  const size=bb.getSize(new THREE.Vector3()),center=bb.getCenter(new THREE.Vector3());const extent=Math.max(size.x,size.y,size.z);if(!Number.isFinite(extent)||extent<1e-6){group.dispose?.();throw new Error('模型没有有效的三维包围盒。');}
  this.clearAsset(false);const scale=4.5/extent;group.scale.setScalar(scale);group.position.set(-center.x*scale,-bb.min.y*scale,-center.z*scale);this.asset=group;this.scene.add(group);this.base.visible=false;this.furniture.visible=false;this.overlays.visible=false;this.viewMarkers.visible=false;this.labelLayer.hidden=true;this.scene.background=new THREE.Color('#253a46');this.controls.target.set(0,size.y*scale/2,0);this.camera.position.set(6,4,7);this.camera.up.set(0,1,0);this.controls.update();return {name:file.name,type,detail,bytes:file.size,scale,provenance:sample?'内置开放许可样例':'用户本地文件',semantics:false};
 }
 clearAsset(restore=true){if(this.asset){this.scene.remove(this.asset);this.asset.dispose?.();dispose(this.asset);this.asset=null;}if(restore){this.base.visible=true;this.furniture.visible=true;this.overlays.visible=true;this.viewMarkers.visible=this.showViews;this.labelLayer.hidden=false;this.scene.background=new THREE.Color('#e9eef0');this.resetCamera();if(this.lastData)this.setObjects(this.lastData,this.lastOptions);if(this.lastViews)this.setViews(this.lastViews.views,this.lastViews.used,this.lastViews.nextId,this.lastViews.activeId);}}
 rotateAsset(delta){if(this.asset)this.asset.rotation.y+=delta;}
 flipAsset(){if(this.asset)this.asset.rotation.x+=Math.PI;}
 destroy(){document.fonts?.removeEventListener('loadingdone',this.onFontsLoaded);this.renderer.setAnimationLoop(null);this.resizeObserver.disconnect();this.controls.dispose();this.clearAsset();this.renderer.dispose();}
}
