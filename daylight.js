import * as T from 'three';

function surfaceNoise(){
  const size=128,heights=new Float32Array(size*size),pixels=new Uint8Array(size*size*4);
  let seed=723849;
  for(let index=0;index<heights.length;index++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    heights[index]=seed/4294967296;
  }
  const height=(col,row)=>heights[(row&127)*size+(col&127)];
  for(let row=0;row<size;row++)for(let col=0;col<size;col++){
    const offset=(row*size+col)*4;
    pixels[offset]=128+96*(height(col-1,row)-height(col+1,row));
    pixels[offset+1]=128+96*(height(col,row-1)-height(col,row+1));
    pixels[offset+2]=64+height(col,row)*191;
    pixels[offset+3]=255;
  }
  const detail=new T.DataTexture(pixels,size,size);
  detail.wrapS=detail.wrapT=T.RepeatWrapping;
  detail.generateMipmaps=true;
  detail.minFilter=T.LinearMipMapLinearFilter;
  detail.magFilter=T.LinearFilter;
  detail.needsUpdate=true;
  return detail;
}

export function daylight(renderer,scene,sun,reflections){
  const rotation=new T.Matrix3(),detail=surfaceNoise(),materials=new WeakMap();
  const axis=new T.Vector3(),side=new T.Vector3();
  const hdr=renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float');
  async function load(fetchAsset){
    if(!hdr)return;
    const bytes=await fetchAsset('./assets/sunrise-512.rgba16f');
    if(bytes.byteLength!==512*256*8)throw new Error('Incomplete sunrise environment');
    const source=new T.DataTexture(new Uint16Array(bytes),512,256,T.RGBAFormat,T.HalfFloatType);
    source.mapping=T.EquirectangularReflectionMapping;
    source.minFilter=source.magFilter=T.LinearFilter;
    source.needsUpdate=true;
    const pmrem=new T.PMREMGenerator(renderer);
    scene.environment=pmrem.fromEquirectangular(source).texture;
    source.dispose();
    pmrem.dispose();
  }
  function orient(up){
    axis.subVectors(sun.position,sun.target.position).projectOnPlane(up).normalize();
    side.crossVectors(axis,up);
    rotation.set(axis.x,axis.y,axis.z,up.x,up.y,up.z,side.x,side.y,side.z);
  }
  const env=T.ShaderChunk.envmap_physical_pars_fragment
    .replace('textureCubeUV( envMap, worldNormal,','textureCubeUV( envMap, localSky * worldNormal,')
    .replace('textureCubeUV( envMap, reflectVec,','textureCubeUV( envMap, localSky * reflectVec,');
  function convert(source,mesh){
    if(materials.has(source))return materials.get(source);
    if(!(source.isMeshStandardMaterial||source.isMeshLambertMaterial||source.isMeshPhongMaterial))return source;
    const name=source.name+' '+mesh.name;
    const water=/LakeWater/.test(name);
    const vehicle=/vehicle|CargoCourier|SunsetVespa|BikeBody|ToonCar/i.test(name);
    const soft=mesh.isSkinnedMesh||/Tree|Grass|Meadow|Wear_coat|Wear_gloves/i.test(name);
    const glass=/Glass|Wear_goggles/i.test(name)||(!water&&source.transparent&&source.opacity<.8);
    const road=source.name==='City_Road';
    const material=source.isMeshStandardMaterial?source:new T.MeshStandardMaterial();
    if(material!==source){
      T.Material.prototype.copy.call(material,source);
      for(const key of ['map','alphaMap','aoMap','lightMap','normalMap','emissiveMap','flatShading','wireframe','bumpMap']){
        if(source[key]!==undefined)material[key]=source[key];
      }
      material.color.copy(source.color);
      material.emissive.copy(source.emissive);
      material.extensions=source.extensions;
    }
    material.roughness=water ? .125:glass ? .15:vehicle ? .29:soft ? .82:road ? .91:Math.min(.77,material.roughness);
    material.metalness=water?0:vehicle ? .23:glass ? .11:soft?0:source.name==='Manhole' ? .7:material.metalness;
    material.envMapIntensity=water ? .42:vehicle?1.15:mesh.isSkinnedMesh?1.24:soft ? .72:.87;
    const custom=source.onBeforeCompile;
    const cacheKey=source.customProgramCacheKey();
    const textured=!material.normalMap&&!/City_Grass|City_Meadow|City_Road$|MeadowAlphaCards/.test(source.name);
    const strength=water ? .12:soft ? .085:vehicle ? .045:.17;
    const type=[cacheKey,textured,strength,road,soft,water,vehicle,glass].join(':');
    material.customProgramCacheKey=()=>type;
    material.onBeforeCompile=function(shader,context){
      custom.call(this,shader,context);
      shader.uniforms.localSky={value:rotation};
      shader.fragmentShader='uniform mat3 localSky;\n'+shader.fragmentShader.replace('#include <envmap_physical_pars_fragment>',env);
      if(road)shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        float aggregate=surfaceDetailValue.x+surfaceDetailValue.y-1.;
        float chip=texture2D(surfaceDetail,sp.yz*2.97).r*surfaceWeight.x
                  +texture2D(surfaceDetail,sp.xz*2.97).r*surfaceWeight.y
                  +texture2D(surfaceDetail,sp.xy*2.97).r*surfaceWeight.z;
        diffuseColor.rgb*=clamp(.93+aggregate*2.24+1.28*(chip-.5),.36,1.72);
        roughnessFactor=clamp(.56+.36*surfaceDetailValue.a+.21*aggregate,.7,.99);`);
      if(textured){
        shader.uniforms.grainMap={value:detail};
        shader.fragmentShader='uniform sampler2D grainMap;\n'+shader.fragmentShader
          .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
            vec3 pointWS=(vec4(-vViewPosition,0.)*viewMatrix).xyz+cameraPosition;
            vec2 grainUv=vec2(pointWS.x+.41*pointWS.y,pointWS.z+.63*pointWS.y)*.42;
            vec3 microGrain=texture2D(grainMap,grainUv).rgb;
            roughnessFactor=clamp(roughnessFactor+(microGrain.b-.625)*.22,.08,.98);`)
          .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
            vec3 tangentNoise=mat3(viewMatrix)*vec3(microGrain.r-.5,microGrain.g-.5,microGrain.r+microGrain.g-1.);
            normal=normalize(normal+(tangentNoise-normal*dot(tangentNoise,normal))*${strength});`);
      }
      if(vehicle||glass){
        shader.uniforms.lastFrame=reflections.history;
        shader.uniforms.lastView=reflections.view;
        shader.uniforms.reflectionsOn=reflections.enabled;
        shader.fragmentShader='uniform sampler2D lastFrame;uniform mat4 lastView;uniform float reflectionsOn;\n'+shader.fragmentShader
          .replace('#include <opaque_fragment>',`
            if(reflectionsOn>.5 && vViewPosition.z<120.){
              vec3 incident=normalize(-vViewPosition);
              vec3 ray=inverseTransformDirection(reflect(incident,normal),viewMatrix);
              vec3 origin=cameraPosition+(vec4(-vViewPosition,0.)*viewMatrix).xyz;
              float fresnel=pow(1.-max(0.,dot(-incident,normal)),5.);
              float stepSize=.42;
              for(int sampleIndex=0;sampleIndex<9;sampleIndex++){
                vec4 point=lastView*vec4(origin+ray*stepSize,1.);
                if(point.w<.1)break;
                vec2 uv=.5+.5*point.xy/point.w;
                vec2 border=min(uv,1.-uv);
                if(min(border.x,border.y)<=0.)break;
                vec4 previous=texture2D(lastFrame,uv);
                float behind=point.w-exp2(previous.a*12.);
                if(behind>0. && behind<min(3.,.17*stepSize+.23)){
                  float visibility=smoothstep(.0,.13,min(border.x,border.y))*smoothstep(.5,2.,stepSize);
                  float gloss=(1.-roughnessFactor)*(1.-roughnessFactor);
                  outgoingLight+=visibility*gloss*(mix(material.specularColor,vec3(1.),fresnel)*previous.rgb-reflectedLight.indirectSpecular);
                  break;
                }
                stepSize*=1.84;
              }
            }
            #include <opaque_fragment>`);
      }
      if(soft||vehicle)shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        #if NUM_DIR_LIGHTS > 0
          float backLight=max(0.,dot(geometryViewDir,-directionalLights[0].direction));
          float grazing=pow(1.-abs(dot(normal,geometryViewDir)),3.);
          outgoingLight+=vec3(1.,.59,.22)*grazing*backLight*${soft?'.53':'.18'};
        #endif
        #include <opaque_fragment>`);
    };
    material.needsUpdate=true;
    materials.set(source,material);
    materials.set(material,material);
    return material;
  }
  function apply(root){
    root.traverse(mesh=>{
      if(!mesh.isMesh||mesh.userData.collisionOnly)return;
      mesh.material=Array.isArray(mesh.material)?mesh.material.map(mat=>convert(mat,mesh)):convert(mesh.material,mesh);
    });
  }
  return {load,apply,orient,hdr};
}
