import * as T from 'three';

export const walkLevel=602.84;
export function blockPoint(block,x,depth,height=walkLevel){
  return new T.Vector3(x,600,-depth).applyQuaternion(new T.Quaternion().fromArray(block.frame)).setLength(height);
}
export function insideBlock(block,point,padding=0){
  const local=point.clone().applyQuaternion(block.inverse);
  if(local.y<500)return false;
  const ratio=600/local.y;
  return Math.abs(local.x*ratio)<block.width*.5+padding && -local.z*ratio> -padding && -local.z*ratio<block.depth+padding;
}

export function gardenLinks(blocks){
  const paths=[];
  for(const [index,first] of blocks.entries()){
    const second=blocks[index+1];
    if(!second||second.corridor!==first.corridor||second.sign!==first.sign)continue;
    const from=blockPoint(first,first.sign*69.5,48),to=blockPoint(second,-first.sign*69.5,48);
    const length=from.distanceTo(to);
    if(length>128)continue;
    const up=from.clone().add(to).normalize();
    const across=to.clone().sub(from).normalize();
    const along=new T.Vector3().crossVectors(across,up).normalize();
    const frame=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(across,up,along));
    const width=1200*Math.tan(from.angleTo(to)/2)+1;
    paths.push({frame:frame.toArray(),width,depth:11,inverse:frame.clone().invert()});
  }
  return paths;
}

export function installBlocks(city,blocks){
  for(const block of blocks)block.inverse=new T.Quaternion().fromArray(block.frame).invert();
  const paths=gardenLinks(blocks);
  city.updateMatrixWorld(true);
  const trees=[],point=new T.Vector3();
  city.traverse(mesh=>{
    if(!mesh.isMesh||!/^Tree_/.test(mesh.name))return;
    mesh.getWorldPosition(point);
    if(blocks.some(block=>insideBlock(block,point,3))||paths.some(path=>insideBlock(path,point,7)))trees.push(mesh);
  });
  for(const tree of trees)tree.removeFromParent();
  const trunk=new T.CylinderGeometry(.8,1.2,18,6).translate(0,9,0);
  const temporary=new T.MeshBasicMaterial();
  const axis=new T.Vector3(0,1,0);
  const world=new T.Matrix4();
  const size=new T.Vector3(1,1,1);
  const orientation=new T.Quaternion();
  const vertices=[],uv=[],indices=[],tones=[];
  const inverse=city.matrixWorld.clone().invert();
  function vertex(block,x,depth,radius,color){
    const position=blockPoint(block,x,depth,radius).applyMatrix4(inverse);
    vertices.push(...position.toArray());
    uv.push((x+block.width/2)/8,depth/8);
    tones.push(...color.toArray());
  }
  function surface(block,x0,x1,d0,d1,level,color,skirt=false){
    const cols=Math.ceil((x1-x0)/8),rows=Math.ceil((d1-d0)/8);
    const origin=vertices.length/3;
    for(let row=0;row<=rows;row++)for(let col=0;col<=cols;col++){
      const x=x0+(x1-x0)*col/cols,depth=d0+(d1-d0)*row/rows;
      vertex(block,x,depth,level,color);
      if(!row||!col)continue;
      const end=origin+row*(cols+1)+col;
      indices.push(end-cols-2,end-cols-1,end,end-cols-2,end,end-1);
    }
    if(!skirt)return;
    const wallColor=new T.Color(0x827369);
    for(const [ax,az,bx,bz] of [[x0,d0,x0,d1],[x1,d1,x1,d0],[x0,d1,x1,d1],[x1,d0,x0,d0]]){
      const count=Math.ceil(Math.hypot(bx-ax,bz-az)/8);
      for(let step=0;step<=count;step++){
        const x=ax+(bx-ax)*step/count,depth=az+(bz-az)*step/count;
        const start=vertices.length/3;
        vertex(block,x,depth,level,wallColor);
        vertex(block,x,depth,599,wallColor);
        if(step)indices.push(start-2,start-1,start,start,start-1,start+1);
      }
    }
  }
  let treeCount=0;
  for(const block of blocks){
    const half=block.width/2;
    const quiet=['garden','homes','grove'].includes(block.type);
    const stone=new T.Color(({garden:0x87b75d,grove:0x91b360,homes:0xbfb199,station:0x99a6ae,arcade:0xe5c597,market:0xc6b395,plaza:0xe1d4bc})[block.type]);
    const lane=new T.Color(quiet?0xc2af8e:block.type==='arcade'?0xad7e63:0x737c85);
    const trim=new T.Color(quiet?0x93816a:0xf4e3bd);
    surface(block,-half,half,-.36,block.depth,walkLevel,stone,true);
    function circle(x,depth,radius,level,color){
      for(let index=0;index<36;index++){
        const start=vertices.length/3;
        vertex(block,x,depth,level,color);
        for(const angle of [index*Math.PI/18,(index+1)*Math.PI/18]){
          vertex(block,x+radius*Math.cos(angle),depth+radius*Math.sin(angle),level,color);
        }
        indices.push(start,start+1,start+2);
      }
    }
    const entry=block.entry,span=quiet?4.8:block.type==='plaza'?12:7;
    const width=quiet?4.5:6;
    surface(block,entry-span,entry+span,0,48,walkLevel+.096,lane);
    surface(block,-half+3,half-3,48-width,48+width,walkLevel+.15,lane);
    for(const side of [-1,1]){
      surface(block,entry+side*span-.22,entry+side*span+.22,0,48-width,walkLevel+.19,trim);
      surface(block,-half+3,half-3,48+side*width-.22,48+side*width+.22,walkLevel+.22,trim);
    }
    if(block.type==='grove'||block.type==='plaza'){
      const round=block.type==='grove';
      circle(0,round?32:36,round?19:22,walkLevel+.7,trim);
      circle(0,round?32:36,round?18:21,walkLevel+.8,lane);
    }
    if(!quiet)for(let index=0;index<6;index++){
      const x=entry-6.6+index*2.4;
      surface(block,x,x+1.26,1,5.8,walkLevel+.18,trim);
    }
    for(const [x,depth,rx,rz,height] of block.gardens){
      const island=block.type==='grove'&&x===0;
      const root=blockPoint(block,x,depth,walkLevel+(island ? .96 : .26));
      const tree=new T.Mesh(trunk,temporary);
      tree.name='Tree_Court_'+treeCount++;
      tree.userData.courtHeight=height;
      orientation.setFromUnitVectors(axis,root.clone().normalize());
      world.compose(root,orientation,size).premultiply(inverse).decompose(tree.position,tree.quaternion,tree.scale);
      city.add(tree);
      if(island){
        circle(x,depth,8,walkLevel+.94,new T.Color(0xffda9c));
        circle(x,depth,7.4,walkLevel+1.06,new T.Color(0x78ae56));
      }else{
        surface(block,x-rx,x+rx,depth-rz,depth+rz,walkLevel+.21,new T.Color(0x967b5e),true);
        surface(block,x-rx+.41,x+rx-.41,depth-rz+.41,depth+rz-.41,walkLevel+.32,new T.Color(0x80a958));
      }
    }
    if(block.parking){
      const [x,depth]=block.parking;
      surface(block,x-5,x+5,depth-4,depth+4,walkLevel+.1,new T.Color(0x889393));
      for(const line of [-3,0,3])surface(block,x-4,x+4,depth+line-.13,depth+line+.13,walkLevel+.16,trim);
    }
  }
  for(const path of paths){
    const extent=path.width*.5;
    surface(path,-extent,extent,-5.5,5.5,walkLevel+.24,new T.Color(0x8e8677),true);
    for(const side of [-5,5])surface(path,-extent,extent,side-.22,side+.22,walkLevel+.31,new T.Color(0xefe1bd));
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(tones,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const material=new T.MeshStandardMaterial({name:'Sidewalk_Courts',vertexColors:true,roughness:.9,side:T.DoubleSide});
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 courtUv;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncourtUv=uv*vec2(3.,6.);');
    shader.fragmentShader='varying vec2 courtUv;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec2 tile=courtUv;
      tile.x+=.5*mod(floor(tile.y),2.);
      vec2 gap=abs(fract(tile)-.5);
      float grout=smoothstep(.44,.49,max(gap.x,gap.y));
      float brick=fract(sin(dot(floor(tile),vec2(53.29,91.32)))*1324.28);
      float lawn=smoothstep(.055,.11,diffuseColor.g-diffuseColor.r);
      float mottling=sin(courtUv.x*1.83+sin(courtUv.y))*cos(courtUv.y*.93);
      diffuseColor.rgb*=mix(mix(.91+.13*brick-.26*grout,.97+.13*mottling,lawn),1.,smoothstep(32.,95.,vViewPosition.z));`);
  };
  const mesh=new T.Mesh(geo,material);
  mesh.name='Roads_DistrictCourts';
  mesh.receiveShadow=true;
  city.add(mesh);
  return {blocks:blocks.length,cleared:trees.length};
}

export function plantCourts(field,blocks,blocked){
  let seed=2715;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const up=new T.Vector3();
  for(const block of blocks){
    const beds=block.gardens.slice();
    if(block.type==='grove')beds.push([-37,30,12,8],[38,33,13,6],[-23,7,9,6],[23,8,10,7]);
    if(block.type==='garden')beds.push([-14,36,10,4],[47,36,15,4],[-3,70,6,11]);
    for(const [x,depth,width,span,height] of beds){
      const island=block.type==='grove'&&x===0;
      const level=walkLevel+(island?1.06:height ? .32 : 0);
      const data=[];
      const cluster=random()*Math.PI*2;
      for(let index=0;index<width*span*6;index++){
        const dx=random()*2-1,dz=random()*2-1;
        if(dx*dx+dz*dz>.86||Math.abs(x+dx*width-block.entry)<5.6&&depth+dz*span<46&&!island)continue;
        const point=blockPoint(block,x+dx*width,depth+dz*span,level);
        if(blocked(up.copy(point).normalize(),.33))continue;
        const flowers=Math.sin(dx*3+cluster)*Math.cos(dz*4-cluster)>.48&&random()<.34;
        data.push(point.x,point.y,point.z,random(),Number(flowers));
      }
      if(data.length)field.cellRecords.push({data:new Float32Array(data),center:blockPoint(block,x,depth),permanent:true});
    }
  }
}
