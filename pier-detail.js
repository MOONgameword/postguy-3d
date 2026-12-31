import * as T from 'three';
import {mergeGeometries} from './vendor/utils/BufferGeometryUtils.js';

export function dressPier(root,frame,metric,bedRadius,waterRadius){
  const stones=[],leaves=[],sways=[],colors=[];
  let seed=16811;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const bottom=(east,south)=>bedRadius(metric(east,south))+.14;
  const rockPalette=[0x827268,0x967b65,0x7f7170,0x6c6462,0x918179,0xb89f84];
  function rock(east,south,size,aspect,base=bottom(east,south),shell=false){
    const geometry=new T.IcosahedronGeometry(1,size>.59?1:0);
    const positions=geometry.attributes.position;
    const tint=new T.Color(shell?0xc8aa84:rockPalette[Math.floor(random()*rockPalette.length)]);
    const paint=[],variation=random()*6.28;
    for(let index=0;index<positions.count;index++){
      const px=positions.getX(index),py=positions.getY(index),pz=positions.getZ(index);
      const contour=1+.14*Math.sin(px*4+pz*5+py*3+variation);
      const level=py*aspect*size*contour;
      positions.setXYZ(index,size*(px*contour+.14*py),level,pz*size*contour*.82);
      const dry=T.MathUtils.smoothstep(base+level,waterRadius-.06,waterRadius+.38);
      const light=(.69+.28*py+.16*dry)*(.85+.15*dry);
      paint.push(tint.r*light,tint.g*light,tint.b*light);
    }
    geometry.setAttribute('color',new T.Float32BufferAttribute(paint,3));
    geometry.computeVertexNormals();
    geometry.rotateY(variation);
    geometry.applyMatrix4(frame(east,south,base+(shell?0:.16*size)));
    stones.push(geometry);
  }
  function tuft(east,south,height,count){
    const matrix=frame(east,south,bottom(east,south)-.12);
    const dark=new T.Color(0x214832);
    const tips=[0xd3dd63,0x71b242,0xb2d53e,0x65b678,0xc9da59].map(color=>new T.Color(color));
    const vertex=new T.Vector3();
    for(let blade=0;blade<count;blade++){
      const angle=blade*2.4+random()*.42,cos=Math.cos(angle),sin=Math.sin(angle);
      const length=height*(.58+.53*random());
      const width=length*(.055+.054*random());
      const bend=length*(.15+.51*random());
      const color=tips[blade%tips.length];
      function add(level,side){
        const reach=.18+bend*level*level;
        const across=side*width*(1-level*level);
        vertex.set(cos*reach-sin*across,length*level,sin*reach+cos*across).applyMatrix4(matrix);
        leaves.push(vertex.x,vertex.y,vertex.z);
        colors.push(T.MathUtils.lerp(dark.r,color.r,level),T.MathUtils.lerp(dark.g,color.g,level),T.MathUtils.lerp(dark.b,color.b,level));
        sways.push(level*level*.082*length);
      }
      add(0,-1);add(0,1);add(.54,1);
      add(0,-1);add(.54,1);add(.54,-1);
      add(.54,-1);add(.54,1);add(1,0);
    }
  }
  for(const [east,south,size,aspect] of [
    [19.96,69.15,1.62,.93],[21.18,70.58,1.04,1.14],[18.59,70.04,.91,.72],[20.11,71.3,.73,.75],
    [36.12,70.57,1.77,.86],[34.99,69.18,1.23,.98],[37.7,71.6,.87,.67],[35.68,72.4,.69,.69],
    [20.2,85.82,1.24,.72],[21.23,86.58,.89,.62],[35.2,85.03,.98,.86],[36.06,85.76,.65,.71],
    [9.45,66.18,1.17,.75],[8.16,65.99,.71,.73],[45.48,72.75,.91,.71],[46.49,72.32,.54,.6],
    [21.09,54.34,1.16,.97],[20.2,55,.76,.56],[35.03,54.23,1.23,.79],[35.2,55.2,.73,.82]
  ])rock(east,south,size,aspect);
  for(const [east,south,height,blades] of [
    [20.98,69.49,2.86,16],[18.58,70.94,1.72,12],[21.64,71.25,1.91,10],
    [35.04,71.64,2.46,15],[36.84,69.02,2.12,10],[37.34,72.38,1.34,9],
    [20.76,54.93,2.09,12],[35.66,54.73,1.85,13],
    [19.6,86.2,1.62,13],[21.18,85.41,1.95,15],[35.06,86.12,1.43,11],
    [10.02,66.8,1.42,12],[46.1,73.38,1.21,13]
  ])tuft(east,south,height,blades);
  for(const [east,south,radius] of [[20,70.55,3.5],[36,71.37,3.4],[20,86,2.5],[35,85.2,2.2],[8.6,67.1,2.65],[46,73,2.2]]){
    for(let index=0;index<14;index++){
      const angle=random()*6.28,reach=radius*(.54+.58*random());
      const px=east+Math.cos(angle)*reach;
      if(Math.abs(px-28)<5.6)continue;
      rock(px,south+Math.sin(angle)*reach,.115+random()**2*.41,.44+.39*random());
    }
  }
  for(const east of [22,34])for(const south of [40,54,70]){
    for(let index=0;index<14;index++){
      const face=index%2;
      const dx=face?(east<28?-.65:.65):random()-.5;
      const dz=face?random()-.5:.65;
      rock(east+dx,south+dz,.058+.094*random(),.86,waterRadius+.12+random()**2*.85,true);
    }
  }
  function install(name,geometry,material){
    const mesh=new T.Mesh(geometry,material);
    mesh.name=name;
    mesh.castShadow=mesh.receiveShadow=true;
    root.add(mesh);
  }
  install('PierShingle',mergeGeometries(stones),new T.MeshStandardMaterial({vertexColors:true,roughness:.88}));
  for(const geo of stones)geo.dispose();
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(leaves,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setAttribute('sway',new T.Float32BufferAttribute(sways,1));
  geometry.computeVertexNormals();
  const material=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.91});
  const time={value:0};
  material.onBeforeCompile=shader=>{
    shader.uniforms.pierTime=time;
    shader.vertexShader='uniform float pierTime; attribute float sway;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec3 sideways=normalize(cross(normalize(position),vec3(.4,.8,.1)));
      transformed+=sideways*(sway*sin(pierTime*1.7+position.z*.64+position.x*.45));`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      outgoingLight+=diffuseColor.rgb*.31;
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey=()=>'pier-rushes-v1';
  install('PierRushes',geometry,material);
  return elapsed=>{time.value=elapsed;};
}
