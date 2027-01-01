import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.js';
import fs from 'node:fs';
import {loadCity} from './load-city.mjs';
import {installTestJapanBuildings} from './install-test-japan.mjs';
import {reserveTown} from '../idyllic-town.js';
import {installTestTerrain} from './install-test-terrain.mjs';
import {decodeRoadGeometry,installRoadGeometry} from '../road-geometry.js';
import {createLakeside,lakePoint,lakePolar,lakeMetric,LAKE_BOUNDS,LAKE_WATER,isLakeWater} from '../lakeside.js';
const {city,road}=loadCity();installTestTerrain(city);
installRoadGeometry(city,decodeRoadGeometry(fs.readFileSync('assets/roads-rounded-v16.bin')));
const lake=createLakeside(city),planet=city.getObjectByName('Planet'),sand=city.getObjectByName('Planet_LakeShore'),water=city.getObjectByName('LakeWater');
const layout=reserveTown(JSON.parse(fs.readFileSync('assets/japan/districts-v4.json')));
installTestJapanBuildings(city,layout.placements);
const ray=new T.Raycaster(),up=new T.Vector3();let minSand=Infinity,maxTerrain=-Infinity,checks=0;
for(let i=0;i<72;i++)for(const q of [.05,.23,.42,.61,.79,.92,.97]){
 const [x,z]=lakePolar((i+.37)/72*Math.PI*2,q),p=lakePoint(x,z);up.copy(p).normalize();ray.set(up.clone().multiplyScalar(850),up.clone().negate());
 const land=ray.intersectObject(planet)[0],bed=ray.intersectObject(sand)[0],surface=ray.intersectObject(water)[0];assert.ok(land&&bed&&surface);
 minSand=Math.min(minSand,bed.point.length()-land.point.length());maxTerrain=Math.max(maxTerrain,land.point.length());
 assert.ok(isLakeWater(p)||Math.abs(x-28)<15,'Expanded water must block walking');checks++;
}
console.log({checks,minSand,maxTerrain});
let roadIntrusions=0,buildingIntrusions=0;
for(const g of road.geometry.groups){if(!['City_Road','City_Sidewalk'].includes(road.material[g.materialIndex].name))continue;for(let i=g.start;i<g.start+g.count;i++){const p=new T.Vector3().fromBufferAttribute(road.geometry.attributes.position,i).applyMatrix4(road.matrixWorld);if(lakeMetric(p)<1.01)roadIntrusions++;}}
city.traverse(o=>{if(!o.isMesh||!/^Bld/.test(o.name))return;for(let i=0;i<o.geometry.attributes.position.count;i++){const p=new T.Vector3().fromBufferAttribute(o.geometry.attributes.position,i).applyMatrix4(o.matrixWorld);if(lakeMetric(p)<1)buildingIntrusions++;}});
assert.equal(roadIntrusions,0);assert.equal(buildingIntrusions,0);
let area=0;
for(let index=0;index<2048;index++){
 const angle=(index+.5)*Math.PI/1024;
 const [edgeX,edgeZ]=lakePolar(angle,1);
 assert.ok(Math.abs(lakeMetric(lakePoint(edgeX,edgeZ))-1)<1e-7);
 const radiusSq=(edgeX/LAKE_BOUNDS.rx)**2+((edgeZ-LAKE_BOUNDS.centerZ)/LAKE_BOUNDS.rz)**2;
 for(let row=0;row<96;row++){
   const scale=(row+.5)/96;
   const [east,south]=lakePolar(angle,scale);
   area+=LAKE_BOUNDS.rx*LAKE_BOUNDS.rz*radiusSq*scale*(1+(east*east+south*south)/360000)**-1.5;
 }
}
area*=Math.PI/1024/96*(LAKE_WATER/600)**2;
const ratio=area/155794.35;
console.log({area,relativeToPrevious:ratio});
assert.ok(Math.abs(ratio-2)<.001);
assert.ok(water.material.transparent&&water.material.depthWrite);assert.ok(city.getObjectByName('LakeFoam'));
for(const plant of lake.root.userData.underwaterPlants){assert.ok(plant.base+plant.height<LAKE_WATER,'Plants remain submerged');}
assert.ok(minSand>0,'Sand must cover original grassy terrain');
console.log(JSON.stringify({result:'PASS',relativeToPrevious:ratio,roadIntrusions,buildingIntrusions,...lake.stats},null,2));
