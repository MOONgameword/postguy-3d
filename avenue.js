import * as T from 'three';
import {sourceMaterial,inTown,townPoint,townEntry} from './idyllic-town.js?v=uniform1';
import {blockPoint} from './districts.js';

export function createAvenue(scene,lanes,library,atlas,crossings,collision,blocks,iron){
  const shared=sourceMaterial(atlas);
  const entries=blocks.map(block=>blockPoint(block,block.entry,0));
  entries.push(townPoint(townEntry.from,townEntry.center));
  const batches=new Map(),poles=[];
  const normal=new T.Vector3(0,1,0),localX=new T.Vector3(1,0,0);
  const lenses=new T.SphereGeometry(.106,12,8);
  const signals=['green','amber','red'];
  const lightColors={green:0x49e590,amber:0x815427,red:0x882d21};
  function put(name,location,rotation,scale,limit=150){
    if(!batches.has(name)){
      const geometry=signals.includes(name)?lenses:library.find(name).geometry;
      batches.set(name,{name,geometry,items:[],limit});
    }
    const dimensions=typeof scale==='number'?new T.Vector3().setScalar(scale):scale;
    batches.get(name).items.push({point:location,matrix:new T.Matrix4().compose(location,rotation,dimensions)});
  }
  for(const signal of crossings){
    const origin=new T.Vector3(...signal.position).setLength(602.87);
    const up=origin.clone().normalize();
    const across=new T.Vector3(...signal.roadward).projectOnPlane(up).normalize();
    const arm=across.clone().negate();
    const toward=arm.clone().cross(up).normalize();
    const facing=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(arm,up,toward));
    const base=origin.clone().addScaledVector(across,2.45).setLength(602.87);
    const size=3.28;
    const at=(x,y,z)=>new T.Vector3(x,y,z).multiplyScalar(size).applyQuaternion(facing).add(base);
    put('SM_trafficlight_pole',base,facing,size,226);
    put('SM_trafficlight_cars_0',at(0,4.48,0),facing,size,226);
    put('SM_sign_traffic_010',at(0,1.18,.2),facing,size,210);
    const cross=facing.clone().multiply(new T.Quaternion().setFromAxisAngle(normal,-Math.PI/2));
    put('SM_trafficlight_pedestrian_01',at(-.23,2.74,.01),cross,size,172);
    for(const side of [-1,1])for(const [index,lamp] of signals.entries()){
      put(lamp,at(-2.112+side*(index-1)*.285,4.451,side*.292-.005),facing,new T.Vector3(size,size,.33),155);
    }
    if(signal.side===1){
      const address=at(.03,0,1.65);
      put('SM_sign_streetname_01',address,facing,3.1);
      collision.addDisc(address.clone().normalize(),.22,'StreetName',602.87);
    }
    poles.push(base);
    collision.addDisc(base.clone().normalize(),.44,'CrossingSignal',602.87);
  }
  const position=new T.Vector3(),orientation=new T.Quaternion();
  function sample(lane,distance,lateral,level){
    lanes.sample({path:lane.id,distance},position,orientation);
    return position.clone().addScaledVector(localX.clone().applyQuaternion(orientation),lateral-lane.offset).setLength(level);
  }
  for(const lane of lanes.lanes){
    if(lane.lane!==0)continue;
    for(let distance=42+(lane.id*17%51);distance<lane.length-32;distance+=102){
      const point=sample(lane,distance,lane.offset*.74,601.966);
      put('SM_manhole',point,orientation,new T.Vector3(4.12,2.08,4.12),121);
    }
    for(let distance=24;distance<lane.length-12;distance+=48){
      const edge=lane.half;
      put('SM_drain_street',sample(lane,distance,edge-1,601.978),orientation.clone().multiply(new T.Quaternion().setFromAxisAngle(normal,Math.PI/2)),new T.Vector3(3.15,1.8,3.15),108);
      if(lane.half===35){
        const location=sample(lane,distance+5,edge+12.8,602.87);
        if(!inTown(location,4)&&!collision.blocked(location.clone().normalize(),2.7)&&
          !entries.some(point=>point.distanceToSquared(location)<15**2)&&!poles.some(pole=>pole.distanceToSquared(location)<100)){
          const blossom=Math.floor(distance/48+lane.id)%3!==1;
          put(blossom?'SM_tree_cherry_02':'SM_tree_tall_02',location,orientation,blossom?2.78:2.55,193);
          collision.addDisc(location.clone().normalize(),.74,'AvenueTree',602.87);
          for(const offset of [-3.4,3.1]){
            const shrub=sample(lane,distance+5+offset,edge+12.6,602.87);
            if(!collision.blocked(shrub.clone().normalize(),1.68))put('SM_bush_01',shrub,orientation,1.58,122);
          }
        }
      }
      const petals=lane.half===35?4:2;
      for(let group=0;group<petals;group++){
        const phase=distance*.57+lane.id*2.3+group*1.87;
        const point=sample(lane,distance+3+group*2.82,edge-(1.3+.69*Math.sin(phase)),602.042);
        put('SM_leaves_ground',point,orientation.clone().multiply(new T.Quaternion().setFromAxisAngle(normal,phase)),2.15+.68*Math.cos(phase*7),86);
      }
    }
  }
  const active=[];
  for(const {name,geometry,items,limit} of batches.values()){
    let material=shared;
    if(signals.includes(name))material=new T.MeshBasicMaterial({color:lightColors[name]});
    if(iron&&name==='SM_manhole'){
      material=new T.MeshStandardMaterial({name:'Manhole',color:0xc4cad1,map:iron.base,normalMap:iron.detail,normalScale:new T.Vector2(1.38,1.38),
        roughness:.82,metalness:.24,polygonOffset:true,polygonOffsetUnits:-2,polygonOffsetFactor:-1});
    }
    const mesh=new T.InstancedMesh(geometry,material,items.length);
    mesh.name='Avenue_'+name;
    mesh.frustumCulled=false;
    mesh.receiveShadow=true;
    mesh.castShadow=name.startsWith('SM_tree_')||name.startsWith('SM_bush');
    if(mesh.castShadow)mesh.customDepthMaterial=sourceMaterial(atlas,{depth:true});
    mesh.count=0;
    scene.add(mesh);
    active.push({mesh,items,limit});
  }
  const volume=new T.Frustum(),projection=new T.Matrix4(),probe=new T.Sphere();
  let next=0;
  function update(camera,overview,now=performance.now()){
    if(now<next&&!overview)return;
    next=now+90;
    volume.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for(const {mesh,items,limit} of active){
      let count=0;
      if(!overview)for(const item of items){
        if(camera.position.distanceToSquared(item.point)>limit*limit)continue;
        probe.center.copy(item.point);
        probe.radius=24;
        if(volume.intersectsSphere(probe))mesh.setMatrixAt(count++,item.matrix);
      }
      mesh.count=count;mesh.visible=count>0;
      if(count){
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0,count*16);
        mesh.instanceMatrix.needsUpdate=true;
      }
    }
  }
  return {update,stats:Object.fromEntries(active.map(({mesh,items})=>[mesh.name,items.length]))};
}
