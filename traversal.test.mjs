import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {buildTraversalMap,newCube,blocked,actCube,moveCube,gripCandidate} from './traversal.mjs';

const map=buildTraversalMap(JSON.parse(fs.readFileSync(new URL('./park-central.json',import.meta.url))).buildings);
const box={id:'test',height:9,polygon:[[-5,-5],[5,-5],[5,5],[-5,5]]};
const synthetic=buildTraversalMap([box]);
function run(c,m,k,n){for(let i=0;i<n;i++)moveCube(c,m,k,1/60);}
function museum(){
  const c=newCube(-5.37,-42.89);run(c,map,{forward:1,yaw:-.022},120);
  assert.equal(gripCandidate(c,map)?.o.id,'839654761');
  assert.equal(actCube(c,'grab',map),'Wall caught');
  for(let i=0;i<300&&c.state==='wall';i++)run(c,map,{forward:1},1);
  assert.equal(c.state,'ground');assert.equal(c.y,11);
  return c;
}
test('solid wall stops walking; grab, slow climb and descend to the ground',()=>{
  const c=newCube(0,10);run(c,synthetic,{forward:1,yaw:0},120);
  assert.ok(c.z>=5.47);assert.ok(!blocked(synthetic,c.x,c.y,c.z));
  assert.equal(actCube(c,'grab',synthetic),'Wall caught');
  run(c,synthetic,{forward:1},60);assert.ok(c.y>2.3&&c.y<2.4);
  const free=newCube(14,10);run(free,synthetic,{forward:1},60);assert.ok(10-free.z>c.y);
  run(c,synthetic,{forward:-1},100);assert.equal(c.state,'ground');assert.equal(c.y,0);
});
test('map data: climb the museum roof, then grab its edge and climb back down',()=>{
  const c=museum();
  assert.equal(actCube(c,'grab',map),'Wall caught');
  assert.ok(c.y<11);for(let i=0;i<320&&c.state==='wall';i++)run(c,map,{forward:-1},1);
  assert.equal(c.state,'ground');assert.equal(c.y,0);
});
test('map data: jump and glide from the museum to a distinct wall and catch it',()=>{
  const c=museum();
  assert.equal(actCube(c,'jump',map),'Jump');run(c,map,{forward:1,yaw:Math.PI/2},9);
  assert.equal(actCube(c,'glide',map),'Gliding');
  for(let i=0;i<300;i++){
    run(c,map,{forward:1,yaw:Math.PI/2},1);
    const target=gripCandidate(c,map);
    if(target?.o.id==='427746736'){
      assert.ok(c.y>2);assert.equal(actCube(c,'grab',map),'Wall caught');
      assert.equal(c.state,'wall');assert.equal(c.grip.o.id,'427746736');return;
    }
  }
  assert.fail('No second building reached in the glide');
});
test('roof landing, safe high falls, and jump-away from a grab',()=>{
  const c=newCube(0,0);c.y=40;c.state='air';run(c,synthetic,{},240);
  assert.equal(c.y,9);assert.equal(c.state,'ground');
  const ground=newCube(20,20);ground.y=80;ground.state='air';run(ground,synthetic,{},350);
  assert.equal(ground.y,0);assert.equal(ground.state,'ground');
  const grabbed=newCube(0,5.65);actCube(grabbed,'grab',synthetic);actCube(grabbed,'jump',synthetic);
  run(grabbed,synthetic,{},12);assert.ok(grabbed.z>6.5);assert.equal(grabbed.state,'air');
});
