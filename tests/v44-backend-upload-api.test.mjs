import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

test('asset API rejects broken models without orphan files and accepts bundled assets with exact hashes', { timeout: 60000 }, async () => {
  const port=4437,base=`http://localhost:${port}`,storage=mkdtempSync(join(tmpdir(),'rv-upload-v44-'));
  const child=spawn(process.execPath,['server/index.mjs'],{env:{...process.env,PORT:String(port),RV_ORIGIN:base,RV_STORAGE:storage,RV_TEST_MODE:'0'},stdio:['ignore','pipe','pipe']});
  let log='';child.stdout.on('data',b=>log+=b);child.stderr.on('data',b=>log+=b);
  async function call(path,method='GET',body,cookie='') {
    const response=await fetch(base+path,{method,headers:{Origin:base,'X-RV-Client':'web',...(cookie?{Cookie:cookie}:{}),...(body && !(body instanceof FormData)?{'Content-Type':'application/json'}:{})},body:body instanceof FormData?body:body?JSON.stringify(body):undefined});
    return {status:response.status,body:await response.json(),cookie:response.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ')};
  }
  const form=(name,bytes)=>{const f=new FormData();f.append('file',new Blob([bytes]),name);return f;};
  try {
    let ready=false;
    for(let i=0;i<100;i++){try{ready=(await call('/api/v1/setup')).status===200;}catch{}if(ready)break;await delay(100);}
    assert.ok(ready,log);
    const credentials={name:'Upload QA',email:'upload@qa.invalid',password:'Upload-QA-Only-2026!'};
    assert.equal((await call('/api/v1/setup','POST',credentials)).status,200);
    const login=await call('/api/auth/sign-in/email','POST',credentials);assert.equal(login.status,200);
    const cookie=login.cookie;
    const project=await call('/api/v1/projects','POST',{name:'Upload admission',domain:'warehouse'},cookie);assert.equal(project.status,201);
    const pid=project.body.data.id,path=`/api/v1/projects/${pid}/assets`;
    for(const [name,bytes] of [['fake.ply',Buffer.from('ply fake content')],['truncated.splat',Buffer.alloc(31)],['fake.glb',Buffer.from('glTFxxx')]]) {
      const result=await call(path,'POST',form(name,bytes),cookie);assert.equal(result.status,422);assert.equal(result.body.error.code,'INVALID_FILE');
      assert.deepEqual(readdirSync(join(storage,'uploads')),[],'rejected assets leave no bytes');
    }
    const assets=[];
    for(const name of ['SheenChair.glb','room-points.ply','room-gaussians.splat']) {
      const bytes=readFileSync(new URL('../dist/assets/'+name,import.meta.url));
      const result=await call(path,'POST',form(name,bytes),cookie);assert.equal(result.status,201,JSON.stringify(result.body));
      assert.equal(result.body.data.hash,createHash('sha256').update(bytes).digest('hex'));
      const downloaded=await fetch(base+`/api/v1/assets/${result.body.data.id}/file`,{headers:{Cookie:cookie}});
      assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()),bytes);
      assets.push(result.body.data);
    }
    const account={name:'Viewer QA',email:'upload-viewer@qa.invalid',password:credentials.password};
    const user=await call('/api/v1/admin/users','POST',account,cookie);assert.equal(user.status,201);
    await call(`/api/v1/projects/${pid}/members`,'PUT',{userId:user.body.data.id,permission:'viewer'},cookie);
    const viewer=await call('/api/auth/sign-in/email','POST',account);assert.equal(viewer.status,200);
    const denied=await call(path,'POST',form('valid.json',Buffer.from('{}')),viewer.cookie);assert.equal(denied.status,403);
    assert.equal(readdirSync(join(storage,'uploads')).length,3);
    assert.equal((await call(`/api/v1/projects/${pid}`,'GET',null,cookie)).body.data.assets.length,3);
    assert.equal((await call(`/api/v1/projects/${pid}`,'DELETE',null,cookie)).status,200);
    assert.deepEqual(readdirSync(join(storage,'uploads')),[]);
  } finally {
    child.kill('SIGTERM');
    if(child.exitCode===null)await Promise.race([new Promise(resolve=>child.once('exit',resolve)),delay(2000)]);
    if(child.exitCode===null)child.kill('SIGKILL');
    rmSync(storage,{recursive:true,force:true});
  }
});
