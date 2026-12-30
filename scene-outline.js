import * as T from 'three';

const vertexShader=`
  varying vec2 vUv;
  void main(){
    vUv=uv;
    gl_Position=vec4(position.xy,0.,1.);
  }`;

const spatial=`
  varying vec2 vUv;
  uniform sampler2D depthMap;
  uniform vec2 pixel,clip;
  uniform mat4 reprojection;
  uniform vec2 jitter;
  uniform float valid,overview;
  uniform vec4 rider;
  uniform vec4 bounds[4],motion[4];
  uniform int movers;
  float distanceAt(vec2 uv){
    float depth=texture2D(depthMap,uv).r;
    return clip.x*clip.y/(clip.y-depth*(clip.y-clip.x));
  }
  vec3 previousPoint(float depth){
    vec4 last=reprojection*vec4(vUv*2.-1.,depth*2.-1.,1.);
    vec3 previous=vec3(last.xy/max(.0001,last.w)*.5+.5,last.w);
    float distance=clip.x*clip.y/(clip.y-depth*(clip.y-clip.x));
    for(int index=0;index<4;index++){
      if(index>=movers)break;
      vec4 region=bounds[index];
      vec2 offset=(vUv-region.xy)/pixel;
      float extent=motion[index].w;
      if(abs(region.z-distance)<extent && dot(offset,offset)<region.w*region.w){
        previous+=motion[index].xyz;
        break;
      }
    }
    return previous;
  }
  float subject(float distance){
    vec2 delta=(vUv-rider.xy)/pixel;
    return (1.-smoothstep(.75,1.,length(delta/vec2(.74,1.))/max(rider.w,1.)))
          *(1.-smoothstep(2.,4.,abs(distance-rider.z)));
  }`;

const temporal=spatial+`
  uniform sampler2D source,history;
  uniform float solar,quality;
  uniform vec2 sunUv;
  float contact(vec2 stepUv,float center,float radius){
    float left=center-distanceAt(vUv-stepUv);
    float right=center-distanceAt(vUv+stepUv);
    float falloff=1.-smoothstep(radius,3.*radius,max(abs(left),abs(right)));
    return smoothstep(.018*radius,.56*radius,left+right)*falloff;
  }
  void main(){
    vec2 dx=vec2(pixel.x,0.),dy=vec2(0.,pixel.y);
    vec3 center=texture2D(source,vUv).rgb;
    vec3 west=texture2D(source,vUv-dx).rgb;
    vec3 east=texture2D(source,vUv+dx).rgb;
    vec3 south=texture2D(source,vUv-dy).rgb;
    vec3 north=texture2D(source,vUv+dy).rgb;
    vec3 lo=min(center,min(min(east,west),min(north,south)));
    vec3 hi=max(center,max(max(east,west),max(north,south)));
    float depth=texture2D(depthMap,vUv).r;
    float distance=distanceAt(vUv);
    float occlusion=0.;
    float mist=0.;
    float edge=0.;
    if(overview<.5 && depth<.999999){
      vec2 span=pixel*clamp(.50/(pixel.y*distance),2.,12.);
      float radius=max(.5,distance*pixel.y*4.);
      vec2 diagonal=span*vec2(.64,-.64);
      if(distance<96.){
        occlusion=contact(diagonal,distance,radius)+contact(span*.64,distance,radius);
        if(quality>.5)occlusion+=contact(vec2(span.x,0.),distance,radius)+contact(vec2(0.,span.y),distance,radius);
        occlusion*=quality>.5?.113:.19;
      }
      float crease=max(abs(distanceAt(vUv+dx)+distanceAt(vUv-dx)-2.*distance),
                       abs(distanceAt(vUv+dy)+distanceAt(vUv-dy)-2.*distance));
      edge=smoothstep(.02,.15,crease/distance)*(1.-smoothstep(35.,160.,distance));
      mist=1.-exp(-max(0.,distance-31.)*.00185);
    }
    vec2 lightDistance=(vUv-sunUv)*vec2(pixel.y/pixel.x,1.);
    float glare=solar*exp(-dot(lightDistance,lightDistance)*2.1);
    vec3 atmosphere=mix(vec3(.34,.5,.68),vec3(1.55,1.01,.53),glare);
    vec3 direct=vec3(1.,.565,.19)*glare*(.018+.18*smoothstep(10.,130.,distance));
    float shade=(1.-occlusion)*(1.-edge*.16);
    vec3 color=mix(center*shade,atmosphere,mist)+direct;
    vec3 prev=previousPoint(depth);
    float player=subject(distance);
    prev.xy=mix(prev.xy,vUv+jitter,player);
    vec4 old=texture2D(history,prev.xy);
    vec3 radius=(hi-lo)*.07+.007;
    vec3 minimum=mix(lo*shade,atmosphere,mist)+direct-radius;
    vec3 maximum=mix(hi*shade,atmosphere,mist)+direct+radius;
    vec3 stable=clamp(old.rgb,minimum,maximum);
    float speed=length((vUv-prev.xy+jitter)/pixel);
    float difference=abs(old.a-log2(max(1.,prev.z))*.08333);
    float trust=1.-smoothstep(.002,.019,difference);
    float weight=mix(.82,.42,smoothstep(.5,9.,speed))*trust*valid;
    if(any(lessThan(prev.xy,vec2(0.)))||any(greaterThan(prev.xy,vec2(1.))))weight=0.;
    gl_FragColor=vec4(mix(color,stable,weight),log2(max(1.,distance))*.08333);
  }`;

const bloom=`
  varying vec2 vUv;
  uniform sampler2D source;
  uniform vec2 stride;
  uniform float threshold;
  void main(){
    vec2 offset=stride*1.4;
    vec3 sum=texture2D(source,vUv).rgb*4.;
    sum+=texture2D(source,vUv+offset).rgb+texture2D(source,vUv-offset).rgb;
    offset.y=-offset.y;
    sum+=texture2D(source,vUv+offset).rgb+texture2D(source,vUv-offset).rgb;
    sum*=.125;
    float peak=max(sum.r,max(sum.g,sum.b));
    gl_FragColor=vec4(min(sum,vec3(4.))*smoothstep(threshold,threshold+.74,peak),1.);
  }`;

const composite=spatial+`
  uniform sampler2D source,halo,glow;
  uniform float shutter;
  void main(){
    vec3 color=texture2D(source,vUv).rgb;
    float depth=texture2D(depthMap,vUv).r;
    float distance=distanceAt(vUv);
    vec3 previous=previousPoint(depth);
    vec2 velocity=(vUv-previous.xy+jitter)*shutter*valid*(1.-subject(distance));
    float speed=length(velocity/pixel);
    if(speed>1. && depth<.999999){
      velocity*=min(1.,7./speed);
      float total=1.;
      for(int index=0;index<4;index++){
        float phase=(float(index)-1.5)/3.;
        vec2 uv=vUv+velocity*phase;
        vec4 tap=texture2D(source,uv);
        float tapDepth=exp2(tap.a*12.);
        float weight=1.-smoothstep(.025,.16,abs(tapDepth-distance)/distance);
        color+=tap.rgb*weight;
        total+=weight;
      }
      color/=total;
    }
    color+=texture2D(halo,vUv).rgb*.085+texture2D(glow,vUv).rgb*.072;
    vec2 offset=vUv-.5;
    color*=1.04-.45*dot(offset,offset);
    gl_FragColor=vec4(max(color,vec3(0.)),1.);
    #include <tonemapping_fragment>
    vec3 film=gl_FragColor.rgb;
    float luma=dot(film,vec3(.2126,.7152,.0722));
    film=mix(vec3(luma),film,1.14);
    film+=vec3(.003,.006,.012)*(1.-smoothstep(.08,.5,luma));
    gl_FragColor.rgb=max(vec3(0.),film);
    #include <colorspace_fragment>
  }`;

const samples=[[0,-.167],[-.25,.167],[.25,-.389],[-.375,-.056],[.125,.278],[-.125,-.278],[.375,.056],[-.4375,.389]];

export function createSceneOutline(renderer,{mobile=false}={}){
  renderer.info.autoReset=false;
  const hdr=renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float');
  const options={type:hdr?T.HalfFloatType:T.UnsignedByteType,depthBuffer:false};
  const target=new T.WebGLRenderTarget(1,1,{...options,depthBuffer:true});
  target.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType);
  const buffer=()=>new T.WebGLRenderTarget(1,1,options);
  let read=buffer(),write=buffer();
  const half=buffer(),quarter=buffer(),wide=buffer();
  const uniforms={
    source:{value:null},history:{value:null},depthMap:{value:target.depthTexture},
    halo:{value:quarter.texture},glow:{value:wide.texture},
    clip:{value:new T.Vector2()},pixel:{value:new T.Vector2()},jitter:{value:new T.Vector2()},
    sunUv:{value:new T.Vector2()},solar:{value:0},rider:{value:new T.Vector4()},
    bounds:{value:Array.from({length:4},()=>new T.Vector4())},
    motion:{value:Array.from({length:4},()=>new T.Vector4())},movers:{value:0},
    reprojection:{value:new T.Matrix4()},valid:{value:0},overview:{value:0},quality:{value:1},
    stride:{value:new T.Vector2()},threshold:{value:0},shutter:{value:0}
  };
  const passes=[temporal,bloom,composite].map(fragmentShader=>new T.ShaderMaterial({
    uniforms,vertexShader,fragmentShader,depthWrite:false,depthTest:false,toneMapped:fragmentShader===composite
  }));
  const screen=new T.Scene(),camera=new T.Camera();
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),passes[0]);
  quad.frustumCulled=false;
  screen.add(quad);
  const size=new T.Vector2(),priorOffset=new T.Vector2(),currentOffset=new T.Vector2();
  const reflections={history:{value:read.texture},view:{value:new T.Matrix4()},enabled:{value:0}};
  const previousVP=new T.Matrix4(),currentVP=new T.Matrix4(),original=new T.Matrix4();
  const lastPosition=new T.Vector3(),lastRotation=new T.Quaternion(),point=new T.Vector3();
  let frame=0,lastTime=0,lastOverview=false;
  const tracks=new WeakMap(),center=new T.Vector3(),prior=new T.Vector4(),stationary=new T.Vector4();
  function trackActors(world,view,cut){
    uniforms.movers.value=0;
    for(const object of world.children){
      const car=object.name.startsWith('ToonVehicle_Traffic_');
      if(!car&&!object.name.startsWith('Neighbor_'))continue;
      if(!object.visible){tracks.delete(object);continue;}
      center.setFromMatrixPosition(object.matrixWorld);
      center.addScaledVector(point.copy(center).normalize(),car?2:2.58);
      let last=tracks.get(object);
      if(!last){last=center.clone();tracks.set(object,last);}
      const movement=center.distanceToSquared(last);
      const index=uniforms.movers.value;
      if(!cut&&movement>.000001&&movement<36&&index<4){
        point.copy(center).applyMatrix4(view.matrixWorldInverse);
        const depth=-point.z;
        point.applyMatrix4(view.projectionMatrix);
        if(depth>3&&depth<135&&Math.abs(point.x)<1.25&&Math.abs(point.y)<1.25){
          prior.set(last.x,last.y,last.z,1).applyMatrix4(previousVP);
          stationary.set(center.x,center.y,center.z,1).applyMatrix4(previousVP);
          const radius=car?7.5:3;
          uniforms.bounds.value[index].set(.5+.5*point.x,.5+.5*point.y,depth,radius*size.y*original.elements[5]/(2*depth));
          uniforms.motion.value[index].set(.5*(prior.x/prior.w-stationary.x/stationary.w),
            .5*(prior.y/prior.w-stationary.y/stationary.w),prior.w-stationary.w,radius);
          uniforms.movers.value++;
        }
      }
      last.copy(center);
    }
  }
  function pass(index,input,output){
    uniforms.source.value=input.texture;
    quad.material=passes[index];
    renderer.setRenderTarget(output);
    renderer.render(screen,camera);
  }
  function render(world,view,{overview=false,reduce=false,scale=1,sun,focus,up}={}){
    const destination=renderer.getRenderTarget();
    renderer.getDrawingBufferSize(size);
    const width=size.x,height=size.y;
    if(width<1||height<1)return;
    const resize=target.width!==width||target.height!==height;
    if(resize){
      for(const surface of [target,read,write])surface.setSize(width,height);
      half.setSize(Math.ceil(width/2),Math.ceil(height/2));
      quarter.setSize(Math.ceil(width/4),Math.ceil(height/4));
      wide.setSize(Math.ceil(width/8),Math.ceil(height/8));
    }
    const now=performance.now(),elapsed=now-lastTime;
    const cut=frame===0||resize||overview!==lastOverview||lastPosition.distanceToSquared(view.position)>144||
      lastRotation.angleTo(view.quaternion)>.47||elapsed>1200;
    lastOverview=overview;
    lastTime=now;
    lastRotation.copy(view.quaternion);
    lastPosition.copy(view.position);
    uniforms.valid.value=cut?0:1;
    uniforms.overview.value=overview?1:0;
    uniforms.quality.value=mobile||scale<.9?0:1;
    uniforms.shutter.value=reduce||overview||scale<.84?0:Math.min(.52,11/T.MathUtils.clamp(elapsed,8,50));
    uniforms.pixel.value.set(1/width,1/height);
    uniforms.clip.value.set(view.near,view.far);
    original.copy(view.projectionMatrix);
    currentOffset.fromArray(samples[frame++%samples.length]).multiply(uniforms.pixel.value);
    view.projectionMatrix.elements[8]-=currentOffset.x*2;
    view.projectionMatrix.elements[9]-=currentOffset.y*2;
    view.projectionMatrixInverse.copy(view.projectionMatrix).invert();
    uniforms.jitter.value.subVectors(priorOffset,currentOffset);
    priorOffset.copy(currentOffset);
    renderer.info.reset();
    reflections.history.value=read.texture;
    reflections.view.value.copy(previousVP);
    reflections.enabled.value=cut||scale<.89||overview||!hdr?0:1;
    renderer.setRenderTarget(target);
    renderer.render(world,view);
    currentVP.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse);
    trackActors(world,view,cut||overview||scale<.84);
    uniforms.reprojection.value.copy(currentVP).invert().premultiply(previousVP);
    previousVP.copy(currentVP);
    if(focus&&up){
      point.copy(focus).addScaledVector(up,2.65).applyMatrix4(view.matrixWorldInverse);
      const distance=-point.z;
      point.applyMatrix4(view.projectionMatrix);
      uniforms.rider.value.set(.5+.5*point.x,.5+.5*point.y,distance,3.6*height*original.elements[5]/(2*Math.max(1,distance)));
    }
    if(sun){
      point.subVectors(sun.position,sun.target.position).transformDirection(view.matrixWorldInverse);
      uniforms.solar.value=overview?0:T.MathUtils.smoothstep(-point.z,.31,.88);
      point.applyMatrix4(view.projectionMatrix);
      uniforms.sunUv.value.set(.5+.5*point.x,.5+.5*point.y);
    }
    view.projectionMatrix.copy(original);
    view.projectionMatrixInverse.copy(original).invert();
    uniforms.history.value=read.texture;
    pass(0,target,write);
    uniforms.threshold.value=hdr ? .88:.64;
    uniforms.stride.value.copy(uniforms.pixel.value);
    pass(1,write,half);
    uniforms.threshold.value=-1;
    uniforms.stride.value.multiplyScalar(2.4);
    pass(1,half,quarter);
    uniforms.stride.value.multiplyScalar(2);
    pass(1,quarter,wide);
    pass(2,write,destination);
    const previous=read;
    read=write;
    write=previous;
  }
  function dispose(){
    for(const resource of [target,read,write,half,quarter,wide,quad.geometry,...passes])resource.dispose();
  }
  return {render,target,dispose,reflections};
}
