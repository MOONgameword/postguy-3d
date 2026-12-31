import * as T from 'three';
import {rigNeighbor} from './neighbor-rig.js?v=shore1';

const cast=[
  ['bear','泰迪熊'],['fox','小狐狸'],['frog','小青蛙'],['beaver','小河狸'],
  ['rabbit','小兔子'],['penguin','小企鹅'],['cat','小白猫'],['koala','考拉'],
  ['monkey','小猴子'],['alpaca','羊驼'],['hippo','紫色河马'],['raccoon','小浣熊']
];
export function neighborhood(scene,loader,S,height,mobile,lightMaterials){
  const homes=new Map(),people=[],sources=new Map(),pool=cast.map(()=>[]);
  const delta=new T.Vector3(),inv=new T.Quaternion();
  let active,now=0,nextScan=-1,lastOverview=false;
  const nearby=[],frustum=new T.Frustum(),pv=new T.Matrix4(),probe=new T.Sphere(),scanPos=new T.Vector3();
  const position=new T.Vector3(),rotation=new T.Quaternion();
  function release(p){
    if(!p.view)return;
    scene.remove(p.view.anchor);pool[p.kind].push(p.view);p.view=null;
  }
  const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
  const c=canvas.getContext('2d'),grad=c.createRadialGradient(32,32,0,32,32,32);
  grad.addColorStop(0,'#30284699');grad.addColorStop(.56,'#30284655');grad.addColorStop(1,'#30284600');
  c.fillStyle=grad;c.fillRect(0,0,64,64);
  const shade=new T.Mesh(new T.PlaneGeometry(1.56*S,.93*S),new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,depthWrite:false}));
  shade.rotation.x=-Math.PI/2;shade.position.y=.025*S;
  async function populate(sites,spotFor,routes){
    await Promise.all(cast.map(async ([id])=>{
      const asset=id==='fox'?'fox-tail-v2':id;
      await loader.loadAsync(`./assets/neighbors/${asset}.glb`).then(g=>sources.set(id,g.scene)).catch(e=>console.warn(id,e));
    }));
    const kinds=cast.map((entry,index)=>index).filter(index=>sources.has(cast[index][0]));
    if(kinds.length<2)throw new Error('居民模型加载不足，请刷新重试');
    const totals=cast.map(()=>0);
    function add(spot,route){
      const i=people.length;
      const midpoint=route?route[route.length>>1].position:spot.position;
      const reach=route?route.length:0;
      const distances=cast.map(()=>Infinity);
      for(const other of people){
        const clearance=midpoint.distanceTo(other.midpoint)-reach-other.reach;
        distances[other.kind]=Math.min(distances[other.kind],clearance);
      }
      let kind=kinds[0],best=-Infinity;
      for(const candidate of kinds){
        const score=Math.min(220,distances[candidate])-totals[candidate]*3+((candidate*17+i*7)%13)*.1;
        if(score>best){kind=candidate;best=score;}
      }
      totals[kind]++;
      const p={...spot,kind,id:cast[kind][0],route,phase:(i*.61803398875%1)*18,wave:-10,near:false,yaw:0};
      p.midpoint=midpoint;p.reach=reach;
      people.push(p);return p;
    }
    for(const site of sites){
      const spot=spotFor(site);
      if(!spot||people.some(person=>person.position.distanceToSquared(spot.position)<38**2))continue;
      homes.set(site.id,add(spot,null));
    }
    const walkers=[];
    for(const route of routes){
      const midpoint=route[route.length>>1].position;
      if(walkers.some(person=>person.midpoint.distanceToSquared(midpoint)<76**2))continue;
      if(route.some(point=>people.some(person=>!person.route&&person.position.distanceToSquared(point.position)<6.5**2)))continue;
      walkers.push(add(route[0],route));
    }
    return {homes:homes.size,walkers:walkers.length,originalRoutes:routes.length,totals};
  }
  function acquire(p){
    let view=pool[p.kind].pop();
    if(!view){
      const rig=rigNeighbor(sources.get(p.id),p.id),anchor=new T.Group(),body=new T.Group();
      lightMaterials?.(rig.root);
      anchor.name='Neighbor_'+p.id;body.scale.setScalar(height);body.add(rig.root);anchor.add(body,shade.clone());
      const meshes=[];rig.root.traverse(o=>{if(o.isMesh)meshes.push(o);});
      view={anchor,body,meshes,animate:rig.animate};
    }
    scene.add(view.anchor);return view;
  }
  function update(dt,time,player,overview,camera){
    now=time;
    const range=(mobile?32:49)*S;
    if(lastOverview!==overview||time>=nextScan||scanPos.distanceToSquared(player)>100){
      lastOverview=overview;nextScan=time+.22;scanPos.copy(player);nearby.length=0;
      for(const p of people){
        const r=p.route,mid=r?r[r.length>>1]:p;
        if(!overview&&mid.position.distanceToSquared(player)<(range+26+(r?r.length*1.6:0))**2)nearby.push(p);
        else release(p);
      }
    }
    if(overview)return;
    camera.updateMatrixWorld();frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for(const p of nearby){
      if(!sources.has(p.id))continue;
      const r=p.route;
      let speed=0,goal=0;
      if(r){
        const pace=.86+.36*(p.phase%1),duration=(r.length-1)*2/(S*pace),half=duration+1.65;
        const clock=(time+p.phase)%(2*half),local=clock%half,back=clock>=half;
        const t=Math.min(local/duration,1),u=(back?1-t:t)*(r.length-1),i=Math.min(r.length-2,Math.floor(u));
        position.lerpVectors(r[i].position,r[i+1].position,u-i);
        rotation.slerpQuaternions(r[i].q,r[i+1].q,u-i);
        speed=pace*T.MathUtils.smoothstep(local,0,.28)*(1-T.MathUtils.smoothstep(local,duration-.28,duration));
        goal=(back?Math.PI:0)+Math.PI*T.MathUtils.smoothstep(local,duration+.4,half-.05);
      }else{position.copy(p.position);rotation.copy(p.q);}
      const d=delta.subVectors(player,position).length()/S;
      probe.center.copy(position);probe.radius=height*(p.view?2.1:1.4);
      if(d*S>range+(p.view?10:0)||(d>8&&!frustum.intersectsSphere(probe))){release(p);continue;}
      const fresh=!p.view;
      const {anchor,body,meshes,animate}=p.view??=acquire(p);
      anchor.position.copy(position);anchor.quaternion.copy(rotation);
      for(const mesh of meshes)mesh.castShadow=d<(mobile?8:15);
      anchor.children[1].visible=d<25;
      if(!r&&d<9){delta.applyQuaternion(inv.copy(anchor.quaternion).invert());goal=Math.atan2(delta.x,delta.z);}
      if(!p.near&&d<5.8){p.near=true;if(!r||p.phase<6)p.wave=time;}
      if(d>8)p.near=false;
      const diff=goal-p.yaw;
      p.yaw=fresh?goal:p.yaw+Math.atan2(Math.sin(diff),Math.cos(diff))*(1-Math.exp(-7*dt));
      body.rotation.y=p.yaw;
      const elapsed=time-p.wave;
      if(fresh||d<10||time-p.last>(d<23?.04:.095)){
        animate(time+p.phase,speed,T.MathUtils.smoothstep(elapsed,0,.32)*(1-T.MathUtils.smoothstep(elapsed,1.36,1.95)));
        p.last=time;
      }
    }
  }
  function arrive(site){active=homes.get(site.id);return active?cast[active.kind][1]:'';}
  function greet(){if(active)active.wave=now;}
  return {populate,arrive,greet,update,resident(site){const person=homes.get(site.id);return person && sources.has(person.id) ? {...site,q:person.q,position:person.position,kind:person.id,name:cast[person.kind][1]} : null;},kind:site=>homes.get(site.id)?.id};
}

// Sample the two actual curb strips rather than projecting straight lines across corners.
export function sidewalkRoutes(lanes,center,project){
  const routes=[],q=new T.Quaternion(),pos=new T.Vector3(),right=new T.Vector3(),fwd=new T.Vector3();
  for(const lane of lanes.lanes)for(const offset of [5,8.5,3]){
    let strip=[];
    function finish(){
      if(strip.length>=7){
        const mid=strip[strip.length>>1].position;
        if(!routes.some(r=>r[r.length>>1].position.distanceToSquared(mid)<23**2||r.some(v=>v.position.distanceToSquared(mid)<5**2)))routes.push(strip);
      }
      strip=[];
    }
    for(let distance=5;distance<lane.length-5;distance+=2){
      lanes.sample({path:lane.id,distance},pos,q);
      right.set(1,0,0).applyQuaternion(q);fwd.set(0,0,1).applyQuaternion(q);
      const up=pos.addScaledVector(right,lane.half+offset-lane.offset).sub(center).normalize();
      const point=project(up,fwd);
      if(!point){finish();continue;}
      if(strip.length&&strip.at(-1).position.distanceToSquared(point.position)>3**2)finish();
      strip.push(point);if(strip.length===31)finish();
    }
    finish();
  }
  return routes;
}
