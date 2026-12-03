import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { EventEmitter } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { createJobQueue } from '../server/job-queue.mjs';

function fixture(t, options={}) {
  const db=new DatabaseSync(':memory:');
  db.exec('CREATE TABLE runs(id TEXT PRIMARY KEY,status TEXT,progress REAL DEFAULT 0,result TEXT,error TEXT,finishedAt TEXT)');
  const workers=[];
  class Worker extends EventEmitter {
    constructor(){super();workers.push(this);this.exited=false;}
    terminate(){this.terminateCalled=true;return new Promise(resolve=>{this.exit=()=>{this.exited=true;this.emit('exit',1);resolve(1);};if(!options.deferred)this.exit();});}
  }
  const queue=createJobQueue({db,Worker,now:()=>new Date().toISOString(),maxWorkers:1,maxRuntimeMs:10000,...options});
  const add=id=>{db.prepare('INSERT INTO runs(id,status) VALUES(?,?)').run(id,'queued');queue.enqueue(id,{id});};
  const get=id=>db.prepare('SELECT * FROM runs WHERE id=?').get(id);
  t.after(async()=>{const promise=queue.cancelMany(db.prepare('SELECT id FROM runs').all().map(r=>r.id));await delay(0);workers.forEach(w=>w.exit?.());await promise;db.close();});
  return {db,queue,workers,add,get};
}
test('wall-clock timeout frees the slot and preserves failure after late messages',async t=>{
  const {add,get,workers,queue}=fixture(t,{maxRuntimeMs:30});
  add('one');add('two'); await delay(45);
  assert.equal(get('one').status,'failed');assert.match(get('one').error,/墙钟时限/);
  assert.equal(get('two').status,'running');assert.equal(workers.length,2);
  workers[0].emit('message',{type:'result',result:{incorrect:true}});
  assert.equal(get('one').status,'failed'); assert.equal(get('one').result,null);
  await queue.cancel('two');
});
test('settled worker retains its concurrency slot until termination completes',async t=>{
  const {add,get,workers}=fixture(t,{deferred:true});add('one');add('two');
  workers[0].emit('message',{type:'result',result:{metrics:{completed:5}}});
  assert.equal(get('one').status,'completed');assert.equal(get('two').status,'queued');
  await delay(0);assert.equal(workers.length,1);workers[0].exit();await delay(0);
  assert.equal(workers.length,2);assert.equal(get('two').status,'running');
});
test('cancelling a running job does not let a new enqueue overtake its terminating worker',async t=>{
  const {add,get,workers,queue}=fixture(t,{deferred:true});add('one');
  const cancelled=queue.cancel('one');add('two');await delay(0);
  assert.equal(get('one').status,'cancelled');assert.equal(workers.length,1);
  workers[0].emit('message',{type:'progress',progress:0.9});assert.equal(get('one').progress,0);
  workers[0].exit();await cancelled;assert.equal(workers.length,2);
});
test('invalid progress never contaminates recorded results',async t=>{
  const {add,get,workers,queue}=fixture(t);add('one');
  for(const value of [NaN,Infinity,-1,2,'0.5'])workers[0].emit('message',{type:'progress',progress:value});
  assert.equal(get('one').progress,0);
  workers[0].emit('message',{type:'progress',progress:0.5});assert.equal(get('one').progress,0.5);
  await queue.cancel('one');
});
