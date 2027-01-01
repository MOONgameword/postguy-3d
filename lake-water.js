import * as T from 'three';
import {mergeGeometries} from './vendor/utils/BufferGeometryUtils.js';
import {excludeFromOutline,excludeBlendedGrass} from './outline-mask.js?v=20261027-v2';

// Shared, inexpensive materials: sand and submerged plants draw before the
// transparent water; the foam pass is drawn last. No screen-size render targets.
export function installClearLake(root,{point,polar,bedRadius,frame,waterRadius}){
  const time={value:0},N=288;
  const stations=Array.from({length:N},(_,index)=>{
    const degrees=index<100?index*1.9:index<240?190+(index-100)*.77:297.8+(index-240)*62.2/48;
    return degrees*Math.PI/180;
  });
  const reflections={enabled:{value:0},centers:{value:Array.from({length:3},()=>new T.Vector3())},axes:{value:Array.from({length:3},()=>new T.Vector3())}};
  reflections.tail={value:new T.Vector3()};
  reflections.direction={value:new T.Vector3()};
  reflections.wake={value:0};
  function meshSurface(rings,radius,material,name){
    const p=[],uv=[],normals=[],levels=[],indices=[];
    for(let j=0;j<rings.length;j++)for(let i=0;i<N;i++){
      const q=rings[j],[x,z]=polar(stations[i],q),v=point(x,z,radius(q));
      p.push(v.x,v.y,v.z);v.normalize();normals.push(v.x,v.y,v.z);uv.push(x,z);levels.push(q);
      if(!j)continue;
      // X cross Z points inward; advancing angle then radius faces outward.
      const a=(j-1)*N+i,b=(j-1)*N+(i+1)%N;
      if(rings[j-1]>0)indices.push(a,b,b+N);
      indices.push(a,b+N,a+N);
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setIndex(indices);g.setAttribute('lakeLevel',new T.Float32BufferAttribute(levels,1));
    g.computeBoundingSphere();const mesh=new T.Mesh(g,material);mesh.name=name;root.add(mesh);return mesh;
  }
  const common=`varying vec2 lakeUv; varying float lakeRing; uniform float lakeTime;
    float lakeHash(vec2 p){vec3 v=fract(p.xyx*.1031);v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);}
    float lakeNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(lakeHash(i),lakeHash(i+vec2(1,0)),f.x),mix(lakeHash(i+vec2(0,1)),lakeHash(i+vec2(1,1)),f.x),f.y);}
    float caustic(vec2 p){p+=vec2(sin(p.y*.19+lakeTime*.35),cos(p.x*.17-lakeTime*.28))*1.4;float a=abs(sin(p.x*.31+sin(p.y*.23))),b=abs(sin(p.y*.29+cos(p.x*.27)));return pow(1.0-min(a,b),14.0);}
    float cove(vec2 pos){
      float bend=lakeNoise(pos*.093);
      return 1.46*sin(dot(pos,vec2(.18,.105))+2.8*bend)
           + .72*sin(dot(pos,vec2(-.39,.21))+bend)
           + 1.06*(lakeNoise(pos*.41)-.5);
    }
    float swash(vec2 pos,float time){
      float drift=lakeNoise(pos*.14+vec2(time*.15,-time*.09));
      float swell=sin(time*1.54+dot(pos,vec2(.11,-.063))+drift*2.4);
      float edge=lakeNoise(pos*.71+vec2(-time*.38,time*.32));
      return (1.-lakeRing)*240.+cove(pos)+1.48*swell+1.26*(drift-.5)+.62*(edge-.5);
    }
    float curls(vec2 pos,float time){
      float radius=length(pos);
      float phase=radius+.16*sin(3.*pos.x+time)+.12*sin(2.*pos.y-time*.9);
      float crest=abs(fract(phase*.72-time*.46)-.5);
      float breaks=smoothstep(.26,.61,lakeNoise(pos*1.1+time*.23));
      return (1.-smoothstep(.016,.093,crest))*breaks*(1.-smoothstep(1.3,4.4,radius));
    }
    float pierWash(vec2 pos,float time){
      if(abs(pos.x-28.)>16.||pos.y<34.||pos.y>78.)return 0.;
      vec2 offset=vec2(abs(pos.x-28.)-6.,pos.y-70.);
      float nearest=clamp(floor(-offset.y/16.+.5),0.,2.);
      offset.y+=nearest==2.?30.:nearest*16.;
      float eddy=curls(offset,time);
      eddy=max(eddy,curls(pos-vec2(19.96,69.15),time+.68));
      eddy=max(eddy,curls(pos-vec2(36.12,70.57),time+1.31));
      return eddy;
    }
  `;
  function shaderMaterial(material,key,fragment,normal='',vertex=''){
    material.onBeforeCompile=shader=>{
      shader.uniforms.lakeTime=time;
      shader.vertexShader='attribute float lakeLevel; varying float lakeRing; varying vec2 lakeUv; uniform float lakeTime;\n'+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nlakeUv=uv; lakeRing=lakeLevel;\n'+vertex);
      shader.fragmentShader=common+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n'+fragment);
      if(normal)shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\n'+normal);
    };
    material.customProgramCacheKey=()=>key+'-surf3';return material;
  }
  const sandFragment=`
    float q=lakeRing,grain=lakeNoise(lakeUv*2.4),dunes=lakeNoise(lakeUv*.055);
    vec3 dry=vec3(.83,.59,.326),wet=vec3(.45,.284,.139),deep=vec3(.015,.134,.196);
    vec3 sand=mix(deep,vec3(.32,.57,.43),smoothstep(.36,.94,q));
    float wrack=q-cove(lakeUv)/240.;
    float fleck=lakeNoise(lakeUv*7.1);
    sand=mix(sand,wet,smoothstep(.89,1.003,wrack));
    sand=mix(sand,dry,smoothstep(1.007,1.029,wrack));
    if(q>.95&&q<1.04)sand*=mix(.84,1.,smoothstep(0.,4.,-swash(lakeUv,lakeTime-.58)));
    sand*=.79+.13*grain+.21*dunes+.072*fleck;
    sand*=1.-.29*smoothstep(.785,.96,fleck);
    sand+=vec3(.093,.071,.032)*smoothstep(.71,.92,grain);
    float ripples=sin(lakeUv.x*.83+lakeUv.y*1.92+2.6*dunes+grain*.32);
    sand*=1.+.044*ripples*smoothstep(.94,1.04,q);
    float underwater=1.0-smoothstep(.96,1.01,q);
    sand+=vec3(.06,.11,.095)*caustic(lakeUv)*underwater;
    diffuseColor.rgb*=sand;
  `;
  const sandOptions={color:0xffffff,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2};
  const sandMat=shaderMaterial(new T.MeshLambertMaterial(sandOptions),'clear-lake-sand-v2',sandFragment);
  const edgeMat=shaderMaterial(new T.MeshLambertMaterial({...sandOptions,transparent:true,depthWrite:false,side:T.FrontSide}),'clear-lake-sand-edge-v2',sandFragment+`
    float edgeNoise=(lakeNoise(lakeUv*.12)-.5)*.012;
    diffuseColor.a=1.0-smoothstep(1.048,1.112,q+edgeNoise);
  `);
  const sandRings=Array.from({length:53},(_,index)=>index*1.04/52);
  const sand=meshSurface(sandRings,q=>bedRadius(q)+.14,[sandMat,edgeMat],'Planet_LakeShore');
  const firstShallowVertex=sandRings.findIndex(ring=>ring>.92)*N;
  const split=sand.geometry.index.array.findIndex(vertex=>vertex>=firstShallowVertex);
  const deepCount=split-split%3;
  sand.geometry.addGroup(0,deepCount,0);
  sand.geometry.addGroup(deepCount,sand.geometry.index.count-deepCount,1);
  sand.receiveShadow=true;
  const edge=meshSurface(Array.from({length:9},(_,i)=>1.04+i*.01),q=>bedRadius(q)+.14,edgeMat,'LakeShoreBlend');
  edge.receiveShadow=true;edge.renderOrder=2;
  const swell=`
    float lakeA=dot(lakeUv,vec2(.083,.19))-lakeTime*1.43+.54*sin(lakeUv.x*.13+lakeTime*.46);
    float lakeB=dot(lakeUv,vec2(-.17,.081))-lakeTime*.98;
    float lakeWave=.67*sin(lakeA)+.33*sin(lakeB);
  `;
  const waterMat=shaderMaterial(new T.MeshPhongMaterial({transparent:true,depthWrite:true,alphaTest:.012,shininess:85,specular:0x80abae}),'clear-lake-water',swell+`
    float lakeDepth=1.0-smoothstep(.40,1.0,lakeRing);
    float lakeFacing=clamp(abs(dot(normalize(vNormal),normalize(vViewPosition))),0.0,1.0);
    float lakeRim=pow(1.0-lakeFacing,3.0);
    float ripple=sin(lakeA*3.1+lakeB*.46+lakeTime*1.52);
    float crest=smoothstep(.76,.98,lakeWave+.115*ripple)*(1.0-smoothstep(.88,.98,lakeRing));
    vec3 lakeTint=mix(vec3(.034,.55,.51),vec3(.006,.103,.25),smoothstep(.006,.60,lakeDepth));
    lakeTint*=1.0+.083*lakeWave+.028*ripple;
    diffuseColor.rgb=mix(lakeTint,vec3(.84,.98,1.0),.24*crest+.09*lakeRim);
    float farWater=smoothstep(35.,96.,length(vViewPosition));
    float opacity=mix(.49+.38*lakeDepth+.11*lakeRim+.04*crest,1.,farWater);
    float runUp=lakeRing>.91?swash(lakeUv,lakeTime):22.;
    diffuseColor.a=opacity*smoothstep(-.23,2.15,runUp);
  `,`normal=normalize(normal+vec3(.052*cos(lakeA)+.025*ripple,.048*cos(lakeB),0.0));`,swell+`
    transformed+=normalize(position)*(.20*lakeWave*(1.0-smoothstep(.82,.95,lakeRing)));
  `);
  const surfRings=[.915,.93,.945,.96,.97,.98,.99,1,1.005,1.01,1.015,1.02,1.026,1.032];
  const surfLevel=ring=>Math.max(waterRadius,bedRadius(ring)+.19);
  const water=meshSurface([...Array.from({length:59},(_,index)=>index/64),...surfRings],surfLevel,waterMat,'LakeWater');water.renderOrder=3;
  const baseCompile=waterMat.onBeforeCompile;
  waterMat.onBeforeCompile=shader=>{
    baseCompile(shader);
    shader.uniforms.trainOn=reflections.enabled;
    shader.uniforms.coaches=reflections.centers;
    shader.uniforms.rails=reflections.axes;
    shader.uniforms.tailPoint=reflections.tail;
    shader.uniforms.tailAxis=reflections.direction;
    shader.uniforms.wakeAmount=reflections.wake;
    shader.fragmentShader='uniform vec3 coaches[3],rails[3],tailPoint,tailAxis; uniform float trainOn,wakeAmount;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 surfacePoint=cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz;
      vec3 surfaceUp=normalize(surfacePoint);
      float waveNoise=lakeNoise(lakeUv*vec2(.57,2.7)+vec2(lakeTime*.35,-lakeTime*.76));
      vec3 waterRay=reflect(normalize(surfacePoint-cameraPosition),surfaceUp);
      float fine=lakeNoise(lakeUv*vec2(1.4,4.8)+vec2(-lakeTime*.56,lakeTime*.71));
      float streak=lakeNoise(lakeUv*vec2(.48,3.2)+vec2(.55,-.99)*lakeTime+fine*.42);
      float shimmer=smoothstep(.72,.88,.64*streak+.36*fine)*(.65+crest);
      float skyAmount=pow(1.-abs(dot(surfaceUp,normalize(cameraPosition-surfacePoint))),4.);
      vec3 reflectedSky=mix(vec3(.14,.43,.68),vec3(.86,.94,1.),smoothstep(.49,.81,lakeNoise(lakeUv*.027+waveNoise*.043)));
      vec3 clearWater=mix(lakeTint*vec3(.4,.76,1.14),reflectedSky,.22*skyAmount);
      clearWater*=.78+.24*waveNoise+.23*streak;
      outgoingLight=mix(min(outgoingLight,vec3(1.32)),clearWater,.88)+vec3(1.86,1.77,1.3)*shimmer;
      outgoingLight+=vec3(.062,.184,.14)*caustic(lakeUv*1.52)*(1.-lakeDepth)*(1.-farWater);
      outgoingLight=mix(outgoingLight,vec3(.024,.155,.299)+vec3(.12,.16,.193)*skyAmount,farWater*.49);
      if(abs(lakeUv.x-28.)<22.&&lakeUv.y>26.&&lakeUv.y<94.){
        vec2 dockUv=lakeUv+vec2(waveNoise-.5,streak-.5)*.66;
        float deck=max(abs(dockUv.x-28.)-5.,abs(dockUv.y-71.)-26.);
        float head=max(abs(dockUv.x-28.)-12.,abs(dockUv.y-40.)-4.8);
        float shade=1.-smoothstep(-.4,3.,min(deck,head));
        outgoingLight*=mix(1.,.35,shade);
        outgoingLight+=vec3(.86,1.04,1.)*pierWash(lakeUv,lakeTime);
      }
      if(trainOn>.5&&distance(surfacePoint,coaches[1])<100.){
        for(int car=0;car<3;car++){
          vec3 coachUp=normalize(coaches[car]);
          vec3 side=normalize(cross(coachUp,rails[car]));
          vec3 origin=surfacePoint-coaches[car];
          float lateral=dot(origin,side);
          float approach=dot(waterRay,side);
          if(abs(approach)<.04||lateral*approach>=0.)continue;
          float travel=(sign(lateral)*3.4-lateral)/approach;
          if(travel<0.||travel>75.)continue;
          vec3 hit=origin+waterRay*travel;
          float along=dot(hit,rails[car])+(waveNoise-.5)*1.8;
          float level=dot(hit,coachUp)+(waveNoise-.5)*1.26;
          if(abs(along)>12.||level<0.||level>10.)continue;
          vec3 paint=level<1.6||level>9.?vec3(.035,.071,.093):vec3(.46,.059,.043);
          if(level>4.5&&level<8.2)paint=fract((along+12.)/4.54)>.13?vec3(.048,.142,.21):vec3(.88,.68,.38);
          outgoingLight=mix(outgoingLight,paint,(.85-.31*waveNoise)*(1.-smoothstep(5.,10.,level)));
          break;
        }
      }
      if(trainOn>.5&&wakeAmount>.01){
        vec3 away=surfacePoint-tailPoint;
        float behind=-dot(away,tailAxis);
        float side=dot(away,normalize(cross(tailPoint,tailAxis)))-behind*behind*.0032;
        float across=abs(side)-2.6-max(0.,behind)*.266+waveNoise*.86;
        float strength=wakeAmount*smoothstep(-4.,1.,behind)*(1.-smoothstep(5.,54.,behind));
        float wash=1.-smoothstep(.15,2.65,abs(across));
        float rings=pow(.5+.5*cos(across*3.93-lakeTime*4.1+fine*2.),4.)*(1.-smoothstep(1.,7.,abs(across)));
        float froth=smoothstep(.23,.8,fine+.37*waveNoise)*wash;
        float foamWeight=clamp(strength*(froth+.48*rings+.27*exp(-.15*side*side)),0.,1.);
        outgoingLight=mix(outgoingLight,vec3(1.12,1.49,1.63),foamWeight);
        diffuseColor.a=max(diffuseColor.a,foamWeight);
      }
      #include <opaque_fragment>`);
  };
  water.geometry.boundingSphere.radius+=.21;
  // Separate alpha blending preserves RGB opacity. The opaque outline helper
  // would force srcAlpha=0 at the end of the fragment shader, hiding both passes.
  excludeBlendedGrass(waterMat);
  const foamMat=shaderMaterial(new T.MeshBasicMaterial({transparent:true,depthWrite:false}),'clear-lake-foam',`
    float distanceIn=swash(lakeUv,lakeTime);
    if(distanceIn<-.37)discard;
    float swell=lakeNoise(lakeUv*.18+vec2(-lakeTime*.14,lakeTime*.23));
    vec2 current=lakeUv*.81+vec2(swell*1.4,lakeTime*.31+.23*distanceIn);
    float froth=lakeNoise(current+lakeNoise(current*.67+lakeTime*.33));
    float flecks=lakeNoise(lakeUv*2.6-lakeTime*.48);
    float margin=distanceIn+.18*(flecks-.5);
    float fringe=smoothstep(-.32,.02,margin)*(1.-smoothstep(.11,.44+.96*froth,margin));
    float cells=abs(froth+.16*(flecks-.5)-.48);
    float lace=(1.-smoothstep(.036,.137,cells))*(1.-smoothstep(.68,3.5+swell*2.6,distanceIn));
    float spray=smoothstep(.59,.81,flecks+.11*froth)*(1.-smoothstep(.32,1.88+2.5*swell,distanceIn));
    float crestPhase=(1.-lakeRing)*240.+.65*cove(lakeUv)+lakeTime*2.14+2.42*swell+.42*froth;
    float ridge=abs(fract(crestPhase/9.)-.5)*9.;
    float breaker=(1.-smoothstep(.04,.58,ridge))*smoothstep(.38,.77,swell+.22*(flecks-.5));
    breaker*=smoothstep(1.1,3.6,distanceIn)*(1.-smoothstep(8.,15.,distanceIn));
    float white=max(max(fringe,spray),max(lace,.86*breaker))*smoothstep(-.35,0.,distanceIn);
    white=max(white,pierWash(lakeUv,lakeTime)*smoothstep(-.25,.18,distanceIn));
    float wash=smoothstep(-.22,.45,distanceIn)*(1.-smoothstep(.35,3.9,distanceIn));
    diffuseColor.rgb=mix(vec3(.21,.66,.64),vec3(1.3,1.42,1.39),smoothstep(.0,.61,white));
    diffuseColor.a=max(.36*wash,.96*white);
    if(diffuseColor.a<.005)discard;
  `);
  const foam=meshSurface(surfRings,ring=>surfLevel(ring)+.043,foamMat,'LakeFoam');foam.renderOrder=4;
  excludeBlendedGrass(foamMat);
  let seed=893;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const batches=new Map(),positions=[];
  function batch(g,mat,matrix){g.applyMatrix4(matrix);if(!batches.has(mat))batches.set(mat,[]);batches.get(mat).push(g.index?g.toNonIndexed():g);}
  const grassMat=new T.MeshLambertMaterial({color:0xffffff,vertexColors:true,side:T.DoubleSide});
  grassMat.onBeforeCompile=shader=>{
    shader.uniforms.lakeTime=time;shader.vertexShader='uniform float lakeTime;\nattribute float sway;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvec3 up=normalize(position);vec3 tangent=normalize(cross(up,vec3(.31,.79,.21)));transformed+=tangent*sin(lakeTime*1.1+position.x*.21+position.z*.14)*sway*.32;');
  };grassMat.customProgramCacheKey=()=> 'lake-seagrass-v1';
  excludeFromOutline(grassMat);
  const coralMats=['#bc8874','#b99c64','#9d8baa','#799e8c'].map(color=>new T.MeshLambertMaterial({color}));
  coralMats.forEach(excludeFromOutline);
  let grassClumps=0,corals=0;
  for(let i=0;i<210;i++){
    const angle=random()*Math.PI*2,q=.28+Math.sqrt(random())*.60,[x,z]=polar(angle,q),base=bedRadius(q)+.20;
    if(Math.abs(x-28)<18&&z>25)continue;
    const depth=waterRadius-base,h=Math.min(depth*.64,2.2+random()*3.2),mat=frame(x,z,base);
    const p=[],color=[],sway=[],dark=new T.Color('#286b5a'),light=new T.Color('#a4c47c');
    for(let blade=0;blade<7;blade++){
      const a=random()*Math.PI*2,ox=(random()-.5)*4,oz=(random()-.5)*4,height=h*(.6+random()*.4),width=.35+random()*.4,bend=.7+random();
      const at=t=>new T.Vector3(ox+Math.cos(a)*bend*t*t,t*height,oz+Math.sin(a)*bend*t*t);
      for(let k=0;k<3;k++){
        const lo=k/3,hi=(k+1)/3,A=at(lo),B=at(hi),side=new T.Vector3(-Math.sin(a),0,Math.cos(a));
        const corners=[A.clone().addScaledVector(side,width*(1-lo)),A.clone().addScaledVector(side,-width*(1-lo)),B.clone().addScaledVector(side,-width*(1-hi)),B.clone().addScaledVector(side,width*(1-hi))];
        for(const index of [0,1,2,0,2,3]){p.push(...corners[index].toArray());const t=index<2?lo:hi;color.push(...dark.clone().lerp(light,t*.75).toArray());sway.push(t*t);}
      }
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('color',new T.Float32BufferAttribute(color,3));g.setAttribute('sway',new T.Float32BufferAttribute(sway,1));g.computeVertexNormals();batch(g,grassMat,mat);grassClumps++;positions.push({x,z,base,height:h,kind:'grass'});
  }
  function branch(a,b,r,mat,matrix){const delta=b.clone().sub(a),g=new T.CylinderGeometry(r*.5,r,delta.length(),5,1);g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize()));g.translate(...a.clone().add(b).multiplyScalar(.5).toArray());batch(g,mat,matrix);}
  for(let i=0;i<32;i++){
    const angle=random()*Math.PI*2,q=.32+random()*.46,[x,z]=polar(angle,q),base=bedRadius(q)+.22,h=Math.min(3.2+random()*1.6,(waterRadius-base)*.70-.65),matrix=frame(x,z,base),mat=coralMats[i%4];
    for(let k=0;k<5;k++){
      const a=k/5*Math.PI*2+random(),end=new T.Vector3(Math.cos(a)*h*.42,h*(.5+random()*.5),Math.sin(a)*h*.42);
      branch(new T.Vector3(),end,.30,mat,matrix);
      for(const sign of [-1,1]){const tip=end.clone().add(new T.Vector3(sign*.65,.6,Math.sin(a+sign)*.6));branch(end.clone().multiplyScalar(.65),tip,.16,mat,matrix);}
    }
    if(i%3===0){
      const mound=new T.SphereGeometry(1,8,6);mound.scale(1.8,.8,1.5);mound.translate(0,.6,0);batch(mound,mat,matrix);
      for(let k=0;k<4;k++){const lobe=new T.SphereGeometry(.65,6,4);lobe.scale(1,.7,1);lobe.translate(Math.cos(k*1.57)*1.1,1,Math.sin(k*1.57));batch(lobe,mat,matrix);}
    }
    corals++;positions.push({x,z,base,height:h+.6,kind:'coral'});
  }
  for(const [material,geos]of batches){const mesh=new T.Mesh(mergeGeometries(geos),material);mesh.name=material===grassMat?'LakeSeagrass':'LakeCoral';root.add(mesh);for(const g of geos)g.dispose();}
  root.userData.underwaterPlants=positions;
  return {reflections,stats:{seagrassClumps:grassClumps,corals,waterTransparent:true},update(t){time.value=t;}};
}
