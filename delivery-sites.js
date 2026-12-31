import * as T from 'three';

// The imported buildings are authored with their entrance facade facing +Z.
// Use the ground-floor frontage (not roof overhangs) and keep a clear approach.
export function collectDeliverySites(city,{center=new T.Vector3(),project,accept}) {
  city.updateMatrixWorld(true);const sites=[];
  city.traverse(building=>{
    if(!building.isMesh||!/^Bld_Japan_/.test(building.name))return;
    const geometry=building.userData.collisionGeometry||building.geometry;
    geometry.computeBoundingBox();const box=geometry.boundingBox;
    const scale=building.getWorldScale(new T.Vector3()).x,p=geometry.attributes.position;
    let front=-Infinity,minX=Infinity,maxX=-Infinity;
    for(let i=0;i<p.count;i++)if((p.getY(i)-box.min.y)*scale<=5.4){
      front=Math.max(front,p.getZ(i));minX=Math.min(minX,p.getX(i));maxX=Math.max(maxX,p.getX(i));
    }
    const forward=new T.Vector3(0,0,1).transformDirection(building.matrixWorld);
    for(const side of [0,-2.5,2.5,-5,5]){
      if(Math.abs(side)>(maxX-minX)*scale*.25)continue;
      let accepted=null;
      for(const gap of [3,4.5,6,7.5]){
        const base=new T.Vector3((minX+maxX)*.5+side/scale,box.min.y,front).applyMatrix4(building.matrixWorld);
        const position=project(base.clone().addScaledVector(forward,gap));
        const up=position.clone().sub(center).normalize();
        const facing=forward.clone().projectOnPlane(up).normalize(),right=new T.Vector3().crossVectors(up,facing).normalize();
        const q=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(right,up,facing));
        const site={id:building.name,position,q,frontage:base,gap};
        if(accept(site,facing,project)){accepted=site;break;}
      }
      if(accepted){sites.push(accepted);break;}
    }
  });
  return sites;
}

export function createDeliveryPicker(sites,{distance,random=Math.random,scale=3}={}) {
  const recent=[],recentKinds=[];
  let lastBand=-1;
  return {
    next(origin,excludeKind,forward=null){
      const choices=sites.filter(site=>site.kind!==excludeKind)
        .map(site=>({...site,distance:distance(origin,site.position)}))
        .filter(site=>site.distance>=120*scale && site.distance<=360*scale);
      const ahead=forward?choices.filter(site=>site.position.clone().sub(origin).normalize().dot(forward)>.68):[];
      const poolSites=ahead.length?ahead:choices;
      const fresh=poolSites.filter(site=>!recent.includes(site.id));
      const preferred=fresh.length?fresh:poolSites;
      const variedKinds=preferred.filter(site=>!recentKinds.includes(site.kind));
      const buckets=[[],[],[]];
      for(const site of variedKinds.length?variedKinds:preferred) {
        buckets[Math.min(2,Math.floor((site.distance/scale-120)/80))].push(site);
      }
      const bands=[0,1,2].filter(index=>buckets[index].length);
      if(!bands.length)throw new Error('附近没有符合距离的居民');
      const varied=bands.filter(index=>index!==lastBand);
      const pool=varied.length?varied:bands;
      lastBand=pool[Math.floor(random()*pool.length)];
      const bucket=buckets[lastBand];
      const chosen=bucket[Math.floor(random()*bucket.length)];
      recent.push(chosen.id);
      recentKinds.push(chosen.kind);
      if(recentKinds.length>5)recentKinds.shift();
      if(recent.length>12)recent.shift();
      return chosen;
    }
  };
}
