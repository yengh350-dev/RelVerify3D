import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';

const materials=new Map();
function material(color,roughness=.8){const key=color+roughness;if(!materials.has(key))materials.set(key,new THREE.MeshStandardMaterial({color,roughness}));return materials.get(key);}
function box(parent,size,pos,color,radius=0){const geometry=new THREE.BoxGeometry(...size);const mesh=new THREE.Mesh(geometry,material(color));mesh.position.set(...pos);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;}
function cylinder(parent,radius,height,pos,color){const mesh=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,height,24),material(color));mesh.position.set(...pos);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;}
function dispose(group){group.traverse(o=>{o.geometry?.dispose();if(o.material){for(const m of Array.isArray(o.material)?o.material:[o.material]){if(![...materials.values()].includes(m)){m.map?.dispose();m.dispose?.();}}}});}

export class SpatialView {
 constructor(container,{onSelect,onStats,onError}={}){
  this.container=container;this.onSelect=onSelect;this.onStats=onStats;this.objects=new Map();this.labels=new Map();this.mode='world';this.selected=null;this.showLabels=true;this.showViews=true;this.asset=null;this.lastStats=0;this.frames=0;
  this.scene=new THREE.Scene();this.scene.background=new THREE.Color('#e9eef0');
  try{this.renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});}catch(e){onError?.('浏览器无法启动 WebGL 2。空间查询和实验仍可使用；请换用支持 WebGL 2 的浏览器。');throw e;}
  this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.8));this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.35;
  this.renderer.domElement.setAttribute('aria-label','可旋转的三维房间：拖动旋转，滚轮缩放，点击家具选择。');this.renderer.domElement.tabIndex=0;container.append(this.renderer.domElement);
  this.camera=new THREE.PerspectiveCamera(38,1,.05,200);this.camera.position.set(8.6,8.3,10.4);
  this.controls=new OrbitControls(this.camera,this.renderer.domElement);this.controls.target.set(0,.35,0);this.controls.enableDamping=true;this.controls.dampingFactor=.08;this.controls.minDistance=2;this.controls.maxDistance=24;this.controls.maxPolarAngle=Math.PI*.49;
  this.scene.add(new THREE.HemisphereLight('#eaf5ff','#b9ab96',2.1));const sun=new THREE.DirectionalLight('#fff4db',3.4);sun.position.set(-3,10,5);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-7,right:7,top:7,bottom:-7,near:.1,far:24});sun.shadow.bias=-.0002;sun.shadow.normalBias=.035;this.scene.add(sun);this.sun=sun;
  this.base=new THREE.Group();this.furniture=new THREE.Group();this.overlays=new THREE.Group();this.viewMarkers=new THREE.Group();this.scene.add(this.base,this.furniture,this.overlays,this.viewMarkers);this.buildRoom();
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
  if(o.category==='chair'&&this.chairTemplate){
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
  for(const g of [...this.furniture.children]){this.furniture.remove(g);dispose(g);}this.objects.clear();this.labelLayer.replaceChildren();this.labels.clear();
  for(const o of data.filter(o=>o.present!==false)){
   const g=this.buildObject(o);this.furniture.add(g);this.objects.set(o.id,g);
   const label=document.createElement('button');label.className='object-label';label.type='button';label.textContent=o.label;label.setAttribute('aria-label','选择'+o.label);label.addEventListener('click',()=>this.onSelect?.(o.id));this.labelLayer.append(label);this.labels.set(o.id,label);
   if(options.memory){g.traverse(mesh=>{if(mesh.isMesh){mesh.material=mesh.material.clone();mesh.material.transparent=true;mesh.material.opacity=.58;}});label.classList.add('memory-label');}
   if(options.fresh?.includes(o.id))label.classList.add('fresh-label');
  }
  this.drawHighlights(options);
 }
 drawHighlights({targetId,anchorIds=[],selectedId,changedIds=[]}={}){
  for(const o of [...this.overlays.children]){this.overlays.remove(o);dispose(o);}
  for(const [id,g] of this.objects){const isTarget=id===targetId,isAnchor=anchorIds.includes(id),isSelected=id===selectedId,isChanged=changedIds.includes(id);
   this.labels.get(id)?.classList.toggle('target-label',isTarget);this.labels.get(id)?.classList.toggle('selected-label',isSelected);
   if(isTarget||isAnchor||isSelected||isChanged){const color=isTarget?'#087e66':isAnchor?'#5783aa':isSelected?'#bb873e':'#c58255';const bounds=new THREE.Box3().setFromObject(g);bounds.expandByScalar(.06);const helper=new THREE.Box3Helper(bounds,new THREE.Color(color));helper.material.depthTest=false;helper.renderOrder=2;this.overlays.add(helper);
    const ring=new THREE.Mesh(new THREE.RingGeometry(.46,.49,48),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.75,side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;ring.position.set(g.position.x,.055,g.position.z);this.overlays.add(ring);
   }
  }
  if(targetId&&anchorIds.length===2){const t=this.objects.get(targetId),a=this.objects.get(anchorIds[0]),b=this.objects.get(anchorIds[1]);if(t&&a&&b){const points=[a.position.clone().setY(.09),t.position.clone().setY(.09),b.position.clone().setY(.09)],line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineDashedMaterial({color:'#087e66',dashSize:.12,gapSize:.09,depthTest:false}));line.computeLineDistances();this.overlays.add(line);}}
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
  if(this.asset)return;const w=this.container.clientWidth,h=this.container.clientHeight;
  for(const [id,label] of this.labels){const obj=this.objects.get(id),data=obj.userData.data;const p=new THREE.Vector3(data.pos[0],data.size[1]+.17,data.pos[1]).project(this.camera);label.hidden=!this.showLabels||p.z>1||p.z<0||Math.abs(p.x)>1||Math.abs(p.y)>1;label.style.transform=`translate(${(p.x*.5+.5)*w}px,${(-p.y*.5+.5)*h}px) translate(-50%,-50%)`;}
 }
 resize(){const w=this.container.clientWidth,h=this.container.clientHeight;if(!w||!h)return;this.renderer.setSize(w,h,false);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();}
 resetCamera(){this.controls.target.set(0,.35,0);this.camera.position.set(8.6,8.3,10.4);this.camera.up.set(0,1,0);this.controls.update();}
 topCamera(){this.controls.target.set(0,0,0);this.camera.position.set(.001,12,.001);this.camera.up.set(0,0,-1);this.controls.update();}
 focus(id){const o=this.objects.get(id);if(!o)return;this.controls.target.set(o.position.x,.5,o.position.z);this.camera.position.set(o.position.x+3.2,3.1,o.position.z+4);this.camera.up.set(0,1,0);this.controls.update();}
 sensorSnapshot(view){
  const cam=new THREE.PerspectiveCamera(84,this.camera.aspect,.05,100);cam.position.set(view.pos[0],1.6,view.pos[1]);cam.lookAt(view.look[0],.65,view.look[1]);const ov=this.overlays.visible,mv=this.viewMarkers.visible;this.overlays.visible=false;this.viewMarkers.visible=false;this.renderer.render(this.scene,cam);const url=this.renderer.domElement.toDataURL('image/jpeg',.62);this.overlays.visible=ov;this.viewMarkers.visible=mv;this.renderer.render(this.scene,this.camera);return url;
 }
 sensorCamera(view){this.camera.position.set(view.pos[0],1.6,view.pos[1]);this.camera.up.set(0,1,0);this.controls.target.set(view.look[0],.65,view.look[1]);this.controls.update();}
 screenshot(){this.renderer.render(this.scene,this.camera);return this.renderer.domElement.toDataURL('image/png');}
 setLabels(value){this.showLabels=value;this.updateLabels();}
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
 destroy(){this.renderer.setAnimationLoop(null);this.resizeObserver.disconnect();this.controls.dispose();this.clearAsset();this.renderer.dispose();}
}
