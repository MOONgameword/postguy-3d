import * as T from 'three';
import {mergeGeometries} from './vendor/utils/BufferGeometryUtils.js';

function kit(){
  const parts=[];
  function shape(geometry,color,x,y,z){
    const part=geometry.index?geometry.toNonIndexed():geometry;
    const values=new Float32Array(part.attributes.position.count*3);
    const tint=new T.Color(color);
    for(let index=0;index<values.length;index+=3)tint.toArray(values,index);
    part.setAttribute('color',new T.BufferAttribute(values,3));
    parts.push(part.translate(x,y,z));
  }
  function box(color,x,y,z,width,height,length){
    shape(new T.BoxGeometry(width,height,length),color,x,y,z);
  }
  function bake(){return mergeGeometries(parts);}
  return {box,shape,bake};
}

export function coachKit(chassis,atlas){
  const red=0xbc3023,cream=0xffe6b0,metal=0x415058,trim=0x814233,brass=0xefaf52;
  const body=kit(),door=kit(),windows=kit(),doorGlass=kit();
  const shell=new T.MeshStandardMaterial({name:'RailVehicle',vertexColors:true,roughness:.43});
  const glass=new T.MeshStandardMaterial({name:'CoachGlass',color:0x7ed1ed,roughness:.14,transparent:true,
    opacity:.23,side:T.DoubleSide,depthWrite:false,forceSinglePass:true});
  const base=chassis.clone(),positions=base.attributes.position,indices=[];
  for(let vertex=0;vertex<positions.count;vertex+=3){
    if(Math.max(positions.getY(vertex),positions.getY(vertex+1),positions.getY(vertex+2))<1.18)
      indices.push(vertex,vertex+1,vertex+2);
  }
  base.setIndex(indices);
  body.box(0x704333,0,1.13,0,3.51,.18,10.84);
  body.box(cream,0,4.09,0,3.57,.17,10.94);
  body.shape(new T.CylinderGeometry(1,1,10.98,24).rotateX(Math.PI/2).scale(1.83,.392,1),metal,0,4.18,0);
  for(const position of [-3,0,3]){
    body.box(0x9dadae,0,4.61,position,1.57,.19,1.66);
    for(let slat=-2;slat<=2;slat++)body.box(metal,0,4.719,position+slat*.24,1.24,.035,.088);
  }
  for(const sign of [-1,1]){
    const side=sign*1.728;
    body.box(red,side,3.995,0,.134,.26,10.91);
    body.box(brass,side*1.04,3.938,0,.038,.043,10.84);
    for(const end of [-1,1]){
      body.box(red,side,1.643,end*3.23,.126,1.19,4.42);
      body.box(cream,side,2.132,end*3.23,.143,.222,4.42);
      body.box(trim,side,1.127,end*3.23,.14,.105,4.42);
      body.box(cream,side,3.775,end*3.23,.125,.215,4.42);
      for(const post of [1.1,3.19,5.31]){
        body.box(cream,side,2.975,end*post,.135,1.49,.218);
        body.box(metal,side*1.034,2.975,end*post,.039,1.46,.109);
      }
      for(const center of [2.15,4.25]){
        windows.box(0xffffff,side,2.954,end*center,.015,1.45,1.91);
        for(const edge of [2.255,3.643])body.box(metal,side*1.03,edge,end*center,.056,.057,1.92);
      }
      body.box(0x276261,sign*1.24,1.74,end*3.24,.76,.36,3.95);
      body.box(0x468584,sign*1.55,2.07,end*3.24,.17,.63,3.95);
      body.box(brass,sign*1.04,2.59,end*1.28,.048,2.77,.048);
      body.box(0xffefd1,sign*.72,3.96,end*2.82,.246,.09,3.57);
    }
    const nose=sign*5.39;
    body.box(red,0,1.704,nose,3.45,1.29,.1);
    body.box(cream,0,2.144,nose,3.45,.23,.145);
    body.box(cream,0,3.755,nose,3.45,.43,.126);
    for(const offset of [-1.58,0,1.58])body.box(red,offset,2.963,nose,.22,1.58,.124);
    windows.box(0xffffff,0,2.951,nose,3.18,1.28,.015);
    for(const lamp of [-1.21,1.21]){
      body.shape(new T.CylinderGeometry(.204,.204,.14,14).rotateX(Math.PI/2),metal,lamp,1.71,sign*5.49);
      body.shape(new T.CylinderGeometry(.156,.156,.15,14).rotateX(Math.PI/2),sign>0?0xffefa8:0xff7652,lamp,1.71,sign*5.522);
    }
  }
  door.box(red,0,1.657,0,.089,1.18,1.015);
  door.box(cream,0,2.132,0,.106,.222,1.015);
  door.box(red,0,3.757,0,.09,.23,1.015);
  doorGlass.box(0xffffff,0,2.932,0,.013,1.46,.843);
  for(const edge of [-.458,.458])door.box(red,0,2.926,edge,.103,1.45,.108);
  door.box(brass,-.061,1.846,.32,.059,.214,.04);
  const build=(geometry,material,count)=>{
    const batch=new T.InstancedMesh(geometry,material,count);
    batch.frustumCulled=false;
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    if(material===glass)batch.renderOrder=6;
    return batch;
  };
  const train=build(body.bake(),shell,3),wheels=build(base,atlas,3),panes=build(windows.bake(),glass,3);
  const leaves=build(door.bake(),shell,12),inserts=build(doorGlass.bake(),glass,12);
  train.name='LakeExpress';
  const parts=[train,wheels,panes,leaves,inserts];
  const local=new T.Matrix4(),placement=new T.Matrix4();
  function place(index,transform,opening){
    for(const batch of [train,wheels,panes])batch.setMatrixAt(index,transform);
    for(let leaf=0;leaf<4;leaf++){
      const side=leaf<2?-1:1;
      const slide=side<0&&index===1?opening:0;
      local.makeTranslation(side*(1.741+slide*.14),0,(leaf%2?1:-1)*(.51+slide*1.015));
      placement.multiplyMatrices(transform,local);
      leaves.setMatrixAt(index*4+leaf,placement);
      inserts.setMatrixAt(index*4+leaf,placement);
    }
  }
  return {train,parts,place};
}
