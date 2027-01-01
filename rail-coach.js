import * as T from 'three';
import {sourceMaterial} from './idyllic-town.js?v=uniform1';

export function coachKit(library,atlas){
  const record=library.find('SM_train_japan_01');
  if(!record?.glass)throw Error('场景列车缺少车窗材质');
  const split=record.count-record.glass;
  const section=(start,count)=>{
    const geometry=new T.BufferGeometry();
    for(const [key,attr] of Object.entries(record.geometry.attributes))geometry.setAttribute(key,attr);
    geometry.setIndex(record.geometry.index);
    geometry.setDrawRange(start,count);
    return geometry;
  };
  const body=sourceMaterial(atlas,{train:true});
  const glass=new T.MeshStandardMaterial({name:'IdyllicGlass',color:0x83c9da,transparent:true,
    opacity:.19,roughness:.13,side:T.DoubleSide,forceSinglePass:true,depthWrite:false});
  const train=new T.InstancedMesh(section(0,split),body,3);
  const panes=new T.InstancedMesh(section(split,record.glass),glass,3);
  train.customDepthMaterial=sourceMaterial(atlas,{train:true,depth:true});
  train.name=record.name;
  panes.name='TrainGlass';
  panes.renderOrder=6;
  const seats=new T.InstancedMesh(new T.BoxGeometry(1,.37,9.72),new T.MeshStandardMaterial({color:0x305658}),3);
  const parts=[train,panes,seats];
  for(const part of parts){
    part.frustumCulled=false;
    part.instanceMatrix.setUsage(T.DynamicDrawUsage);
  }
  const seatOffset=new T.Matrix4().makeTranslation(1.07,1.693,0);
  const local=new T.Matrix4();
  function place(index,transform){
    train.setMatrixAt(index,transform);
    panes.setMatrixAt(index,transform);
    seats.setMatrixAt(index,local.multiplyMatrices(transform,seatOffset));
  }
  return {train,parts,place};
}
