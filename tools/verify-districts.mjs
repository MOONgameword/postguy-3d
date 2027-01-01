import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import {loadCity} from './load-city.mjs';
import {buildRoundedJunctions} from '../rounded-junctions.js';
import {createRoadQuery} from './road-plan-utils.mjs';
import {installTestTerrain} from './install-test-terrain.mjs';
import {createLakeside,lakeMetric} from '../lakeside.js';
import {installTestJapanBuildings,loadTestJapan} from './install-test-japan.mjs';
import {decodeAuthoredTree,installAuthoredTrees,withLeafCards,TREE_META_URL,TREE_MESH_URL} from '../authored-trees.js';
import {installRoadGeometry,decodeRoadGeometry,installJunctionFurniture} from '../road-geometry.js';
import {reduceSceneDensity} from '../scene-density.js';
import {raiseGrassLevel} from '../grass-level.js';
import {createTrafficLanes} from '../traffic-lanes.js';
import {installBlocks,blockPoint,gardenLinks} from '../districts.js';
import {decodeIdyllic,reserveTown,installIdyllic,clearFrontages,townPoint,inTown} from '../idyllic-town.js';
import {townExits,exitPoint} from '../town-exits.js';
import {FBXLoader} from '../vendor/loaders/FBXLoader.js';
import {installFootbridges,createFootbridgeWalk,FOOTBRIDGE_URL} from '../footbridges.js';
import {createCollisionWorld,footprintKey,decodeFootprints} from '../collision-world.js';
import {deflateSync} from 'node:zlib';
import {installJapanDressing} from '../japan-dressing.js';
import {createAvenue} from '../avenue.js';
const read=name=>JSON.parse(fs.readFileSync('assets/'+name));
const {city,road,center}=loadCity(),plan=buildRoundedJunctions(road),onRoad=createRoadQuery(plan);
const {blocks,placements}=reserveTown(read('japan/districts-v4.json'));
assert.equal(blocks.length,49);
assert.equal(placements.length,315);
assert.equal(plan.corridors.length,15);
assert.deepEqual(plan.mainPath,[4,0,3,5,9]);
installRoadGeometry(city,decodeRoadGeometry(fs.readFileSync('assets/roads-rounded-v16.bin')));
installTestTerrain(city);
installJunctionFurniture(city,read('junction-furniture-v4.json'));
createLakeside(city);
reduceSceneDensity(city);
installTestJapanBuildings(city,placements);
installBlocks(city,blocks);
const library=decodeIdyllic(fs.readFileSync('assets/japan/town-resort-v2.bin'));
const village=installIdyllic(city,library,new T.Texture(),false);
assert.equal(village.stats.objects+village.stats.grass+village.stats.removed,library.instances.length);
assert.ok(!city.getObjectByName('Idyllic_SM_curbs_01')&&!city.getObjectByName('Idyllic_SM_curbs_02'));
assert.ok(library.find('SM_train_japan_01').glass>0);
assert.ok(!library.instances.some(([index,category])=>category==='Train Assets'||/^SM_(utility_pole|cable)/.test(library.meshes[index].name)));
assert.equal(city.getObjectByName('Roads_Idyllic'),undefined);
assert.ok(village.stats.grass>300);
assert.equal(village.stats.buildings,48);
const townCamera=new T.PerspectiveCamera(50,1,.1,4000);
townCamera.position.set(0,0,1700);
townCamera.updateMatrixWorld();
village.update(townCamera,true,0);
const town=city.getObjectByName('IdyllicAnimeJapan');
const counts=new Map(),pose=new T.Matrix4(),sourcePose=new T.Matrix4(),size=new T.Vector3();
for(const [id,category,values] of library.instances){
  const record=library.meshes[id];
  const instance=counts.get(id)??0;
  counts.set(id,instance+1);
  if(category!=='buildings')continue;
  const batch=town.children.find(item=>item.geometry===record.geometry);
  batch.getMatrixAt(instance,pose);
  sourcePose.set(...values,0,0,0,1);
  size.setFromMatrixScale(pose);
  assert.ok(Math.max(size.x,size.y,size.z)-Math.min(size.x,size.y,size.z)<1e-5,record.name+' is stretched');
  const center=record.geometry.boundingBox.getCenter(new T.Vector3()).applyMatrix4(sourcePose);
  assert.ok(inTown(townPoint(-center.x,center.z)));
  pose.premultiply(town.matrixWorld);
  const {min,max}=record.geometry.boundingBox;
  for(const east of [min.x,max.x])for(const south of [min.z,max.z]){
    const corner=new T.Vector3(east,min.y,south).applyMatrix4(pose);
    assert.ok(!onRoad(corner,true),record.name+' crosses main road');
  }
}
assert.ok(city.getObjectByName('Roads_IdyllicMap').geometry.index.count>0);
assert.ok(city.getObjectByName('Roads_IdyllicEntry').geometry.index.count>0);
console.log(village.stats);
raiseGrassLevel(city);
const trees=withLeafCards(decodeAuthoredTree(fs.readFileSync(TREE_MESH_URL),JSON.parse(fs.readFileSync(TREE_META_URL))));
const treeStats=installAuthoredTrees(city,trees);
console.log(treeStats);
const layout=clearFrontages(read('japan/dressing-layout-v4.json'),placements);
assert.ok(layout.placements.every(item=>!/^SM_(carton|entrance_fence|bucket|broom_stick)/.test(item.asset)));
const dressing=installJapanDressing(city,loadTestJapan('props'),{material:new T.MeshLambertMaterial()},layout);
const rocks=[];
city.traverse(mesh=>{if(/^Rock_/.test(mesh.name))rocks.push(mesh);});
for(const rock of rocks)rock.removeFromParent();
const lanes=createTrafficLanes(read('traffic-lanes-v1.json'),center);
const bridgeFile=fs.readFileSync(FOOTBRIDGE_URL);
const source=new FBXLoader().parse(bridgeFile.buffer.slice(bridgeFile.byteOffset,bridgeFile.byteOffset+bridgeFile.byteLength),'');
const bridges=installFootbridges(city,source,lanes,{corridors:[0,7,13,14],makeMaterial:name=>new T.MeshBasicMaterial({name})});
const walkBridge=createFootbridgeWalk(bridges.walkers,center);
const world=createCollisionWorld(city,center);
const avenue=createAvenue(new T.Scene(),lanes,library,new T.Texture(),read('crosswalk-signals-v1.json'),world,blocks);
assert.equal(avenue.stats.Avenue_SM_trafficlight_pole,plan.crosswalks.length*2);
assert.ok(avenue.stats.Avenue_SM_manhole>0&&avenue.stats.Avenue_SM_leaves_ground>0);
console.log('Avenue',avenue.stats);
const point=new T.Vector3(),rotation=new T.Quaternion(),issues=new Set();
let samples=0,walk=0,alleys=0;
function check(location,radius,area){
  const names=[];
  world.blocked(location.sub(center).normalize(),radius,names,area==='walk');
  for(const name of names)issues.add(area+' '+name);
}
for(const [east,south,end] of [[166,285,185],[68,287,96],[138,259,161]]){
  for(let coord=east;coord<=end;coord+=.5)check(townPoint(coord,south),2.1,'town-street');
}
check(townPoint(124,258),2.1,'flower-shop');
for(const path of townExits){
  for(const offset of [-.72,0,.72]){
    const end=path.end+offset*path.slope+2;
    for(let distance=-2;distance<=end;distance+=.25){
      const location=townPoint(...exitPoint(path,distance,offset));
      assert.ok(!walkBridge.blocked(location.clone().sub(center).normalize(),602,2.1),path.id+' exit hits a staircase');
      check(location,2.1,path.id);
    }
    assert.ok(onRoad(townPoint(...exitPoint(path,end,offset))),path.id+' must connect to the main road');
  }
}
for(const path of lanes.paths){
  for(let distance=0;distance<path.length;distance+=3){
    lanes.sample({path:path.id,distance},point,rotation);
    for(const x of [-4.5,0,4.5])for(const z of [-9,0,9]){
      check(new T.Vector3(x,0,z).applyQuaternion(rotation).add(point),.4,'road');
      samples++;
    }
  }
}
for(const route of plan.corridors)for(const sign of [-1,1]){
  for(let along=route.start+.01;along<route.end-.01;along+=3/600){
    check(route.at(along,sign*(route.arm.half+7.5),602.87),1.26,'walk');
    walk++;
  }
}
for(const [index,block] of blocks.entries()){
  for(let depth=0;depth<=48;depth+=2){
    if(block.type==='grove'&&depth>18&&depth<46)continue;
    check(blockPoint(block,block.entry,depth),2.1,'entry'+index);alleys++;
  }
  if(block.type==='grove')for(let angle=0;angle<Math.PI*2;angle+=.1){
    check(blockPoint(block,13*Math.cos(angle),32+13*Math.sin(angle)),2.1,'roundabout'+index);alleys++;
  }
  for(let lateral=-66;lateral<=66;lateral+=2){check(blockPoint(block,lateral,48),2.1,'lane'+index);alleys++;}
}
const links=gardenLinks(blocks);
for(const [index,path] of links.entries()){
  for(let distance=-path.width/2;distance<path.width/2;distance+=2){
    const probe=blockPoint(path,distance,0);
    assert.ok(!onRoad(probe,true)&&lakeMetric(probe)>1.1,'link over road or lake');
    check(probe,2.1,'connector'+index);
    alleys++;
  }
}
console.log('Links',links.length);
for(const building of placements){
  const mesh=city.getObjectByName(building.name);
  const box=mesh.geometry.boundingBox;
  for(const col of [box.min.x,box.max.x])for(const depth of [box.min.z,box.max.z]){
    const corner=new T.Vector3(col,0,depth).applyMatrix4(mesh.matrixWorld);
    assert.ok(!onRoad(corner)&&lakeMetric(corner)>1.1,building.name);
  }
}
console.log({buildings:placements.length,blocks:blocks.length,dressing:dressing.stats.placements,samples,walk,alleys,issues:issues.size,errors:[...issues].slice(0,30)});
assert.equal(issues.size,0);
if(process.argv.includes('--bake')){
  const objects=new Map();
  city.traverse(mesh=>objects.set(mesh.name,mesh));
  const fixed=world.shapes.filter(shape=>/^(Bld_Japan_|Street_JapanCollider_|Street_Idyllic_|Tree_)/.test(shape.name));
  const rows=fixed.map(shape=>[footprintKey(objects.get(shape.name)),{...shape,mask:Array.from(shape.mask)}]);
  const packed=deflateSync(JSON.stringify(rows));
  const decoded=decodeFootprints(packed);
  for(const [key,shape] of rows)assert.deepEqual(Array.from(decoded.get(key).mask),shape.mask);
  fs.writeFileSync('assets/japan/footprints-v10.bin',packed);
  console.log('Checked footprints',rows.length,packed.length);
}
