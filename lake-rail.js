import * as T from 'three';
import {lakePoint,LAKE_WATER} from './lakeside.js?v=rail5';

export function createLakeRail(scene,variants,material,collision,reflections){
  const asset=name=>variants.find(item=>item.name===name).near;
  const rail=asset('SM_railway_train');
  const carriage=asset('SM_train_japan_01_windows');
  const root=new T.Group();
  root.name='LakeRail';
  scene.add(root);
  const height=LAKE_WATER-.14;
  const points=Array.from({length:96},(_,index)=>{
    const angle=index*Math.PI/48;
    return lakePoint(173*Math.sin(angle),-143+162*Math.cos(angle),height);
  });
  const path=new T.CatmullRomCurve3(points,true);
  path.arcLengthDivisions=1024;
  const length=path.getLength();
  const scale=2.16;
  const count=Math.round(length/(5.29*scale));
  const tracks=new T.InstancedMesh(rail,material,count);
  const train=new T.InstancedMesh(carriage,material,3);
  const atlas=material.onBeforeCompile;
  material.onBeforeCompile=shader=>{
    atlas(shader);
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float lacquer=smoothstep(.04,.22,diffuseColor.r-diffuseColor.g);
      outgoingLight+=diffuseColor.rgb*(.42+vec3(.86,.24,.13)*lacquer);
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey=()=> 'express-crimson-v1';
  train.name='LakeExpress';
  train.frustumCulled=false;
  train.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const joints=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({color:0x39333b}),2);
  joints.frustumCulled=false;
  const masts=Math.round(length/54);
  const fittings=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.78}),masts*7);
  const tint=new T.Color();
  fittings.count=0;
  root.add(tracks,train,joints,fittings);
  const up=new T.Vector3(),right=new T.Vector3(),forward=new T.Vector3(),point=new T.Vector3();
  const transform=new T.Matrix4(),basis=new T.Matrix4(),rotation=new T.Quaternion(),size=new T.Vector3();
  function locate(distance){
    const fraction=T.MathUtils.euclideanModulo(distance/length,1);
    path.getPointAt(fraction,point);
    up.copy(point).normalize();
    path.getTangentAt(fraction,forward).projectOnPlane(up).normalize();
    right.crossVectors(up,forward).normalize();
    rotation.setFromRotationMatrix(basis.makeBasis(right,up,forward));
  }
  function pose(elevation,width,depth,span){
    point.setLength(height+elevation);
    return transform.compose(point,rotation,size.set(width,depth,span));
  }
  const step=length/count;
  for(let index=0;index<count;index++){
    locate(index*step);
    tracks.setMatrixAt(index,pose(0,scale,scale,(step+.26)/5.32657));
  }
  const post=new T.Vector3(),endA=new T.Vector3(),endB=new T.Vector3(),axis=new T.Vector3(0,1,0);
  function beam(start,end,radius,color){
    const direction=end.clone().sub(start);
    const center=start.clone().lerp(end,.5);
    size.set(radius,direction.length(),radius);
    const turn=new T.Quaternion().setFromUnitVectors(axis,direction.normalize());
    fittings.setMatrixAt(fittings.count,transform.compose(center,turn,size));
    fittings.setColorAt(fittings.count++,tint.setHex(color));
  }
  function attachment(distance,offset,elevation,out){
    locate(distance);
    return out.copy(point).addScaledVector(right,offset).setLength(height+elevation);
  }
  for(let index=0;index<masts;index++){
    const distance=(index+.46)*length/masts;
    attachment(distance,-6.4,0,post);
    collision.addDisc(post.clone().normalize(),.46,'RailMast',LAKE_WATER);
    beam(post.clone().setLength(height-10),post.clone().setLength(height+14.6),.34,0x56433b);
    beam(attachment(distance,-7.5,13.6,endA),attachment(distance,.3,13.6,endB),.22,0x584840);
    beam(attachment(distance,-6.4,11.6,endA),attachment(distance,-3.9,13.6,endB),.16,0x584840);
    for(const offset of [-6.8,0]){
      attachment(distance,offset,13.5,endA);
      attachment(distance+length/masts,offset,13.5,endB);
      const midpoint=endA.clone().lerp(endB,.5).addScaledVector(endA.clone().normalize(),-.47);
      beam(endA,midpoint,.086,0x38353a);beam(midpoint,endB,.086,0x38353a);
    }
  }
  const middle=lakePoint(0,-143);
  const crossing=new T.Vector3(),normal=new T.Vector3(),lateral=new T.Vector3();
  const moved=new T.Vector3(),deltaRotation=new T.Quaternion();
  function clearSwimmer(frame){
    if(!reflections.enabled.value)return;
    const swimmer=normal.set(0,1,0).applyQuaternion(frame);
    moved.copy(swimmer).multiplyScalar(LAKE_WATER);
    for(let index=0;index<3;index++){
      const origin=reflections.centers.value[index],direction=reflections.axes.value[index];
      crossing.subVectors(moved,origin);
      if(Math.abs(crossing.dot(direction))>14.6||crossing.lengthSq()>320)continue;
      lateral.crossVectors(origin,direction).normalize();
      const offset=crossing.dot(lateral);
      if(Math.abs(offset)>5.65)continue;
      const target=offset<0?-5.8:5.8;
      moved.addScaledVector(lateral,target-offset).normalize();
      frame.premultiply(deltaRotation.setFromUnitVectors(swimmer,moved)).normalize();
      break;
    }
  }
  let travel=0;
  function update(delta,focus,overview){
    root.visible=overview||middle.distanceToSquared(focus)<480*480;
    travel=(travel+delta*15)%length;
    train.visible=joints.visible=!overview;
    reflections.enabled.value=(!overview&&root.visible)?1:0;
    if(!root.visible||overview)return;
    for(let index=0;index<3;index++){
      locate(travel+26-index*25.25);
      train.setMatrixAt(index,pose(.41,scale,scale,scale));
      reflections.centers.value[index].copy(point);
      reflections.axes.value[index].copy(forward);
      if(index<2){
        locate(travel+26-(index+.5)*25.25);
        joints.setMatrixAt(index,pose(4.5,4,5.8,3.24));
      }
    }
    train.instanceMatrix.needsUpdate=true;
    joints.instanceMatrix.needsUpdate=true;
    train.castShadow=point.distanceToSquared(focus)<125*125;
  }
  update(0,middle,false);
  return {update,length,clearSwimmer};
}
