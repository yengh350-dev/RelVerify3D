import test from 'node:test';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RELATION_TASKS } from '../dist/relation-catalog.js';

test('all verification templates run through the real project API and retain provenance', {timeout:90000}, async()=>{
 const base='http://127.0.0.1:4529', storage=await mkdtemp(join(tmpdir(),'rv46-relations-'));
 const child=fork('server/index.mjs',[],{env:{...process.env,PORT:'4529',RV_STORAGE:storage,RV_TEST_MODE:'1',RV_ORIGIN:base},execArgv:[],stdio:['ignore','ignore','inherit','ipc']});
 const exited=once(child,'exit');
 async function read(path,expected=200){
   const response=await fetch(base+'/api/v1'+path);
   const json=await response.json();assert.equal(response.status,expected,JSON.stringify(json.error));return json;
 }
 async function submit(path,body,expected=201){
   const response=await fetch(base+'/api/v1'+path,{method:'POST',headers:{'Content-Type':'application/json','X-RV-Client':'web',Origin:base},body:JSON.stringify(body)});
   const json=await response.json();assert.equal(response.status,expected,JSON.stringify(json.error));return json;
 }
 try{
   await Promise.race([once(child,'message',{signal:AbortSignal.timeout(30000)}),exited.then(()=>{throw Error('Service exited before ready')})]);
   const {data:project}=await submit('/projects',{name:'Relation cell calibration',domain:'warehouse'});
   const path='/projects/'+project.id+'/relation-checks';
   const savedById=new Map();
   for(const task of RELATION_TASKS){
     const {data:saved}=await submit(path,{...task.config,templateId:task.id});
     savedById.set(saved.id,saved);
     assert.equal(saved.config.templateId,task.id);assert.ok(saved.result.run.steps.length>0);
     if(saved.result.outcome==='verified')assert.deepEqual(saved.result.truthIds,[saved.result.answer]);
   }
   const history=[];
   for(let page=1;page<=3;page++){
     const {data:rows,meta}=await read(path+'?view=summary&page='+page);
     assert.equal(meta.page,page);assert.equal(meta.limit,12);assert.equal(meta.total,savedById.size);
     assert.equal(rows.length,Math.min(12,savedById.size-(page-1)*12));
     for(const row of rows){
       const original=savedById.get(row.id);assert.ok(original);
       assert.equal('result' in row,false);assert.equal('run' in row,false);
       assert.deepEqual(row.config,original.config);assert.equal(row.projectId,project.id);
       assert.equal(row.outcome,original.result.outcome);assert.equal(row.steps,original.result.steps);
       history.push(row.id);
     }
   }
   assert.equal(new Set(history).size,savedById.size);
   assert.deepEqual((await read(path+'?view=summary&page=4')).data,[]);
   await read(path+'?view=summary&page=0',422);
   const compound=Array.from(savedById.values()).find(row=>row.result.run.query.relation==='and');
   const {data:detail}=await read('/relation-checks/'+compound.id);
   assert.deepEqual(detail,compound);
   await read('/relation-checks/missing-verification-id',404);
   const wrong=await submit(path,{...RELATION_TASKS[0].config,scene:'office',templateId:RELATION_TASKS[0].id},422);
   assert.equal(wrong.error.code,'RELATION_TEMPLATE_MISMATCH');
 }finally{
   child.kill('SIGTERM');await exited;await rm(storage,{recursive:true,force:true});
 }
});
