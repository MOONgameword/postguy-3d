import * as T from 'three';
import { mergeGeometries } from './vendor/utils/BufferGeometryUtils.js';
import {installClearLake} from './lake-water.js?v=bay1';
import {dressPier} from './pier-detail.js?v=shore2';
import {excludeFromOutline} from './outline-mask.js?v=20261027-v2';

// The wooded basin behind Bld_0333, identified against the user's marked view.
const oldUp = new T.Vector3(-365,405,-330).normalize();
const towardTown = new T.Vector3(-194.6302795,461.355835,-330.5599365).normalize();
towardTown.addScaledVector(oldUp,-towardTown.dot(oldUp)).normalize();
export const LAKE_UP = oldUp.clone().multiplyScalar(600).addScaledVector(towardTown,-25).normalize();
const Z = towardTown.clone().addScaledVector(LAKE_UP,-towardTown.dot(LAKE_UP)).normalize();
const X = new T.Vector3().crossVectors(LAKE_UP,Z).normalize();
export const LAKE_WATER = 599.4;
const WATER = LAKE_WATER, RX = 243.84388749, RZ = 248.92396848, CENTER_Z = -165;
export const LAKE_BOUNDS={rx:RX,rz:RZ,centerZ:CENTER_Z,areaRatio:10};
const smooth = (a,b,x) => {const t=T.MathUtils.clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
export function lakePoint(x,z,r=WATER){return LAKE_UP.clone().multiplyScalar(600).addScaledVector(X,x).addScaledVector(Z,z).normalize().multiplyScalar(r);}
function coords(p){const d=p.dot(LAKE_UP);return d>0?new T.Vector2(600*p.dot(X)/d,600*p.dot(Z)/d):new T.Vector2(1e6,1e6);}
const coast=Float32Array.from({length:2048},(_,index)=>{
  const degrees=index*360/2048;
  const angle=degrees*Math.PI/180;
  const outline=1+.075*Math.sin(3*angle+.5)+.045*Math.cos(5*angle-.7)+.025*Math.sin(7*angle);
  const reach=(degrees-243)/(degrees<243?23:29);
  return outline+5.6782*Math.exp(-reach*reach)*(1+.034*Math.sin(12*angle-1))+.36*Math.exp(-(((degrees-196)/35)**2));
});
function boundary(angle){
  const offset=angle*(2048/(2*Math.PI));
  const start=Math.floor(offset);
  return T.MathUtils.lerp(coast[start&2047],coast[(start+1)&2047],offset-start);
}
function metric(x,z){z-=CENTER_Z;return Math.hypot(x/RX,z/RZ)/boundary(Math.atan2(z/RZ,x/RX));}
export function lakePolar(a,s){return [RX*Math.cos(a)*boundary(a)*s,CENTER_Z+RZ*Math.sin(a)*boundary(a)*s];}
const polar=lakePolar;
export function lakeBedRadius(q,original=602){const inner=590.4+8.78*smooth(.40,1,q);const rim=599.18+2.52*smooth(1,1.10,q);return q<1?inner:T.MathUtils.lerp(rim,original,smooth(1.10,1.24,q));}
const bedRadius=lakeBedRadius;
export function lakeMetric(point){
  const depth=point.dot(LAKE_UP);
  return depth>0 ? metric(600*point.dot(X)/depth,600*point.dot(Z)/depth) : Infinity;
}
export function isLakeWater(point){const d=point.dot(LAKE_UP);if(d<=0)return false;const x=600*point.dot(X)/d,z=600*point.dot(Z)/d;return metric(x,z)<1&&!onDock(x,z);}
function onDock(x,z){return (Math.abs(x-28)<4.4&&z>38.5&&z<100)||(Math.abs(x-28)<11.5&&z>36.5&&z<43.5);}

// World-space radial sample, excluding the moving wash and mostly grassy blend.
// The visible deck extends a little beyond the narrower swimming exclusion.
export function beachRadius(p){
  const d=p.dot(LAKE_UP);
  if(d<=0)return 0;
  const x=600*p.dot(X)/d,z=600*p.dot(Z)/d;
  if(onDock(x,z)||(Math.abs(x-28)<7.5&&z>34&&z<102))return 0;
  const q=metric(x,z);
  return q>1.016&&q<1.074?bedRadius(q)+.14:0;
}

function cedarMap(){
  if(typeof document==='undefined')return null;
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=1024;
  const brush=canvas.getContext('2d');
  let seed=1521;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const tones=['#c58756','#daa16f','#b87e54','#d89964'];
  for(let row=0;row<4;row++){
    brush.save();
    brush.translate(0,row*256);
    brush.beginPath();brush.rect(0,0,1024,256);brush.clip();
    brush.fillStyle=tones[row];brush.fillRect(0,0,1024,256);
    const knot=220+random()*580,heart=70+random()*116;
    for(let line=0;line<180;line++){
      const base=random()*256,phase=random()*6.28;
      const start=random()*1300-380,end=start+random()*760+90;
      brush.beginPath();
      for(let col=start;col<=end;col+=7){
        const warp=Math.exp(-(((col-knot)/81)**2+((base-heart)/46)**2));
        const depth=base+Math.sin(col*.017+phase)*2.4+Math.sin(col*.033+phase)*.96+(base>heart?1:-1)*warp*19;
        brush.lineTo(col,depth);
      }
      brush.strokeStyle=random()<.51?'#622c19':'#ffe5aa';
      brush.globalAlpha=.04+random()*.19;
      brush.lineWidth=.6+random()**4*5;
      brush.stroke();
    }
    for(let ring=0;ring<4;ring++){
      brush.strokeStyle='#643021';brush.globalAlpha=.36-ring*.065;brush.lineWidth=2.5;
      brush.beginPath();brush.ellipse(knot,heart,9+ring*12,3+ring*4,-.03,0,Math.PI*2);brush.stroke();
    }
    brush.globalAlpha=.46;brush.fillStyle='#673821';brush.fillRect(0,245,1024,11);
    brush.fillStyle='#ffe0ac';brush.fillRect(0,5,1024,5);
    brush.restore();
  }
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}

function buildPier(root,frame){
  const boards=[],structure=[],metal=[];
  const axis=new T.Vector3(0,1,0);
  function plank(x,z,length,across){
    const slot=boards.length;
    const matrix=frame(x,z,602.095+.018*Math.sin(slot*7));
    if(across)matrix.multiply(new T.Matrix4().makeRotationY(Math.PI/2));
    const board=new T.BoxGeometry(length,.85,2.245);
    const uv=board.attributes.uv;
    for(let index=0;index<uv.count;index++){
      uv.setXY(index,slot%2?1-uv.getX(index):uv.getX(index),((slot*7+Math.floor(slot/4))%4+.015+uv.getY(index)*.97)/4);
    }
    boards.push(board.applyMatrix4(matrix).toNonIndexed());
    for(const side of [-1,1])for(const offset of [-.58,.58]){
      const stud=new T.CylinderGeometry(.088,.115,.075,8);
      metal.push(stud.translate(side*(length/2-.58),.432,offset).applyMatrix4(matrix).toNonIndexed());
    }
  }
  function timber(x,z,level,width,height,depth){
    structure.push(new T.BoxGeometry(width,height,depth).applyMatrix4(frame(x,z,level)).toNonIndexed());
  }
  for(let index=0;index<23;index++)plank(28,46+index*2.4,10,false);
  for(let index=0;index<10;index++)plank(17.2+index*2.4,40,9.6,true);
  function backing(x,z,width,length){
    const base=new T.BoxGeometry(width,.19,length);
    const uv=base.attributes.uv;
    for(let index=0;index<uv.count;index++)uv.setXY(index,.5,.245);
    boards.push(base.applyMatrix4(frame(x,z,601.91)).toNonIndexed());
  }
  for(let index=0;index<5;index++)backing(28,50+index*11,9.63,11.35);
  backing(28,40,23.62,9.47);
  for(const x of [24.1,31.9])for(let index=0;index<5;index++)timber(x,50+index*11,601.22,.82,1.02,11.3);
  for(const z of [37,43])timber(28,z,601.25,24,1.07,1);
  for(const z of [40,54,70,86,98]){
    timber(28,z,600.48,13.4,.83,1.02);
    for(const x of [22,34]){
      timber(x,z,598.5,1.28,11.6,1.28);
      const cap=new T.BoxGeometry(1.77,.65,1.77);
      const uv=cap.attributes.uv;
      for(let index=0;index<uv.count;index++)uv.setY(index,.26+uv.getY(index)*.23);
      boards.push(cap.applyMatrix4(frame(x,z,604.55)).toNonIndexed());
      metal.push(new T.CylinderGeometry(.15,.15,.17,10).rotateX(Math.PI/2).translate(0,0,.64)
        .applyMatrix4(frame(x,z,601.05)).toNonIndexed());
    }
  }
  for(const x of [22,34])for(const start of [40,54,70,86]){
    const end=start===40?54:start===86?98:start+16;
    const from=lakePoint(x,start,599.52),to=lakePoint(x,end,601.5);
    const span=to.clone().sub(from);
    const middle=from.clone().lerp(to,.5);
    const brace=new T.BoxGeometry(.59,span.length(),.55);
    brace.applyQuaternion(new T.Quaternion().setFromUnitVectors(axis,span.normalize()));
    structure.push(brace.translate(...middle.toArray()).toNonIndexed());
  }
  function install(parts,material,name){
    const mesh=new T.Mesh(mergeGeometries(parts),material);
    for(const part of parts)part.dispose();
    mesh.name=name;
    mesh.receiveShadow=mesh.castShadow=true;
    root.add(mesh);
  }
  const map=cedarMap();
  install(boards,new T.MeshStandardMaterial({name:'Lake_Wood',map,roughness:.82}),'Planet_LakeDock');
  install(structure,new T.MeshStandardMaterial({color:0x785039,map,roughness:.87}),'DockTimber');
  install(metal,new T.MeshStandardMaterial({color:0x785538,metalness:.58,roughness:.52}),'DockNails');
}

export function createLakeside(city, { includeReeds = false } = {}){
  city.updateMatrixWorld(true);
  const planet=city.getObjectByName('Planet');
  if(!planet)throw new Error('Planet terrain missing');
  const source=planet.geometry,inv=planet.matrixWorld.clone().invert();
  const positions=[],uvs=[],groups=[];let changed=0;
  const vertex=(p,uv)=>({p,uv,ring:lakeMetric(p)});
  const read=i=>{
    const id=source.index?source.index.getX(i):i;
    return vertex(new T.Vector3().fromBufferAttribute(source.attributes.position,id).applyMatrix4(planet.matrixWorld),source.attributes.uv?new T.Vector2().fromBufferAttribute(source.attributes.uv,id):new T.Vector2());
  };
  function emit(a,b,c,depth=0){
    const ps=[a,b,c];
    const near=Math.min(a.ring,b.ring,c.ring)<1.31&&Math.max(a.ring,b.ring,c.ring)>.76;
    const lengths=[a.p.distanceToSquared(b.p),b.p.distanceToSquared(c.p),c.p.distanceToSquared(a.p)];
    if(near&&Math.max(...lengths)>36&&depth<9){const i=lengths.indexOf(Math.max(...lengths)),u=ps[i],v=ps[(i+1)%3],w=ps[(i+2)%3],m=vertex(u.p.clone().lerp(v.p,.5),u.uv.clone().lerp(v.uv,.5));emit(u,m,w,depth+1);emit(m,v,w,depth+1);return;}
    for(const sample of ps){
      const p=sample.p.clone(),q=sample.ring;
      if(q<1.24){p.setLength(bedRadius(q,p.length())-.45*(1-smooth(1.1,1.24,q)));changed++;}
      p.applyMatrix4(inv);
      positions.push(p.x,p.y,p.z);
      uvs.push(sample.uv.x,sample.uv.y);
    }
  }
  for(const g of source.groups.length?source.groups:[{start:0,count:source.index?source.index.count:source.attributes.position.count,materialIndex:0}]){const start=positions.length/3;for(let i=g.start;i<g.start+g.count;i+=3)emit(read(i),read(i+1),read(i+2));groups.push({...g,start,count:positions.length/3-start});}
  const terrain=new T.BufferGeometry();terrain.setAttribute('position',new T.Float32BufferAttribute(positions,3));terrain.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));terrain.groups=groups;terrain.computeVertexNormals();terrain.computeBoundingSphere();planet.geometry=terrain;
  // Smooth only the newly cut basin. Keep the original distant low-poly hills.
  const normalSums=new Map(),normalKeys=[];
  for(let i=0;i<positions.length;i+=3){const p=new T.Vector3(positions[i],positions[i+1],positions[i+2]);if(lakeMetric(p.clone().applyMatrix4(planet.matrixWorld))>1.45)continue;const key=p.toArray().map(v=>Math.round(v*10000)).join(',');normalKeys[i/3]=key;const n=new T.Vector3().fromBufferAttribute(terrain.attributes.normal,i/3);if(!normalSums.has(key))normalSums.set(key,new T.Vector3());normalSums.get(key).add(n);}
  for(const n of normalSums.values())n.normalize();
  normalKeys.forEach((key,i)=>{const n=normalSums.get(key);terrain.attributes.normal.setXYZ(i,n.x,n.y,n.z);});
  // Remove submerged vegetation; re-seat retained bank vegetation on the new slope.
  const remove=[],reposition=[];
  city.traverse(o=>{if(!o.isMesh||! /^(Tree|Grass|Rock)_/.test(o.name))return;const p=o.getWorldPosition(new T.Vector3()),v=coords(p),q=metric(v.x,v.y);if(q<1.14)remove.push(o);else if(q<1.5)reposition.push(o);});
  for(const o of remove)o.removeFromParent();
  const ray=new T.Raycaster(),point=new T.Vector3();planet.updateWorldMatrix(true,false);
  for(const o of reposition){const p=o.getWorldPosition(new T.Vector3()),up=p.clone().normalize();ray.set(up.clone().multiplyScalar(850),up.clone().negate());const hit=ray.intersectObject(planet,false)[0];if(!hit)continue;let min=Infinity;const attr=o.geometry.attributes.position;for(let i=0;i<attr.count;i++)min=Math.min(min,point.fromBufferAttribute(attr,i).applyMatrix4(o.matrixWorld).length());p.addScaledVector(up,hit.point.length()-min+.15);o.position.copy(o.parent.worldToLocal(p));}

  const root=new T.Group();root.name='Lakeside';city.add(root);
  const materials={reed:new T.MeshLambertMaterial({color:0x758654,side:T.DoubleSide}),reedLight:new T.MeshLambertMaterial({color:0xa4aa6e,side:T.DoubleSide}),cattail:new T.MeshLambertMaterial({color:0x70533d})};
  [materials.reed,materials.reedLight,materials.cattail].forEach(excludeFromOutline);
  const batches=new Map();
  function batch(geo,mat,matrix){if(matrix)geo.applyMatrix4(matrix);if(!batches.has(mat))batches.set(mat,[]);batches.get(mat).push(geo.index?geo.toNonIndexed():geo);}
  function frame(x,z,radius=WATER){const p=lakePoint(x,z,radius),up=p.clone().normalize(),east=X.clone().addScaledVector(up,-X.dot(up)).normalize(),south=new T.Vector3().crossVectors(east,up);return new T.Matrix4().makeBasis(east,up,south).setPosition(p);}
  const clearLake=installClearLake(root,{point:lakePoint,polar,bedRadius,frame,waterRadius:WATER});
  let seed=491;const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
  // Dock follows the planet curvature; a separate deck is included in ground baking.
  buildPier(root,frame);
  const updateRushes=dressPier(root,frame,metric,bedRadius,WATER);
  // Short landward boardwalk and reeds grouped in irregular bank-side clusters.
  if(includeReeds) for(let i=0;i<32;i++){const a=random()*Math.PI*2;if(Math.abs(a-Math.PI/2)<.3)continue;const s=1.015+random()*.065,[x,z]=polar(a,s);for(let j=0;j<6;j++){const xx=x+(random()-.5)*5,zz=z+(random()-.5)*5,q=metric(xx,zz),h=2.6+random()*4;const base=bedRadius(q,602);batch(new T.CylinderGeometry(.10,.18,h,4),materials.reed,frame(xx,zz,base+h/2));const leaf=new T.BufferGeometry();leaf.setAttribute('position',new T.Float32BufferAttribute([0,0,0,1.8,h*.65,.4,.3,h*.9,0,0,0,0,-1.3,h*.55,-.5,0,h*.8,0],3));leaf.computeVertexNormals();batch(leaf,materials.reedLight,frame(xx,zz,base));if(j%3===0)batch(new T.CylinderGeometry(.3,.32,1.4,6),materials.cattail,frame(xx,zz,base+h+.35));}}
  for(const[mat,geos]of batches){const mesh=new T.Mesh(mergeGeometries(geos),mat);mesh.name=[materials.reed,materials.reedLight,materials.cattail].includes(mat)?'LakeReeds':'LakeDetail';mesh.receiveShadow=true;root.add(mesh);}

  root.userData.railReflection=clearLake.reflections;
  city.updateMatrixWorld(true);
  return {root,stats:{terrainVerticesChanged:changed,vegetationRemoved:remove.length,vegetationAdjusted:reposition.length,boats:0,...clearLake.stats,areaRatio:LAKE_BOUNDS.areaRatio},
    update(time){clearLake.update(time);updateRushes(time);},waterContains:isLakeWater};
}
