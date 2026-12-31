import * as T from 'three';
import {mergeGeometries} from './vendor/utils/BufferGeometryUtils.js';
import {excludeFromOutline,excludeBlendedGrass} from './outline-mask.js?v=20261027-v2';

// Shared, inexpensive materials: sand and submerged plants draw before the
// transparent water; the foam pass is drawn last. No screen-size render targets.
export function installClearLake(root,{point,polar,bedRadius,frame,waterRadius}){
  const time={value:0},N=192;
  const reflections={enabled:{value:0},centers:{value:Array.from({length:3},()=>new T.Vector3())},axes:{value:Array.from({length:3},()=>new T.Vector3())}};
  reflections.tail={value:new T.Vector3()};
  reflections.direction={value:new T.Vector3()};
  reflections.wake={value:0};
  function meshSurface(rings,radius,material,name){
    const p=[],uv=[],normals=[],levels=[],indices=[];
    for(let j=0;j<rings.length;j++)for(let i=0;i<N;i++){
      const q=rings[j],[x,z]=polar(i/N*Math.PI*2,q),v=point(x,z,radius(q));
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
    vec3 dry=vec3(.79,.63,.37),wet=vec3(.49,.42,.24),deep=vec3(.035,.19,.24);
    vec3 sand=mix(deep,vec3(.32,.57,.43),smoothstep(.36,.94,q));
    sand=mix(sand,wet,smoothstep(.90,1.006,q));sand=mix(sand,dry,smoothstep(1.006,1.058,q));
    sand*=.94+.07*grain+.07*dunes;
    float underwater=1.0-smoothstep(.96,1.01,q);
    sand+=vec3(.06,.11,.095)*caustic(lakeUv)*underwater;
    diffuseColor.rgb*=sand;
  `;
  const sandOptions={color:0xffffff,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2};
  const sandMat=shaderMaterial(new T.MeshLambertMaterial(sandOptions),'clear-lake-sand-v2',sandFragment);
  const sand=meshSurface(Array.from({length:53},(_,i)=>i*1.04/52),q=>bedRadius(q)+.14,sandMat,'Planet_LakeShore');sand.receiveShadow=true;
  // Only the dry outer rim blends over the real grass texture. Keep the lakebed
  // opaque and draw this shallow overlay before water, without writing depth.
  const edgeMat=shaderMaterial(new T.MeshLambertMaterial({...sandOptions,transparent:true,depthWrite:false,side:T.FrontSide}),'clear-lake-sand-edge-v1',sandFragment+`
    float edgeNoise=(lakeNoise(lakeUv*.12)-.5)*.012;
    diffuseColor.a=1.0-smoothstep(1.048,1.112,q+edgeNoise);
  `);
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
    vec3 lakeTint=mix(vec3(.035,.49,.53),vec3(.009,.146,.361),smoothstep(.03,.86,lakeDepth));
    lakeTint*=1.0+.083*lakeWave+.028*ripple;
    diffuseColor.rgb=mix(lakeTint,vec3(.84,.98,1.0),.24*crest+.09*lakeRim);
    float farWater=smoothstep(35.,96.,length(vViewPosition));
    float opacity=mix(.49+.38*lakeDepth+.11*lakeRim+.04*crest,1.,farWater);
    diffuseColor.a=opacity*(1.0-smoothstep(.986,1.0,lakeRing));
  `,`normal=normalize(normal+vec3(.052*cos(lakeA)+.025*ripple,.048*cos(lakeB),0.0));`,swell+`
    transformed+=normalize(position)*(.20*lakeWave*(1.0-smoothstep(.82,.95,lakeRing)));
  `);
  const water=meshSurface(Array.from({length:65},(_,i)=>i/64),()=>waterRadius,waterMat,'LakeWater');water.renderOrder=3;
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
      float shimmer=smoothstep(.79,.93,.62*waveNoise+.38*fine)*(.45+crest);
      float skyAmount=pow(1.-abs(dot(surfaceUp,normalize(cameraPosition-surfacePoint))),4.);
      vec3 reflectedSky=mix(vec3(.14,.43,.68),vec3(.86,.94,1.),smoothstep(.49,.81,lakeNoise(lakeUv*.027+waveNoise*.043)));
      vec3 clearWater=mix(lakeTint*vec3(.45,.82,1.16),reflectedSky,.37*skyAmount);
      outgoingLight=mix(min(outgoingLight,vec3(1.32)),clearWater,.83)+vec3(.72,.91,1.)*shimmer;
      outgoingLight+=vec3(.062,.184,.14)*caustic(lakeUv*1.52)*(1.-lakeDepth)*(1.-farWater);
      outgoingLight=mix(outgoingLight,vec3(.055,.267,.421)+vec3(.14,.19,.21)*skyAmount,farWater*.62);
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
    float coast=lakeNoise(lakeUv*.062);
    float froth=lakeNoise(lakeUv*.56+vec2(lakeTime*.27,-lakeTime*.19));
    float tide=lakeTime*1.42+coast*3.4;
    float lip=.998+.009*sin(tide)+.004*(froth-.5);
    float behind=lip-lakeRing;
    float fringe=1.0-smoothstep(.001,.005,abs(behind));
    float lace=smoothstep(.31,.70,froth)*(1.0-smoothstep(.003,.023,behind));
    float phase=fract(tide*.159155);
    float breaker=1.0-smoothstep(.001,.007,abs(lakeRing-(.944+.052*phase+.005*froth)));
    breaker*=sin(phase*3.141593)*smoothstep(.19,.56,froth);
    float white=max(breaker,max(fringe*(.61+.39*froth),lace));
    float wash=smoothstep(-.002,.001,behind)*smoothstep(.965,.993,lakeRing);
    diffuseColor.rgb=mix(vec3(.18,.68,.62),vec3(.97,1.0,.97),smoothstep(.0,.59,white));
    diffuseColor.a=max(.32*wash,.88*white*smoothstep(-.004,0.0,behind));
    if(diffuseColor.a<.005)discard;
  `);
  const foam=meshSurface([.935,.95,.965,.98,.99,1,1.005,1.01,1.015],q=>Math.max(waterRadius,bedRadius(q)+.14)+.055,foamMat,'LakeFoam');foam.renderOrder=4;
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
