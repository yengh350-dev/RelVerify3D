import * as THREE from 'three';
import {buildIndustrialObstacle} from './industrial-equipment.js';

/** Workcell dressing only: no contact, cable dynamics, or safety interlock model. */
export function buildIndustrialWorkcellDetails(view) {
  if(view.world?.kind!=='workcell')return null;
  const group=new THREE.Group();group.name='precision-workcell-detail';
  group.userData.entity={kind:'context',name:'精密工位设施 / 接触与围护未建模',planningRole:'visual-only-arm-collision-unmodelled'};
  group.userData.context=true;group.userData.collisionChecksModelled=false;
  view.content.add(group);view.hitObjects?.push(group);
  const material=(color,kind='steel')=>view.materials.surface?.(kind,color)||view.materials.mat(color,kind==='steel'?.45:0,.68);
  const pooled=(name,make)=>{if(!view.materials.geometries.has(name))view.materials.geometries.set(name,make());return view.materials.geometries.get(name);};
  const unitBox=pooled('workcell-unit-box',()=>new THREE.BoxGeometry(1,1,1)),batches=new Map();
  function box(x,y,z,sx,sy,sz,color=0x718791,kind='steel') {
    const mat=material(color,kind),key=mat.uuid;
    if(!batches.has(key))batches.set(key,{mat,matrix:[]});
    batches.get(key).matrix.push(new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),new THREE.Quaternion(),new THREE.Vector3(sx,sy,sz)));
  }
  function tube(points,radius,color=0x394b55) {
    const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
    const mesh=new THREE.Mesh(new THREE.TubeGeometry(curve,32,radius,8,false),material(color,'rubber'));
    mesh.castShadow=true;group.add(mesh);
  }
  function label(text,x,y,z,width,height) {
    const geo=pooled('workcell-label:'+width+':'+height,()=>new THREE.PlaneGeometry(width,height));
    const m=new THREE.Mesh(geo,view.materials.decal(text,{background:'#e1e5dd',color:'#253944',width:512,height:128}));
    m.position.set(x,y,z);group.add(m);return m;
  }

  // Engraved docking footprints remain separate from the actual goal/part objects.
  const lines=[];
  const line=(a,b)=>lines.push(...a,...b);
  for(const goal of view.world.goals) {
    const [x,,z]=goal.pos,r=.23;
    for(const dx of [-r,r])for(const dz of [-r,r]) {
      line([x+dx,.778,z+dz],[x+dx-Math.sign(dx)*.085,.778,z+dz]);
      line([x+dx,.778,z+dz],[x+dx,.778,z+dz-Math.sign(dz)*.085]);
    }
  }
  const engraving=new THREE.BufferGeometry();engraving.setAttribute('position',new THREE.Float32BufferAttribute(lines,3));
  group.add(new THREE.LineSegments(engraving,new THREE.LineBasicMaterial({color:0x405b6b})));
  // An actual instanced hole pattern gives the fixture table a known 100 mm pitch.
  const holeGeo=pooled('workcell-mounting-hole',()=>new THREE.CircleGeometry(.008,12));
  const holes=[];
  for(let x=-1.6;x<=1.601;x+=.1)for(let z=-1.2;z<=1.201;z+=.1) {
    if(Math.hypot(x,z)<.35||view.world.goals.some(g=>Math.hypot(g.pos[0]-x,g.pos[2]-z)<.27))continue;
    holes.push(new THREE.Matrix4().compose(new THREE.Vector3(x,.7765,z),new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),-Math.PI/2),new THREE.Vector3(1,1,1)));
  }
  const holeMesh=new THREE.InstancedMesh(holeGeo,material(0x334751,'rubber'),holes.length);
  holes.forEach((m,i)=>holeMesh.setMatrixAt(i,m));holeMesh.computeBoundingBox();group.add(holeMesh);
  group.userData.mountingPitch_m=.1;

  // Steel cross-members, adjustable feet, service tray and local power equipment.
  for(const x of [-1.5,1.5])for(const z of [-1,1]) {
    box(x,.045,z,.20,.09,.20,0x354955,'rubber');
    box(x,.095,z,.065,.10,.065,0xa3afb0);
  }
  for(const z of [-1,1])box(0,.30,z,3.04,.055,.055,0x627d88);
  for(const x of [-1.5,1.5])box(x,.30,0,.055,.055,2.05,0x627d88);
  box(0,.35,-1.16,2.65,.08,.22,0x9ba5a0);
  for(let x=-1.25;x<1.3;x+=.18)box(x,.395,-1.16,.012,.015,.21,0x536975);
  box(-.85,.28,-.66,.65,.44,.43,0xa9b7b8,'paint');
  for(let i=0;i<7;i++)box(-.85,.15+i*.035,-.438,.47,.012,.012,0x617982);
  label('24 V / LOCAL I/O',-.85,.42,-.437,.48,.10);
  box(.78,.29,-.79,.66,.38,.26,0x7d9398,'paint');
  for(let i=0;i<4;i++) {
    const x=.57+i*.14;
    view.cylinder(group,x,.26,-.625,.035,.24,0xb7c5c3,.035,.45);
    box(x,.395,-.625,.055,.035,.06,i%2?0x677f8b:0x506876,'plastic');
    tube([[x,.40,-.625],[x,.47,-.74],[x+.10,.46,-1.16]],.009,0x688b9b);
  }
  tube([[-.80,.28,-.89],[-1.05,.13,-1.08],[.4,.13,-1.2],[.78,.29,-.94]],.022);
  tube([[-1.3,.40,-1.16],[-1.65,.48,-1.25],[-1.66,.76,-1.31],[-1.20,.788,-1.31]],.016);
  tube([[1.25,.40,-1.16],[1.62,.50,-1.25],[1.60,.78,-1.32],[.40,.788,-1.32]],.012,0x637f93);

  // Peripheral cabinets are visual context, not additions to the arm's collision model.
  buildIndustrialObstacle(view,{id:'CELL-01 TOOL',type:'cabinet',x:-2.35,z:.55,sx:.78,sz:.74,h:.86},group,view.world);
  buildIndustrialObstacle(view,{id:'CELL-01 PARTS',type:'pallet',x:-2.35,z:-.65,sx:.76,sz:.76,h:.64},group,view.world);
  box(-2.35,.897,.55,.72,.065,.69,0x667d89,'rubber');
  for(let k=-1;k<=1;k++) {
    box(-2.35+k*.18,.96,.55,.15,.06,.26,0x566b75,'plastic');
    box(-2.35+k*.18,.995,.55,.12,.01,.20,0xa1b5b6,'plastic');
  }
  // Pedestal HMI deliberately says SIM; the physical E-stop is not wired to a controller.
  box(-2.28,.63,1.42,.08,1.26,.08,0x5c7785);
  box(-2.28,.035,1.42,.42,.07,.36,0x607a83);
  box(-2.28,1.32,1.42,.56,.39,.13,0x455d6a,'paint');
  label('CELL 01 / SIM',-2.28,1.39,1.489,.45,.12);
  box(-2.28,1.24,1.492,.39,.06,.014,0x88a59e,'plastic');
  const stop=view.cylinder(group,-2.44,1.19,1.52,.038,.045,0xbd513c,.038,.05);stop.rotation.x=Math.PI/2;
  const stopRing=view.cylinder(group,-2.44,1.19,1.494,.055,.018,0xd9b751,.055,.05);stopRing.rotation.x=Math.PI/2;

  // See-through rear/right perimeter: front remains open for inspection and interaction.
  const fenceLines=[];
  const wire=(a,b)=>fenceLines.push(...a,...b);
  const fencePanel=(x1,z1,x2,z2)=>{
    const length=Math.hypot(x2-x1,z2-z1),count=Math.ceil(length/.10);
    for(let i=0;i<=count;i++) {
      const t=i/count,x=x1+(x2-x1)*t,z=z1+(z2-z1)*t;wire([x,.25,z],[x,1.76,z]);
    }
    for(let y=.25;y<=1.76;y+=.10)wire([x1,y,z1],[x2,y,z2]);
    for(const y of [.20,1.80]) {
      if(x1===x2)box(x1,y,(z1+z2)/2,.045,.045,length+.04,0x4b6572);
      else box((x1+x2)/2,y,z1,length+.04,.045,.045,0x4b6572);
    }
  };
  for(const [x,z]of [[-2.72,-2.12],[-.90,-2.12],[.88,-2.12],[2.65,-2.12],[2.65,-.47],[2.65,1.18]]) {
    box(x,.94,z,.065,1.88,.065,0xd49a36,'paint');box(x,.025,z,.19,.05,.19,0x506b78);
  }
  fencePanel(-2.72,-2.12,2.65,-2.12);fencePanel(2.65,-2.12,2.65,1.18);
  const wireGeo=new THREE.BufferGeometry();wireGeo.setAttribute('position',new THREE.Float32BufferAttribute(fenceLines,3));
  group.add(new THREE.LineSegments(wireGeo,new THREE.LineBasicMaterial({color:0x607985,transparent:true,opacity:.72})));
  label('CELL 01 / PRECISION ASSEMBLY',0,1.57,-2.09,1.14,.20);
  label('SIMULATION / CONTACT UNMODELLED',0,1.32,-2.09,1.18,.14);
  const pitchLabel=label('100 mm FIXTURE PITCH',1.05,.48,1.407,.78,.12);pitchLabel.userData.context=true;

  for(const {mat,matrix}of batches.values()) {
    const mesh=new THREE.InstancedMesh(unitBox,mat,matrix.length);
    matrix.forEach((m,i)=>mesh.setMatrixAt(i,m));mesh.castShadow=mesh.receiveShadow=true;mesh.computeBoundingBox();group.add(mesh);
  }
  group.traverse(object=>{object.userData.context=true;object.userData.collisionChecksModelled=false;});
  return group;
}
