import * as T from 'three';

// Local metres, +Z faces the street. No terrain projection: every assembly
// is carried by two sockets sampled on the actual near mesh, not its roof box.
const cedar = 0x895941, ink = 0x493d3b, ivory = 0xffedcc, steel = 0x506675;
const colors = [0x287972, 0xb84937, 0x355d89, 0xb67635, 0x75608a, 0x507747];
const names = ['朝凪商店','若葉ストア','青空市場','日和マート',
  '麦の家','月見そば','夕凪食堂','小春茶屋',
  '潮風ラーメン','麺処 あかり','白波中華そば','こむぎ軒',
  '山吹文具','まめ珈琲','花と葉','小鳥書店','つばめ堂','古本 灯台','森のパン','風鈴雑貨',
  '木の実工房','喫茶 水玉','港の写真館','星野時計店','あさひ薬局','青葉洋品','紺屋染物','桜もち'];

function shopAtlas() {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const ctx = c.getContext('2d');
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = 'bold 43px "Yu Gothic", "Microsoft YaHei", sans-serif';
  names.forEach((name, i) => {
    const x = i % 4 * 256, y = (i >> 2) * 128;
    const dark = ['#1c5655','#943d32','#264668','#694633'][i % 4];
    ctx.fillStyle = i & 4 ? dark : '#fff0ce'; ctx.fillRect(x,y,256,128);
    ctx.fillStyle = ctx.strokeStyle = i & 4 ? '#fff0ce' : dark;
    ctx.lineWidth = 2; ctx.strokeRect(x+9,y+22,238,84);
    ctx.fillText(name,x+128,y+65,213);
  });
  const texture = new T.CanvasTexture(c);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

function probe(geometry) {
  const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({side:T.DoubleSide}));
  const ray = new T.Raycaster(), cache = new Map();
  const front = geometry.boundingBox.max.z;
  ray.ray.direction.set(0,0,-1);
  function depth(x,y) {
    const key = `${x}:${y}`;
    if (!cache.has(key)) {
      ray.ray.origin.set(x,y,front+1);
      cache.set(key,ray.intersectObject(mesh,false)[0]?.point.z ?? -Infinity);
    }
    return cache.get(key);
  }
  return (x,y,w) => {
    const dx = w*.4, a = depth(x-dx,y), b = depth(x+dx,y);
    const z = Math.max(a,b,depth(x,y),depth(x-w*.5,y),depth(x+w*.5,y));
    if (Math.min(a,b) < front-2.1 || z-Math.min(a,b) > .58) return null;
    return {z:z+.045, feet:[[x-dx,a],[x+dx,b]]};
  };
}

// Pass the returned layout into installJapanDressing. Retain original shade
// props when no replacement fits, and never alter the caller's placement data.
export function installSunnyStreets(city, layout, variants, {mobile=false}={}) {
  city.updateMatrixWorld(true);
  const root = new T.Group(); root.name = 'SunnyStreets'; city.add(root);
  const byAnchor = new Map(), probes = new Map(), replaced = new Set(), sides=new Map();
  const bounds = new Map(variants.map(v=>[v.name,v.near.boundingBox]));
  for (const p of layout.placements) {
    if (!p.anchor || p.ground) continue;
    if (!byAnchor.has(p.anchor)) byAnchor.set(p.anchor,[]);
    byAnchor.get(p.anchor).push(p);
  }
  const groups = [], stats = {buildings:0,awnings:0,signs:0,planters:0,lanterns:0,gardens:0,visible:0};
  const unitX = new T.Vector3(1,0,0), matrix = new T.Matrix4();
  const rot = new T.Quaternion(), pos = new T.Vector3(), scale = new T.Vector3();
  const inverse = city.matrixWorld.clone().invert();
  for (const house of city.children) {
    if (!house.isMesh || !/^Bld_Japan_/.test(house.name)) continue;
    const asset = house.userData.japanAsset, geo = house.userData.collisionGeometry || house.geometry;
    if (!probes.has(geo)) probes.set(geo,probe(geo));
    const socket = probes.get(geo), {min,max} = geo.boundingBox, width = max.x-min.x;
    const local = house.matrixWorld.clone().premultiply(inverse);
    const invHouse = house.matrixWorld.clone().invert(), obstacles = [], shades = [];
    for (const p of byAnchor.get(house.name) || []) {
      if (p.asset.startsWith('SM_sunscreen_shop')) { shades.push(p); continue; }
      const box = bounds.get(p.asset);
      if (!box) continue;
      matrix.compose(pos.fromArray(p.position),rot.fromArray(p.quaternion),scale.fromArray(p.scale)).premultiply(invHouse);
      obstacles.push(box.clone().applyMatrix4(matrix).expandByScalar(.045));
    }
    const area = new T.Box3();
    function fits(x,y,z,w,h,d) {
      area.min.set(x-w/2,y,z); area.max.set(x+w/2,y+h,z+d);
      return !obstacles.some(b=>b.intersectsBox(area));
    }
    const id = Number(house.name.slice(-4));
    let seed = Math.imul(id+71,0x9e3779b1)>>>0;
    seed = Math.imul(seed ^ (seed>>>16),0x85ebca6b)>>>0;
    const accent = colors[seed%colors.length], side = seed&64 ? -1 : 1;
    const apartment = asset.includes('apartment'), home = asset.includes('residential');
    const ramen = asset.includes('ramenshop'), traditional = ramen || asset.includes('traditional');
    const timber = home || traditional || (!apartment && (seed>>4&3)===1);
    const frame = timber ? cedar : steel;
    const parts = [];
    function part(type,color,x,y,z,w,h,d,angle=0) {
      matrix.compose(pos.set(x,y,z),rot.setFromAxisAngle(unitX,angle),scale.set(w,h,d)).premultiply(local);
      parts.push({type,color,matrix:matrix.clone()});
    }
    const box = (...args)=>part(0,...args);
    function supports(mount,y,end,h) {
      for (const [x,start] of mount.feet) {
        box(frame,x,y,(start+end)/2-.035,.095,h,end-start+.07);
      }
    }
    function sign(x,y,z,w,h) {
      const index = (asset.includes('convenience') ? 0 : ramen ? 8 : traditional ? 4 : 12) +
        ((seed>>>10) % (asset.includes('convenience') || traditional ? 4 : 16));
      box(ink,x,y,z,w,h,.105);
      part(2,index,x,y,z+.058,w-.065,h-.055,1);
      stats.signs++;
    }
    // A sloped fabric shade, a standing-seam machiya eave or a slim lobby hood.
    // The lower fascia, including the sign, stays above the entrance.
    function canopy(x,y,w,d) {
      const mount = socket(x,y,w);
      if (!mount || !fits(x,y-.61,mount.z-.08,w,.74,d+.22)) return false;
      const z = mount.z, end = z+d, drop = apartment ? .09 : timber ? .21 : .29;
      const slope = Math.atan2(drop,d), length = Math.hypot(drop,d);
      supports(mount,y,z+.08,.16);
      box(frame,x,y,z,w,.155,.12);
      const roof = timber ? [0x426679,0x96573e,0x48635b][seed%3] : apartment ? 0x9cbfcb : accent;
      box(roof,x,y-drop/2,z+d/2,w,.085,length,slope);
      const n = Math.ceil(w/(mobile ? .56 : .36));
      for (let j=1;j<n;j++) {
        if (!timber && !apartment && !(seed&8)) break;
        box(timber ? ink : ivory,x-w/2+j*w/n,y-drop/2+.048,z+d/2,
          timber || apartment ? .042 : w/n*.37,.026,length,slope);
      }
      box(timber ? ink : roof,x,y-drop-.05,end,w+.04,.14,.085);
      for (const [u] of mount.feet) {
        box(frame,u,y-drop/2-.08,z+d/2,.065,.08,length,slope);
      }
      if (!home && !apartment) {
        const sw = Math.min(w*.84,2.48);
        sign(x,y-drop-.105,end+.083,sw,.46);
        for(const edge of [-1,1]){
          const hook=x+edge*(w*.5-.24);
          const top=y-drop-.11;
          if(Math.abs(hook-x)<sw*.5+.18||!fits(hook,top-.62,end-.42,.36,.63,.4))continue;
          const red=traditional||!!(seed&4);
          box(ink,hook,top-.107,end-.21,.031,.26,.031);
          part(1,red?0xf26541:0xffce76,hook,top-.36,end-.21,.364,.48,.364);
          for(const seam of [.16,-.16])box(ink,hook,top-.36+seam,end-.21,.228,.042,.228);
          box(red?0xffb958:0xd66038,hook,top-.58,end-.21,.046,.14,.046);
          stats.lanterns++;
        }
        shades.forEach(p=>replaced.add(p));
      }
      stats.awnings++;
      return true;
    }
    function planter(x,y,w) {
      const mount = socket(x,y,w);
      if (!mount || !fits(x,y-.16,mount.z-.1,w+.1,.61,.56)) return false;
      const z = mount.z+.18;
      supports(mount,y,z+.12,.115);
      box(timber ? cedar : ivory,x,y,z,w,.23,.31);
      box(frame,x,y+.095,z,w+.04,.052,.35);
      const n = mobile ? 4 : 6;
      for(let j=0;j<n;j++) {
        const u = x+w*((j+.5)/n-.5), h = .22+((seed>>j)&3)*.035;
        part(1,j%2 ? 0x659448 : 0x87b643,u,y+.165,z,w/n*1.42,h,.34);
        if ((j+seed)%2===0) part(1,seed&128 ? 0xffbf48 : 0xff897b,u,y+.15+h*.46,z+.07,.14,.135,.14);
      }
      stats.planters++; return true;
    }
    function screen(x,y,w,h) {
      const low=socket(x,y,w), high=socket(x,y+h,w);
      if (!low || !high || Math.abs(low.z-high.z)>.28) return false;
      const z=Math.max(low.z,high.z)+.13;
      if (!fits(x,y-.06,z-.28,w,h+.12,.4)) return false;
      for (const [mount,v] of [[low,y],[high,y+h]]) {
        supports(mount,v,z,.075); box(frame,x,v,z,w,.085,.09);
      }
      const n=mobile?4:6;
      for(let i=0;i<n;i++) box(timber ? 0xad7950 : accent,x+(i/(n-1)-.5)*(w-.08),y+h/2,z+.055,.065,h,.095);
      return true;
    }
    if (apartment) {
      const offset = /_0[34]$/.test(asset) ? -1.45 : 0;
      if (seed&8) canopy(offset,3.48,2.85,.77);
      else {
        const lintel=socket(offset,3.48,3.12);
        if (lintel && fits(offset,3.29,lintel.z,3.12,.38,.26)) {
          supports(lintel,3.48,lintel.z+.12,.19);
          box(accent,offset,3.48,lintel.z+.1,3.12,.29,.19);
          box(ivory,offset,3.64,lintel.z+.11,3.19,.065,.28);
        }
      }
      // Separate structural bays, not repeated details on every storey.
      for(const s of [side,-side]) {
        const x=s*width*.29;
        if (seed&2 ? screen(x,5.48,1.16,1.45) : planter(x,4.17,1.94)) break;
      }
    } else if (home) {
      const x = /_03$/.test(asset) ? -1.1 : /_02$/.test(asset) ? -1.55 : 0;
      canopy(x,3.04,2.42,.68) || canopy(x,2.95,1.94,.58);
      if (max.y>7) {
        const u = /_01$/.test(asset) ? -1.9 : side*1.38;
        if (!(seed&1) || !screen(u,4.35,1.05,1.13)) planter(u,4.22,1.47);
      }
    } else {
      const w = Math.min(width*((seed&16) ? .69 : .55),4.28);
      const installed = canopy(0,ramen ? 3.08 : 3.24,w,timber ? .75 : .94) ||
        canopy(0,3.13,w*.79,.72);
      if (!installed) {
        const y=shades.length ? 4.98 : 3.08, mount=socket(0,y,2.16);
        if (mount && fits(0,y-.26,mount.z,2.16,.52,.26)) {
          supports(mount,y,mount.z+.14,.12); sign(0,y,mount.z+.15,2.16,.5);
        }
      }
      if (max.y>7 && (seed&7)!==0) {
        const u=width*.214*side, y=installed ? 4.13 : 5.54;
        if ((seed&3)!==1 || !screen(u,y,.88,1.18)) planter(u,y,1.48) || planter(-u,y,1.36);
      }
    }
    for(const edge of [side,-side]){
      const anchor=(min.x+max.x)*.5+edge*(width*.5-1.18);
      const mount=socket(anchor,1.05,1.8);
      if(!mount||Math.abs(anchor)<2.1||!fits(anchor,.25,mount.z-.06,1.98,1.39,.59))continue;
      const depth=mount.z+.24;
      supports(mount,.6,depth+.12,.12);
      box(cedar,anchor,.66,depth,1.94,.11,.48);
      for(let index=-1;index<=1;index++){
        const offset=anchor+index*.62;
        const pot=home?0xba6442:index===0?accent:ivory;
        box(pot,offset,.87,depth,.44,.33,.39);
        box(pot,offset,1.04,depth,.5,.085,.44);
        for(let stem=-1;stem<=1;stem++){
          const height=1.2+((seed+index*7+stem*13)&3)*.054;
          const spot=offset+stem*.15;
          part(1,stem===0?0x82b551:0x368357,spot,height-.11,depth,.33,.36,.37);
          part(1,[0xffc23e,0xff7391,0xfff2c8][(seed+index+4)%3],spot,height+.07,depth+.09,.169,.156,.18);
        }
      }
      stats.gardens++;
      if(!apartment)break;
    }
    if(!apartment && max.z-min.z>3.6){
      if(!sides.has(geo)){
        const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({side:T.DoubleSide}));
        const ray=new T.Raycaster(),panels=[];
        for(const sign of [-1,1]){
          const center=(min.z+max.z)*.5;
          const checks=[];
          ray.ray.direction.set(-sign,0,0);
          for(const height of [1.1,1.86,2.46])for(const offset of [-1.15,0,1.15]){
            ray.ray.origin.set(sign>0?max.x+1:min.x-1,height,center+offset);
            const hit=ray.intersectObject(mesh,false)[0];
            if(hit&&Math.abs(hit.face.normal.x)>.98)checks.push(hit.point.x);
          }
          if(checks.length===9&&Math.max(...checks)-Math.min(...checks)<.12)
            panels.push({center,sign,wall:sign>0?Math.max(...checks):Math.min(...checks)});
        }
        sides.set(geo,panels);
        mesh.material.dispose();
      }
      for(const {center,sign,wall} of sides.get(geo)){
        if(!fits(wall+sign*.21,.83,center-1.32,.56,1.94,2.64))continue;
        const frameX=wall+sign*.11;
        box(ink,wall+sign*.053,1.84,center,.12,1.57,2.36);
        box(0x769297,frameX,1.86,center,.08,1.34,2.2);
        for(const offset of [-1,-.5,0,.5,1])box(cedar,wall+sign*.16,1.86,center+offset*1.12,.08,1.4,.058);
        box(cedar,wall+sign*.16,2.12,center,.09,.066,2.23);
        box(0x44575a,wall+sign*.23,2.67,center,.54,.105,2.62);
        box(cedar,wall+sign*.22,1.1,center,.48,.28,2.24);
        for(let plant=0;plant<7;plant++){
          const along=center+(plant-3)*.304;
          part(1,plant%2?0x558147:0x7bae58,wall+sign*.34,1.31,along,.42,.33,.51);
          part(1,(plant+seed)%2?0xffbf50:0xff7766,wall+sign*.44,1.44,along,.148,.16,.16);
        }
        stats.planters++;
      }
    }
    if (parts.length) groups.push({house,position:house.getWorldPosition(new T.Vector3()),parts});
  }
  stats.buildings=groups.length;
  // Three compact GPU streams for the entire planet. Static matrices are
  // uploaded only when the visible building set changes.
  const solid = new T.MeshLambertMaterial({name:'SunnyStreetTrim'});
  const labels = new T.MeshLambertMaterial({name:'SunnyShopNames',map:shopAtlas()});
  labels.onBeforeCompile = shader=>{
    shader.vertexShader='attribute vec2 labelOffset;\n'+shader.vertexShader.replace('#include <uv_vertex>',
      '#include <uv_vertex>\nvMapUv = labelOffset + vMapUv * vec2(0.24609375,0.09375);');
  };
  const sizes=[0,0,0];
  groups.forEach(g=>g.parts.forEach(p=>sizes[p.type]++));
  const offsets=new T.InstancedBufferAttribute(new Float32Array(2*sizes[2]),2).setUsage(T.DynamicDrawUsage);
  const plane=new T.PlaneGeometry(); plane.setAttribute('labelOffset',offsets);
  const batches=[new T.BoxGeometry(),new T.IcosahedronGeometry(.5,0),plane].map((geometry,i)=>{
    const mesh=new T.InstancedMesh(geometry,i===2 ? labels : solid,sizes[i]);
    mesh.name='SunnyFrontage_'+i; mesh.userData.japanDressingBatch=true;
    mesh.frustumCulled=false; mesh.receiveShadow=true;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); mesh.count=0; mesh.visible=false;
    root.add(mesh); return mesh;
  });
  const color=new T.Color();
  let next=0, previous;
  const volume=new T.Frustum(),projection=new T.Matrix4(),boundsProbe=new T.Sphere(),lastRotation=new T.Quaternion();
  function update(cameraPosition,overview=false,now=performance.now(),camera=null) {
    if (now<next && previous===overview && (!camera||Math.abs(lastRotation.dot(camera.quaternion))>.998)) return;
    next=now+120; previous=overview;
    if(camera){
      lastRotation.copy(camera.quaternion);
      volume.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    }
    let changed=false;
    for (const g of groups) {
      const limit=(mobile?125:195)+(g.on?12:0);
      boundsProbe.center.copy(g.position);
      boundsProbe.radius=42;
      const on=!overview && g.house.visible && g.position.distanceToSquared(cameraPosition)<limit*limit && (!camera||volume.intersectsSphere(boundsProbe));
      if (on!==g.on) { changed=true; g.on=on; }
    }
    if (!changed) return;
    stats.visible=0;
    for (const mesh of batches) mesh.count=0;
    for (const g of groups) if (g.on) {
      stats.visible++;
      for (const p of g.parts) {
        const mesh=batches[p.type], i=mesh.count++;
        mesh.setMatrixAt(i,p.matrix);
        if (p.type===2) offsets.setXY(i,(p.color%4)*.25+2/1024,1-((p.color>>2)+1)*.125+16/1024);
        else mesh.setColorAt(i,color.setHex(p.color));
      }
    }
    for (const mesh of batches) {
      mesh.visible=mesh.count>0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0,mesh.count*16);
      mesh.instanceMatrix.needsUpdate=true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate=true;
      else offsets.needsUpdate=true;
    }
  }
  function dispose() {
    root.removeFromParent();
    for (const mesh of batches) { mesh.dispose(); mesh.geometry.dispose(); }
    labels.map.dispose(); labels.dispose(); solid.dispose();
  }
  // Wire endpoints reference placement indices (not building IDs).
  const remap=[], placements=[];
  layout.placements.forEach((p,i)=>{
    if (!replaced.has(p)) { remap[i]=placements.length; placements.push(p); }
  });
  const wires=layout.wires?.map(w=>w.kind==='span' ?
    {...w,poles:w.poles.map(i=>remap[i])} : {...w,pole:remap[w.pole]});
  const poleConnections=layout.poleConnections?.map(p=>({...p,placement:remap[p.placement]}));
  return {root,stats,update,dispose,layout:{...layout,placements,wires,poleConnections}};
}
