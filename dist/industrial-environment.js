import * as THREE from 'three';

/**
 * Architectural context for the metric workbench. All solid vertical fixtures
 * remain outside the navigable rectangle. Interior roof services start above
 * the world's flight ceiling; the arm-only cell instead uses 3.2 m architectural
 * clearance above its local working space, with collision/contact unmodelled.
 * The floor markings have no blocking volume.
 * These authored buildings are synthetic industrial examples, not scanned sites.
 */
export function buildIndustrialEnvironment(view, world) {
  const compact = world.kind==='workcell';
  const group = new THREE.Group();
  group.name = 'industrial-environment';
  group.userData.entity = {kind:'context', name:compact?'精密工位建筑 / 碰撞未建模':'工业建筑与场外设施', planningRole:compact?'visual-only-arm-collision-unmodelled':'outside-navigation-domain'};
  group.userData.context = true;
  const roofGroup = new THREE.Group();
  roofGroup.name = 'roof-and-overhead-services';
  roofGroup.userData.entity = {kind:'context',name:compact?'工位上空管线 / 碰撞未建模':'屋面与高空管线',planningRole:compact?'above-arm-workspace-collision-unmodelled':'above-flight-ceiling'};
  group.add(roofGroup);
  const cutawayWalls = [], batches = new Map(), instanceMeshes = [];
  const stats = {instances:0,drawCalls:0,panels:0,columns:0,fixtures:0,source:compact?'程序化精密工位；机械臂碰撞与接触未建模':'程序化工业建筑 / 非实景扫描',flightCeiling:compact?null:world.height,overheadMinimumY:compact?3.2:world.height+1.05};
  if(compact)stats.collisionChecksModelled=false;
  const [sx,sz] = world.size, hx=sx/2, hz=sz/2;
  const eave = compact?4.6:Math.max(world.height+2.4,8.4);
  const cutHeight = Math.min(eave-1.1,compact?3.15:5.6);
  const color = {
    steel:0x657780, dark:0x34434a, zinc:0xa7afb2, wall:0xc7cecc,
    rib:0xb5bfbd, plinth:0x8a9290, ochre:0xd1a649, yellow:0xe5b73f,
    white:0xe7e9e1, glass:0x90aeb9, pipe:0xbcc4c5, roof:0xb9c1bf,
    blue:world.kind==='factory'?0x3b6977:0x4d6573, asphalt:0x56605f,
  };
  const quat = new THREE.Quaternion(), pos = new THREE.Vector3(), scale = new THREE.Vector3();
  const up = new THREE.Vector3(0,1,0), matrix = new THREE.Matrix4();
  const cube = view.materials.boxGeometry(1,1,1,0);
  let tube = view.materials.geometries.get('industrial-cylinder-12');
  if(!tube){tube=new THREE.CylinderGeometry(1,1,1,12);view.materials.geometries.set('industrial-cylinder-12',tube);}
  const material = (c, metal=.2, rough=.7) => view.materials.mat(c,metal,rough);
  const lampKey='industrial-highbay-diffuser';
  if(!view.materials.materials.has(lampKey))view.materials.materials.set(lampKey,new THREE.MeshStandardMaterial({color:0xf3e9ce,emissive:0xffedc5,emissiveIntensity:.45,roughness:.35,metalness:.05}));
  const lampMaterial=view.materials.materials.get(lampKey);
  function item(parent,geometry,mat,xyz,dimensions,q=null,shadow=true){
    const key=[parent.uuid,geometry.uuid,mat.uuid,shadow?1:0].join(':');
    if(!batches.has(key))batches.set(key,{parent,geometry,material:mat,matrices:[],shadow});
    pos.set(...xyz);scale.set(...dimensions);quat.copy(q||new THREE.Quaternion());
    matrix.compose(pos,quat,scale);batches.get(key).matrices.push(matrix.clone());stats.instances++;
  }
  function box(parent,x,y,z,dx,dy,dz,c=color.steel,metal=.25,shadow=true){
    item(parent,cube,material(c,metal),[x,y,z],[dx,dy,dz],null,shadow);
  }
  function rod(parent,a,b,r,c=color.zinc,metal=.65,shadow=false){
    const av=new THREE.Vector3(...a),bv=new THREE.Vector3(...b),delta=bv.clone().sub(av),q=new THREE.Quaternion().setFromUnitVectors(up,delta.clone().normalize());
    item(parent,tube,material(c,metal,.44),av.add(bv).multiplyScalar(.5).toArray(),[r,delta.length(),r],q,shadow);
  }
  function beam(parent,a,b,width=.1,depth=.1,c=color.steel){
    const av=new THREE.Vector3(...a),bv=new THREE.Vector3(...b),delta=bv.clone().sub(av),q=new THREE.Quaternion().setFromUnitVectors(up,delta.clone().normalize());
    item(parent,cube,material(c,.55,.52),av.add(bv).multiplyScalar(.5).toArray(),[width,delta.length(),depth],q,true);
  }
  function sign(parent,text,x,y,z,w,h,rotation=0,bg='#e6e7dd',fg='#293f4c'){
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,h),view.materials.decal(text,{background:bg,color:fg,width:1024,height:160}));
    mesh.position.set(x,y,z);mesh.rotation.y=rotation;mesh.userData.context=true;parent.add(mesh);stats.panels++;
    return mesh;
  }
  function floorSign(parent,text,x,z,w,h,rotation=0,bg='#78847a',fg='#f0edda'){
    const m=sign(parent,text,x,.024,z,w,h,0,bg,fg);m.rotation.set(-Math.PI/2,0,rotation);return m;
  }
  function flangeColumn(parent,x,z,h){
    const f=compact?.11:.19, web=compact?.06:.09;
    for(const d of [-1,1])box(parent,x+d*(f-web/2),h/2,z,web,h,f*2,color.steel,.65);
    box(parent,x,h/2,z,f*2,h,web,color.steel,.65);
    const pad=compact?.38:.68;
    box(parent,x,.065,z,pad,.13,pad,color.zinc,.7);
    box(parent,x,.28,z,pad*.88,.43,pad*.88,color.plinth,.05);
    for(const dx of [-pad*.36,pad*.36])for(const dz of [-pad*.36,pad*.36])rod(parent,[x+dx,.13,z+dz],[x+dx,.19,z+dz],.027,color.dark,.7);
    stats.columns++;
  }
  function fixture(parent,x,z,axis,signRotation){
    // Wall-mounted hardware, entirely beyond the navigation boundary.
    const inside=axis==='x'?[x-.12,z]:[x,z-.12];
    box(parent,x,1.23,z,axis==='x'?.3:.8,1.55,axis==='x'?.8:.3,color.zinc,.45);
    for(let i=0;i<7;i++)box(parent,inside[0],.72+i*.095,inside[1],axis==='x'?.014:.6,.027,axis==='x'?.6:.014,color.dark,.2,false);
    sign(parent,'400 V  |  SERVICE',inside[0]-.012,1.65,inside[1]-.012,.64,.12,signRotation,'#d6c45a','#252e31');
    const fx=axis==='x'?x-.06:x+1.2,fz=axis==='x'?z+1.2:z-.06;
    rod(parent,[fx,.25,fz],[fx,1.1,fz],.105,0xa34236,.25,true);
    rod(parent,[fx,1.08,fz],[fx,1.22,fz],.045,color.dark,.4,false);
    stats.fixtures+=2;
  }
  function overhead(){
    const bottom=stats.overheadMinimumY, y=bottom+.43;
    const trussRows=Math.max(2,Math.round(sz/6));
    for(let row=0;row<=trussRows;row++){
      const z=-hz+row*sz/trussRows;
      beam(roofGroup,[-hx+.2,y,z],[hx-.2,y,z],.13,.15,color.zinc);
      beam(roofGroup,[-hx+.2,y+.72,z],[hx-.2,y+.72,z],.13,.15,color.steel);
      const n=Math.max(4,Math.round(sx/3));
      for(let i=0;i<n;i++){
        const x=-hx+.2+i*(sx-.4)/n,xx=x+(sx-.4)/n;
        beam(roofGroup,[x,y+(i%2?.72:0),z],[xx,y+(i%2?0:.72),z],.065,.075,color.steel);
      }
    }
    for(let x=-hx+1;x<hx;x+=compact?1.2:3.8){
      box(roofGroup,x,y+.77,0,.08,.15,sz+.8,color.zinc,.65);
      if(!compact&&Math.abs(x)<sx*.18){
        box(roofGroup,x,y+.87,0,2.5,.035,sz-.4,0xa4bdc5,.15,false);
        for(let z=-hz;z<=hz;z+=2)box(roofGroup,x,y+.91,z,2.5,.035,.045,color.steel,.5,false);
      }else box(roofGroup,x,y+.89,0,compact?1.1:3.6,.065,sz+.8,color.roof,.6);
    }
    // Drone scenes retain ceiling separation; the arm cell is visual context only.
    for(const x of [-sx*.23,sx*.23]){
      box(roofGroup,x,bottom+.22,0,.6,.22,sz-.8,color.dark,.6);
      for(let z=-hz+1;z<hz;z+=1)box(roofGroup,x,bottom+.09,z,.57,.035,.06,color.zinc,.7,false);
      rod(roofGroup,[x+.58,bottom+.24,-hz+.4],[x+.58,bottom+.24,hz-.4],.095,color.pipe,.75);
      for(let z=-hz+2;z<hz;z+=6){
        rod(roofGroup,[x,y+.4,z],[x,bottom+.4,z],.013,color.steel,.5,false);
        box(roofGroup,x,bottom+.13,z,1.2,.12,.28,color.dark,.4,false);
        item(roofGroup,cube,lampMaterial,[x,bottom+.065,z],[1.13,.025,.23],null,false);
      }
    }
    if(world.kind==='factory'){
      box(roofGroup,0,bottom+.34,hz*.55,sx,.48,.55,color.ochre,.45);
      box(roofGroup,sx*.15,bottom+.05,hz*.55,1.1,.4,1.2,color.dark,.55);
    }
  }
  function facade(axis,side){
    const wall=new THREE.Group();wall.name=`wall-${axis}-${side}`;wall.userData.axis=axis;wall.userData.side=side;
    wall.userData.entity={kind:'context',name:side>0?'厂房远侧围护与设备':'厂房近侧围护',planningRole:'outside-navigation-domain'};
    group.add(wall);cutawayWalls.push(wall);
    const upper=new THREE.Group();upper.name=`upper-${axis}-${side}`;roofGroup.add(upper);
    const length=axis==='x'?sz:sx, fixed=(axis==='x'?hx:hz)+.48;
    const at=(parent,u,y,run,h,depth,c,metal=.2,shadow=true)=>axis==='x'?box(parent,side*fixed,y,u,depth,h,run,c,metal,shadow):box(parent,u,y,side*fixed,run,h,depth,c,metal,shadow);
    const count=Math.max(1,Math.ceil(length/(compact?2.5:6)));
    const gap=length/count;
    for(let k=0;k<=count;k++){
      const u=-length/2+k*gap;
      const x=axis==='x'?side*fixed:u,z=axis==='x'?u:side*fixed;
      flangeColumn(wall,x,z,cutHeight);
      if(eave>cutHeight)box(upper,x,(eave+cutHeight)/2,z,.3,eave-cutHeight,.3,color.steel,.65);
    }
    // Windows and profiled metal panels give the visible facade real construction scale.
    at(wall,0,.26,length+.7,.52,.26,color.plinth,.05);
    at(wall,0,compact?2.74:4.26,length,.13,.18,color.steel,.6);
    const windowBottom=compact?2.55:3.86, windowHeight=compact?.55:1.1;
    for(let k=0;k<count;k++){
      const u=-length/2+(k+.5)*gap;
      const docking=axis==='z'&&side>0&&!compact&&(k===1||k===count-2);
      if(docking){
        const doorW=Math.min(4,gap-.65),doorH=3.5;
        // Dock openings are never navigable: they sit beyond world bounds.
        at(wall,u,doorH/2,doorW+.22,doorH+.16,.21,color.dark,.2);
        for(let n=0;n<13;n++)at(wall,u,.16+n*.25,doorW,.21,.26,n%2?0xa8b3b4:0xb8c1be,.5,false);
        at(wall,u,3.63,doorW+.55,.22,.45,color.blue,.45);
        sign(wall,`DOCK ${String(k).padStart(2,'0')}`,u,3.65,side*(fixed-.25),doorW*.7,.19,Math.PI,'#40545f','#f0e5c8');
        for(const d of [-1,1])at(wall,u+d*(doorW/2+.18),.55,.16,1.1,.38,0x343b3c,.2);
        box(group,u,.18,hz+.9,doorW,.36,1.0,color.plinth,.08);
        box(group,u,.37,hz+.9,doorW,.035,.9,color.steel,.8);
        stats.fixtures++;
      }else{
        at(wall,u,(windowBottom-.5)/2+.5,gap-.08,windowBottom-.5,.13,color.wall,.15);
        const step=compact?.18:.3;
        for(let q=-gap/2+.12;q<gap/2-.1;q+=step)at(wall,u+q,(windowBottom-.5)/2+.5,.035,windowBottom-.5,.19,color.rib,.4,false);
      }
      at(wall,u,windowBottom+windowHeight/2,gap-.18,windowHeight,.09,color.glass,.32,false);
      for(let q=-gap/2+.2;q<gap/2;q+=gap/4)at(wall,u+q,windowBottom+windowHeight/2,.045,windowHeight+.08,.17,color.steel,.6,false);
      at(wall,u,windowBottom+windowHeight/2,gap-.18,.045,.18,color.steel,.6,false);
      const capBottom=windowBottom+windowHeight;
      if(cutHeight>capBottom)at(wall,u,(cutHeight+capBottom)/2,gap-.08,cutHeight-capBottom,.13,color.wall,.15);
      at(upper,u,(eave+cutHeight)/2,gap-.08,eave-cutHeight,.13,color.wall,.15);
    }
    // Perimeter roof edge remains visible in the cutaway, reading as a building.
    at(wall,0,cutHeight-.1,length+.7,.2,.22,color.steel,.6);
    if(side>0&&axis==='x'){
      fixture(wall,fixed,-length*.28,'x',-Math.PI/2);
      sign(wall,world.kind==='factory'?'PROCESS HALL  /  LINE A':'LOGISTICS HALL  /  A',fixed-.17,3.15,0,compact?2.3:5.7,.55,-Math.PI/2,'#dce1da','#304651');
      rod(wall,[fixed-.2,3.55,-length/2],[fixed-.2,3.55,length/2],.06,0xa84a3b,.4);
    }
    if(side>0&&axis==='z'){
      const u=-length*.37;
      sign(wall,'EXIT  →',u,2.72,fixed-.18,1.0,.27,Math.PI,'#37756b','#f2f3e7');
      at(wall,u,1.23,1.1,2.46,.29,color.blue,.3);
      at(wall,u,1.64,.62,.4,.32,color.glass,.1,false);
      at(wall,u,1.0,.66,.045,.36,color.zinc,.7,false);
    }
  }
  function loadingYard(){
    if(compact)return;
    const yardZ=hz+3.1;
    box(group,0,-.10,yardZ,sx+1.5,.16,5.8,color.asphalt,.05,false);
    for(let x=-hx+1;x<hx;x+=3.5){
      box(group,x,.003,hz+3.3,.065,.006,4.2,0xcac2a4,.05,false);
      for(let k=0;k<4;k++){
        const m=new THREE.Quaternion().setFromAxisAngle(up,-Math.PI/4);
        item(group,cube,material(color.ochre,.05),[x+k*.36-1,.008,hz+1.8],[.12,.014,1.2],m,false);
      }
    }
    const x=-sx*.22,z=hz+4.9;
    // A parked short trailer remains outside the navigation rectangle in all views.
    const trailer=new THREE.Group();trailer.name='parked-dock-trailer';
    trailer.userData.entity={kind:'context',name:'场外停靠货厢',planningRole:'outside-navigation-domain'};group.add(trailer);
    box(trailer,x,1.03,z,2.52,.24,7.9,color.dark,.6);
    box(trailer,x,2.3,z,2.5,2.3,7.9,0xd5d8d1,.3);
    box(trailer,x,3.49,z,2.56,.08,7.98,color.zinc,.6);
    for(const side of [-1,1]){
      for(let k=0;k<28;k++)box(trailer,x+side*1.265,2.32,z-3.8+k*.28,.023,2.2,.035,0xb6c0bb,.55,false);
      for(const zz of [-2.35,-1.35]){
        rod(trailer,[x+side*1.1,.55,z+zz],[x+side*1.45,.55,z+zz],.5,0x252c2e,.1,true);
        rod(trailer,[x+side*1.46,.55,z+zz],[x+side*1.48,.55,z+zz],.22,color.zinc,.7,false);
      }
      box(trailer,x+side*1.29,1.26,z, .025,.085,7.7,color.white,.1,false);
      sign(trailer,'LOGISTICS  /  01',x+side*1.284,2.6,z,3.2,.3,side*Math.PI/2,'#d7dbd3','#52656b');
    }
    for(const dx of [-.9,.9])box(trailer,x+dx,.56,z+2.65,.12,1.0,.12,color.dark,.6);
    stats.fixtures++;
  }
  function floorDetails(){
    const floorGroup=new THREE.Group();floorGroup.name='paint-and-floor-services';floorGroup.userData.entity={kind:'context',name:'作业分区与地面标线',planningRole:'surface-marking'};group.add(floorGroup);
    // Expansion joints and drain grilles remain flush with the existing floor.
    for(let x=-hx+4;x<hx;x+=6)box(floorGroup,x,.006,0,.022,.006,sz-.05,0x717b77,.05,false);
    for(let z=-hz+4;z<hz;z+=6)box(floorGroup,0,.006,z,sx-.05,.006,.022,0x717b77,.05,false);
    for(const z of [-hz+.45,hz-.45]){
      box(floorGroup,0,.008,z,sx-.6,.008,.18,0x687171,.4,false);
      for(let x=-hx+.5;x<hx-.4;x+=.28)box(floorGroup,x,.014,z,.025,.005,.16,color.zinc,.6,false);
    }
    for(const zone of world.zones||[]){
      if(!Array.isArray(zone.center)||!Array.isArray(zone.size))continue;
      const [x,z]=zone.center,[dx,dz]=zone.size;
      const c=typeof zone.color==='number'?zone.color:color.yellow;
      for(const side of [-1,1]){
        box(floorGroup,x+side*dx/2,.015,z,.07,.008,dz,c,.05,false);
        box(floorGroup,x,.015,z+side*dz/2,dx,.008,.07,c,.05,false);
      }
      floorSign(floorGroup,zone.name||zone.id,x,z+dz/2-.5,Math.min(dx-.3,4.8),.65,0,'#748475','#f0ebcf');
    }
    if(!world.zones?.length){
      floorSign(floorGroup,world.kind==='factory'?'MATERIAL TRANSFER':'RECEIVING / STAGING',0,-hz+1.2,Math.min(sx*.4,7),.55,0,'#748475','#eee7c8');
    }
  }
  function solarContext(){
    const posts=new THREE.Group();posts.name='outdoor-perimeter';group.add(posts);
    for(const side of [-1,1]){
      for(let x=-hx;x<=hx+.01;x+=3){
        rod(posts,[x,0,side*(hz+.5)],[x,2.4,side*(hz+.5)],.045,color.zinc,.65);
        for(let y=.25;y<2.4;y+=.32)rod(posts,[Math.max(-hx,x-3),y,side*(hz+.5)],[x,y,side*(hz+.5)],.008,color.zinc,.6);
      }
      for(let z=-hz;z<=hz+.01;z+=3){
        rod(posts,[side*(hx+.5),0,z],[side*(hx+.5),2.4,z],.045,color.zinc,.65);
        for(let y=.25;y<2.4;y+=.32)rod(posts,[side*(hx+.5),y,Math.max(-hz,z-3)],[side*(hx+.5),y,z],.008,color.zinc,.6);
      }
    }
    const x=hx+2.1,z=hz*.2;
    box(group,x,-.05,z,3.2,.1,5.4,color.plinth,.03);
    box(group,x,1.3,z,2.5,2.6,4.6,0xb9c6c0,.3);
    box(group,x,2.65,z,2.75,.16,4.9,color.blue,.5);
    for(let k=0;k<13;k++)box(group,x-1.27,.45+k*.12,z,.025,.035,3.4,color.dark,.4,false);
    sign(group,'INVERTER  /  01',x-1.28,2.25,z,2.8,.3,-Math.PI/2,'#b9c6c0','#36494e');
    floorSign(group,'SERVICE ACCESS',0,-hz+.8,6,.6,0,'#868779','#e8e5c9');
    stats.fixtures++;
  }
  if(['warehouse','factory','workcell'].includes(world.kind)){
    // A thin slab under the navigation plane ties the cutaway to its foundation.
    box(group,0,-.22,0,sx+1.6,.42,sz+1.6,color.plinth,.04);
    for(const axis of ['x','z'])for(const side of [-1,1])facade(axis,side);
    overhead();floorDetails();loadingYard();
  }else if(world.kind==='solar')solarContext();

  for(const batch of batches.values()){
    const mesh=new THREE.InstancedMesh(batch.geometry,batch.material,batch.matrices.length);
    batch.matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));mesh.instanceMatrix.needsUpdate=true;
    mesh.castShadow=batch.shadow;mesh.receiveShadow=true;mesh.userData.context=true;
    mesh.computeBoundingBox();mesh.computeBoundingSphere();batch.parent.add(mesh);instanceMeshes.push(mesh);stats.drawCalls++;
  }
  stats.drawCalls+=stats.panels;
  stats.eaveHeight=eave;stats.cutawayHeight=cutHeight;stats.layout=world.layout||'legacy';
  group.userData.environmentStats=stats;view.content.add(group);
  let cutaway=true;
  function updateCamera(camera){
    if(!cutaway)return;
    const p=camera?.position;
    for(const wall of cutawayWalls){
      const component=p?(wall.userData.axis==='x'?p.x:p.z):-1;
      // Hide the two near facades in overview so equipment and trajectories remain visible.
      wall.visible=component*wall.userData.side<0;
    }
  }
  function setCutaway(value){
    cutaway=Boolean(value);roofGroup.visible=!cutaway;
    if(cutaway)updateCamera(view.camera);else for(const wall of cutawayWalls)wall.visible=true;
  }
  setCutaway(true);
  return {group,roofGroup,cutawayWalls,stats,setCutaway,updateCamera,
    dispose(){for(const mesh of instanceMeshes)mesh.dispose();},
  };
}
