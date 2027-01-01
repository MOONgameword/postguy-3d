import * as T from 'three';
import {mergeGeometries} from './vendor/utils/BufferGeometryUtils.js';

const cream=0xffebc6, gold=0xffb43e, dark=0x323644, leather=0x7b4935;
function shapes() {
  const parts=[];
  function add(geometry,color,x,y,z,rx=0,ry=0,rz=0) {
    geometry.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x,y,z);
    const mesh=geometry.index?geometry.toNonIndexed():geometry;
    mesh.deleteAttribute('uv');
    const count=mesh.attributes.position.count;
    const tint=new T.Color(color);
    const values=new Float32Array(count*3);
    for(let index=0;index<count;index++)tint.toArray(values,index*3);
    mesh.setAttribute('color',new T.BufferAttribute(values,3));
    parts.push(mesh);
  }
  function oval(color,x,y,z,width,height,depth,tilt=0){
    add(new T.SphereGeometry(1,20,14).scale(width,height,depth),color,x,y,z,0,0,tilt);
  }
  function box(color,x,y,z,width,height,depth,tilt=0){
    add(new T.BoxGeometry(width,height,depth),color,x,y,z,0,0,tilt);
  }
  function rod(color,start,end,size){
    const from=new T.Vector3(...start),to=new T.Vector3(...end);
    const span=to.clone().sub(from);
    const geom=new T.CylinderGeometry(size,size,span.length(),12);
    geom.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),span.normalize()));
    add(geom,color,...from.lerp(to,.5).toArray());
  }
  function bake(name){
    const mesh=new T.Mesh(mergeGeometries(parts),new T.MeshStandardMaterial({vertexColors:true,roughness:.64}));
    mesh.name=name;
    mesh.castShadow=mesh.receiveShadow=true;
    return mesh;
  }
  return {oval,box,rod,add,bake};
}

export function makeApparel(rig,root) {
  const gear=[];
  function wear(slot,bone,shapes){
    const mesh=shapes.bake('Wear_'+slot+'_'+bone);
    rig.add(mesh);
    root.getObjectByName(bone).attach(mesh);
    gear.push({slot,mesh});
  }
  const helmet=shapes();
  helmet.add(new T.SphereGeometry(1,36,16,0,Math.PI*2,0,Math.PI*.51).scale(1.17,1.01,1.39),0xf2a42c,-.33,4.78,-.03);
  helmet.oval(cream,-.33,4.80,-.03,1.21,.117,1.42);
  helmet.oval(0x315457,.58,4.81,-.03,.73,.095,1.12);
  helmet.oval(cream,-.33,4.85,-.03,1.16,.97,.17);
  helmet.oval(gold,.80,5.04,-.03,.105,.19,.20);
  for(const sign of [-1,1]){
    helmet.oval(0xf3ad3b,-.42,5.52,sign*.88,.36,.41,.36);
    helmet.oval(cream,-.18,5.59,sign*.88,.16,.23,.24);
    helmet.oval(0x335253,-.45,4.71,sign*1.28,.26,.26,.10);
    helmet.oval(gold,-.45,4.71,sign*1.35,.16,.16,.07);
  }
  wear('helmet','Head',helmet);
  const goggles=shapes();
  goggles.oval(leather,-.39,4.36,-.03,1.084,.19,1.29);
  for(const sign of [-1,1]){
    const center=sign*.46-.03;
    goggles.oval(leather,.55,4.38,center,.195,.388,.495);
    goggles.oval(gold,.64,4.38,center,.14,.35,.45);
    goggles.oval(0x254050,.71,4.38,center,.12,.295,.394);
    goggles.oval(0x42859a,.76,4.42,center,.095,.207,.32);
    goggles.oval(0xc6ffff,.85,4.52,center-.085,.025,.065,.113);
  }
  goggles.box(leather,.71,4.42,-.03,.12,.11,.17);
  wear('goggles','Head',goggles);
  const coat=shapes();
  coat.oval(0x187e78,-.32,2.97,-.015,.83,.835,.84);
  coat.oval(0x194f54,-.32,2.59,-.015,.778,.205,.81);
  coat.oval(0xdd5134,-.31,3.51,-.03,.98,.218,.95);
  coat.oval(0xffc054,-.32,3.59,-.03,.955,.12,.94);
  coat.oval(0xdc5135,-.96,3.26,.43,.21,.54,.19,-.37);
  coat.box(cream,-1.149,3.02,-.04,.065,.39,.57);
  for(const side of [-1,1]){
    coat.rod(gold,[-1.195,3.19,side*.28-.04],[-1.195,3.0,-.04],.027);
    coat.oval(gold,.492,3.02,side*.17,.049,.065,.065);
  }
  wear('coat','Spine02',coat);
  for(const side of [-1,1]){
    const mitt=shapes();
    mitt.oval(0x643d32,.736,3.255,1.045*side,.404,.292,.343,-.36);
    mitt.oval(0xdf7034,.73,3.28,1.19*side,.34,.24,.218,-.36);
    mitt.oval(gold,.457,3.37,1.024*side,.145,.335,.348,-.36);
    mitt.oval(cream,.714,3.32,1.388*side,.098,.087,.033);
    wear('gloves',side<0?'L_Hand':'R_Hand',mitt);
  }
  return gear;
}
