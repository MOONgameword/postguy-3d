import * as T from 'three';
import {excludeBlendedGrass} from './outline-mask.js?v=20261027-v2';
import { lakeMetric } from './lakeside.js?v=20261027-water-mask-v2';
import { TURF_GLSL } from './surface-materials.js?v=petal1';

export const GRASS_TEXTURE_URL = './assets/trees/grass-cards-v1-512.png';

// Alpha silhouette from the supplied TGA, with no FBX or solid grass geometry.
export function createGrassCards(texture = null, turf = null) {
  if (texture) {
    texture.colorSpace = T.NoColorSpace;
    texture.wrapS = texture.wrapT = T.ClampToEdgeWrapping;
    texture.minFilter = T.LinearMipmapLinearFilter;
    texture.magFilter = T.LinearFilter;
    texture.generateMipmaps = true; texture.needsUpdate = true;
  }
  function cards(count) {
    const positions=[],uvs=[],normals=[],colors=[];
    const bottom=new T.Color('#8eae55'),top=new T.Color('#d8e992');
    for(let n=0;n<count;n++) {
      const angle=[0,1.20,2.19][n],dx=Math.cos(angle),dz=Math.sin(angle);
      for(const i of [0,1,2,0,2,3]) {
        const [x,y,u,v]=[[-.93,0,0,0],[.93,0,1,0],[.93,1.2705,1,.69],[-.93,1.2705,0,.69]][i];
        positions.push(x*dx,y*[1,.83,1.13][n],x*dz);uvs.push(n===1?1-u:u,v);
        // Upward-biased normals blend the cards into the turf under sunlight.
        normals.push(0,1,0);
        colors.push(...(y===0?bottom:top).toArray());
      }
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
    g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.computeBoundingBox();g.computeBoundingSphere();return g;
  }
  const material=new T.MeshStandardMaterial({name:'MeadowAlphaCards',roughness:1,metalness:0,map:texture,
    color:0xffffff,vertexColors:!turf,side:T.DoubleSide,transparent:true,
    alphaTest:.08,depthWrite:true,forceSinglePass:true});
  material.onBeforeCompile = shader => {
    // Both faces use the ground-facing normal, including on instanced cards.
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal=normalize(vNormal);');
    if (!turf) return;
    Object.assign(shader.uniforms,{turfBase:{value:turf.base},turfNap:{value:turf.nap}});
    shader.vertexShader='varying vec3 grassGroundPosition; varying float grassHeight;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      vec4 groundVertex=vec4(position.x,0.,position.z,1.);
      #ifdef USE_INSTANCING
        groundVertex=instanceMatrix*groundVertex;
      #endif
      grassGroundPosition=(modelMatrix*groundVertex).xyz;
      grassHeight=uv.y/.69;
    `);
    shader.fragmentShader='varying vec3 grassGroundPosition; varying float grassHeight; uniform sampler2D turfBase; uniform sampler2D turfNap;\n'+TURF_GLSL+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',`
      diffuseColor.a*=smoothstep(0.,.10,grassHeight);
      #include <alphatest_fragment>
      // Same world mapping, palette and grain as City_Grass, sampled at the root.
      vec3 gp=grassGroundPosition;
      vec3 w=pow(abs(normalize(gp)),vec3(4.)); w/=dot(w,vec3(1.));
      vec3 sp=gp/14.;
      vec3 albedo=texture2D(turfBase,sp.yz).rgb*w.x+texture2D(turfBase,sp.xz).rgb*w.y+texture2D(turfBase,sp.xy).rgb*w.z;
      float tone=meadowTone(gp,albedo);
      float grain=texture2D(turfNap,sp.yz).r*w.x+texture2D(turfNap,sp.xz).r*w.y+texture2D(turfNap,sp.xy).r*w.z;
      vec3 turf=turfColor(tone);
      vec3 groundColor=turf*turfGrainFactor(grain);
      vec3 bladeMid=turf*vec3(.86,.95,.92);
      vec3 bladeTip=turfColor(min(1.,tone+.21))*vec3(1.14,1.08,1.04)+vec3(.033,.025,.009);
      vec3 blade=mix(groundColor,bladeMid,smoothstep(.04,.29,grassHeight));
      diffuseColor.rgb=mix(blade,bladeTip,smoothstep(.26,.89,grassHeight));
    `);
  };
  material.customProgramCacheKey=()=> `grass-ground-blend-v11-${!!turf}`;
  return {geometry:cards(3),farGeometry:cards(2),material};
}

const CELL = 48;
const key = (x, y, z) => `${x},${y},${z}`;
const smooth = (a, b, x) => T.MathUtils.smoothstep(x, a, b);

// Sample the final terrain triangles, so roots follow both the hills and lake cut.
// Keep only positions; a fixed-size set of GPU instances draws the nearby region.
export function scatterMeadow(planet, allowed = () => true) {
  planet.updateWorldMatrix(true, false);
  const geo = planet.geometry, pos = geo.attributes.position, bins = new Map();
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
  const ab = new T.Vector3(), ac = new T.Vector3(), n = new T.Vector3(), p = new T.Vector3(), up = new T.Vector3();
  let seed = 291201, count = 0, flowers = 0;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const read = (v, i) => v.fromBufferAttribute(pos, geo.index ? geo.index.getX(i) : i).applyMatrix4(planet.matrixWorld);
  for (let i = 0; i < (geo.index?.count ?? pos.count); i += 3) {
    read(a, i); read(b, i + 1); read(c, i + 2);
    n.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a));
    const area = n.length() * .5; n.normalize();
    up.copy(a).add(b).add(c).normalize();
    if (Math.abs(n.dot(up)) < .86) continue;
    const attempts = Math.floor(area * 1.4 + random());
    for (let j = 0; j < attempts; j++) {
      const u = Math.sqrt(random()), v = random();
      p.copy(a).multiplyScalar(1 - u).addScaledVector(b, u * (1 - v)).addScaledVector(c, u * v);
      const patch = .5 + .5 * Math.sin(p.x * .057 + Math.sin(p.z * .034) * 2) * Math.cos(p.y * .051 - p.z * .027);
      if (random() > .45 + .55 * patch || lakeMetric(p) < 1.13) continue;
      up.copy(p).normalize();
      if (!allowed(p, up)) continue;
      const patchWave=Math.sin(p.x*.31+p.z*.18)*Math.cos(p.z*.25-p.y*.22);
      const flower=random()<.032+.205*smooth(.15,.84,patchWave)+.056*smooth(.5,.91,patch);
      const k = key(Math.floor(p.x / CELL), Math.floor(p.y / CELL), Math.floor(p.z / CELL));
      if (!bins.has(k)) bins.set(k, []);
      bins.get(k).push(p.x, p.y, p.z, random(), flower ? 1 : 0);
      count++; if (flower) flowers++;
    }
  }
  for (const [k, values] of bins) bins.set(k, new Float32Array(values));
  const cellRecords = [];
  for (const [cellKey, data] of bins) {
    const [x,y,z] = cellKey.split(',').map(Number);
    cellRecords.push({ data, center: new T.Vector3((x + .5) * CELL, (y + .5) * CELL, (z + .5) * CELL) });
  }
  return { bins, cellRecords, stats: { roots: count, flowers, cells: bins.size } };
}

function meadowAtlas(){
  const canvas=document.createElement('canvas');
  canvas.width=768;canvas.height=128;
  const brush=canvas.getContext('2d');
  const petals=['#fffef6','#ffca45','#ff91a5','#aaa0ff','#79cdfc'];
  for(let index=0;index<6;index++){
    brush.save();
    brush.translate(index*128+64,64);
    if(index===5){
      const fluff=brush.createRadialGradient(0,0,2,0,0,54);
      fluff.addColorStop(0,'#ffe6a9');
      fluff.addColorStop(.5,'#fffcedbd');
      fluff.addColorStop(1,'#fffce900');
      brush.fillStyle=fluff;
      brush.fillRect(-64,-64,128,128);
      for(let ray=0;ray<108;ray++){
        const size=18+35*((ray*.381966)%1);
        brush.rotate(2.39996);
        brush.strokeStyle='#fffbeaab';brush.lineWidth=1.6;
        brush.beginPath();brush.moveTo(0,0);brush.lineTo(0,size);brush.stroke();
        brush.strokeStyle='#fffef6';brush.lineWidth=2.25;
        brush.beginPath();brush.moveTo(-4,size+5);brush.lineTo(0,size);brush.lineTo(4,size+5);brush.stroke();
      }
    }else{
      const count=[11,9,6,5,5][index];
      for(let petal=0;petal<count;petal++){
        brush.rotate(Math.PI*2/count);
        const tint=brush.createLinearGradient(0,6,0,55);
        tint.addColorStop(0,index===0?'#ffdd95':'#fff1d9');
        tint.addColorStop(.65,petals[index]);
        tint.addColorStop(1,index===0?'#ffffff':petals[index]);
        brush.fillStyle=tint;
        brush.beginPath();brush.ellipse(0,29,index>1?19:10,26,.1,0,Math.PI*2);brush.fill();
      }
      brush.fillStyle=index===1?'#a75b28':'#ffad2e';
      brush.beginPath();brush.arc(0,0,15,0,Math.PI*2);brush.fill();
      brush.fillStyle='#ffe975';
      brush.beginPath();brush.arc(-2,-3,10,0,Math.PI*2);brush.fill();
    }
    brush.restore();
  }
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  return texture;
}

function stemGeometry() {
  const positions=[],colors=[];
  const dark=new T.Color('#4b7942'),light=new T.Color('#96b66a');
  for(let j=0;j<2;j++) {
    const angle=j*2.399,dx=Math.cos(angle),dz=Math.sin(angle),w=.055,h=1.38;
    for(const i of [0,1,2,0,2,3]) {
      const [x,y]=[[-w,0],[w,0],[w,h],[-w,h]][i];
      positions.push(dx*x,y,dz*x);colors.push(...dark.clone().lerp(light,y/h).toArray());
    }
  }
  for(const sign of [-1,1]){
    const base=sign>0?.41:.65;
    for(const [px,py,pz] of [[0,0,0],[.24,.09,.15],[.5,.32,0],[0,0,0],[.5,.32,0],[.26,.09,-.11]]){
      positions.push(sign*px,base+py,pz);
      colors.push(...light.toArray());
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals(); return geo;
}

export function treeGardens(scene,city,allowed){
  const foliage=[],object=new T.Object3D(),axis=new T.Vector3(0,1,0);
  const lateral=new T.Vector3(),center=new T.Vector3(),normal=new T.Vector3();
  city.traverse(tree=>{
    if(!tree.userData.stylizedTree)return;
    tree.getWorldPosition(center);
    normal.copy(center).normalize();
    const turns=mobileHash(center);
    for(let cluster=0;cluster<3;cluster++){
      lateral.set(1,0,0).applyQuaternion(tree.getWorldQuaternion(object.quaternion));
      lateral.applyAxisAngle(normal,turns+cluster*2.35);
      const point=center.clone().addScaledVector(lateral,3.6+cluster*.63);
      if(!allowed(point.clone().normalize()))continue;
      for(let leaf=0;leaf<5;leaf++){
        const radius=1.25+Math.sin(turns+leaf*2)*.5;
        object.position.copy(point).addScaledVector(normal,.35+radius*.2).addScaledVector(lateral,(leaf-2)*.81);
        object.quaternion.setFromUnitVectors(axis,normal);
        object.scale.set(radius*1.15,radius,radius*1.1);
        object.updateMatrix();
        foliage.push({matrix:object.matrix.clone(),center:point,color:[0x337358,0x568f48,0x86ad50,0x4b9161,0x80ac48][leaf]});
      }
    }
  });
  function mobileHash(point){return point.x*.31+point.z*.51;}
  const mesh=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),new T.MeshLambertMaterial({flatShading:true}),foliage.length);
  mesh.count=0;mesh.frustumCulled=false;mesh.receiveShadow=true;
  scene.add(mesh);
  const previous=new T.Vector3(Infinity,0,0),tint=new T.Color();
  return (focus,overview)=>{
    mesh.visible=!overview;
    if(overview||previous.distanceToSquared(focus)<64)return;
    previous.copy(focus);
    mesh.count=0;
    for(const part of foliage){
      if(part.center.distanceToSquared(focus)>170**2)continue;
      mesh.setMatrixAt(mesh.count,part.matrix);
      mesh.setColorAt(mesh.count++,tint.setHex(part.color));
    }
    mesh.instanceMatrix.needsUpdate=true;
    if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  };
}

export function createMeadowPlants(scene, field, { mobile = false, model = createGrassCards() } = {}) {
  // Two concentric rings around the focus, both cut by each root's true distance,
  // so the loaded patch is a circle rather than the outline of the 48-unit
  // storage cells. Dense three-card tufts fill nearRange, then thin out smoothly
  // into sparse two-card tufts that fade to nothing at `range`.
  const nearRange = mobile ? 58 : 74;
  const range = nearRange * 2;
  const densityKeep = model ? .7 : 1;
  const farRatio = .15 / densityKeep;
  const capacity = model ? (mobile ? 6800 : 16000) : (mobile ? 28000 : 64000);
  const farCapacity = model ? (mobile ? 4000 : 10000) : 0;
  const uniforms = { meadowTime: { value: 0 }, meadowFocus: { value: new T.Vector3() }, meadowRange: { value: range } };
  function material(flower = false, base = null) {
    const mat = base || (flower ? new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide })
      : new T.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: T.DoubleSide }));
    const baseCompile = mat.onBeforeCompile;
    const baseKey = mat.customProgramCacheKey();
    mat.onBeforeCompile = shader => {
      baseCompile.call(mat, shader);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = 'uniform float meadowTime; uniform float meadowRange; uniform vec3 meadowFocus;\n' + (base ? TURF_GLSL : '') + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
        vec3 transformed = vec3(position);
        vec3 root = (modelMatrix * instanceMatrix * vec4(0.,0.,0.,1.)).xyz;
        float growth = 1. - smoothstep(meadowRange - 28., meadowRange, distance(root, meadowFocus));
        transformed *= growth;
        // Regional height: short cropped lawn in some zones, tall tufts in others.
        ${base ? 'transformed.y *= mix(.66, 1.66, meadowTall(root));' : ''}
        // Project the same breeze onto each tuft's randomly rotated tangent frame.
        float gust=.06+.135*sin(dot(root,vec3(.109,.047,.076))-meadowTime*1.43)
                        +.032*sin(dot(root,vec3(-.22,.16,.27))-meadowTime*2.61);
        vec3 breeze=vec3(.82,.29,.49)*gust;
        vec2 sway=vec2(dot(normalize(instanceMatrix[0].xyz),breeze),dot(normalize(instanceMatrix[2].xyz),breeze));
        transformed.xz+=sway*transformed.y;
      `);
      if (flower) shader.vertexShader = 'attribute float species;\n'+shader.vertexShader.replace('#include <uv_vertex>',
        '#include <uv_vertex>\n vMapUv.x=(species+vMapUv.x)/6.;').replace('#include <project_vertex>', `
        float size = length(instanceMatrix[0].xyz);
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(vec3(sway.x,1.,sway.y)*1.38*growth,1.);
        mvPosition.xy += position.xy * size * growth * (species>4.5 ? 1.21 : .90);
        gl_Position = projectionMatrix * mvPosition;
      `);
    };
    mat.customProgramCacheKey = () => `meadow-ground-v6-${flower}-${baseKey}`;
    return mat;
  }
  const grassGeometry = model.geometry;
  const grassMaterial = material(false, model.material);
  excludeBlendedGrass(grassMaterial);
  const grass = new T.InstancedMesh(grassGeometry, grassMaterial, capacity);
  const farGrass = model?.farGeometry ? new T.InstancedMesh(model.farGeometry, grassMaterial, farCapacity) : null;
  const stems = new T.InstancedMesh(stemGeometry(), material(), Math.ceil(capacity * .19));
  const flowerGeometry=new T.PlaneGeometry(.94,.94);
  const species=new T.InstancedBufferAttribute(new Float32Array(stems.instanceMatrix.count),1);
  flowerGeometry.setAttribute('species',species);
  const petals=material(true);
  petals.map=meadowAtlas();
  petals.alphaTest=.31;
  const blooms = new T.InstancedMesh(flowerGeometry,petals,stems.instanceMatrix.count);
  excludeBlendedGrass(stems.material);
  excludeBlendedGrass(blooms.material);
  const renderMeshes = [[grass, 'MeadowBlades'], ...(farGrass ? [[farGrass, 'MeadowFarBlades']] : []), [stems, 'MeadowStems'], [blooms, 'MeadowWildflowers']];
  for (const [mesh, name] of renderMeshes) {
    mesh.name = name; mesh.count = 0; mesh.frustumCulled = false;
    mesh.castShadow = false; mesh.receiveShadow = name === 'MeadowBlades' || name === 'MeadowFarBlades';
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); scene.add(mesh);
  }
  const last = new T.Vector3(Infinity, 0, 0), p = new T.Vector3(), up = new T.Vector3(), scale = new T.Vector3();
  const cellRecords = field.cellRecords || [...field.bins].map(([cellKey, data]) => {
    const [x,y,z] = cellKey.split(',').map(Number);
    return { data, center: new T.Vector3((x + .5) * CELL, (y + .5) * CELL, (z + .5) * CELL) };
  });
  const q = new T.Quaternion(), yaw = new T.Quaternion(), axis = new T.Vector3(0, 1, 0), matrix = new T.Matrix4();
  // Candidate pool: which cell array + offset each kept root came from. Keys pack
  // distance and pool index so an overflowing ring can be trimmed to its nearest
  // roots with one native numeric sort, keeping the edge circular.
  const poolSize = (capacity + farCapacity) * 3;
  const poolData = new Array(poolSize), poolOffset = new Int32Array(poolSize);
  const nearKeys = new Float64Array(poolSize), farKeys = new Float64Array(poolSize);
  const INDEX_BITS = 2 ** 22;
  const cellReach = range + CELL * .87;

  // Density relative to the stored roots: full inside 75% of nearRange, easing
  // down to farRatio at nearRange, then linearly to zero at range.
  function keepAt(d) {
    if (d <= nearRange) return 1 + (farRatio - 1) * smooth(nearRange * .75, nearRange, d);
    return farRatio * (1 - smooth(nearRange, range, d));
  }

  // Cache only recently visited cells. Roots are immutable; wind is entirely GPU-side.
  const slots=mobile?32768:65536,transforms=new Float32Array(slots*16),tags=new Uint32Array(slots);
  const cellIds=new WeakMap();let serial=0;
  for(const {data} of cellRecords){cellIds.set(data,serial+1);serial+=data.length/5;}
  function place(mesh, index, data, offset) {
    const id=cellIds.get(data)+offset/5,slot=id&(slots-1),start=slot*16;
    if(tags[slot]===id){
      matrix.fromArray(transforms,start);mesh.setMatrixAt(index,matrix);
      return (data[offset+3]*127.31+.37)%1;
    }
    p.fromArray(data, offset);
    const seed = (data[offset + 3]*127.31+.37)%1;
    up.copy(p).normalize(); q.setFromUnitVectors(axis, up).multiply(yaw.setFromAxisAngle(axis, seed * Math.PI * 2));
    const size = .72 + ((seed*17.37)%1) * .41;
    // Sink roots slightly so no sliver appears between blades and sloping land.
    matrix.compose(p.addScaledVector(up, -.08), q, scale.set(size, size, size));
    matrix.toArray(transforms,start);tags[slot]=id;
    mesh.setMatrixAt(index, matrix);
    return seed;
  }

  function update(time, focus) {
    uniforms.meadowTime.value = time; uniforms.meadowFocus.value.copy(focus);
    if (last.distanceToSquared(focus) < 81) return;
    last.copy(focus);
    let pool = 0, nn = 0, fn = 0;
    const rangeSq = range * range, reachSq = cellReach * cellReach;
    gather: for (let ci = 0; ci < cellRecords.length; ci++) {
      const record = cellRecords[ci];
      if (record.center.distanceToSquared(focus) > reachSq) continue;
      const data = record.data;
      for (let i = 0; i < data.length; i += 5) {
        p.fromArray(data, i);
        const distanceSq = p.distanceToSquared(focus);
        if (distanceSq > rangeSq) continue;
        const seed = data[i + 3];
        if (seed > densityKeep || (mobile && seed < .22)) continue;
        const d = Math.sqrt(distanceSq);
        const near = d <= nearRange;
        if (!near && !farGrass) continue;
        // Second, independent hash of the seed drives the distance thinning.
        const thin = (seed * 7919.37 + .13) % 1;
        if (thin >= keepAt(d)) continue;
        if (pool >= poolSize) break gather;
        poolData[pool] = data; poolOffset[pool] = i;
        const key = Math.floor(d * 64) * INDEX_BITS + pool;
        if (near) nearKeys[nn++] = key; else farKeys[fn++] = key;
        pool++;
      }
    }
    let gi = 0, fgi = 0, fi = 0;
    const emit = (keys, count, limit, mesh) => {
      const list = keys.subarray(0, count);
      if (count > limit) list.sort();
      const n = Math.min(count, limit);
      for (let k = 0; k < n; k++) {
        const index = list[k] % INDEX_BITS;
        const data = poolData[index], offset = poolOffset[index];
        const seed = place(mesh, k, data, offset);
        if (data[offset + 4] > 0 && fi < stems.instanceMatrix.count) {
          const patch=Math.sin(data[offset]*.078+data[offset+2]*.083)+Math.cos(data[offset+1]*.11-data[offset+2]*.071);
          const variety=seed<.19?5:seed<.43?0:Math.min(4,1+Math.floor((patch+2)*.995));
          matrix.scale(scale.set(1,variety===5 ? 1.44 : .78+seed*.52,1));
          stems.setMatrixAt(fi,matrix);
          blooms.setMatrixAt(fi,matrix);
          species.setX(fi++,variety);
        }
      }
      return n;
    };
    gi = emit(nearKeys, nn, capacity, grass);
    if (farGrass) fgi = emit(farKeys, fn, farCapacity, farGrass);
    poolData.fill(undefined, 0, pool);
    grass.count = gi; if (farGrass) farGrass.count = fgi; stems.count = blooms.count = fi;
    for (const mesh of [grass, farGrass, stems, blooms]) if (mesh&&mesh.count) {
      mesh.instanceMatrix.clearUpdateRanges();mesh.instanceMatrix.addUpdateRange(0,mesh.count*16);
      mesh.instanceMatrix.needsUpdate=true;
    }
    if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
    if (farGrass?.instanceColor) farGrass.instanceColor.needsUpdate = true;
    species.needsUpdate = true;
  }
  function setVisible(visible) {
    grass.visible = visible;
    if (farGrass) farGrass.visible = visible;
    stems.visible = visible; blooms.visible = visible;
  }
  return { update, setVisible, grass, farGrass, stems, blooms, stats: { ...field.stats, maxGrass: capacity + farCapacity, nearRange, range, drawCalls: farGrass ? 4 : 3 } };
}
