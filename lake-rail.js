import * as T from 'three';
import {coachKit} from './rail-coach.js';
import {poleSockets} from './pole-sockets.js';
import {lakePoint,LAKE_WATER} from './lakeside.js?v=station7';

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
    return lakePoint(28+157*Math.sin(angle),-133+163*Math.cos(angle),height);
  });
  const path=new T.CatmullRomCurve3(points,true);
  path.arcLengthDivisions=1024;
  const length=path.getLength();
  const scale=2.16;
  const count=Math.round(length/(5.29*scale));
  const tracks=new T.InstancedMesh(rail,material,count);
  const coaches=coachKit(carriage,material);
  const train=coaches.train;
  const joints=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({color:0x39333b}),2);
  joints.frustumCulled=false;
  const masts=Math.round(length/54);
  const pole=variants.find(item=>item.name==='SM_utility_pole_03');
  const sockets=poleSockets(pole).terminals;
  const poles=new T.InstancedMesh(pole.near,material,masts);
  const fittings=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.78}),masts*8);
  const tint=new T.Color();
  fittings.count=0;
  root.add(tracks,...coaches.parts,joints,poles,fittings);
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
  const axis=new T.Vector3(0,1,0);
  function beam(start,end,radius,color){
    const direction=end.clone().sub(start);
    const center=start.clone().lerp(end,.5);
    size.set(radius,direction.length(),radius);
    const turn=new T.Quaternion().setFromUnitVectors(axis,direction.normalize());
    fittings.setMatrixAt(fittings.count,transform.compose(center,turn,size));
    fittings.setColorAt(fittings.count++,tint.setHex(color));
  }
  const connections=[];
  for(let index=0;index<masts;index++){
    locate((index+.5)*length/masts);
    const base=point.clone().addScaledVector(right,8.4).normalize();
    collision.addDisc(base.clone(),.51,'RailMast',LAKE_WATER);
    transform.compose(base.multiplyScalar(height-1.5),rotation,size.setScalar(3.06));
    poles.setMatrixAt(index,transform);
    connections.push(sockets.map(coords=>new T.Vector3(...coords).applyMatrix4(transform)));
  }
  connections.forEach((terminals,index)=>{
    terminals.forEach((start,wire)=>{
      const end=connections[(index+1)%masts][wire];
      const midpoint=start.clone().lerp(end,.5);
      midpoint.setLength(midpoint.length()-.55);
      beam(start,midpoint,.072,0x38353a);
      beam(midpoint,end,.072,0x38353a);
    });
  });
  const board=new T.Mesh(new T.BoxGeometry(4.7,.28,2.7),new T.MeshStandardMaterial({color:0xedbd60}));
  board.position.copy(lakePoint(28,35.45,602.35));
  locate(0);
  board.quaternion.copy(rotation);
  root.add(board);
  const middle=lakePoint(0,-143);
  const spray=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshBasicMaterial({
    color:0xe1ffff,transparent:true,opacity:.8,depthWrite:false
  }),104);
  spray.renderOrder=5;
  spray.frustumCulled=false;
  spray.instanceMatrix.setUsage(T.DynamicDrawUsage);
  root.add(spray);
  let sprayTime=0;
  const splash=new T.Vector3();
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
  const frame=new T.Quaternion(),position=new T.Vector3(),tail=new T.Vector3();
  const dock=lakePoint(28,40,602.55);
  const stop={phase:'running',distance:length-31,speed:18,door:0,timer:0,frame,position,dock};
  const acceleration=6;
  function wait(){
    if(stop.phase==='running'&&length-stop.distance>46){
      stop.distance=length-34;
      stop.speed=18;
    }
  }
  function depart(){
    if(stop.phase==='open')stop.timer=Math.min(stop.timer,2.5);
  }
  function update(delta,focus,overview,passenger=false,boarding=false){
    root.visible=overview||middle.distanceToSquared(focus)<480*480||passenger;
    const remaining=length-stop.distance;
    if(stop.phase==='running'){
      stop.speed=Math.min(21,stop.speed+acceleration*delta,Math.sqrt(2*acceleration*remaining));
      stop.distance+=stop.speed*delta;
      if(length-stop.distance<.012){
        stop.speed=stop.distance=0;
        stop.phase='opening';
      }
    }else if(stop.phase==='opening'){
      stop.door=Math.min(1,stop.door+delta*1.12);
      if(stop.door>=1){stop.phase='open';stop.timer=passenger?5:12;}
    }else if(stop.phase==='open'){
      if(!boarding)stop.timer-=delta;
      if(stop.timer<=0)stop.phase='closing';
    }else{
      stop.door=Math.max(0,stop.door-delta*1.12);
      if(stop.door<=0)stop.phase='running';
    }
    for(const part of coaches.parts)part.visible=!overview;
    joints.visible=!overview;
    board.visible=stop.door>.05;
    reflections.enabled.value=(!overview&&root.visible)?1:0;
    if(!root.visible)return;
    const opening=T.MathUtils.smoothstep(stop.door,0,1);
    for(let index=0;index<3;index++){
      locate(stop.distance+(1-index)*25.25);
      const matrix=pose(.41,scale,scale,scale);
      coaches.place(index,matrix,opening);
      if(index===1){
        frame.copy(rotation);
        position.copy(point).addScaledVector(up,1.22*scale);
      }
      reflections.centers.value[index].copy(point);
      reflections.axes.value[index].copy(forward);
      if(index<2){
        locate(stop.distance+(.5-index)*25.25);
        joints.setMatrixAt(index,pose(4.5,4,5.8,3.24));
      }
    }
    reflections.wake.value=T.MathUtils.damp(reflections.wake.value,stop.speed/21,2.7,delta);
    locate(stop.distance-37.4);
    tail.copy(point);
    reflections.tail.value.copy(tail);
    reflections.direction.value.copy(forward);
    sprayTime+=delta;
    spray.visible=reflections.wake.value>.06&&tail.distanceToSquared(focus)<185**2;
    if(spray.visible){
      for(let index=0;index<spray.count;index++){
        const phase=(index*.618034+sprayTime*(.96+index%7*.14))%1;
        const strength=reflections.wake.value;
        const rise=4*phase*(1-phase)*strength;
        const reach=(index%2?1:-1)*(2.2+phase*(2.15+index%6*.55));
        splash.copy(tail).addScaledVector(right,reach).addScaledVector(forward,1.4-phase*(6+index%11));
        splash.setLength(LAKE_WATER+.09+rise*(.33+index%5*.245));
        const width=(.11+.045*(index%6))*strength*(1-phase*.59);
        spray.setMatrixAt(index,transform.compose(splash,rotation,size.set(width,width*.72,width*2.2)));
      }
      spray.instanceMatrix.needsUpdate=true;
    }
    for(const part of coaches.parts)part.instanceMatrix.needsUpdate=true;
    joints.instanceMatrix.needsUpdate=true;
    train.castShadow=position.distanceToSquared(focus)<125*125;
  }
  update(0,middle,false);
  return {update,length,clearSwimmer,stop,wait,depart};
}
