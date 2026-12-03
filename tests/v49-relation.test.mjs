import test from 'node:test';
import assert from 'node:assert/strict';
import {createScene, createSession, conclude, parseQuery, evaluateQuery, runEpisode} from '../dist/engine.js';
const object=(id,category,x,z,w,d,r=0)=>({id,category,label:id,pos:[x,z],size:[w,.5,d],rotation:r});
const zones=[object('A','zone',0,0,2,2),object('B','zone',4,0,2,2)];
const pallets=[object('inside-B','pallet',4,0,1,1),object('edge','pallet',1,0,1,1),object('outside','pallet',-3,0,1,1)];
const ids=(q,objects)=>evaluateQuery(parseQuery(q),objects).matches.map(o=>o.id).sort();
const exception='找未完全位于标线区内的托盘';
test('negative containment complements the union of all known zones and still needs evidence of each',()=>{
  const objects=[...zones,...pallets];
  assert.deepEqual(ids(exception,objects),['edge','outside']);
  assert.deepEqual(ids('find the pallet not fully inside the zone',objects),['edge','outside']);
  assert.deepEqual(ids('找完全位于标线区内的托盘',objects),['inside-B']);
  assert.deepEqual(ids(exception,[object('boundary','pallet',.5,0,1,1),...zones]),[]);
  const s=createSession({objects},parseQuery(exception));s.beliefs.forEach(o=>o.status=o.id==='B'?'memory':'seen');
  assert.equal(conclude(s).status,'inconclusive');s.beliefs.forEach(o=>o.status='seen');assert.equal(conclude(s).status,'ambiguous');
  const noZone=createSession({objects:pallets},parseQuery(exception));noZone.beliefs.forEach(o=>o.status='seen');assert.equal(conclude(noZone).status,'inconclusive');
  assert.deepEqual(ids('找未完全位于标线区内且与输送机净距不足 100 cm 的托盘',[...objects,object('belt','conveyor',1.7,0,.5,.5)]),['edge']);
});
test('clearance units and comparison polarity survive parsing and fresh execution',()=>{
  for(const [op,relation] of [['不低于','gapAtLeast'],['≥','gapAtLeast'],['不足','gapBelow'],['<','gapBelow']]){
    for(const value of ['300毫米','30 cm','0.3 米','３００ ｍｍ','.3m']){
      const q=parseQuery('找与输送机净距'+op+value+'的料车');assert.equal(q.relation,relation);assert.equal(q.threshold,.3);assert.match(q.description,/0\.3 m/);
    }
  }
  const touch=[object('c','cart',0,0,1,1),object('b','conveyor',1,0,1,1)];
  assert.deepEqual(ids('找与输送机净距至少 0.000001 mm 的料车',touch),[]);
  const scene=createScene('receiving'),answer=runEpisode(scene,scene,parseQuery(exception),'joint',5);
  assert.equal(answer.outcome,'verified');assert.equal(answer.answer,'p2');
});
test('unsupported qualifiers cannot quietly produce an affirmative query or flip target/reference',()=>{
  for(const text of ['找不靠近茶几的椅子','找未完全位于标线区外的托盘','找红色的托盘','找离货架最近的箱子','找与输送机净距不足 30 cm 但不到 1 cm 的料车','find the bright chair','find wheelchair near table','find chair near table or sofa','找第2个托盘','找与输送机净距不到 30 0 mm 的料车','找净距不足 . 3 m 的料车','找两个托盘','找靠近茶几且不靠近沙发的椅子','找@靠近茶几的椅子'])assert.ok(parseQuery(text).error,text);
  assert.equal(parseQuery('find box between two shelves').target,'box');assert.equal(parseQuery('请帮我找一下办公桌右侧的椅子').target,'chair');
});
