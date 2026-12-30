import * as T from 'three';
import {beachRadius} from './lakeside.js?v=surf3';
import {excludeBlendedGrass} from './outline-mask.js?v=20261027-v2';

function pawTexture(){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
  const c=canvas.getContext('2d');
  for(const [dy,color] of [[4,'#ffe8a8'],[-2,'#82502b'],[1,'#ab7041']]){
    c.save();c.translate(0,dy);
    c.fillStyle=color;
    for(const [x,y,angle] of [[21,49,-.48],[48,27,-.16],[80,27,.16],[107,49,.48]]){
      c.beginPath();c.ellipse(x,y,11,16,angle,0,Math.PI*2);c.fill();
    }
    c.beginPath();c.moveTo(64,53);
    c.bezierCurveTo(82,53,91,74,99,88);
    c.bezierCurveTo(110,109,92,117,78,111);
    c.quadraticCurveTo(64,104,50,111);
    c.bezierCurveTo(36,117,18,109,29,88);
    c.bezierCurveTo(37,74,46,53,64,53);c.fill();c.restore();
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;return map;
}

export function createBeachPrints(scene,center,paveDir,scale=3){
  const count=32,life=10,stride=.64*scale;
  const geo=new T.BufferGeometry(),indices=[],uv=[],born=new Float64Array(count).fill(-Infinity);
  const pos=new T.BufferAttribute(new Float32Array(count*12),3).setUsage(T.DynamicDrawUsage);
  const rgba=new T.BufferAttribute(new Float32Array(count*16),4).setUsage(T.DynamicDrawUsage);
  for(let i=0;i<count;i++){
    const n=i*4;
    indices.push(n,n+1,n+2,n,n+2,n+3);
    uv.push(...(i%2?[1,0,0,0,0,1,1,1]:[0,0,1,0,1,1,0,1]));
  }
  geo.setIndex(indices);geo.setAttribute('position',pos);geo.setAttribute('color',rgba);
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  const map=pawTexture();
  const mat=new T.MeshBasicMaterial({map,vertexColors:true,transparent:true,depthWrite:false,
    alphaTest:.004,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-3});
  excludeBlendedGrass(mat);
  const mesh=new T.Mesh(geo,mat);mesh.name='BeachPrints';mesh.renderOrder=5;
  mesh.frustumCulled=false;mesh.visible=false;scene.add(mesh);
  const last=new T.Vector3(),up=new T.Vector3(),forward=new T.Vector3(),right=new T.Vector3();
  const sole=new T.Vector3(),probe=new T.Vector3(),corners=Array.from({length:4},()=>new T.Vector3());
  let cursor=0,tracking=false,remaining=stride*.45;
  function sample(p){
    const r=beachRadius(p);
    return r&&!paveDir(probe.subVectors(p,center).normalize())?r:0;
  }
  function stamp(t,p){
    right.crossVectors(forward,up).normalize();
    sole.copy(p).addScaledVector(right,(cursor%2?-1:1)*.145*scale);
    if(!sample(sole))return;
    for(let j=0;j<4;j++){
      const v=corners[j].copy(sole).addScaledVector(right,(j===1||j===2?1:-1)*.185*scale)
        .addScaledVector(forward,(j>=2?1:-1)*.185*scale);
      const r=sample(v);if(!r)return;
      v.setLength(r+.034);
    }
    for(let j=0;j<4;j++){
      const v=corners[j];pos.setXYZ(cursor*4+j,v.x,v.y,v.z);
    }
    pos.needsUpdate=true;born[cursor]=t;cursor=(cursor+1)%count;
  }
  function update(t,p,walking){
    const r=walking?sample(p):0;
    if(!r||Math.abs(p.length()-r)>1.1){tracking=false;}
    else{
      up.subVectors(p,center).normalize();
      forward.subVectors(p,last);forward.addScaledVector(up,-forward.dot(up));
      const step=forward.length();
      if(!tracking||step>stride)remaining=stride*.45;
      else if(step>.0001){
        remaining-=step;
        if(remaining<=0){forward.normalize();stamp(t,p);remaining+=stride;}
      }
      tracking=true;last.copy(p);
    }
    let active=false;
    for(let i=0;i<count;i++){
      if(born[i]===-Infinity)continue;
      const age=t-born[i],alpha=.94*(1-T.MathUtils.smoothstep(age,1.5,life));
      if(age>=life)born[i]=-Infinity;else active=true;
      for(let j=0;j<4;j++)rgba.setXYZW(i*4+j,1,1,1,alpha);
    }
    mesh.visible=active;if(active)rgba.needsUpdate=true;
  }
  return {update,dispose(){mesh.removeFromParent();geo.dispose();mat.dispose();map.dispose();}};
}
