import test from 'node:test';
import assert from 'node:assert/strict';
import {parseQuery} from '../dist/engine.js';
import {queryMeaningChange} from '../dist/relation-query-history.js';
const changed='找未完全位于标线区内的托盘',same='找与输送机净距至少 1 米的托盘';
test('historical predicate differences and unsupported qualifiers are surfaced without altering the snapshot',()=>{
 const old={text:changed,target:'pallet',relation:'inside',anchors:['zone'],frame:'world-XZ',description:'旧版显示用词'};
 const original=structuredClone(old);const delta=queryMeaningChange(old,changed);assert.equal(delta.kind,'changed');assert.match(delta.previous,/完整入区/);assert.match(delta.current,/未完整进入/);assert.deepEqual(old,original);
 const text='找红色的托盘';const any={...parseQuery('找托盘'),text};assert.equal(queryMeaningChange(any,text).kind,'unsupported');
 assert.equal(queryMeaningChange({...parseQuery(same),threshold:1.1},same).kind,'changed');
 for(const record of [null,{text:changed,description:'旧版显示用词'},{...old,frame:undefined},{...old,target:'unknown'},{...old,anchorIds:['s']},{...old,relation:'unrecognized'}])assert.equal(queryMeaningChange(record,changed),null);
 assert.equal(queryMeaningChange(old,'找未完整位于标线区内的托盘'),null);
});
test('same semantics do not warn for different phrasing or ordering; nested changes are detected',()=>{
 const text='找完全位于标线区内且与输送机净距至少 1 米的托盘',q=parseQuery(text);
 const old={...q,description:'旧文案',clauses:q.clauses.toReversed().map(c=>({...c,description:'原文'})),anchors:q.anchors.toReversed()};
 assert.equal(queryMeaningChange(old,text),null);
 old.clauses[0].threshold=1.3;assert.equal(queryMeaningChange(old,text).kind,'changed');
 old.clauses[0].threshold=undefined;assert.equal(queryMeaningChange(old,text),null);
 const between='找沙发和书柜之间的椅子',b=parseQuery(between);assert.equal(queryMeaningChange({...b,anchors:b.anchors.toReversed()},between),null);
});
