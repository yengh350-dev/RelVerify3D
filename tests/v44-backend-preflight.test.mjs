import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createPreflightRunner } from '../server/preflight.mjs';
test('preflight retains terminating workers in its two-slot limit and removes response listeners',async()=>{
  const workers=[];
  class WorkerClass extends EventEmitter {
    constructor(){super();workers.push(this);}
    terminate(){return new Promise(resolve=>{this.exit=resolve;});}
  }
  const run=createPreflightRunner({WorkerClass}),a=new EventEmitter(),b=new EventEmitter();
  const first=run({},a),second=run({},b);
  const secondOutcome=assert.rejects(second,e=>e.status===499);
  workers[0].emit('message',{result:{valid:true}});b.emit('close');
  assert.throws(()=>run({},new EventEmitter()),e=>e.code==='PREFLIGHT_BUSY');
  assert.equal(a.listenerCount('close'),0);assert.equal(b.listenerCount('close'),0);
  workers[0].emit('error',new Error('late'));workers[0].exit();workers[1].exit();
  assert.deepEqual(await first,{valid:true});await secondOutcome;
  const third=run({},new EventEmitter());workers[2].emit('message',{result:{valid:false}});workers[2].exit();
  assert.deepEqual(await third,{valid:false});
});
test('preflight timeout and constructor failure restore capacity',async()=>{
  class HungWorker extends EventEmitter {terminate(){return Promise.resolve();}}
  const run=createPreflightRunner({WorkerClass:HungWorker,timeoutMs:10});
  await assert.rejects(run({},new EventEmitter()),e=>e.status===504);
  await assert.rejects(run({},new EventEmitter()),e=>e.status===504);
  class BrokenWorker{constructor(){throw Error('cannot start');}}
  const broken=createPreflightRunner({WorkerClass:BrokenWorker});
  for(let i=0;i<3;i++)await assert.rejects(broken({},new EventEmitter()),/cannot start/);
  const response=new EventEmitter();response.destroyed=true;
  assert.throws(()=>run({},response),e=>e.status===499);
});
