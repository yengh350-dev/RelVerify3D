import * as THREE from 'three';

/** Detailed, deterministic fixtures. Every part stays inside the planner's AABB. */
const PALETTE = {
  frame: 0x364e62, beam: 0xd48b32, steel: 0x8b9599, dark: 0x29343c,
  wood: 0x927552, cardboard: 0xb99b72, lightBox: 0xc8b292,
  cream: 0xd0d3ce, rubber: 0x222b30, green: 0x668375,
};
const UP = new THREE.Vector3(0, 1, 0);
const hash = text => [...String(text)].reduce((v, c) => (Math.imul(v, 31) + c.charCodeAt(0)) >>> 0, 2166136261);
const index = (seed, n) => ((Math.imul(seed ^ n, 1664525) + 1013904223) >>> 0);
const surface = (view, kind, color) => view.materials.surface?.(kind, color)
  || view.materials.mat(color, ['steel', 'paint'].includes(kind) ? .4 : 0, kind === 'rubber' ? .92 : .68);

function geometry(view, key, make) {
  const pool = view.materials.geometries;
  if (!pool.has(key)) pool.set(key, make());
  return pool.get(key);
}

// Unit geometry plus per-instance transforms keeps bolts, cartons and rollers cheap.
class Parts {
  constructor(view, parent) {
    this.view = view; this.parent = parent; this.groups = new Map();
    this.boxGeo = geometry(view, 'industrial-unit-box', () => new THREE.BoxGeometry(1, 1, 1));
    this.cylinderGeo = geometry(view, 'industrial-unit-cylinder', () => new THREE.CylinderGeometry(.5, .5, 1, 16));
  }
  add(g, material, position, scale, rotation, name) {
    const key = g.uuid + material.uuid;
    if (!this.groups.has(key)) this.groups.set(key, { g, material, instances: [] });
    this.groups.get(key).instances.push({ matrix: new THREE.Matrix4().compose(
      new THREE.Vector3(...position), rotation || new THREE.Quaternion(), new THREE.Vector3(...scale)), name });
  }
  box(x, y, z, sx, sy, sz, kind = 'paint', color = PALETTE.frame, name = 'fixture') {
    this.add(this.boxGeo, surface(this.view, kind, color), [x,y,z], [sx,sy,sz], null, name);
  }
  cylinder(x, y, z, radius, height, kind = 'steel', color = PALETTE.steel, axis = UP, name = 'cylinder') {
    this.add(this.cylinderGeo, surface(this.view, kind, color), [x,y,z], [radius*2,height,radius*2],
      new THREE.Quaternion().setFromUnitVectors(UP, axis), name);
  }
  beam(a, b, radius, kind = 'steel', color = PALETTE.steel) {
    const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), delta = to.clone().sub(from);
    this.cylinder(...from.add(to).multiplyScalar(.5).toArray(), radius, delta.length(), kind, color, delta.normalize(), 'brace / conduit');
  }
  finish() {
    let parts = 0;
    for (const {g, material, instances} of this.groups.values()) {
      const mesh = new THREE.InstancedMesh(g, material, instances.length);
      instances.forEach((item, i) => mesh.setMatrixAt(i, item.matrix));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.userData.industrialParts = instances.map(item => item.name);
      mesh.computeBoundingBox(); mesh.computeBoundingSphere();
      this.parent.add(mesh); parts += instances.length;
    }
    this.parent.userData.detailParts = parts;
    this.parent.userData.detailDraws = this.groups.size;
  }
}

function labelMaterial(view, title, detail = '', { dark = false, barcode = false } = {}) {
  const key = `industrial-label:${title}:${detail}:${dark}:${barcode}`;
  if (view.materials.materials.has(key)) return view.materials.materials.get(key);
  if (typeof document === 'undefined') return surface(view, 'paint', dark ? PALETTE.dark : PALETTE.cream);
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 192;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = dark ? '#22333b' : '#e9e7dc'; ctx.fillRect(0,0,512,192);
  ctx.fillStyle = dark ? '#9fc3bb' : '#39434a'; ctx.fillRect(20,18,7,150);
  ctx.fillStyle = dark ? '#e0eeec' : '#26313a';
  ctx.textBaseline = 'top'; ctx.font = '600 45px Arial'; ctx.fillText(title,44,25,448);
  ctx.font = '24px Arial'; ctx.fillStyle = dark ? '#9db4b6' : '#5e686b'; ctx.fillText(detail,44,83,448);
  if (barcode) {
    ctx.fillStyle = '#26313a';
    const seed = hash(title + detail);
    for (let x=45,i=0; x<462; i++) { const width = 2 + index(seed,i)%4; if(i%2===0)ctx.fillRect(x,125,width,35);x+=width+2; }
  } else {
    ctx.strokeStyle = dark ? '#4b626b' : '#b9bdb8'; ctx.lineWidth = 2; ctx.strokeRect(43,126,414,30);
    ctx.font = '18px Arial'; ctx.fillText(dark ? 'LOCAL MODEL / SIMULATION' : 'SYNTHETIC INVENTORY / RV3D',54,133);
  }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  view.materials.textures?.push(texture);
  const material = new THREE.MeshStandardMaterial({ map:texture, roughness:.77, metalness:.05, side:THREE.DoubleSide });
  view.materials.materials.set(key,material); return material;
}

function plate(view, parent, title, detail, x,y,z,width,height,normal='z',options={}) {
  const g = geometry(view, `industrial-plane:${width}:${height}`, () => new THREE.PlaneGeometry(width,height));
  const mesh = new THREE.Mesh(g,labelMaterial(view,title,detail,options));
  mesh.position.set(x,y,z); if(normal==='x')mesh.rotation.y=Math.PI/2; if(normal==='-x')mesh.rotation.y=-Math.PI/2;
  if(normal==='-z')mesh.rotation.y=Math.PI; parent.add(mesh); return mesh;
}

function inspectionGlass(view,parent,x,y,z,width,height) {
  const key='industrial-inspection-glass';
  if(!view.materials.materials.has(key))view.materials.materials.set(key,new THREE.MeshPhysicalMaterial({
    color:0x8aa8b1,metalness:.08,roughness:.18,transparent:true,opacity:.34,depthWrite:false,side:THREE.DoubleSide,
  }));
  const geo=geometry(view,`industrial-window:${width}:${height}`,()=>new THREE.PlaneGeometry(width,height));
  const window=new THREE.Mesh(geo,view.materials.materials.get(key));window.position.set(x,y,z);parent.add(window);
}

function pallet(parts, x, y, z, width, depth) {
  for (const k of [-1,0,1]) parts.box(x+k*width*.34,y+.055,z,width*.13,.11,depth,'wood',PALETTE.wood,'pallet bearer');
  for (let k=0;k<7;k++) parts.box(x,y+.135,z-depth*.44+k*depth*.88/6,width,.05,depth*.095,'wood',0xa88c66,'pallet deck');
  for (const k of [-1,0,1]) parts.box(x,y+.018,z+k*depth*.34,width,.035,depth*.11,'wood',0x8c7251,'bottom board');
}

function cargo(view, parts, parent, x,y,z,width,depth,height,seed,lot) {
  const form = seed%5;
  const safeHeight = Math.max(.18,height);
  if(form===0 || form===1) {
    const rows = safeHeight>.7?2:1, boxH=(safeHeight-.07)/rows;
    for(let row=0;row<rows;row++)for(let ix=0;ix<2;ix++)for(let iz=0;iz<2;iz++) {
      if(row===1&&ix===1&&iz===1&&seed%3===0)continue;
      const bx=x+(ix-.5)*width*.48,bz=z+(iz-.5)*depth*.48,bw=width*.45,bd=depth*.45;
      const color=(index(seed,row+ix+iz)%2)?PALETTE.cardboard:PALETTE.lightBox;
      parts.box(bx,y+boxH*(row+.5),bz,bw,boxH-.025,bd,'cardboard',color,'corrugated carton');
      parts.box(bx,y+boxH*(row+1)-.01,bz,.055,.012,bd*.98,'plastic',0xc7b891,'packing tape');
      parts.box(bx+bw*.5-.007,y+boxH*(row+.5),bz,.012,boxH*.94,.055,'plastic',0xc7b891,'vertical tape');
    }
    if(form===1) {
      // Stretch-wrap turns highlight in light; the underlying box shape stays inspectable.
      for(let k=0;k<5;k++) {
        const bandY=y+safeHeight*(.08+k*.20);
        for(const side of [-1,1])parts.box(x+side*width*.488,bandY,z,.012,.045,depth*.98,'plastic',0xd6dcd5,'stretch-wrap band');
        for(const side of [-1,1])parts.box(x,bandY,z+side*depth*.488,width*.98,.045,.012,'plastic',0xd6dcd5,'stretch-wrap band');
      }
    }
  } else if(form===2) {
    parts.box(x,y+safeHeight*.5,z,width*.94,safeHeight,depth*.94,'wood',0xb09a75,'timber crate');
    for(const side of [-1,1])for(const u of [-.36,.36]) {
      parts.box(x+side*width*.477,y+safeHeight*.5,z+depth*u,.035,safeHeight*.94,.055,'wood',0x897052,'crate corner batten');
      parts.box(x+width*u,y+safeHeight*.5,z+side*depth*.477,.055,safeHeight*.94,.035,'wood',0x897052,'crate corner batten');
    }
    for(const u of [-.32,.32])parts.box(x+width*u,y+safeHeight*.5,z,.026,safeHeight+.008,depth*.97,'steel',0x565d5c,'shipping strap');
  } else if(form===3) {
    const radius=Math.min(width,depth)*.212,h=Math.min(safeHeight,.78);
    for(const ix of [-1,1])for(const iz of [-1,1]) {
      const dx=x+ix*width*.245,dz=z+iz*depth*.245;
      parts.cylinder(dx,y+h/2,dz,radius,h,'paint',seed%2?0x4a6874:0x697b65,UP,'sealed material drum');
      for(const level of [.06,.38,.72])parts.cylinder(dx,y+h*level,dz,radius*1.035,.035,'steel',0x7b8a8d,UP,'drum rolling hoop');
      parts.cylinder(dx,y+h+.006,dz,radius*.92,.012,'steel',0xa2aaa6,UP,'drum lid');
      parts.cylinder(dx+radius*.45,y+h+.02,dz,.028,.015,'steel',PALETTE.dark,UP,'drum bung');
    }
  } else {
    const layers=Math.max(1,Math.floor(safeHeight/.29)),h=Math.min(.28,safeHeight/layers-.015);
    for(let level=0;level<layers;level++)for(const iz of [-1,1]) {
      const py=y+h*(level+.5)+level*.014,pz=z+iz*depth*.245;
      parts.box(x,py,pz,width*.95,h,depth*.45,'plastic',0x657d83,'returnable tote');
      parts.box(x,py+h*.46,pz,width*.98,.025,depth*.47,'plastic',0x8ea0a2,'tote stacking rim');
      for(const side of [-1,1])parts.box(x+side*width*.478,py,pz,.012,.055,depth*.18,'rubber',PALETTE.dark,'recessed tote handle');
      for(let k=-2;k<=2;k++)for(const side of [-1,1])parts.box(x+k*width*.16,py,pz+side*depth*.226,.018,h*.75,.012,'plastic',0x526a73,'tote rib');
    }
  }
  plate(view,parent,'LOT '+lot,'SIM / STORAGE',x+width*.5-.002,y+Math.min(.26,safeHeight*.52),z,
    Math.min(depth*.45,.52),Math.min(.19,safeHeight*.45),'x',{barcode:true});
}

function rack(view, o, parent) {
  const group=new THREE.Group();group.position.set(o.x,0,o.z);parent.add(group);
  const p=new Parts(view,group),seed=hash(o.id),px=o.sx/2-.13,pz=o.sz/2-.13;
  const bayCount=Math.max(1,Math.round(o.sz/2.9)),bayDepth=(2*pz)/bayCount;
  const levels=Math.max(1,Math.floor((o.h-.25)/1.06)),spacing=(o.h-.35)/levels;
  for(let i=0;i<=bayCount;i++)for(const side of [-1,1]) {
    const x=side*px,z=-pz+i*bayDepth;
    p.box(x,.035,z,.22,.07,.22,'steel',0x57616a,'anchored baseplate');
    p.box(x,o.h/2,z,.075,o.h-.05,.09,'paint',PALETTE.frame,'rack upright');
    p.box(x+side*.042,o.h/2,z,.018,o.h-.12,.047,'steel',0x7e929b,'upright folded edge');
    for(const dx of [-.068,.068])for(const dz of [-.068,.068])p.cylinder(x+dx,.077,z+dz,.014,.016,'steel',0xb6bfc1,UP,'anchor bolt');
    for(let y=.24;y<o.h-.1;y+=.26)p.box(x+side*.041,y,z,.007,.035,.028,'rubber',0x263746,'upright punched slot');
    // End-frame bracing sits inside the upright footprint.
    if(i===0||i===bayCount)for(let y=.3;y<o.h-1.05;y+=1.05) {
      p.beam([-px+.06,y,z],[px-.06,Math.min(y+.94,o.h-.08),z],.018,'steel',0x87969a);
      p.beam([px-.06,y,z],[-px+.06,Math.min(y+.94,o.h-.08),z],.018,'steel',0x87969a);
    }
  }
  for(let level=0;level<levels;level++) {
    const y=.18+level*spacing;
    for(const side of [-1,1]) {
      p.box(side*px,y,0,.11,.14,o.sz-.16,'paint',PALETTE.beam,'load beam');
      p.box(side*px,y+.073,0,.125,.014,o.sz-.17,'paint',0xecb458,'beam worn edge');
    }
    for(let k=0;k<bayCount;k++) {
      const z=-pz+(k+.5)*bayDepth,width=o.sx-.38,depth=bayDepth-.25;
      for(const dz of [-depth*.44,0,depth*.44])p.box(0,y-.005,z+dz,o.sx-.22,.045,.065,'steel',PALETTE.steel,'shelf support');
      if(level>0&&index(seed,level*7+k)%9===0)continue;
      const base=y+.075;
      pallet(p,0,base,z,width,depth);
      const height=Math.min(spacing-.31,o.h-(base+.17)-.06);
      cargo(view,p,group,0,base+.17,z,width*.95,depth*.94,height,index(seed,level*3+k),
        String((seed%89)+10)+'-'+String(level+1)+String(k+1));
    }
  }
  for(const side of [-1,1])p.box(side*px,.24,pz-.01,.16,.45,.18,'paint',0xdba13c,'upright impact protector');
  const signWidth=Math.min(o.sx-.3,1.6),signY=Math.min(o.h-.18,3.9);
  plate(view,group,'RACK '+String(seed%99).padStart(2,'0'),'AISLE / '+bayCount+' BAYS',0,signY,pz+.052,signWidth,.30,'z');
  p.finish();
}

function machine(view,o,parent) {
  const g=new THREE.Group();g.position.set(o.x,0,o.z);parent.add(g);const p=new Parts(view,g);
  const sx=o.sx,sz=o.sz,h=o.h,front=sz*.43,seed=hash(o.id),white=seed%2?0xc5ccc7:0xbfc9cb;
  p.box(0,.17,0,sx*.94,.34,sz*.94,'steel',0x37454b,'machine base');
  p.box(0,h*.19,0,sx*.88,h*.29,sz*.85,'paint',0x788c91,'cast support / chip enclosure');
  for(const side of [-1,1]) {
    p.box(side*sx*.43,h*.51,0,sx*.12,h*.86,sz*.86,'paint',white,'machine enclosure');
    p.box(side*sx*.465,h*.51,0,.025,h*.82,sz*.82,'paint',0xd8ddd7,'folded panel edge');
    for(let y=.4;y<h-.2;y+=.42)for(const z of [-sz*.34,sz*.34])p.cylinder(side*sx*.48,y,z,.022,.018,'steel',0x7d898f,new THREE.Vector3(1,0,0),'service panel fastener');
  }
  p.box(0,h*.52,-sz*.405,sx*.82,h*.81,sz*.07,'paint',white,'rear enclosure');
  p.box(0,h*.91,0,sx*.88,h*.16,sz*.86,'paint',white,'machine roof');
  p.box(0,h*.83,front+.02,sx*.79,.045,.045,'steel',0x52636c,'sliding door rail');
  // Bed, linear guides and spindle remain visible through the inset inspection glazing.
  p.box(0,h*.37,0,sx*.65,.16,sz*.58,'steel',0x87999e,'milling table');
  for(let i=-3;i<=3;i++)p.box(i*sx*.075,h*.395,0,.035,.015,sz*.53,'rubber',0x394b54,'table T-slot');
  p.box(0,h*.69,-sz*.13,sx*.31,h*.29,sz*.26,'paint',0xc2c9c3,'vertical spindle head');
  p.cylinder(0,h*.48,-sz*.13,sx*.048,h*.15,'steel',0xa8b6b8,UP,'spindle');
  p.box(0,h*.417,0,sx*.17,.075,sz*.16,'steel',0xa3a5a0,'clamped workpiece');
  for(const side of [-1,1]) {
    const x=side*sx*.186;
    p.box(x,h*.348,front,sx*.35,h*.176,.08,'paint',white,'inspection door lower panel');
    p.box(x,h*.797,front,sx*.35,h*.086,.08,'paint',white,'inspection door upper panel');
    for(const edge of [-1,1]) {
      p.box(x+edge*sx*.152,h*.595,front,sx*.046,h*.318,.08,'paint',white,'inspection door side frame');
      p.box(x+edge*sx*.132,h*.595,front+.044,sx*.014,h*.34,.018,'rubber',0x304853,'window gasket');
      p.box(x,h*(.595+edge*.163),front+.044,sx*.278,h*.014,.018,'rubber',0x304853,'window gasket');
    }
    inspectionGlass(view,g,x,h*.595,front+.056,sx*.258,h*.318);
    p.box(x-sx*.09,h*.625,front+.063,sx*.018,h*.25,.006,'plastic',0x9db1b4,'glazing highlight');
    p.box(side*.065,h*.51,front+.13,.042,h*.19,.05,'steel',0x9ba9ac,'door handle');
  }
  const cx=sx*.373,cz=front+.10;
  p.box(cx,h*.57,cz,sx*.15,h*.39,.14,'paint',0x394a53,'operator console');
  plate(view,g,'CNC '+String(seed%90+10),'PROGRAM / IDLE',cx,h*.63,cz+.073,sx*.12,h*.14,'z',{dark:true});
  for(let i=0;i<3;i++)for(let j=0;j<3;j++)p.box(cx+(i-1)*sx*.032,h*.50+j*h*.025,cz+.078,sx*.018,h*.012,.015,'plastic',j===0?0xa5b6bd:0x657c87,'console key');
  p.cylinder(cx-sx*.035,h*.455,cz+.087,.045,.025,'paint',0xb8583d,new THREE.Vector3(0,0,1),'emergency stop');
  for(const side of [-1,1])for(let z=-sz*.26;z<sz*.28;z+=.18)p.box(side*sx*.494,h*.21,z,.009,.025,.13,'rubber',0x374b52,'ventilation louvre');
  const top=h*.986;
  p.cylinder(-sx*.34,top-.07,-sz*.31,.038,.14,'paint',0x7ea897,UP,'idle indicator');
  p.beam([-sx*.32,h*.43,-sz*.46],[-sx*.32,h*.81,-sz*.46],.042,'steel',0x596a73);
  p.beam([-sx*.32,h*.81,-sz*.46],[sx*.29,h*.81,-sz*.46],.042,'steel',0x596a73);
  plate(view,g,'PRECISION CELL','RV3D / PROCESS EQUIPMENT',-sx*.07,h*.91,front+.064,sx*.42,h*.09,'z');
  p.finish();
}

function conveyor(view,o,parent) {
  const g=new THREE.Group();g.position.set(o.x,0,o.z);parent.add(g);
  const wide=o.sx>o.sz,width=Math.min(o.sx,o.sz),length=Math.max(o.sx,o.sz),h=o.h;
  if(wide)g.rotation.y=Math.PI/2;
  const p=new Parts(view,g),top=h*.68,rollerRadius=Math.min(.065,width*.04);
  for(const side of [-1,1])p.box(side*width*.40,top,0,width*.08,.17,length*.98,'paint',0x68828b,'conveyor side frame');
  for(let z=-length*.46;z<=length*.46;z+=Math.max(1.4,length/6))for(const side of [-1,1]) {
    p.box(side*width*.35,top/2,z,.07,top,.09,'steel',0x899a9f,'conveyor leg');
    p.box(side*width*.35,.035,z,.18,.07,.23,'steel',0x485b64,'leveling foot');
    p.beam([-width*.35,.15,z],[width*.35,top-.12,z],.018,'steel',0x7a919b);
  }
  const n=Math.ceil(length*.96/.18),gap=length*.96/n;
  for(let i=0;i<n;i++)p.cylinder(0,top+.032,-length*.48+(i+.5)*gap,rollerRadius,width*.75,'steel',0xa2aeb0,new THREE.Vector3(1,0,0),'idler roller');
  for(const side of [-1,1])p.box(side*width*.47,top+.15,0,.035,.045,length*.98,'steel',0x9aabb1,'package guide rail');
  for(let z=-length*.35,i=0;z<length*.4;z+=2.8,i++) {
    const bh=Math.min(h-top-.12,.38),bw=width*.48,bd=Math.min(length*.11,.68);
    if(bh<.08)continue;
    p.box(0,top+.10+bh/2,z,bw,bh,bd,'cardboard',i%2?PALETTE.lightBox:PALETTE.cardboard,'conveyor staging carton');
    p.box(0,top+.105+bh,z,.045,.009,bd,'plastic',0xd3c69f,'carton sealing tape');
  }
  p.box(width*.33,top*.43,length*.36,width*.23,.22,.32,'paint',0x507384,'drive motor');
  p.finish();
}

function cabinet(view,o,parent) {
  const g=new THREE.Group();g.position.set(o.x,0,o.z);parent.add(g);const p=new Parts(view,g),sx=o.sx,sz=o.sz,h=o.h;
  p.box(0,.08,0,sx*.92,.16,sz*.9,'steel',0x4e6068,'cabinet plinth');
  p.box(0,h*.52,0,sx*.92,h*.95,sz*.90,'paint',0xa5b2b4,'electrical cabinet');
  p.box(0,h*.52,sz*.456,.012,h*.88,.012,'rubber',0x4b5c61,'door seam');
  for(const side of [-1,1]) {
    p.box(side*sx*.035,h*.51,sz*.465,.022,h*.17,.025,'steel',0x4b626b,'cabinet handle');
    for(let i=0;i<8;i++)p.box(side*sx*.23,h*.17+i*.035,sz*.455,sx*.33,.012,.014,'rubber',0x596c75,'cooling louvre');
    for(const y of [.21,.68])p.box(side*sx*.438,h*y,sz*.464,.032,.075,.025,'steel',0x74868b,'cabinet hinge');
  }
  plate(view,g,'CONTROL / '+String(hash(o.id)%99).padStart(2,'0'),'ISOLATED MODEL',0,h*.79,sz*.466,sx*.66,Math.min(.25,h*.18),'z');
  p.finish();
}

function palletLoad(view,o,parent) {
  const g=new THREE.Group();g.position.set(o.x,0,o.z);parent.add(g);const p=new Parts(view,g);
  pallet(p,0,.015,0,o.sx*.92,o.sz*.92);
  cargo(view,p,g,0,.185,0,o.sx*.88,o.sz*.88,o.h-.23,hash(o.id),String(hash(o.id)%900+100));
  p.finish();
}

function packing(view,o,parent) {
  const g=new THREE.Group();g.position.set(o.x,0,o.z);parent.add(g);const p=new Parts(view,g),sx=o.sx,sz=o.sz,h=o.h,bench=Math.min(.88,h*.46);
  for(const x of [-sx*.41,sx*.41])for(const z of [-sz*.38,sz*.38])p.box(x,bench*.47,z,.085,bench*.94,.085,'paint',0x657e88,'packing bench leg');
  p.box(0,bench,0,sx*.94,.09,sz*.88,'wood',0xa69b7c,'packing surface');
  p.box(0,.28,-sz*.10,sx*.82,.045,sz*.55,'steel',0x83999f,'lower tool shelf');
  for(const side of [-1,1])p.box(side*sx*.42,(bench+h*.92)/2,-sz*.40,.055,h*.92-bench,.055,'paint',0x607c86,'station mast');
  p.box(0,h*.91,-sz*.40,sx*.89,.07,.18,'paint',0xc8d0ca,'task light fixture');
  p.box(0,h*.892,-sz*.40,sx*.78,.012,.12,'plastic',0xe9ecdc,'task light diffuser');
  p.box(sx*.19,bench+.16,0,sx*.29,.27,sz*.28,'cardboard',PALETTE.cardboard,'packing carton');
  p.box(-sx*.25,bench+.12,sz*.18,sx*.23,.18,sz*.27,'plastic',0x586b74,'label printer');
  p.box(-sx*.25,bench+.218,sz*.18,sx*.18,.012,sz*.20,'plastic',0x87999c,'printer cover');
  plate(view,g,'PACK / '+String(hash(o.id)%99).padStart(2,'0'),'LABEL & DISPATCH',0,h*.77,-sz*.365,sx*.55,Math.min(.24,h*.12),'z');
  p.finish();
}

export function buildIndustrialObstacle(view, obstacle, parent, world) {
  const builders={rack,machine,pallet:palletLoad,conveyor,cabinet,packing};
  const build=builders[obstacle.type];
  if(!build)return false;
  build(view,obstacle,parent,world);
  parent.userData.industrialDetail=true;
  return true;
}
