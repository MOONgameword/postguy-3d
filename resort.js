import * as T from 'three';
import {lakePoint,lakePolar,lakeMetric,lakeBedRadius} from './lakeside.js?v=bay1';
import {sourceMaterial} from './idyllic-town.js?v=uniform1';

export function resortPoint(angle,ring){
  return lakePoint(...lakePolar(angle,ring),lakeBedRadius(ring)+.14);
}

export function beachGarden(scene,library,atlas,collision){
  const surface=sourceMaterial(atlas),depth=sourceMaterial(atlas,{depth:true});
  const groups=new Map(),places=[];
  function put(name,base,forward,size,radius=0,sink=.05){
    const up=base.clone().normalize();
    const facing=forward.clone().projectOnPlane(up).normalize();
    const rotation=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(up.clone().cross(facing),up,facing));
    const position=base.clone().setLength(lakeBedRadius(lakeMetric(base))+.14-sink);
    if(!groups.has(name))groups.set(name,[]);
    const matrix=new T.Matrix4().compose(position,rotation,new T.Vector3().setScalar(size));
    groups.get(name).push({matrix,position});
    if(radius)collision.addDisc(up,radius,'Beach_'+name,position.length());
  }
  const angles=[.17,.32,.39,.75,1.02,1.12,1.267,1.327,1.62,1.71,1.84,2.11,2.23,2.54,2.96,3.09,3.59,4.29,4.85,5.22,5.84];
  for(const [index,angle] of angles.entries()){
    const table=resortPoint(angle,1.055+.004*Math.cos(index));
    const coast=resortPoint(angle,.98).sub(table).normalize();
    const along=resortPoint(angle+.002,1.055).sub(resortPoint(angle-.002,1.055)).normalize();
    const facing=along.clone().lerp(coast,.16*Math.sin(index)).normalize();
    const center=table.clone().addScaledVector(coast,-.33);
    put('Table',center,facing,3.2,1.68);
    put('Umbrella',center.clone().addScaledVector(coast,-2.35),coast,3.14, .48,.12);
    for(const side of [-1,1]){
      const chair=table.clone().addScaledVector(facing,side*3.22);
      put('Chair',chair,center.clone().sub(chair).addScaledVector(coast,1.12),3.06,1.01,.1);
    }
    places.push(center);
  }
  const groves=[.065,.25,.47,.69,.92,1.175,1.36,1.57,1.76,1.98,2.16,2.46,2.68,2.91,3.21,3.5,3.83,4.2,4.49,4.97,5.33,5.74,5.98];
  for(const [index,angle] of groves.entries()){
    for(let tree=0;tree<(index%3===1?1:2);tree++){
      const location=resortPoint(angle+tree*.032,1.085+.011*Math.sin(index*6.9+tree));
      if(places.some(place=>place.distanceToSquared(location)<8**2))continue;
      const axis=resortPoint(angle+.001,1.085).sub(resortPoint(angle,1.085)).normalize();
      const forward=axis.clone().applyAxisAngle(location.clone().normalize(),index*2.34+tree*.8);
      put('Palm_'+(1+(index*3+tree)%5),location,forward,2.72+.47*Math.sin(index+tree),.78,.58);
      for(const side of [-1,1]){
        const shrub=location.clone().addScaledVector(axis,side*(2.8+.5*Math.sin(index)));
        put('Bush_'+(1+(index+side+3)%3),shrub,forward,1.67+.37*Math.sin(index+side),0,.38);
      }
    }
  }
  const batches=[];
  for(const [name,items] of groups){
    const mesh=new T.InstancedMesh(library.find('Resort_'+name).geometry,surface,items.length);
    mesh.name='Beach_'+name;
    mesh.frustumCulled=false;
    mesh.receiveShadow=true;
    mesh.customDepthMaterial=depth;
    mesh.count=0;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(mesh);
    batches.push({mesh,items,palm:name.startsWith('Palm')});
  }
  let next=0,previous;
  return function update(camera,overview,now=performance.now()){
    if(overview===previous&&now<next)return;
    previous=overview;
    next=now+115;
    for(const {mesh,items,palm} of batches){
      let count=0,near=false;
      for(const item of items){
        const distance=item.position.distanceToSquared(camera.position);
        if(overview ? !palm : distance>(palm?258:165)**2)continue;
        mesh.setMatrixAt(count++,item.matrix);
        if(distance<116**2)near=true;
      }
      mesh.count=count;
      mesh.visible=count>0;
      mesh.castShadow=near;
      if(count)mesh.instanceMatrix.needsUpdate=true;
    }
  };
}
