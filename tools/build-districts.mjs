import fs from 'node:fs';
import * as T from 'three';
import {loadCity} from './load-city.mjs';
import {buildRoundedJunctions} from '../rounded-junctions.js';
import {createRoadQuery,frameAt} from './road-plan-utils.mjs';
import {installTestTerrain} from './install-test-terrain.mjs';
import {lakeMetric} from '../lakeside.js';
import {blockPoint,insideBlock,walkLevel} from '../districts.js';
import {loadTestJapan} from './install-test-japan.mjs';
import {buildFootprint,footprintBlocked} from '../collision-world.js';
import {installJunctionFurniture} from '../road-geometry.js';
import {reduceSceneDensity} from '../scene-density.js';

const source=JSON.parse(fs.readFileSync(process.argv[2],'utf8')).instances;
const variants=loadTestJapan('buildings');
const names=variants.map(variant=>variant.name);
const examples=source.map(item=>({id:names.indexOf(item.object.split(' (')[0]),x:item.unity_matrix[0][3],z:item.unity_matrix[2][3]})).filter(item=>item.id!==-1);
function row(low,high,from,to){
  const sequence=examples.filter(item=>item.id>=low&&item.id<=high&&item.z>=from&&item.z<=to).sort((left,right)=>left.x-right.x);
  return sequence.map(item=>item.id);
}
const stores=row(12,19,270,281),houses=row(6,9,230,266),towers=row(0,4,291,315);
if(!stores.length||!houses.length||!towers.length)throw Error('Unexpected source blocks');
const {city,road}=loadCity(),plan=buildRoundedJunctions(road),onRoad=createRoadQuery(plan);
installTestTerrain(city);
installJunctionFurniture(city,JSON.parse(fs.readFileSync('assets/junction-furniture-v4.json')));
reduceSceneDensity(city);
const terrain=city.getObjectByName('Planet');
terrain.material=new T.MeshBasicMaterial({side:T.DoubleSide});
terrain.updateWorldMatrix(true,false);
const blocks=[],placements=[],ray=new T.Raycaster();
const lamps=[];
city.traverse(mesh=>{
  if(mesh.isMesh&&/^Street_\d+$/.test(mesh.name)){
    const shape=buildFootprint(mesh);
    if(shape)lamps.push(shape);
  }
});
const openings={market:0,station:-17,homes:20,grove:0,arcade:-31,garden:30,plaza:0};
const ordered=plan.corridors.map((route,index)=>({route,index})).sort((left,right)=>right.route.arm.half-left.route.arm.half);
function candidate(index,route,sign,along,width,type){
  const position=route.at(along,sign*(route.arm.outer+.1),600);
  const frame=frameAt(position,route.at(along,0,600).sub(position));
  const block={frame:frame.toArray(),width,depth:90,type,corridor:index,sign,along,inverse:frame.clone().invert()};
  const direction=(blocks.length*11+index)%2?1:-1;
  for(let depth=0;depth<=48;depth+=2){
    const approach=blockPoint(block,direction*openings[type],depth,1);
    if(lamps.some(spot=>footprintBlocked(spot,approach,2.8)))return;
  }
  for(let col=-4;col<=4;col++)for(let rowIndex=0;rowIndex<=5;rowIndex++){
    const point=blockPoint(block,col*width/8,rowIndex*18+1);
    if(lakeMetric(point)<1.32||onRoad(point,true)||blocks.some(other=>insideBlock(other,point,7)))return;
  }
  for(const lateral of [-.46,0,.46])for(const depth of [10,48,86]){
    const up=blockPoint(block,width*lateral,depth,1);
    ray.set(up.clone().multiplyScalar(900),up.negate());
    if((ray.intersectObject(terrain,false)[0]?.point.length()??999)>602.52)return;
  }
  return block;
}
function furnish(block){
  const seed=blocks.length*11+block.corridor;
  const mirror=seed%2?1:-1;
  const base=placements.length;
  function add(variant,x,depth,yaw=0){
    const geometry=variants[variant].near;
    const box=geometry.boundingBox;
    const size=box.getSize(new T.Vector3());
    const scale=Math.min(variant<5?2.24:2.84,25.4/size.x,25.3/size.z);
    const point=blockPoint(block,mirror*x,depth,walkLevel-.34);
    const direction=new T.Vector3(Math.sin(yaw)*mirror,0,Math.cos(yaw)).applyQuaternion(new T.Quaternion(...block.frame));
    const quaternion=frameAt(point,direction);
    const corners=[];
    for(const col of [box.min.x,box.max.x])for(const row of [box.min.z,box.max.z]){
      const corner=new T.Vector3(col*scale,0,row*scale).applyQuaternion(quaternion).add(point);
      if(onRoad(corner,true)||lakeMetric(corner)<1.2)throw Error('Footprint outside site');
      corners.push(corner);
    }
    const name='Bld_Japan_'+String(placements.length).padStart(4,'0');
    placements.push({name,variant,position:point.toArray(),quaternion:quaternion.toArray(),scale,block:blocks.length,corridor:block.corridor,sign:block.sign,s:block.along,depth});
  }
  const pick=(sequence,offset)=>sequence[(seed+offset)%sequence.length];
  const tree=(x,depth,rx,rz,height)=>block.gardens.push([mirror*x,depth,rx,rz,height]);
  const layout=block.type;
  block.gardens=[];
  block.flipped=mirror;
  block.entry=mirror*openings[layout];
  const stagger=seed%3*1.4;
  if(layout==='grove'){
    add(7,-53,19,.35);add(9,52,18,-.43);
    add(8,-48,69,.48);add(6,-17,76,.18);add(9,19,75,-.12);add(7,50,69,-.5);
    tree(0,32,8,8,24);
    tree(-29,13,7,10,16);tree(31,10,5,7,19);
  }else if(layout==='homes'){
    add(8,-54,19,.08);add(7,-20,19,-.24);add(9,48,23,-.36);
    add(pick(houses,0),-52,70,.14);add(7,-17,74);add(9,48,69,-.34);
    tree(5,21,7,14,22);tree(15,71,12,12,24);tree(-38,36,5,4,15);
  }else if(layout==='station'){
    add(pick(towers,0),-50,19);add(5,12,19);add(16,48,18);
    add(4,-50,72);add(pick(towers,2),-12,71);add(1,24,73);add(2,54,73);
    tree(-32,36,5,3,14);tree(33,19,4,10,19);
    block.parking=[10,36];
  }else if(layout==='arcade'){
    add(11,-55,18);add(pick(stores,1),-7,15);add(18,18,15);add(17,43,15);
    add(10,-53,70);add(15,-25,70);add(12,0,70);add(13,25,70);add(14,51,70);
    tree(-8,34,6,4,15);tree(41,34,6,4,16);
  }else if(layout==='garden'){
    add(11,-54,17);add(9,55,21,-.22);
    add(6,-54,74);add(7,-20,74);add(8,42,73);
    tree(-16,18,18,15,26);tree(8,29,5,9,17);tree(10,72,8,12,21);
    tree(-31,30,5,5,14);
  }else if(layout==='plaza'){
    add(5,-47,18);add(10,46,17);
    add(pick(stores,3),-55,71);add(11,-22,72);add(12,51,71);
    tree(15,72,15,13,25);tree(-17,21,5,11,18);tree(18,21,5,11,18);
    block.parking=[-48,35];
  }else{
    add(pick(stores,0),-54,17+stagger);
    add(pick(stores,1),-25,17);
    add(10,24,16);add(11,52,19);
    add(pick(stores,4),-52,72);add([14,15,16][seed%3],-20,73);
    add(5,24,72);add(15,54,73);
    tree(0,72,7,11,22);tree(-13,35,3.3,5.2,16);tree(13,34,3.3,5.2,14);
  }
  if(placements.length-base<5)throw Error('Incomplete block');
}
for(const {route,index} of ordered)for(const sign of [-1,1]){
  const length=(route.end-route.start)*600;
  const count=length>540?3:2;
  for(let slot=0;slot<count;slot++){
    const types=route.arm.half===35?['market','station','arcade','plaza']:['homes','grove','garden','arcade','homes','plaza','grove'];
    const type=types[(index*3+slot+(sign===1?2:0)+2)%types.length];
    const shifts=index===8?[12,-12,24,-24,36,-36,48,-48]:[0,12,-12,24,-24,36,-36,48,-48];
    for(const shift of shifts){
      const center=length*(slot+.5)/count+shift;
      if(center<84||center>length-84)continue;
      if([0,7,13,14].includes(index)&&Math.abs(center-length*.5)<108)continue;
      const block=candidate(index,route,sign,route.start+center/600,146,type);
      if(!block)continue;
      furnish(block);
      delete block.inverse;
      Object.defineProperty(block,'inverse',{value:new T.Quaternion(...block.frame).invert()});
      blocks.push(block);
      break;
    }
  }
}
console.log({stores,houses,towers,blocks:blocks.length,types:blocks.map(block=>block.type).reduce((counts,type)=>({...counts,[type]:(counts[type]||0)+1}),{}),buildings:placements.length,corridors:[...new Set(blocks.map(block=>block.corridor))]});
fs.writeFileSync('assets/japan/districts-v4.json',JSON.stringify({blocks,placements}));
