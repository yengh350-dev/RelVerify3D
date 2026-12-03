import test from 'node:test';
import assert from 'node:assert/strict';
import {placeSpatialLabels} from '../dist/view.js';
function checkBounds(boxes,w,h){
 for(const [i,a] of boxes.entries()){
   assert.ok(a.left>=0&&a.top>=0&&a.left+a.w<=w&&a.top+a.h<=h);
   for(const b of boxes.slice(i+1))assert.ok(a.left+a.w<=b.left||b.left+b.w<=a.left||a.top+a.h<=b.top||b.top+b.h<=a.top);
 }
}
const tag=(id,x,y,priority=0,w=65,h=24)=>({id,x,y,w,h,priority});
test('high-priority labels win scarce space, with bounded display offsets',()=>{
 const items=Array.from({length:12},(_,i)=>tag(String(i),85,50,i===10?4:i===3?3:0));
 const result=placeSpatialLabels(items,170,100);
 assert.deepEqual(result.get('10'),{left:52.5,top:38,w:65,h:24});
 assert.ok(result.has('3'));
 assert.ok(result.size<items.length);
 checkBounds([...result.values()],170,100);
 assert.deepEqual(placeSpatialLabels(items,170,100),result);
});
test('narrow mobile edges keep fitting tags in view and hide impossible placements',()=>{
 const items=[tag('left',2,6,1),tag('right',126,62),tag('wide',60,30,5,180)];
 const result=placeSpatialLabels(items,130,74);
 assert.ok(result.has('left'));assert.ok(result.has('right'));assert.ok(!result.has('wide'));
 checkBounds([...result.values()],130,74);
});
