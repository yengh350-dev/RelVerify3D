import {writeFile,mkdir} from 'node:fs/promises';
import {createScene,seededRandom} from './dist/engine.js';
const dest=new URL('./dist/assets/',import.meta.url);await mkdir(dest,{recursive:true});
const rand=seededRandom(20261007),points=[];
function surface(center,size,color,step=.12){
 const rgb=color.match(/\w\w/g).map(v=>parseInt(v,16));
 for(let face=0;face<6;face++){const axis=Math.floor(face/2),sign=face%2?1:-1,axes=[0,1,2].filter(a=>a!==axis);
  const na=Math.max(2,Math.ceil(size[axes[0]]/step)),nb=Math.max(2,Math.ceil(size[axes[1]]/step));
  for(let a=0;a<=na;a++)for(let b=0;b<=nb;b++){const p=[...center];p[axis]+=sign*size[axis]/2;p[axes[0]]+=(a/na-.5)*size[axes[0]];p[axes[1]]+=(b/nb-.5)*size[axes[1]];const scale=step*.55;points.push({pos:p,color:rgb.map(c=>Math.max(0,Math.min(255,c+(rand()-.5)*12))),scale:[scale,scale,scale],alpha:230});}
 }
}
surface([0,-.06,0],[8,.08,8],'dac6a7',.17);surface([0,1.2,-4],[8,2.5,.10],'e2e6de',.13);surface([-4,1.2,0],[.1,2.5,8],'e0e5df',.13);
for(const o of createScene().objects){
 if(o.category==='sofa'){surface([o.pos[0],.32,o.pos[1]],[2.05,.28,1.02],'8caa9e');surface([o.pos[0],.63,o.pos[1]-.42],[2.05,.5,.15],'9eb5a7');}
 else if(['table','bench'].includes(o.category)){surface([o.pos[0],o.size[1],o.pos[1]],[o.size[0],.09,o.size[2]],o.color.slice(1));for(const x of [-.4,.4])for(const z of [-.25,.25])surface([o.pos[0]+x,o.size[1]/2,o.pos[1]+z],[.07,o.size[1],.07],'9b8972',.08);}
 else if(o.category==='chair'){surface([o.pos[0],.48,o.pos[1]],[.72,.12,.6],o.color.slice(1));surface([o.pos[0],.75,o.pos[1]-.28],[.72,.42,.1],o.color.slice(1));}
 else surface([o.pos[0],o.size[1]/2,o.pos[1]],o.size,o.color.slice(1),.1);
}
const splats=Buffer.alloc(points.length*32);points.forEach((p,i)=>{const offset=i*32;for(let k=0;k<3;k++){splats.writeFloatLE(p.pos[k],offset+k*4);splats.writeFloatLE(p.scale[k],offset+12+k*4);splats[offset+24+k]=p.color[k];}splats[offset+27]=p.alpha;splats[offset+28]=255;splats[offset+29]=128;splats[offset+30]=128;splats[offset+31]=128;});
await writeFile(new URL('room-gaussians.splat',dest),splats);
let ply=`ply\nformat ascii 1.0\ncomment RelVerify3D procedural room; CC0; not a real scan\nelement vertex ${points.length}\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nend_header\n`;
ply+=points.map(p=>p.pos.map(n=>n.toFixed(4)).join(' ')+' '+p.color.map(n=>Math.round(n)).join(' ')).join('\n');await writeFile(new URL('room-points.ply',dest),ply);
await writeFile(new URL('scene-template.json',dest),JSON.stringify(createScene(),null,2));await writeFile(new URL('samples-provenance.json',dest),JSON.stringify({license:'CC0-1.0',generator:'generate-samples.mjs',seed:20261007,source:'Analytic furniture and room surfaces; no real scan, reconstruction or learned 3DGS training',count:points.length,files:['room-gaussians.splat','room-points.ply']},null,2));
process.stdout.write(`Generated ${points.length} genuine Gaussian records and matching PLY vertices.\n`);
