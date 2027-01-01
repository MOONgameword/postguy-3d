import * as T from 'three';

function partition(mesh){
  const geometry=mesh.geometry;
  const position=geometry.attributes.position,original=geometry.index?.array;
  const count=original?.length??position.count;
  const groups=geometry.groups.length?geometry.groups:[{start:0,count,materialIndex:0}];
  const point=new T.Vector3();
  const bands=groups.map(group=>{
    const cells=new Map();
    for(let index=group.start;index<group.start+group.count;index+=3){
      const first=original?original[index]:index;
      point.fromBufferAttribute(position,first).applyMatrix4(mesh.matrixWorld);
      const key=Math.floor(point.x/96)*1024+Math.floor(point.y/96)*32+Math.floor(point.z/96);
      let cell=cells.get(key);
      if(!cell){
        const center=point.clone().divideScalar(96).floor().addScalar(.5).multiplyScalar(96);
        cells.set(key,cell={center,indices:[]});
      }
      if(original)cell.indices.push(first,original[index+1],original[index+2]);
      else cell.indices.push(first,first+1,first+2);
    }
    for(const cell of cells.values())cell.indices=new Uint32Array(cell.indices);
    return {material:group.materialIndex,cells:[...cells.values()]};
  });
  const active=new T.BufferAttribute(new Uint32Array(count),1).setUsage(T.DynamicDrawUsage);
  geometry.setIndex(active);
  return function select(camera,overview){
    let offset=0;
    geometry.clearGroups();
    for(const {material,cells} of bands){
      const start=offset;
      for(const cell of cells){
        if(!overview&&cell.center.distanceToSquared(camera.position)>438**2)continue;
        active.array.set(cell.indices,offset);
        offset+=cell.indices.length;
      }
      if(offset>start)geometry.addGroup(start,offset-start,material);
    }
    geometry.setDrawRange(0,offset);
    active.clearUpdateRanges();
    if(offset>0)active.addUpdateRange(0,offset);
    active.needsUpdate=true;
  };
}

export function surfaceCulling(root){
  root.updateMatrixWorld(true);
  const layers=['Planet','Roads','Roads_DistrictCourts','ToonVehicles_Parked','Planet_LakeShore'].map(name=>root.getObjectByName(name)).filter(Boolean).map(partition);
  const previous=new T.Vector3();
  let wasOverview;
  return (camera,overview)=>{
    if(overview===wasOverview&&(overview||previous.distanceToSquared(camera.position)<36**2))return;
    previous.copy(camera.position);
    wasOverview=overview;
    for(const select of layers)select(camera,overview);
  };
}
