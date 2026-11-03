import * as THREE from 'three';
import {RoomEnvironment} from './vendor/three/addons/environments/RoomEnvironment.js';
import {RoundedBoxGeometry} from './vendor/three/addons/geometries/RoundedBoxGeometry.js';
/** Reused materials and geometries keep detailed scenes within a laptop's drawing budget. */
export class EngineeringMaterials{
 constructor(renderer){this.materials=new Map();this.geometries=new Map();this.textures=[];const pm=new THREE.PMREMGenerator(renderer),room=new RoomEnvironment();this.envTarget=pm.fromScene(room,.04);room.dispose();pm.dispose();this.environment=this.envTarget.texture;}
 mat(color,metalness=0,roughness=.65){const key=[color,metalness,roughness].join(':');if(!this.materials.has(key))this.materials.set(key,new THREE.MeshStandardMaterial({color,metalness,roughness}));return this.materials.get(key);}
 boxGeometry(x,y,z,radius=0){const key=[x,y,z,radius].join(':');if(!this.geometries.has(key))this.geometries.set(key,radius?new RoundedBoxGeometry(x,y,z,2,Math.min(radius,x/3,y/3,z/3)):new THREE.BoxGeometry(x,y,z));return this.geometries.get(key);}
 surface(kind,color=0x9b9e9f){
  const metal={steel:.78,paint:.25,wood:0,cardboard:0,rubber:0,plastic:.03}[kind]??0;
  if(typeof document==='undefined')return this.mat(color,metal);
  const key='surface:'+kind+':'+color;if(this.materials.has(key))return this.materials.get(key);
  const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d'),im=ctx.createImageData(256,256);
  for(let y=0;y<256;y++)for(let x=0;x<256;x++){
   const seed=(Math.imul(x+19,374761393)^Math.imul(y+7,668265263))>>>0,noise=((seed^(seed>>>13))&255)/255;
   const grain=kind==='wood'?Math.sin(y*.25+Math.sin(x*.025)*2)*15:kind==='steel'?Math.sin(y*2.4)*8:0;
   const v=kind==='rubber'?180+noise*35:215+noise*30+grain,i=(y*256+x)*4;
   im.data[i]=im.data[i+1]=im.data[i+2]=v;im.data[i+3]=255;
  }
  ctx.putImageData(im,0,0);
  if(['steel','paint','plastic'].includes(kind)){ctx.strokeStyle='rgba(80,85,91,.12)';ctx.lineWidth=.5;for(let i=0;i<36;i++){const x=(i*97)%256,y=(i*53)%256;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+8+(i%5)*7,y+1);ctx.stroke();}}
  const texture=new THREE.CanvasTexture(canvas);texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.anisotropy=4;this.textures.push(texture);
  const m=new THREE.MeshStandardMaterial({color,metalness:metal,roughness:kind==='steel'?.46:kind==='plastic'?.58:.83,roughnessMap:texture,bumpMap:texture,bumpScale:kind==='wood'?.007:kind==='cardboard'?.002:.001});this.materials.set(key,m);return m;
 }
 floor(sx,sz,kind='warehouse'){
  const key='floor-'+sx+'-'+sz+'-'+kind;if(this.materials.has(key))return this.materials.get(key);
  const loader=new THREE.TextureLoader(),base='/assets/engineering/',t=(name,srgb=false)=>{const x=loader.load(base+name);x.wrapS=x.wrapT=THREE.RepeatWrapping;x.repeat.set(sx/4,sz/4);x.anisotropy=8;if(srgb)x.colorSpace=THREE.SRGBColorSpace;this.textures.push(x);return x;};
  const m=new THREE.MeshStandardMaterial({map:t('concrete-color.jpg',true),normalMap:t('concrete-normal.jpg'),normalScale:new THREE.Vector2(.15,.15),roughnessMap:t('concrete-roughness.jpg'),roughness:.77,metalness:.035,color:kind==='factory'?0x8d9898:kind==='workcell'?0xa7b2b0:0xa3a5a2});m.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.37, 0.36), 0.72);');};
  this.materials.set(key,m);return m;
 }
 contactShadow(){
  if(this.materials.has('contact-shadow'))return this.materials.get('contact-shadow');
  const c=document.createElement('canvas');c.width=c.height=128;const ctx=c.getContext('2d');
  const g=ctx.createRadialGradient(64,64,15,64,64,64);g.addColorStop(0,'rgba(16,22,27,.32)');g.addColorStop(.55,'rgba(16,22,27,.19)');g.addColorStop(1,'rgba(16,22,27,0)');ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
  const texture=new THREE.CanvasTexture(c);this.textures.push(texture);const m=new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});this.materials.set('contact-shadow',m);return m;
 }
 decal(text,{background='#f2f0e7',color='#2b3037',width=512,height=128}={}){const key='decal:'+JSON.stringify([text,background,color,width,height]);if(this.materials.has(key))return this.materials.get(key);const c=document.createElement('canvas');c.width=width;c.height=height;const ctx=c.getContext('2d');ctx.fillStyle=background;ctx.fillRect(0,0,width,height);ctx.fillStyle=color;ctx.font='600 48px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,width/2,height/2);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;this.textures.push(t);const m=new THREE.MeshStandardMaterial({map:t,roughness:.8,side:THREE.DoubleSide});this.materials.set(key,m);return m;}
}
