import fs from 'node:fs';
import {deflateSync} from 'node:zlib';
import * as T from 'three';
import {loadCity} from './load-city.mjs';
import {installTestTerrain} from './install-test-terrain.mjs';

const {city,center}=loadCity();
installTestTerrain(city);
const anchors=[],point=new T.Vector3();
for(const mesh of city.children){
  if(!mesh.isMesh||!/^(Planet$|Roads$|Tree_|Street_)/.test(mesh.name))continue;
  const geometry=mesh.geometry,positions=geometry.attributes.position;
  let points=[];
  if(mesh.name.startsWith('Tree_')){
    const up=mesh.getWorldPosition(new T.Vector3()).normalize();
    let bottom=Infinity,top=-Infinity,tip=0;
    const heights=[];
    for(let index=0;index<positions.count;index++){
      const height=point.fromBufferAttribute(positions,index).applyMatrix4(mesh.matrixWorld).dot(up);
      heights.push(height);
      if(height>top){top=height;tip=index;}
      bottom=Math.min(bottom,height);
    }
    const roots=new Map();
    heights.forEach((height,index)=>{
      if(index!==tip&&height>bottom+1) return;
      const vertex=point.fromBufferAttribute(positions,index).toArray();
      roots.set(vertex.join(','),vertex);
    });
    points=[...roots.values()].flat();
  }else if(mesh.name.startsWith('Street_')){
    geometry.computeBoundingBox();
    points=[...geometry.boundingBox.min.toArray(),...geometry.boundingBox.max.toArray()];
  }
  const names=[].concat(mesh.material).map(material=>material.name);
  anchors.push([mesh.name,mesh.position.toArray(),mesh.quaternion.toArray(),mesh.scale.toArray(),names,points]);
}
const bytes=deflateSync(JSON.stringify({anchors,center:center.toArray()}),{level:9});
fs.writeFileSync('assets/city-anchors-v1.bin',bytes);
console.log(anchors.length,bytes.length);
