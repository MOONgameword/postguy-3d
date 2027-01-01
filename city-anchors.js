import * as T from 'three';
import {unzlibSync} from './vendor/libs/fflate.module.js';

export function cityFromAnchors(bytes){
  const data=JSON.parse(new TextDecoder().decode(unzlibSync(new Uint8Array(bytes))));
  const city=new T.Group(),materials=new Map();
  city.userData.center=data.center;
  for(const [name,position,rotation,scale,names,points] of data.anchors){
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
    const palette=names.map(label=>{
      if(!materials.has(label))materials.set(label,new T.MeshLambertMaterial({name:label}));
      return materials.get(label);
    });
    const mesh=new T.Mesh(geometry,palette.length===1?palette[0]:palette);
    mesh.name=name;
    mesh.position.fromArray(position);
    mesh.quaternion.fromArray(rotation);
    mesh.scale.fromArray(scale);
    city.add(mesh);
  }
  city.updateMatrixWorld(true);
  return city;
}
