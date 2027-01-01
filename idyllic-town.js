import * as T from 'three';
import {unzlibSync} from './vendor/libs/fflate.module.js';
import {blockPoint} from './districts.js';
import {clearLane,exitZone,installExits} from './town-exits.js?v=exits1';

const site=new T.Quaternion(-.008302741623098226,.746835080417883,.29146836259881154,.5976743433866996);
const inverse=site.clone().invert();
const scale=2.75,level=602.49;
const centerEast=146,centerSouth=254.5;
const margin=new T.Vector3();
const up=new T.Vector3(0,1,0);
const axes=new T.Matrix4().makeRotationY(-Math.PI/2);
export function onTownExit(point,pad=0){
  margin.copy(point).applyQuaternion(inverse);
  if(margin.y<=0)return false;
  margin.multiplyScalar(2*level/((margin.length()+margin.y)*scale));
  return exitZone(centerEast-margin.z,centerSouth-margin.x,pad/scale);
}

function townLocal(east,south,height=0){
  const north=(centerSouth-south)*scale,west=(centerEast-east)*scale;
  const offset=(north*north+west*west)/(4*level*level);
  return new T.Vector3(north,level*(1-offset),west).multiplyScalar((1+height*scale/level)/(1+offset));
}

export function townPoint(east,south,height=0){
  return townLocal(east,south,height).applyQuaternion(site);
}

export function inTown(point,pad=0){
  margin.copy(point).applyQuaternion(inverse);
  if(margin.y<=0)return false;
  margin.multiplyScalar(2*level/(margin.length()+margin.y));
  return Math.abs(margin.x)<68.5*scale+pad&&Math.abs(margin.z)<82*scale+pad
    &&margin.x+margin.z<98*scale+pad*Math.SQRT2;
}

function tangentFrame(center){
  const pivot=townLocal(-center.x,center.z);
  const rotation=new T.Quaternion().setFromUnitVectors(up,pivot.clone().normalize());
  const frame=new T.Matrix4().makeRotationFromQuaternion(rotation).multiply(axes);
  const factor=scale*(1+pivot.y/level)*.5;
  frame.scale(new T.Vector3().setScalar(factor));
  return frame.setPosition(pivot).multiply(new T.Matrix4().makeTranslation(-center.x,0,-center.z));
}

function buildingFrames(library){
  const frames=[];
  for(const [id,category,values] of library.instances){
    if(category!=='buildings')continue;
    const box=library.meshes[id].geometry.boundingBox;
    const matrix=new T.Matrix4().set(...values,0,0,0,1);
    const center=box.getCenter(new T.Vector3()).applyMatrix4(matrix);
    frames.push({box,inverse:matrix.invert(),frame:tangentFrame(center)});
  }
  return frames;
}

function nearbyFrame(center,buildings){
  const local=new T.Vector3();
  let nearest=null,limit=1.45;
  for(const building of buildings){
    const distance=building.box.distanceToPoint(local.copy(center).applyMatrix4(building.inverse));
    if(distance<limit){
      nearest=building.frame;
      limit=distance;
    }
  }
  return nearest??tangentFrame(center);
}

export function reserveTown(districts){
  const removed=new Set();
  districts.blocks= districts.blocks.filter((block,index)=>{
    for(let x=-73;x<=73;x+=4)for(let depth=0;depth<=92;depth+=4){
      if(inTown(blockPoint(block,x,depth),7)){
        removed.add(index);
        return false;
      }
    }
    return true;
  });
  districts.placements=districts.placements.filter(item=>!removed.has(item.block));
  return districts;
}

export function clearFrontages(layout,placements){
  const retained=new Set(placements.map(item=>item.name));
  const mapping=[];
  layout.placements=layout.placements.filter((item,index)=>{
    if(item.anchor&&!retained.has(item.anchor))return false;
    const position=new T.Vector3(...item.position);
    if(onTownExit(position,3))return false;
    if(!item.anchor&&item.category!=='power'&&inTown(position,.3))return false;
    mapping.push(index);
    return true;
  });
  const adjusted=new Map(mapping.map((old,index)=>[old,index]));
  layout.wires=layout.wires.filter(wire=>wire.kind==='span'?wire.poles.every(index=>adjusted.has(index)):adjusted.has(wire.pole));
  layout.poleConnections=layout.poleConnections.filter(pole=>adjusted.has(pole.placement));
  for(const wire of layout.wires){
    if(wire.kind==='span')wire.poles=wire.poles.map(index=>adjusted.get(index));
    else wire.pole=adjusted.get(wire.pole);
  }
  for(const pole of layout.poleConnections)pole.placement=adjusted.get(pole.placement);
  return layout;
}

export function decodeIdyllic(bytes){
  const raw=unzlibSync(new Uint8Array(bytes));
  const size=new DataView(raw.buffer,raw.byteOffset).getUint32(0,true);
  const manifest=JSON.parse(new TextDecoder().decode(raw.subarray(4,4+size)));
  let offset=4+size;
  const meshes=manifest.meshes.map(record=>{
    const geometry=new T.BufferGeometry(),count=record.vertices;
    const positions=new Float32Array(count*3),uv=new Float32Array(count*2);
    for(let column=0;column<5;column++){
      const attr=column<3?positions:uv;
      const stride=column<3?3:2;
      const step=record.step[column],low=record.low[column];
      for(let index=0;index<count;index++){
        const value=raw[offset+index]+256*raw[offset+count+index];
        attr[index*stride+(column<3?column:column-3)]=low+value*step;
      }
      offset+=2*count;
    }
    const normal=new Int8Array(count*3);
    for(let axis=0;axis<3;axis++){
      for(let index=0;index<count;index++)normal[index*3+axis]=raw[offset+index];
      offset+=count;
    }
    geometry.setAttribute('position',new T.BufferAttribute(positions,3));
    geometry.setAttribute('normal',new T.BufferAttribute(normal,3,true));
    geometry.setAttribute('uv',new T.BufferAttribute(uv,2));
    geometry.setAttribute('tileId',new T.BufferAttribute(raw.slice(offset,offset+count),1));
    offset+=count;
    const indices=new (count>=65536?Uint32Array:Uint16Array)(record.count);
    new Uint8Array(indices.buffer).set(raw.subarray(offset,offset+indices.byteLength));
    offset+=indices.byteLength;
    geometry.setIndex(new T.BufferAttribute(indices,1));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return {...record,geometry};
  });
  if(offset!==raw.length)throw Error('街区模型长度异常');
  return {meshes,instances:manifest.instances,find:name=>meshes.find(mesh=>mesh.name===name)};
}

export function sourceMaterial(atlas,{curved=false,depth=false,train=false}={}){
  const material=depth?new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking}):new T.MeshStandardMaterial({roughness:.82});
  material.name=train?'IdyllicExpress':'IdyllicVillage';
  material.map=atlas;
  material.side=T.DoubleSide;
  material.alphaTest=.42;
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float tileId; varying float tile; varying vec3 modelPoint;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\ntile=tileId;modelPoint=position;');
    if(curved){
      shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`
        vec3 local=(instanceMatrix*vec4(transformed,1.)).xyz;
        vec2 plane=vec2(${centerSouth}-local.z,local.x+${centerEast}.0)*${scale};
        float offsetSq=dot(plane,plane)/${4*level*level};
        vec3 curved=vec3(plane.x,${level}*(1.-offsetSq),plane.y)*((1.+local.y*${scale/level})/(1.+offsetSq));
        vec4 worldPosition=modelMatrix*vec4(curved,1.);
        vec4 mvPosition=viewMatrix*worldPosition;
        gl_Position=projectionMatrix*mvPosition;
      `).replace('#include <worldpos_vertex>','');
      shader.vertexShader=shader.vertexShader.replace('#include <defaultnormal_vertex>',`
        #include <defaultnormal_vertex>
        vec3 localVertex=(instanceMatrix*vec4(position,1.)).xyz;
        vec2 localPlane=vec2(${centerSouth}-localVertex.z,localVertex.x+${centerEast}.0)*${scale};
        vec3 radial=normalize(vec3(localPlane.x,${level}-dot(localPlane,localPlane)/${4*level},localPlane.y));
        vec3 east=normalize(cross(vec3(1.,0.,0.),radial));
        vec3 north=cross(east,radial);
        mat3 normalBasis=mat3(instanceMatrix);
        vec3 surfaceNormal=normalBasis*(objectNormal/vec3(dot(normalBasis[0],normalBasis[0]),dot(normalBasis[1],normalBasis[1]),dot(normalBasis[2],normalBasis[2])));
        transformedNormal=normalMatrix*mat3(east,radial,north)*surfaceNormal;
      `);
    }
    shader.fragmentShader='varying float tile; varying vec3 modelPoint;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        vec2 tileBase=vec2(mod(floor(tile+.5),16.),15.-floor((tile+.5)/16.))*.0625;
        vec2 coord=tileBase+(8.+fract(vMapUv)*240.)/4096.;
        vec2 dx=dFdx(vMapUv)*.05859375,dy=dFdy(vMapUv)*.05859375;
        float limit=min(1.,.00193/max(.0000001,max(length(dx),length(dy))));
        diffuseColor*=texture2DGradEXT(map,coord,dx*limit,dy*limit);
      `);
    if(train){
      shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>',`
        #include <clipping_planes_fragment>
        float side=abs(modelPoint.x);
        float along=modelPoint.z;
        float high=modelPoint.y;
        if(side>1.46&&side<1.785&&high>2.435&&high<3.65){
          bool cabin=(along>-4.87&&along<-3.19)||(along>-2.88&&along<-1.20)||(along>1.11&&along<2.79)||(along>3.04&&along<4.72);
          bool center=modelPoint.x<0.?(high>2.79&&high<3.575&&along>-.54&&along<.365):(along>-.92&&along<.77);
          if(cabin||center)discard;
        }
      `).replace('#include <opaque_fragment>',`
        outgoingLight+=diffuseColor.rgb*vec3(.42,.32,.31);
        #include <opaque_fragment>`);
    }
  };
  material.customProgramCacheKey=()=>['idyllic-v1',curved,depth,train].join('-');
  return material;
}

function townEntryPath(city){
  const terrain=city.getObjectByName('Planet');
  const positions=terrain.geometry.attributes.position,inverseTerrain=terrain.matrixWorld.clone().invert();
  const point=new T.Vector3();
  for(let index=0;index<positions.count;index++){
    point.fromBufferAttribute(positions,index).applyMatrix4(terrain.matrixWorld);
    if(inTown(point,5)||onTownExit(point,5))point.setLength(601.43).applyMatrix4(inverseTerrain).toArray(positions.array,index*3);
  }
  installExits(city,townPoint);
}

function projectObstacle(city,mesh,matrix,index,proxy){
  const geometry=mesh.geometry,vertices=geometry.attributes.position;
  const pivot=geometry.boundingBox.getCenter(new T.Vector3()).applyMatrix4(matrix).applyQuaternion(site).setLength(level);
  const local=pivot.clone().applyMatrix4(city.matrixWorld.clone().invert());
  const object=new T.Mesh(new T.BufferGeometry(),proxy);
  object.name='Street_Idyllic_'+index;
  object.visible=false;
  object.userData.collisionOnly=true;
  object.userData.japanAsset=mesh.name;
  object.position.copy(local);
  city.add(object);
  object.updateWorldMatrix(true,false);
  const inverseObject=object.matrixWorld.clone().invert();
  const points=new Float32Array(vertices.count*3),pos=new T.Vector3();
  const low=new Uint8Array(vertices.count);
  const indices=[];
  for(let vertex=0;vertex<vertices.count;vertex++){
    pos.fromBufferAttribute(vertices,vertex).applyMatrix4(matrix);
    low[vertex]=pos.lengthSq()<(level+2.8*scale)**2;
    pos.applyQuaternion(site).applyMatrix4(inverseObject).toArray(points,vertex*3);
  }
  const source=geometry.index.array;
  for(let start=0;start<source.length;start+=3){
    if(low[source[start]]||low[source[start+1]]||low[source[start+2]])indices.push(source[start],source[start+1],source[start+2]);
  }
  object.geometry.setAttribute('position',new T.BufferAttribute(points,3));
  object.geometry.setIndex(indices);
}

export function installIdyllic(city,library,atlas,mobile){
  city.updateMatrixWorld(true);
  const clear=[];
  city.traverse(obj=>{
    if(!obj.isMesh||!/^Tree_/.test(obj.name))return;
    const point=obj.getWorldPosition(new T.Vector3());
    if(inTown(point,4)||onTownExit(point,7))clear.push(obj);
  });
  for(const obj of clear)obj.removeFromParent();
  townEntryPath(city);
  const root=new T.Group();
  root.name='IdyllicAnimeJapan';
  const siteMatrix=new T.Matrix4().makeRotationFromQuaternion(site).premultiply(city.matrixWorld.clone().invert());
  siteMatrix.decompose(root.position,root.quaternion,root.scale);
  city.add(root);
  const surface=sourceMaterial(atlas),depth=sourceMaterial(atlas,{depth:true});
  const paving=sourceMaterial(atlas,{curved:true}),pavingDepth=sourceMaterial(atlas,{curved:true,depth:true});
  const buildings=buildingFrames(library);
  const proxy=new T.MeshBasicMaterial(),groups=new Map();
  const stats={objects:0,grass:0,buildings:0,obstacles:0,draws:0,visible:0,removed:0};
  const roads=[],roadFaces=[],paths=[],pathFaces=[],inverseCity=city.matrixWorld.clone().invert(),worldPoint=new T.Vector3();
  const sites=[];
  for(const [index,[id,collection,values]] of library.instances.entries()){
    const record=library.meshes[id],name=record.name;
    const matrix=new T.Matrix4().set(...values,0,0,0,1);
    const center=record.geometry.boundingBox.getCenter(new T.Vector3()).applyMatrix4(matrix);
    if(name==='SM_sidewalk_thin_long'&&center.x< -222&&center.z>250&&center.z<253){
      matrix.scale(new T.Vector3(.62,1,1));
      matrix.elements[14]+=3.8;
      center.z+=3.8;
    }
    if(clearLane(name,center)){stats.removed++;continue;}
    if(name==='TerrainGrass')stats.grass++;else stats.objects++;
    if(!groups.has(id))groups.set(id,[]);
    const pavement=name.startsWith('SM_sidewalk')||name.startsWith('SM_curbs');
    if(pavement||name==='SM_street'||name==='SM_asphalt_circle'){
      const vertices=pavement?paths:roads;
      const faces=pavement?pathFaces:roadFaces;
      const offset=vertices.length/3;
      const positions=record.geometry.attributes.position;
      for(let vertex=0;vertex<positions.count;vertex++){
        worldPoint.fromBufferAttribute(positions,vertex).applyMatrix4(matrix);
        const projected=townPoint(-worldPoint.x,worldPoint.z,worldPoint.y).applyMatrix4(inverseCity);
        vertices.push(projected.x,projected.y,projected.z);
      }
      for(const index of record.geometry.index.array)faces.push(offset+index);
    }
    const building=collection==='buildings';
    const curved=pavement||/^SM_(asphalt|street|drain|manhole|leaves_ground)/.test(name);
    if(!curved){
      const attached=collection==='Signboards'||collection==='Props'||collection==='Props/new';
      matrix.premultiply(attached?nearbyFrame(center,buildings):tangentFrame(center));
    }
    const position=curved?townPoint(-center.x,center.z,center.y):record.geometry.boundingBox.getCenter(new T.Vector3()).applyMatrix4(matrix).applyQuaternion(site);
    const sphere=new T.Sphere(position,record.geometry.boundingSphere.radius*matrix.getMaxScaleOnAxis()*(curved?scale:1)+5);
    const tree=name.startsWith('SM_tree_')||name.startsWith('Resort_Palm_');
    const large=building||tree||/SM_(sidewalk|asphalt|street|trafficlight)/.test(name);
    groups.get(id).push({matrix,sphere,large,curved,grass:name==='TerrainGrass'});
    if(building){
      stats.buildings++;
      const origin=record.geometry.boundingBox;
      const front=origin.getCenter(new T.Vector3());
      front.z=origin.max.z;
      front.y=origin.min.y;
      front.applyMatrix4(matrix).applyQuaternion(site).setLength(level);
      const forward=new T.Vector3(0,0,1).transformDirection(matrix).applyQuaternion(site);
      sites.push({id:'Idyllic_'+index,position:front,forward});
    }
    if(building||tree||/^SM_(wall|cornerwall|fence|entrance_fence|trafficlight_pole|vendingmachine_0|trash_container|bicycle|mofa_vehicle|platform)/.test(name)){
      projectObstacle(city,record,matrix,index,proxy);
      stats.obstacles++;
    }
  }
  for(const [vertices,faces,kind,name] of [[roads,roadFaces,'IdyllicRoad','Roads_IdyllicMap'],[paths,pathFaces,'IdyllicSidewalk','Roads_IdyllicPaths']]){
    const network=new T.BufferGeometry();
    network.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    network.setIndex(faces);
    const layer=new T.Mesh(network,new T.MeshBasicMaterial({name:kind}));
    layer.name=name;
    layer.visible=false;
    city.add(layer);
  }
  const batches=[];
  for(const [id,items] of groups){
    const record=library.meshes[id];
    const mesh=new T.InstancedMesh(record.geometry,items[0].curved?paving:surface,items.length);
    mesh.name='Idyllic_'+record.name;
    mesh.customDepthMaterial=items[0].curved?pavingDepth:depth;
    mesh.userData.japanDressingBatch=true;
    mesh.frustumCulled=false;
    mesh.visible=false;
    mesh.receiveShadow=true;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    root.add(mesh);
    batches.push({mesh,items});
  }
  const frustum=new T.Frustum(),matrix=new T.Matrix4(),previous=new T.Quaternion();
  const middle=townPoint(centerEast,centerSouth);
  let next=0,lastMode;
  function update(camera,overview,now=performance.now()){
    const close=middle.distanceToSquared(camera.position)<610**2;
    root.visible=close||overview;
    if(!root.visible)return;
    if(overview&&lastMode===overview)return;
    if(now<next&&lastMode===overview&&Math.abs(previous.dot(camera.quaternion))>.999)return;
    previous.copy(camera.quaternion);next=now+90;lastMode=overview;
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    stats.draws=stats.visible=0;
    for(const {mesh,items} of batches){
      let count=0,casts=false;
      for(const item of items){
        const distance=item.sphere.distanceToPoint(camera.position);
        const range=item.large?(mobile?210:330):item.grass?(mobile?48:77):(mobile?69:105);
        if(overview?!item.large:distance>range)continue;
        if(!overview&&distance>16&&!frustum.intersectsSphere(item.sphere))continue;
        mesh.setMatrixAt(count++,item.matrix);
        if(!overview&&distance<62&&item.large)casts=true;
      }
      mesh.visible=count>0;mesh.count=count;mesh.castShadow=casts;
      if(count){
        stats.draws++;stats.visible+=count;
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0,count*16);
        mesh.instanceMatrix.needsUpdate=true;
      }
    }
  }
  city.updateMatrixWorld(true);
  return {update,stats,sites};
}
