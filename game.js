import * as THREE from 'three';
import { createOutfitter } from './outfitter.js?v=resort1';
import {beachGarden,resortPoint} from './resort.js?v=exits1';
import {surfaceCulling} from './surface-culling.js?v=bay1';
import {cityFromAnchors} from './city-anchors.js?v=bay1';
import { createSoundscape } from './soundscape.js?v=resort1';
import {createSceneOutline} from './scene-outline.js?v=light1';
import {loadPanda, PANDA_URL} from './panda-character.js?v=20260930-28';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { createAtmosphere, createDriftingSeeds } from './atmosphere.js?v=bay1';
import { daylight } from './daylight.js?v=rail5';
import { createLakeRail } from './lake-rail.js?v=exits1';
import { decodeIdyllic, reserveTown, clearFrontages, installIdyllic, townPoint, inTown, onTownExit } from './idyllic-town.js?v=exits1';
import { installBlocks,blockPoint,plantCourts } from './districts.js?v=rail4';
import { neighborhood, sidewalkRoutes } from './neighbors.js?v=shore1';
import { installSunnyStreets } from './sunny-streets.js?v=cn1';
import { createBeachPrints } from './beach-prints.js?v=bay1';
import { decodeRoadGeometry, installRoadGeometry, installJunctionFurniture } from './road-geometry.js?v=20261014-frontage';
import { createToonVehicleFleet } from './toon-vehicles.js?v=20261026-distance-v1';
import { createTrafficLanes } from './traffic-lanes.js?v=20261013-01';
import { installBuildingRoadLayout } from './building-road-layout.js?v=20261014-frontage';
import { createLakeside, isLakeWater, lakePoint, lakePolar, lakeMetric, beachRadius, LAKE_WATER } from './lakeside.js?v=bay1';
import { reduceSceneDensity } from './scene-density.js?v=20261014-clean-sidewalk';
import { raiseGrassLevel } from './grass-level.js?v=bay1';
import { createCollisionWorld, sweepSphere, decodeFootprints } from './collision-world.js?v=town3';
import { collectDeliverySites, createDeliveryPicker } from './delivery-sites.js?v=shore1';
import { updateTaskMarker } from './task-markers.js?v=petal1';
import { navigationAxes, navigationOffset, distanceArrowRotation, renderHeadingMap } from './navigation-indicators.js?v=20261123-nav-direction-v2';
import { installSurfaceMaterials } from './surface-materials.js?v=town5';
import { createAvenue } from './avenue.js?v=exits1';
import { installFootbridges, createFootbridgeWalk, FOOTBRIDGE_URL } from './footbridges.js?v=exits1';
import { installSoftTerrain, smoothTerrainNormals } from './soft-terrain.js?v=20260929-11';
import { scatterMeadow, createMeadowPlants, createGrassCards, treeGardens, GRASS_TEXTURE_URL } from './meadow-plants.js?v=exits1';
import { decodeJapanAssets, japanMaterials, installJapanBuildings } from './japan-assets.js?v=20261026-canopy-v1';
import { decodeAuthoredTree, withLeafCards, installAuthoredTrees, TREE_LEAF_MASK_URL,
  TREE_MESH_URL, TREE_META_URL, TREE_BARK_URL, TREE_DETAIL_URL } from './authored-trees.js?v=fbx1';
import { installJapanDressing } from './japan-dressing.js?v=town3';
import { installStreetComponents } from './street-components.js?v=20261026-no-sidewalk-props-v1';
import { installFloatingStick } from './floating-stick.js?v=20260929-16';
import { updateAutoRun, installTapJump, walkOrbitDelta, installCameraDrag } from './player-controls.js?v=20261026-orbit-v2';
import { overviewDistance, updatePlanetClipping } from './planet-camera.js?v=20261008-08';
import { addCharacterOutline } from './character-outline.js?v=20261026-far-gray-v1';
import { applyObjectInk, bakeObjectInk } from './object-ink.js?v=20261026-far-gray-v1';

let meadowPlants = null;
let updateGardens;
let streetDressing = null;
let sunnyStreets=null,beachPrints=null;

/* ?pc / ?mob 强制切换手机/桌面档：headless 截图和手机档的画质差别很大
   （比如手机档城市不投影），排查画面问题时必须能指定跑哪一档。 */
const IS_MOBILE = /(\?|&)pc(&|$)/.test(location.search) ? false
  : /(\?|&)mob(&|$)/.test(location.search) ? true
  : /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(navigator.userAgent) ||
  (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 900);
const DEBUG = /(\?|&)debug/.test(location.search);
document.body.classList.toggle('mobile-ui', IS_MOBILE);
const AUTO = /(\?|&)auto/.test(location.search);
const SELFTEST = /(\?|&)selftest/.test(location.search);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

/* 星球城市是按「巨人尺度」建的：路灯 28.8 米高、马路 16 米宽、楼 30 米高，
   照真人 1.72 米放进去，人和车就成了地上的小蚂蚁。
   所以整套长度和速度都乘 S，角速度（转向、转身）保持不变——
   这样转弯半径 v/ω 和跳跃高度 v²/2g 也正好跟着放大 S 倍，手感和放大前一致。
   凡是描述城市模型本身的量（FLAT、EYE、VIEW_ARC、雾、格网分辨率）不参与缩放。 */
const S = 3;

const CFG = {
  bikeLen: 1.95 * S,
  riderHeight: 1.72 * S,
  maxSpeed: 17 * S,
  accel: 11 * S,
  brake: 22 * S,
  drag: 0.8,                    // 1/秒，与尺度无关
  steer: 2.3,                   // 弧度/秒，与尺度无关
  reachRadius: 4.2 * S,
  walkSpeed: 1.9 * S,
  runSpeed: 5.4 * S,
  jumpVel: 4.8 * S,
  gravity: 15 * S,
  footTurn: 10,                 // 弧度/秒的跟随系数，与尺度无关
  footRadius: 0.42 * S,
  mountRange: 3.4 * S,
  bikeRadius: 0.7 * S,          // 电动车的碰撞半径
  shadowSize: IS_MOBILE ? 1024 : 2048,
  shadowSpan: (IS_MOBILE ? 20 : 31) * S,
  /* 雾要淡、要远：近端往外推，远处的楼才不会一上来就被刷白。
     但远端必须压在 VIEW_ARC 之内（雾把剔除那一下跳变盖住），
     所以放雾必须连着放 VIEW_ARC，两个值一起改。 */
  fog: IS_MOBILE ? [78, 415] : [95, 495],
  maxDpr: IS_MOBILE ? 1.15 : 1.35
};

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rand = (a, b) => a + Math.random() * (b - a);

const state = {
  coin: 0, parcel: 0, lv: 1, xp: 0, xpMax: 100,
  phase: 'pickup', target: null, resident: null,
  speed: 0, tris: 0, delivered: 0, stopTime: 0,
  onBike: true,
  /* 骑手所在的球面 frame（位置 + 朝向合一），以及镜头相对朝向的偏角 */
  q: new THREE.Quaternion(), camOff: 0,
  rs: {}                                // 车流重投原因计数（?cartest 用）
};

/* ---------- renderer / scene ---------- */
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, CFG.maxDpr));
renderer.shadowMap.enabled = !/(\?|&)noshadow/.test(location.search);
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
const sceneOutline=createSceneOutline(renderer,{mobile:IS_MOBILE});
function renderScene(){sceneOutline.render(scene,camera,{overview:scenicView,reduce:reducedMotion.matches,scale:renderScale,sun,focus:focusPos(),up:fUp(focusFrame())});}

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xbcdcf2, CFG.fog[0], CFG.fog[1]);

const camera = new THREE.PerspectiveCamera(48, 1, 0.15 * S, 5200);
camera.position.set(0, 6, -10);


const hemisphere = new THREE.HemisphereLight(0xa8ccf2, 0x7f9a5e, 1.05);
const ambient = new THREE.AmbientLight(0xcfe0f7, 0.38);
scene.add(hemisphere, ambient);
const sun = new THREE.DirectionalLight(0xfff8e6, 1.3);
sun.position.set(46 * S, 86 * S, 38 * S);
sun.castShadow = true;
sun.shadow.mapSize.set(CFG.shadowSize, CFG.shadowSize);
sun.shadow.bias = -0.00018;
/* 阴影范围乘了 S，一个阴影像素覆盖的世界尺寸也跟着大 S 倍，偏移量必须一起放大 */
sun.shadow.normalBias = 0.036 * S;
sun.shadow.radius = IS_MOBILE ? 1 : 2;
const sc = sun.shadow.camera;
sc.left = -CFG.shadowSpan; sc.right = CFG.shadowSpan;
sc.top = CFG.shadowSpan; sc.bottom = -CFG.shadowSpan;
sc.near = 1; sc.far = 240 * S;
scene.add(sun, sun.target);
const atmosphere = createAtmosphere(scene, renderer, sun, hemisphere, ambient);
const lightRig=daylight(renderer,scene,sun,sceneOutline.reflections);
const updateSeeds = createDriftingSeeds(scene, IS_MOBILE ? 44 : 78);
let scenicView = new URLSearchParams(location.search).has('scenic');
document.documentElement.dataset.light = 'day';
let selectSurfaces,updateBeach;
let lakeside = null, lakeRail=null, village=null,avenue=null;
const railLookout=lakePoint(28,83,602);
let loading = true;
const sound=createSoundscape();

/* Bright anime-style palette: clean saturated colours, fresh greens, crisp contrast. */
const WASH = { sat: 1.26, contrast: 1.11, coolShadow: 0.08 };
function pastel(m) {
  const f = v => v.toFixed(4);
  m.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
       float green = smoothstep(0.015, 0.12, diffuseColor.g - max(diffuseColor.r, diffuseColor.b));
       float vegetationLight = dot(diffuseColor.rgb, vec3(0.2126,0.7152,0.0722));
       vec3 leaf = vec3(0.16, 0.42, 0.07) * (0.6 + vegetationLight * 1.5);
       diffuseColor.rgb = mix(diffuseColor.rgb, leaf, green * 0.35);
       float wg = dot(diffuseColor.rgb, vec3(0.299,0.587,0.114));
       diffuseColor.rgb = mix(vec3(wg), diffuseColor.rgb, ${f(WASH.sat)});
       diffuseColor.rgb = (diffuseColor.rgb - 0.5) * ${f(WASH.contrast)} + 0.5;
       diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.86,0.94,1.12), ${f(WASH.coolShadow)} * (1.0 - wg));
       diffuseColor.rgb = clamp(diffuseColor.rgb, 0.0, 1.0);`);
  };
  m.customProgramCacheKey = () => 'anime-vivid-v2';
  return m;
}

/* 同一个源材质只转换一次：星球城市有 3000 多个 mesh，每个都新建一份
   MeshToonMaterial 会编译出几千个 program、拖垮启动。
   palette 模式针对「一格一个纯色」的调色板图集：必须用 NearestFilter，
   线性插值会把相邻色格糊在一起，模型上会出现莫名的杂色条纹。 */
/* 模型里 City_Road 的底色是 #131417——亮度只有 7%，比沥青该有的灰暗得多。
   赛璐璐再往上加对比（暗部乘 0.7、(c-0.5)*1.06+0.5），整条马路就压成一片死黑，
   紧贴着饱和的绿草，看着像地上破了个洞。这里把这几个过暗的地表色抬到正常灰度。 */
const CITY_TINT = {
  City_Road: 0x5c5f66, City_RoadLine: 0xf4f0e4, City_Sidewalk: 0xc6c8ca,
  City_Curb: 0xdedcd6, City_Grass: 0x6fa84a, City_Meadow: 0x88b85a,
  City_Rock: 0xaaa9a2,
};

const toonCache = new Map();
function toonMat(m, opts) {
  const src = opts.map || (m && m.map) || null;
  const key = (m ? m.uuid : '-') + '|' + (src ? src.uuid : '-') + (opts.palette ? '|p' : '');
  let out = toonCache.get(key);
  if (out) return out;
  if (src) {
    src.colorSpace = THREE.SRGBColorSpace;
    if (opts.palette) {
      src.magFilter = src.minFilter = THREE.NearestFilter;
      src.generateMipmaps = false;
      src.anisotropy = 1;
    } else {
      src.anisotropy = IS_MOBILE ? 2 : 4;
    }
    src.needsUpdate = true;
  }
  out = pastel(new THREE.MeshLambertMaterial({
    name: (m && m.name) || '',
    /* 有贴图的（Bld / Street / 树石草）颜色全在调色板图上，底色刷白；
       没贴图的（City_Road / City_Grass / City_Curb…）颜色只存在 material.color 里，
       刷白就会变成一整片惨白的地面，必须原样保留。 */
    color: src ? 0xffffff
      : CITY_TINT[(m && m.name) || ''] !== undefined ? CITY_TINT[m.name]
        : (m && m.color ? m.color.getHex() : 0xffffff),
    map: src
  }));
  toonCache.set(key, out);
  return out;
}

function toonify(root, opts = {}) {
  root.traverse(o => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const out = mats.map(m => toonMat(m, opts));
    o.material = out.length === 1 ? out[0] : out;
    o.castShadow = opts.castShadow !== false;
    o.receiveShadow = true;
  });
}

/* ---------- 描边（反向壳 / inverted hull） ---------- */
const OUTLINE = /(?:\?|&)outline(?:&|$)/.test(location.search);
const OBJECT_INK = /(?:\?|&)line(?:&|$)/.test(location.search);
const OUTLINE_MUL = parseFloat((location.search.match(/[?&]lw=([\d.]+)/) || [])[1]) || 1;
const OUTLINE_COLOR = 0x000000;
const outlineMats = new Map();
function outlineMaterial(thickness) {
  const w = Math.max(0.0004, thickness);
  const key = w.toFixed(5);
  if (outlineMats.has(key)) return outlineMats.get(key);
  const m = new THREE.MeshBasicMaterial({ color: OUTLINE_COLOR, side: THREE.BackSide, fog: true });
  m.onBeforeCompile = shader => {
    shader.uniforms.outlineFarColor = { value: new THREE.Color(0x454b50) };
    shader.vertexShader = 'attribute vec3 aHull; varying float vHullDistance;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n\ttransformed += aHull * ' + Number(key).toFixed(6) + ';');
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvHullDistance=max(0.,-mvPosition.z);');
    shader.fragmentShader = 'varying float vHullDistance; uniform vec3 outlineFarColor;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <output_fragment>', 'float hullDistanceMix=smoothstep(35.,260.,vHullDistance);\nvec3 hullColor=mix(vec3(0.0),outlineFarColor,hullDistanceMix);\ndiffuseColor.rgb=hullColor;\n#include <output_fragment>');
  };
  m.customProgramCacheKey = () => 'outline' + key;
  outlineMats.set(key, m);
  return m;
}

/* 低多边形模型的法线是分面的，直接沿法线挤会让每个面各自飞出去、棱角处露出缝。
   这里按顶点位置把法线焊接平均一次，存成 aHull 属性，壳体才是连续的。 */
function bakeHullNormals(geo) {
  if (geo.attributes.aHull) return;
  const pos = geo.attributes.position, nrm = geo.attributes.normal;
  if (!pos || !nrm) return;
  const n = pos.count;
  const out = new Float32Array(n * 3);
  const sums = new Map();
  const keys = new Array(n);
  const Q = 1000;
  for (let i = 0; i < n; i++) {
    const k = (Math.round(pos.getX(i) * Q) * 73856093 ^ Math.round(pos.getY(i) * Q) * 19349663 ^
      Math.round(pos.getZ(i) * Q) * 83492791) | 0;
    keys[i] = k;
    let s = sums.get(k);
    if (!s) sums.set(k, s = [0, 0, 0]);
    s[0] += nrm.getX(i); s[1] += nrm.getY(i); s[2] += nrm.getZ(i);
  }
  for (let i = 0; i < n; i++) {
    const s = sums.get(keys[i]);
    let x = s[0], y = s[1], z = s[2];
    const len = Math.hypot(x, y, z);
    if (len < 1e-6) { x = nrm.getX(i); y = nrm.getY(i); z = nrm.getZ(i); }
    else { x /= len; y /= len; z /= len; }
    out[i * 3] = x; out[i * 3 + 1] = y; out[i * 3 + 2] = z;
  }
  geo.setAttribute('aHull', new THREE.BufferAttribute(out, 3));
}

const vScale = new THREE.Vector3();
function addOutline(root, world = 0.03, force = false) {
  if (!OUTLINE) return;
  const list = [];
  root.traverse(o => { if (o.isMesh && !o.userData.__outline && !o.userData.surfaceInk) list.push(o); });
  for (const o of list) {
    if (!o.geometry || !o.geometry.attributes.normal) continue;
    bakeHullNormals(o.geometry);
    if (!o.geometry.attributes.aHull) continue;
    o.getWorldScale(vScale);
    const avg = (Math.abs(vScale.x) + Math.abs(vScale.y) + Math.abs(vScale.z)) / 3 || 1;
    const mat = outlineMaterial(world * OUTLINE_MUL / avg);
    let shell;
    if (o.isSkinnedMesh) {
      shell = new THREE.SkinnedMesh(o.geometry, mat);
      shell.bind(o.skeleton, o.bindMatrix);
      shell.frustumCulled = false;
    } else {
      shell = new THREE.Mesh(o.geometry, mat);
    }
    shell.userData.__outline = true;
    shell.renderOrder = -1;
    shell.castShadow = false;
    shell.receiveShadow = false;
    o.add(shell);
  }
}

/* ---------- 顶点色道具（车 / 树共享一个卡通材质） ---------- */
const VC_MAT = pastel(new THREE.MeshLambertMaterial({ vertexColors: true }));
function paint(geo, hex) {
  const c = new THREE.Color(hex), n = geo.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}
function pbox(w, h, d, x, y, z, hex) {
  const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return paint(g, hex);
}
function pcyl(rt, rb, h, seg, x, y, z, hex, rz) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z); return paint(g, hex);
}
function psphere(r, x, y, z, hex, squash) {
  const g = new THREE.SphereGeometry(r, 9, 7);
  if (squash) g.scale(1, squash, 1);
  g.translate(x, y, z); return paint(g, hex);
}
function mergeParts(parts) {
  const g = BufferGeometryUtils.mergeGeometries(parts, false);
  parts.forEach(p => p.dispose());
  return g;
}

/* ---------- User-authored Toon Vehicles collection ---------- */
const carVariants=[];
let CAR_MAT=VC_MAT,carFleet=null;
const CAR_SCALE=1.3;
function carGeo(){return carFleet.next();}

/* frame -> 世界矩阵（把道具几何体烘到球面上） */
const _fmP = new THREE.Vector3(), _fmS = new THREE.Vector3(1, 1, 1);
function frameMatrix(q, h, out) {
  framePos(q, h, _fmP);
  return out.compose(_fmP, q, _fmS.setScalar(CAR_SCALE));
}

/* ---------- 路边停靠车辆（合并成一个静态网格） ---------- */
function placeParked(n) {
  const geos = [], placed = [];
  const q = new THREE.Quaternion(), back = new THREE.Quaternion();
  const m = new THREE.Matrix4(), pos = new THREE.Vector3();
  for (let i = 0, tries = 0; i < n && tries < n * 14; tries++) {
    const lane=trafficLanes.lanes[(Math.random()*trafficLanes.lanes.length)|0];
    const cursor={path:lane.id,distance:25+Math.random()*(lane.length-50),choice:0};
    trafficLanes.sample(cursor,pos,q);
    // Park across the planet so every authored model has a safe space.
    const right=fRight(q,new THREE.Vector3()),forward=fFwd(q,new THREE.Vector3());
    pos.addScaledVector(right,lane.half+11-lane.offset).normalize();
    frameFromDir(pos,forward,q);
    if (!onFlatRoad(q) || driveAt(q,0)) continue;
    back.copy(q);
    turn(back, Math.PI);
    if (!dirClear(q, 3.4 * S, 1.1 * S) || !dirClear(back, 3.4 * S, 1.1 * S)) continue;
    framePos(q, 0, pos);
    if (onTownExit(pos,7)||placed.some(p => p.distanceTo(pos) < 6 * S)) continue;
    placed.push(pos.clone());
    const g = carGeo().clone();
    g.applyMatrix4(frameMatrix(q, 0, m));
    geos.push(g);
    stampOcc(q, 1.1 * S);
    i++;
  }
  if (DEBUG) console.info("Toon parked cars:", JSON.stringify({placed:placed.length,requested:n,models:geos.map(g=>g.userData.vehicleName)}));
  if (!geos.length) return;
  const mesh = new THREE.Mesh(mergeParts(geos), CAR_MAT);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name="ToonVehicles_Parked";
  scene.add(mesh);
}

/* ---------- 路上车流 ---------- */
const traffic = [];
const CAR_SPEED = 6.5 * S;
let trafficLanes=null;
const LANE_R=1.6*S;
const _scPos=new THREE.Vector3(),_scNear=new THREE.Vector3();
const _carUp=new THREE.Vector3(),_carRight=new THREE.Vector3(),_carForward=new THREE.Vector3(),_carProbe=new THREE.Vector3();
let carBlockReason='';
function carBodyClear(q,halfWidth=4.5,halfLength=9) {
  fUp(q,_carUp);fRight(q,_carRight);fFwd(q,_carForward);
  for(const x of [-halfWidth,0,halfWidth]) for(const z of [-halfLength,0,halfLength]) {
    _carProbe.copy(_carUp).multiplyScalar(602).addScaledVector(_carRight,x).addScaledVector(_carForward,z).normalize();
    if(!driveDir(_carProbe)){carBlockReason='surface';return false;}
    if(collisionWorld?.blocked(_carProbe,.4)){carBlockReason=DEBUG?collisionWorld.explain(_carProbe,.4).join(','):'obstacle';return false;}
  }
  return true;
}
function spawnCar(c,nearQ,why) {
  state.carResp=(state.carResp||0)+1;
  if(why) state.rs[why]=(state.rs[why]||0)+1;
  if(nearQ) framePos(nearQ,0,_scNear);
  for(let i=0;i<240;i++) {
    const lane=trafficLanes.lanes[(Math.random()*trafficLanes.lanes.length)|0];
    const nav={path:lane.id,distance:12+Math.random()*(lane.length-24),choice:(Math.random()*1000)|0};
    trafficLanes.sample(nav,_scPos,c.q);
    const distance=_scPos.distanceTo(_scNear);
    if(nearQ&&(distance<45||distance>310)) continue;
    if(!carBodyClear(c.q)) continue;
    if(traffic.some(o=>o!==c&&o.alive&&o.mesh.position.distanceTo(_scPos)<26)) continue;
    c.mesh.geometry=carGeo();c.mesh.userData.vehicleName=c.mesh.geometry.userData.vehicleName;
    c.nav=nav;c.v=0;c.stuck=0;c.alive=true;c.wait=0;
    c.mesh.position.copy(_scPos);c.mesh.quaternion.copy(c.q);c.mesh.visible=true;
    return;
  }
  c.alive=false;c.mesh.visible=false;
}
function initTraffic(n) {
  for (let i = 0; i < n; i++) {
    // Every source variant fits the same tested two-lane envelope.
    const mesh = new THREE.Mesh(carVariants[0], CAR_MAT);
    mesh.name='ToonVehicle_Traffic_'+i;
    mesh.castShadow = true;mesh.receiveShadow=true;
    mesh.scale.setScalar(CAR_SCALE);
    scene.add(mesh);
    const c = { id:i, mesh, q: new THREE.Quaternion(), v: 0, stuck: 0, alive: false };
    traffic.push(c);
    spawnCar(c, state.q);
  }
}

/* 把某个 frame 沿切平面推离一个点，朝向不变（撞车时顶开玩家） */
const _paP = new THREE.Vector3(), _paD = new THREE.Vector3(), _paU = new THREE.Vector3();
const _paF = new THREE.Vector3(), _paC = new THREE.Vector3();
function pushAway(q, fromPos, amount) {
  framePos(q, 0, _paP);
  _paD.copy(_paP).sub(fromPos);
  fUp(q, _paU);
  _paD.addScaledVector(_paU, -_paD.dot(_paU));
  if (_paD.lengthSq() < 1e-8) return;
  _paD.normalize();
  const ang = Math.atan2(_paC.crossVectors(fFwd(q, _paF), _paD).dot(_paU), _paF.dot(_paD));
  turn(q, ang);
  advance(q, amount);
  turn(q, -ang);
}

const _tq1=new THREE.Quaternion(),_trafficP=new THREE.Vector3(),_trafficF=new THREE.Vector3(),_trafficD=new THREE.Vector3();
const _futureP=new THREE.Vector3(),_futureQ=new THREE.Quaternion(),_otherF=new THREE.Vector3(),_nextNav={};
function updateTraffic(dt) {
  const fq=focusFrame(),fp=focusPos();
  for(const c of traffic) {
    if(!c.alive) {c.wait=(c.wait||0)+dt;if(c.wait>1) spawnCar(c,fq,'retry');continue;}
    const path=trafficLanes.paths[c.nav.path];
    let want=path.kind==='turn'||path.length-c.nav.distance<30?CAR_SPEED*.6:CAR_SPEED;
    c.why='go';
    const look=trafficLanes.advance(c.nav,Math.max(13,c.v*1.2));
    trafficLanes.sample(look,_trafficP,_tq1);
    if(!carBodyClear(_tq1)) {want=0;c.why='wall';c.wallReason=carBlockReason;}
    fFwd(c.q,_trafficF);
    for(const o of traffic) {
      if(o===c||!o.alive) continue;
      _trafficD.copy(o.mesh.position).sub(c.mesh.position);
      const ahead=_trafficD.dot(_trafficF),sideSq=_trafficD.lengthSq()-ahead*ahead;
      if(ahead>0&&ahead<26&&sideSq<80&&fFwd(o.q,_otherF).dot(_trafficF)>.45) {want=0;c.why='car';break;}
      // Reserve crossing space for one car at a time; stable priority avoids
      // mutual yielding. Opposing lanes on straight roads stay independent.
      if((path.kind==='turn'||trafficLanes.paths[look.path].kind==='turn')&&o.id<c.id) {
        trafficLanes.sample(trafficLanes.advance(o.nav,Math.max(10,o.v)),_futureP,_futureQ);
        if(_futureP.distanceTo(_trafficP)<22) {want=0;c.why='yield';break;}
      }
    }
    _trafficD.copy(fp).sub(c.mesh.position);
    const ahead=_trafficD.dot(_trafficF);
    if(ahead>0&&ahead<20&&_trafficD.lengthSq()-ahead*ahead<42) {want=0;c.why='you';}
    c.v+=clamp(want-c.v,-35*dt,7.5*dt);
    if(c.v>.01) {
      trafficLanes.advance(c.nav,c.v*dt,_nextNav);
      trafficLanes.sample(_nextNav,_trafficP,_tq1);
      if(carBodyClear(_tq1)) {
        Object.assign(c.nav,_nextNav);c.q.copy(_tq1);c.stuck=0;
        c.mesh.position.copy(_trafficP);c.mesh.quaternion.copy(c.q);
      } else {c.v=0;c.why='wall';c.wallReason=carBlockReason;}
    }
    // Never choose a new heading to dodge an obstruction. A stopped car keeps
    // its lane until the obstruction clears; distant cars can be recycled.
    state.carVs=(state.carVs||0)+c.v*dt;state.carTs=(state.carTs||0)+dt;
    const dd=c.mesh.position.distanceTo(fp);
    if(dd<2.1*S&&dd>.01) {
      pushAway(fq,c.mesh.position,2.1*S-dd);
      if(state.onBike) state.speed*=.3;else foot.speed*=.3;
    }
    if(dd>115*S) spawnCar(c,fq,'far');
  }
}

/* ---------- 取信 / 送达动效 ---------- */
function fxEl(cls, txt, x, y) {
  const el = document.createElement('div');
  el.className = 'fx ' + cls;
  el.textContent = txt;
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  $('fx').appendChild(el);
  return el;
}
function flyLetter() {
  const stage = $('stage').getBoundingClientRect();
  const pill = $('parcel').getBoundingClientRect();
  const sx = stage.width / 2, sy = stage.height * 0.55;
  const dx = pill.left - stage.left + pill.width / 2 - sx;
  const dy = pill.top - stage.top + pill.height / 2 - sy;
  const el = fxEl('fly', '✉️', sx, sy);
  el.animate([
    { transform: 'translate(-50%,-50%) scale(1.5)', opacity: 1 },
    { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.55)`, opacity: .9 }
  ], { duration: 620, easing: 'cubic-bezier(.25,.7,.3,1)' }).onfinish = () => el.remove();
}
const confetti = Array.from({length:IS_MOBILE ? 14 : 24}, (_,index) => {
  const piece = document.createElement('i');
  piece.className = 'confetti';
  piece.style.background = ['#ffbd3b','#ff7651','#ffefcc','#49c4aa'][index % 4];
  $('fx').appendChild(piece);
  return piece;
});
function celebrate() {
  confetti.forEach((piece,index) => {
    const angle = (index + Math.random()) * Math.PI * 2 / confetti.length;
    const radius = rand(12, 25);
    const offset = Math.cos(angle)*radius;
    const rise = Math.sin(angle)*radius - 9;
    piece.animate([
      {transform:'scale(.25)',opacity:1},
      {transform:`translate(${offset}vmin,${rise}vmin) rotate(175deg)`,opacity:1,offset:.55},
      {transform:`translate(${offset*1.3}vmin,${rise+13}vmin) rotate(400deg)`,opacity:0}
    ],{duration:rand(700,1050),easing:'ease-out'});
  });
  $('coin').parentElement.animate([{scale:1},{scale:1.15},{scale:1}],{duration:320});
}
function coinPop(gain) {
  const stage = $('stage').getBoundingClientRect();
  const el = fxEl('pop', '+' + gain + ' 金币', stage.width / 2, stage.height * 0.42);
  el.animate([
    { transform: 'translate(-50%,-50%) translateY(0)', opacity: 1 },
    { transform: 'translate(-50%,-50%) translateY(-70px)', opacity: 0 }
  ], { duration: 900, easing: 'ease-out' }).onfinish = () => el.remove();
  $('coin').parentElement.animate(
    [{ transform: 'scale(1)' }, { transform: 'scale(1.15)' }, { transform: 'scale(1)' }], { duration: 320 });
}

const fbxTextures=new THREE.LoadingManager();
fbxTextures.setURLModifier(url=>url.endsWith('motuo_basecolor.jpg')
  ? 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=' : url);
const loader = new FBXLoader(fbxTextures);
const gltfLoader = new GLTFLoader();

const CACHE_NAME = 'postman-assets-v7';
const NOCACHE = /(\?|&)nocache/.test(location.search);
let assetCache;

/* caches 只在安全上下文可用（https / localhost）。
   局域网 http://192.168.x.x 拿不到，此时静默退化成普通下载。 */
/* Cache API 在某些环境（隐私模式、配额满、WebView 实现有坑）会卡住不返回。
   所有缓存操作都套一层超时，卡住就当没缓存，绝不能拖死整个加载。 */
function withTimeout(promise, ms, fallback) {
  return new Promise(res => {
    let done = false;
    const t = setTimeout(() => { if (!done) { done = true; res(fallback); } }, ms);
    promise.then(v => { if (!done) { done = true; clearTimeout(t); res(v); } },
      () => { if (!done) { done = true; clearTimeout(t); res(fallback); } });
  });
}

async function openCache() {
  if (assetCache !== undefined) return assetCache;
  assetCache = false;
  if (!self.caches) return assetCache;
  if (NOCACHE) {
    /* ?nocache 不只是「这次不用缓存」，而是把旧缓存全删掉 ——
       万一哪次发布忘了升 CACHE_NAME、导致旧资源一直命中，这就是补救开关 */
    await withTimeout((async () => {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => k.startsWith('postman-assets-') ? caches.delete(k) : null));
    })(), 6000, null);
    return assetCache;
  }
  assetCache = await withTimeout((async () => {
    const keys = await caches.keys();
    /* 换了资源就升 CACHE_NAME，这里顺手把旧版本删掉，否则旧文件会一直命中 */
    await Promise.all(keys.map(k => k.startsWith('postman-assets-') && k !== CACHE_NAME
      ? caches.delete(k) : null));
    return await caches.open(CACHE_NAME);
  })(), 4000, false);
  return assetCache;
}

function fileOf(url) { return url.slice(url.lastIndexOf('/') + 1); }

/* 用 XHR 而不是 fetch 流式读取：fetch 的 ReadableStream 在旧版 iOS Safari 上没有，
   而 XHR 的 progress 事件到处都能用 */
function fetchProgress(url, onFrac) {
  return new Promise((res, rej) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', url, true);
    xhr.responseType = 'arraybuffer';
    xhr.timeout = 90000;
    xhr.onprogress = e => { if (onFrac && e.lengthComputable) onFrac(e.loaded / e.total); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) res(xhr.response);
      else rej(new Error('HTTP ' + xhr.status + ' · ' + fileOf(url)));
    };
    xhr.onerror = () => rej(new Error('网络中断 · ' + fileOf(url)));
    xhr.ontimeout = () => rej(new Error('下载超时 · ' + fileOf(url)));
    xhr.send();
  });
}

async function fetchAsset(url, onFrac) {
  const c = await openCache();
  if (c) {
    const hit = await withTimeout(c.match(url), 6000, null);
    if (hit) {
      const buf = await withTimeout(hit.arrayBuffer(), 20000, null);
      if (buf) {
        setTip('已从本机缓存读取 · ' + fileOf(url));
        if (onFrac) onFrac(1);
        return buf;
      }
    }
  }
  const buf = await fetchProgress(url, onFrac);
  if (c) {
    /* 存缓存不阻塞后续加载：存不进去（配额满 / 隐私模式）也照样能玩 */
    withTimeout(c.put(url, new Response(buf.slice(0),
      { headers: { 'Content-Type': 'application/octet-stream' } })), 30000, null);
  }
  return buf;
}

async function withRetry(url, fn, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e) {
      last = e;
      if (i === tries - 1) break;
      const wait = 800 * Math.pow(2, i);
      setTip(fileOf(url) + ' 下载中断，' + (wait / 1000) + ' 秒后重试（第 ' + (i + 1) + '/' + (tries - 1) + ' 次）');
      await new Promise(r => setTimeout(r, wait));
    }
  }
  throw last;
}

function loadOne(url, onFrac) {
  return withRetry(url, async () => {
    const buf = await fetchAsset(url, onFrac);
    return loader.parse(buf, url.slice(0, url.lastIndexOf('/') + 1));
  });
}

function loadGLB(url, onFrac) {
  return withRetry(url, async () => {
    const buf = await fetchAsset(url, onFrac);
    return gltfLoader.parseAsync(buf, url.slice(0, url.lastIndexOf('/') + 1));
  });
}

function loadTex(url) {
  return withRetry(url, async () => {
    const buf = await fetchAsset(url);
    const blob = new Blob([buf]);
    const src = URL.createObjectURL(blob);
    try {
      const img = await new Promise((res, rej) => {
        const im = new Image();
        im.onload = () => res(im);
        im.onerror = () => rej(new Error('解码失败 · ' + fileOf(url)));
        im.src = src;
      });
      const t = new THREE.Texture(img);
      t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      return t;
    } finally { URL.revokeObjectURL(src); }
  });
}

/* 反向壳只能描出剪影，窗框 / 面板缝这类「内部结构线」描不出来。
   这里对贴图本身跑一遍 Sobel，把颜色突变的地方压暗，等于把墨线直接印进贴图。 */
const INK = /(?:\?|&)ink(?:&|$)/.test(location.search);
function inkTexture(tex, { strength = 0.62, threshold = 0.11 } = {}) {
  if (!INK || !tex || !tex.image) return tex;
  const img = tex.image;
  const w = img.width | 0, h = img.height | 0;
  if (!w || !h) return tex;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const src = ctx.getImageData(0, 0, w, h);
  const p = src.data;
  const lum = new Float32Array(w * h);
  for (let i = 0, n = w * h; i < n; i++) {
    lum[i] = (p[i * 4] * 0.299 + p[i * 4 + 1] * 0.587 + p[i * 4 + 2] * 0.114) / 255;
  }
  const out = ctx.createImageData(w, h);
  const q = out.data;
  q.set(p);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = lum[i - w - 1] + 2 * lum[i - 1] + lum[i + w - 1] -
        lum[i - w + 1] - 2 * lum[i + 1] - lum[i + w + 1];
      const gy = lum[i - w - 1] + 2 * lum[i - w] + lum[i - w + 1] -
        lum[i + w - 1] - 2 * lum[i + w] - lum[i + w + 1];
      const g = Math.hypot(gx, gy);
      if (g <= threshold) continue;
      const k = 1 - Math.min(1, (g - threshold) * 2.2) * strength;
      const o = i * 4;
      q[o] = p[o] * k; q[o + 1] = p[o + 1] * k; q[o + 2] = p[o + 2] * k;
    }
  }
  ctx.putImageData(out, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = tex.wrapS; t.wrapT = tex.wrapT;
  t.flipY = tex.flipY;
  t.needsUpdate = true;
  return t;
}
function setProgress(f, text) {
  $('ldFill').style.width = Math.round(f * 100) + '%';
  $('loading').style.setProperty('--load-p', Math.max(0, Math.min(1, f)));
  if (text && $('loadingLabel')) $('loadingLabel').textContent = text;
}
function setTip(text) { const e = $('ldTip'); if (e) e.textContent = text || ''; }

/* 缩放到目标尺寸、XZ 居中、底面贴 y=0 */
function normalize(obj, { span, height }) {
  obj.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(obj);
  const s = b.getSize(new THREE.Vector3());
  const k = height ? height / s.y : span / Math.max(s.x, s.z);
  obj.scale.multiplyScalar(k);
  obj.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(obj);
  const c = b2.getCenter(new THREE.Vector3());
  obj.position.x -= c.x;
  obj.position.z -= c.z;
  obj.position.y -= b2.min.y;
  obj.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3());
}

/* 把整棵树烘成一个几何体（世界坐标） */
function flatten(root) {
  root.updateMatrixWorld(true);
  const geos = [];
  let material = null;
  root.traverse(o => {
    if (!o.isMesh || !o.geometry) return;
    if (!material) material = Array.isArray(o.material) ? o.material[0] : o.material;
    const g = o.geometry.clone();
    for (const k in g.attributes) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    g.morphAttributes = {};
    if (!g.attributes.uv) {
      const n = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    }
    g.applyMatrix4(o.matrixWorld);
    geos.push(g.index ? g.toNonIndexed() : g);
  });
  if (!geos.length) return null;
  const geometry = geos.length === 1 ? geos[0] : BufferGeometryUtils.mergeGeometries(geos, false);
  return { geometry, material };
}

/* ---------- 星球坐标系 ----------
   城市贴在一个半径约 600 的球面上，原来那套「XZ 平面 + Y 朝上」全部失效。
   这里把「站在哪」和「朝哪」合并成一个四元数 frame：
       up    = frame · (0,1,0)   本地朝天
       fwd   = frame · (0,0,1)   本地朝前
       right = frame · (1,0,0)
   世界坐标 = 球心 + up * (地表半径 + 离地高度)
   前进 d 米 = 绕 right 轴转 d/R（即沿大圆走）；转向 = 绕本地 up 轴转。
   位置和朝向共用同一个量，永远自洽，也不会像「经纬度 + 航向角」那样在极点退化。
   顺带一个好处：模型容器的 rotation.y=-π/2（把朝 +X 的模型转成朝 +Z）这类
   本地修正全都不用动，因为 frame 的本地轴语义和原来完全一致。 */
const PLANET = { C: new THREE.Vector3(), R: 600 };
const YAXIS = new THREE.Vector3(0, 1, 0);

/* 哪些网格算地形（可以走上去），哪些算障碍（撞不过去）。
   模型的命名很规整：Planet 球壳 / Roads 整张路网 /
   Bld_* 楼 / Tree_* 树 / Rock_* 石头 / Grass_* 地被草 / Street_* 路灯。
   Street_* 是 336 根路灯（单个 7.7×28.8×6.2），当初误当成地形，
   结果它们既不参与地平线剔除、又一直全部提交绘制，白白多出 600 多次 draw call。
   草是贴地装饰，既不当地形也不挡路，直接开过去。 */
const TERRAIN = /^(Planet|Roads)/i;

/* 地表半径场 + 障碍占用图，都存成等距圆柱（经纬）网格。
   ground 存浮点半径，地形是低频的，格子粗一点够用；
   occ 是 1 字节挡路标记，必须细，不然贴着楼角走会穿墙。 */
const GRID = { gw: 1280, gh: 640, ground: null, ow: 3072, oh: 1536, occ: null, surf: null, img: null };
const M_DRIVE = 1, M_PAVE = 2;   // surf 的两个标记位：车道 / 人行道+路缘
const _lakeWorld = new THREE.Vector3();

/* 方向 -> 网格下标。d 必须是单位向量（要用 d.y 求极角）。 */
function cellOf(d, w, h) {
  let cu = Math.floor((Math.atan2(d.x, d.z) / (Math.PI * 2) + 0.5) * w);
  let cv = Math.floor(Math.acos(clamp(d.y, -1, 1)) / Math.PI * h);
  if (cu < 0) cu += w; else if (cu >= w) cu -= w;
  if (cv < 0) cv = 0; else if (cv >= h) cv = h - 1;
  return cv * w + cu;
}
function groundR(dir) {
  return GRID.ground ? GRID.ground[cellOf(dir, GRID.gw, GRID.gh)] : PLANET.R;
}
// Lake meshes are centered on world origin; the sampled terrain center can
// differ slightly. Intersect its radial frame with the actual water sphere.
function waterSurfaceR(dir) {
  const offset = PLANET.C.dot(dir);
  return -offset + Math.sqrt(offset * offset + LAKE_WATER * LAKE_WATER - PLANET.C.lengthSq());
}
function blockedDir(dir, skipWalkable = false) {
  if (isLakeWater(_lakeWorld.copy(dir).multiplyScalar(600).add(PLANET.C))) return true;
  return collisionWorld?.blocked(dir, 0, null, skipWalkable) || false;
}
/* 是不是车道（电动车、车流、出生点只认这个）。没烘出掩码时一律当成是。 */
function driveDir(dir) {
  return GRID.surf ? (GRID.surf[cellOf(dir, GRID.ow, GRID.oh)] & M_DRIVE) !== 0 : true;
}
/* 车道 + 人行道 + 路缘：邮箱、停靠车辆、步行可以用 */
function paveDir(dir) {
  return GRID.surf ? GRID.surf[cellOf(dir, GRID.ow, GRID.oh)] !== 0 : true;
}

/* ---------- frame 运算 ----------
   每组临时向量只在一个函数里用，避免嵌套调用互相踩。 */
const _up = new THREE.Vector3(), _fw = new THREE.Vector3(), _rt = new THREE.Vector3();
const _qt = new THREE.Quaternion();
function fUp(q, out = _up) { return out.set(0, 1, 0).applyQuaternion(q); }
function fFwd(q, out = _fw) { return out.set(0, 0, 1).applyQuaternion(q); }
function fRight(q, out = _rt) { return out.set(1, 0, 0).applyQuaternion(q); }

const _adv = new THREE.Vector3();
function advance(q, dist) {                      // 沿大圆前进
  if (!dist) return q;
  _qt.setFromAxisAngle(fRight(q, _adv), dist / PLANET.R);
  return q.premultiply(_qt).normalize();
}
function turn(q, ang) {                          // 绕本地朝天轴转向
  if (!ang) return q;
  _qt.setFromAxisAngle(YAXIS, ang);
  return q.multiply(_qt).normalize();
}
const _fpU = new THREE.Vector3();
function framePos(q, h, out) {                   // frame + 离地高度 -> 世界坐标
  fUp(q, _fpU);
  return out.copy(PLANET.C).addScaledVector(_fpU, groundR(_fpU) + h);
}

/* 由「朝天方向 + 朝向参考」构造 frame。基底满足 right = up × fwd（右手系）。 */
const _bU = new THREE.Vector3(), _bF = new THREE.Vector3(), _bR = new THREE.Vector3();
const _bM = new THREE.Matrix4();
function frameFromDir(dir, refFwd, out = new THREE.Quaternion()) {
  _bU.copy(dir).normalize();
  _bF.copy(refFwd && refFwd.lengthSq() > 1e-8 ? refFwd : YAXIS);
  _bF.addScaledVector(_bU, -_bF.dot(_bU));
  if (_bF.lengthSq() < 1e-8) {
    _bF.set(1, 0, 0).addScaledVector(_bU, -_bU.x);
    if (_bF.lengthSq() < 1e-8) _bF.set(0, 0, 1).addScaledVector(_bU, -_bU.z);
  }
  _bF.normalize();
  _bR.crossVectors(_bU, _bF);
  _bM.makeBasis(_bR, _bU, _bF);
  return out.setFromRotationMatrix(_bM);
}

/* 大圆距离：球面上两点之间真正要走的路程 */
const _adA = new THREE.Vector3(), _adB = new THREE.Vector3();
function arcDist(a, b) {
  _adA.copy(a).sub(PLANET.C).normalize();
  _adB.copy(b).sub(PLANET.C).normalize();
  return PLANET.R * Math.acos(clamp(_adA.dot(_adB), -1, 1));
}

/* frame 朝向相对「正北」（指向 +Y 极点的切向）的角度，小地图用 */
const _brN = new THREE.Vector3(), _brC = new THREE.Vector3();
function frameBearing(q) {
  fUp(q, _up); fFwd(q, _fw);
  _brN.copy(YAXIS).addScaledVector(_up, -YAXIS.dot(_up));
  if (_brN.lengthSq() < 1e-8) return 0;
  _brN.normalize();
  return Math.atan2(_brC.crossVectors(_brN, _fw).dot(_up), _brN.dot(_fw));
}

/* ---------- 烘地表半径场 ----------
   逐三角形做重心插值，而不是像平面版那样按包围盒填最大值：
   球壳一个面片能盖住上百个格子，填最大值会把地面变成台阶，车会一路弹跳。 */
function rasterRadius(buf, W, H, au, av, ar) {
  /* 跨 ±180° 经线的三角形，把靠左那侧整体 +W，写入时再取模绕回来 */
  let u0 = au[0], u1 = au[1], u2 = au[2];
  if (Math.max(u0, u1, u2) - Math.min(u0, u1, u2) > W * 0.5) {
    if (u0 < W * 0.5) u0 += W;
    if (u1 < W * 0.5) u1 += W;
    if (u2 < W * 0.5) u2 += W;
  }
  const v0 = av[0], v1 = av[1], v2 = av[2];

  /* 面片比格子还小时，重心测试可能一个格心都覆盖不到，先把三个顶点所在格点上 */
  for (let k = 0; k < 3; k++) {
    const cv = clamp(Math.floor(av[k]), 0, H - 1);
    let cu = Math.floor(au[k]) % W; if (cu < 0) cu += W;
    const j = cv * W + cu;
    if (buf[j] < ar[k]) buf[j] = ar[k];
  }

  const den = (v1 - v2) * (u0 - u2) + (u2 - u1) * (v0 - v2);
  if (Math.abs(den) < 1e-9) return;
  const cv0 = Math.max(0, Math.floor(Math.min(v0, v1, v2)));
  const cv1 = Math.min(H - 1, Math.floor(Math.max(v0, v1, v2)));
  let cu0 = Math.floor(Math.min(u0, u1, u2)), cu1 = Math.floor(Math.max(u0, u1, u2));
  if (cu1 - cu0 >= W) { cu0 = 0; cu1 = W - 1; }
  for (let cv = cv0; cv <= cv1; cv++) {
    const py = cv + 0.5, row = cv * W;
    for (let cu = cu0; cu <= cu1; cu++) {
      const px = cu + 0.5;
      const w0 = ((v1 - v2) * (px - u2) + (u2 - u1) * (py - v2)) / den;
      const w1 = ((v2 - v0) * (px - u2) + (u0 - u2) * (py - v2)) / den;
      const w2 = 1 - w0 - w1;
      if (w0 < -0.03 || w1 < -0.03 || w2 < -0.03) continue;
      let x = cu % W; if (x < 0) x += W;
      const r = w0 * ar[0] + w1 * ar[1] + w2 * ar[2];
      if (buf[row + x] < r) buf[row + x] = r;
    }
  }
}

/* 只标记「是不是这个面」，不插值数值。给路面掩码用，bit 是标记位 */
function rasterMask(buf, W, H, au, av, bit) {
  let u0 = au[0], u1 = au[1], u2 = au[2];
  if (Math.max(u0, u1, u2) - Math.min(u0, u1, u2) > W * 0.5) {
    if (u0 < W * 0.5) u0 += W;
    if (u1 < W * 0.5) u1 += W;
    if (u2 < W * 0.5) u2 += W;
  }
  const v0 = av[0], v1 = av[1], v2 = av[2];
  for (let k = 0; k < 3; k++) {
    const cv = clamp(Math.floor(av[k]), 0, H - 1);
    let cu = Math.floor(au[k]) % W; if (cu < 0) cu += W;
    buf[cv * W + cu] |= bit;
  }
  const den = (v1 - v2) * (u0 - u2) + (u2 - u1) * (v0 - v2);
  if (Math.abs(den) < 1e-9) return;
  const cv0 = Math.max(0, Math.floor(Math.min(v0, v1, v2)));
  const cv1 = Math.min(H - 1, Math.floor(Math.max(v0, v1, v2)));
  let cu0 = Math.floor(Math.min(u0, u1, u2)), cu1 = Math.floor(Math.max(u0, u1, u2));
  if (cu1 - cu0 >= W) { cu0 = 0; cu1 = W - 1; }
  for (let cv = cv0; cv <= cv1; cv++) {
    const py = cv + 0.5, row = cv * W;
    for (let cu = cu0; cu <= cu1; cu++) {
      const px = cu + 0.5;
      const w0 = ((v1 - v2) * (px - u2) + (u2 - u1) * (py - v2)) / den;
      const w1 = ((v2 - v0) * (px - u2) + (u0 - u2) * (py - v2)) / den;
      if (w0 < -0.03 || w1 < -0.03 || 1 - w0 - w1 < -0.03) continue;
      let x = cu % W; if (x < 0) x += W;
      buf[row + x] |= bit;
    }
  }
}

/* 极点附近可能一个面片都没落上，先横向补，再从中纬往两极纵向补 */
function fillHoles(buf, W, H) {
  for (let cv = 0; cv < H; cv++) {
    const row = cv * W;
    let first = -1;
    for (let cu = 0; cu < W; cu++) if (buf[row + cu] > 0) { first = cu; break; }
    if (first < 0) continue;
    let last = buf[row + first];
    for (let k = 0; k < W; k++) {
      const cu = (first + k) % W;
      if (buf[row + cu] > 0) last = buf[row + cu];
      else buf[row + cu] = last;
    }
  }
  const mid = H >> 1;
  for (let cv = mid; cv >= 0; cv--) if (buf[cv * W] === 0 && cv + 1 < H) buf.copyWithin(cv * W, (cv + 1) * W, (cv + 2) * W);
  for (let cv = mid; cv < H; cv++) if (buf[cv * W] === 0 && cv > 0) buf.copyWithin(cv * W, (cv - 1) * W, cv * W);
}

/* 球心用球壳自身顶点的质心拟合。用整个模型的 bbox 中心会被分布不均的
   高楼带偏二十几个单位，量出来的地表就会凭空多出上百单位的假起伏。 */
function fitPlanet(root) {
  if(root.userData.center){PLANET.C.fromArray(root.userData.center);return;}
  root.updateMatrixWorld(true);
  let shell = null;
  root.traverse(o => { if (o.isMesh && /^Planet/i.test(o.name)) shell = o; });
  PLANET.C.set(0, 0, 0);
  if (shell) {
    const p = shell.geometry.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) PLANET.C.add(v.fromBufferAttribute(p, i).applyMatrix4(shell.matrixWorld));
    PLANET.C.divideScalar(p.count);
  } else {
    new THREE.Box3().setFromObject(root).getCenter(PLANET.C);
  }
}

/* 路面材质：整张路网是一个 mesh，靠材质分组区分车道、路缘、人行道和草坪。
   车流和电动车只跑车道，邮箱和停靠车辆可以上人行道，草坪山地一概不算路。 */
const DRIVEMAT = /road/i;                  // City_Road / City_RoadLine
const PAVEMAT = /(sidewalk|curb)/i;        // City_Sidewalk / City_Curb

function bakeGround(root) {
  const W = GRID.gw, H = GRID.gh;
  const OW = GRID.ow, OH = GRID.oh;
  const buf = GRID.ground = new Float32Array(W * H);
  const surf = GRID.surf = new Uint8Array(OW * OH);
  const v = new THREE.Vector3();
  const au = [0, 0, 0], av = [0, 0, 0], ar = [0, 0, 0];
  const ou = [0, 0, 0], ov = [0, 0, 0];
  let tris = 0, driveTris = 0;
  root.updateMatrixWorld(true);
  root.traverse(o => {
    if (!o.isMesh || !o.geometry || o.userData.__outline || !TERRAIN.test(o.name)) return;
    const pos = o.geometry.attributes.position, idx = o.geometry.index, m = o.matrixWorld;
    const n = idx ? idx.count : pos.count;
    /* 每个三角形属于哪一段材质：groups 是按索引区间划分的 */
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const groups = o.geometry.groups && o.geometry.groups.length ? o.geometry.groups : null;
    const bitOf = mm => {
      const nm = (mm && mm.name) || '';
      return DRIVEMAT.test(nm) ? M_DRIVE : PAVEMAT.test(nm) ? M_PAVE : 0;
    };
    let gi = 0, bit = groups ? 0 : bitOf(mats[0]);
    for (let i = 0; i + 2 < n; i += 3) {
      if (groups) {
        while (gi < groups.length && i >= groups[gi].start + groups[gi].count) gi++;
        const g = groups[gi];
        bit = bitOf(g ? mats[g.materialIndex] || mats[0] : mats[0]);
      }
      for (let k = 0; k < 3; k++) {
        v.fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k).applyMatrix4(m).sub(PLANET.C);
        const r = v.length() || 1;
        ar[k] = r;
        const th = Math.acos(clamp(v.y / r, -1, 1)) / Math.PI;
        const ph = Math.atan2(v.x, v.z) / (Math.PI * 2) + 0.5;
        av[k] = th * H; au[k] = ph * W;
        ov[k] = th * OH; ou[k] = ph * OW;
      }
      rasterRadius(buf, W, H, au, av, ar);
      if (bit) {
        rasterMask(surf, OW, OH, ou, ov, bit);
        if (bit === M_DRIVE) driveTris++;
      }
      tris++;
    }
  });
  fillHoles(buf, W, H);
  /* 基准半径取中位数：山地只占少数，中位数就是「平地」的半径 */
  const s = [];
  for (let i = 0; i < buf.length; i += 31) s.push(buf[i]);
  s.sort((a, b) => a - b);
  PLANET.R = s[s.length >> 1] || 600;
  state.terrainTris = tris;
  state.driveTris = driveTris;
  /* 材质名对不上时掩码会是空的，那就退回「哪都算路」，别把游戏卡死 */
  if (!driveTris) GRID.surf = null;
}

/* ---------- 实体脚下轮廓碰撞 ---------- */
let collisionWorld = null;
/* 天桥：步行时可以上楼梯、走桥面（电动车、车流仍把楼梯塔当障碍） */
let footbridgeWalk = null;
/* 步行脚底所在半径（平滑后的地面 + 跳跃高度） */
function walkerFeetR(dir) { return (foot.gr ?? groundR(dir)) + foot.h; }
function bakeOcc(root,cache) {
  collisionWorld = createCollisionWorld(root, PLANET.C,cache);
  GRID.occ = collisionWorld.map(GRID.ow, GRID.oh);
  state.occObjects = collisionWorld.stats.objects;
  if (DEBUG) console.info('Collision footprints:', collisionWorld.stats);
}

/* Mailboxes and parked props use round footprints, never latitude rectangles. */
const _placedUp = new THREE.Vector3();
function stampOcc(q, r) {
  if (!collisionWorld) return;
  fUp(q, _placedUp);
  collisionWorld.addDisc(_placedUp, r, 'PlacedProp', PLANET.R);
}
/* ---------- 地平线剔除 ----------
   three.js 只做视锥剔除、不做遮挡剔除：星球另一面的几千栋楼照样会进 draw call，
   只是被地表挡住看不见（实测 1100+ 次绘制）。这里按几何关系手工算一次：
   眼高 e 时地平线在 acos(R/(R+e)) 角距处，高 H 的物体自己还能再露出 acos(R/(R+H))，
   两者相加就是它有可能被看到的最大角距。每帧只要一个点积，比多画一千次便宜得多。 */
const EYE = 15;
/* 可见弧长：楼要「早点出现」就得把它放大，代价是提交数按弧长平方涨。
   手机档留一档余量。它必须 >= 雾的远端，否则楼会在雾外面被硬切掉。 */
const VIEW_ARC = IS_MOBILE ? 500 : 620;
/* 描边壳只在近处画：壳厚 0.045 单位，100 单位外还不到半个像素，
   却要多一次提交。远处的楼只画本体，省下的正好抵掉看得更远多出来的开销。 */
const ARC_LINE = 150;
let streetKitRoot;
const horizon = [];
const _hzC = new THREE.Vector3(), _hzB = new THREE.Box3(), _hzP = new THREE.Vector3();
function prepareHorizon(root) {
  horizon.length = 0;
  root.updateMatrixWorld(true);
  const eyeAng = Math.acos(clamp(PLANET.R / (PLANET.R + EYE), -1, 1));
  const maxAng = VIEW_ARC / PLANET.R;
  root.traverse(o => {
    if (!o.isMesh || o.userData.__outline || o.userData.collisionOnly || o.userData.japanDressingBatch || TERRAIN.test(o.name)) return;
    _hzB.setFromObject(o);
    if (_hzB.isEmpty()) return;
    _hzB.getCenter(_hzC).sub(PLANET.C);
    if (_hzC.lengthSq() < 1e-6) return;
    let top = 0;
    for (let i = 0; i < 8; i++) {
      _hzP.set(i & 1 ? _hzB.max.x : _hzB.min.x, i & 2 ? _hzB.max.y : _hzB.min.y, i & 4 ? _hzB.max.z : _hzB.min.z);
      top = Math.max(top, _hzP.sub(PLANET.C).length());
    }
    const H = Math.max(0.5, top - PLANET.R);
    const ang = eyeAng + Math.acos(clamp(PLANET.R / (PLANET.R + H), -1, 1)) + 0.03;
    horizon.push({
      o, d: _hzC.clone().normalize(),
      castsShadow: (o.castShadow||o.userData.stylizedTree||/^Bld_Japan_/.test(o.name)) && !/^Grass/i.test(o.name),
      topAngle: Math.acos(clamp(PLANET.R / (PLANET.R + H), -1, 1)),
      lim: Math.cos(Math.min(ang, maxAng)),
      shell: o.children.find(c => c.userData.__outline) || null,
      limS: Math.cos(Math.min(ang, ARC_LINE / PLANET.R))
    });
  });
}

const _hzU = new THREE.Vector3(), _hzFocus = new THREE.Vector3();
const sightline=new THREE.Line3(),closestTree=new THREE.Vector3();
function horizonCull(q) {
  if(streetKitRoot)streetKitRoot.visible=!scenicView;
  fUp(q, _hzFocus);
  sightline.start.copy(camera.position);
  sightline.end.copy(focusPos()).addScaledVector(_hzFocus,CFG.riderHeight*.62);
  const shadowLimit = Math.cos((CFG.shadowSpan * 1.45) / PLANET.R);
  _hzU.copy(camera.position).sub(PLANET.C);
  const eyeHeight = Math.max(EYE, _hzU.length() - PLANET.R);
  _hzU.normalize();
  const eyeAngle = Math.acos(PLANET.R / (PLANET.R + eyeHeight));
  const maxAngle = (scenicView ? 1350 : VIEW_ARC) / PLANET.R;
  let on = 0;
  for (const e of horizon) {
    const dot = e.d.dot(_hzU);
    let v = dot >= Math.cos(Math.min(eyeAngle + e.topAngle + 0.05, maxAngle));
    if(v&&!scenicView&&e.o.userData.treeLod&&dot>.992){
      const height=e.o.userData.courtHeight||e.o.matrixWorld.getMaxScaleOnAxis();
      _hzP.setFromMatrixPosition(e.o.matrixWorld).addScaledVector(e.d,height*.64);
      const along=sightline.closestPointToPointParameter(_hzP,false);
      if(along<.88&&along>-.36){
        sightline.at(clamp(along,0,1),closestTree);
        const clearance=height*(e.hiddenByCamera ? .44 : .39);
        v=closestTree.distanceToSquared(_hzP)>clearance*clearance;
      }
      e.hiddenByCamera=!v;
    }
    e.o.visible = v;
    if (v && (e.o.userData.assetLod || e.o.userData.treeLod)) {
      const lod = e.o.userData.assetLod || e.o.userData.treeLod;
      _hzP.setFromMatrixPosition(e.o.matrixWorld);
      const distance = _hzP.distanceToSquared(camera.position);
      const limit = e.o.userData.treeLod ? (IS_MOBILE ? 142 : 198) : (IS_MOBILE ? 76 : 121);
      const threshold = e.o.geometry === lod.far ? limit - 12 : limit + 12;
      e.o.geometry = distance > threshold * threshold ? lod.far : lod.near;
    }
    e.o.castShadow = !scenicView && e.castsShadow && e.d.dot(_hzFocus) > shadowLimit;
    if (e.shell) e.shell.visible = v && dot >= e.limS;
    if (v) on++;
  }
  state.hzOn = on;
}

/* ---------- 碰撞查询 ---------- */
const _blU = new THREE.Vector3(), _blF = new THREE.Vector3(), _blR = new THREE.Vector3(), _blT = new THREE.Vector3();
function blockedAt(q, r = CFG.bikeRadius, allowWater = false, walker = false, bridgeFeet = null) {
  fUp(q, _blU);
  const onBridgeQuery = walker || bridgeFeet !== null;
  if (collisionWorld?.blocked(_blU, r, null, onBridgeQuery)) return true;
  if (onBridgeQuery && footbridgeWalk?.blocked(_blU, bridgeFeet ?? walkerFeetR(_blU), r)) return true;
  if (allowWater) return false;
  if (isLakeWater(_lakeWorld.copy(_blU).multiplyScalar(600).add(PLANET.C))) return true;
  fFwd(q, _blF); fRight(q, _blR);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    _blT.copy(_blU).multiplyScalar(600)
      .addScaledVector(_blR, Math.cos(a) * r)
      .addScaledVector(_blF, Math.sin(a) * r).normalize();
    if (isLakeWater(_lakeWorld.copy(_blT).multiplyScalar(600).add(PLANET.C))) return true;
  }
  return false;
}
/* 从 frame 出发，正前方 dist 米内是否通畅 */
const _dcQ = new THREE.Quaternion();
function dirClear(q, dist, r = 1.05 * S) {
  _dcQ.copy(q);
  advance(_dcQ, 2 * S);
  for (let d = 2 * S; d <= dist; d += 1.6 * S) {
    if (blockedAt(_dcQ, r)) return false;
    advance(_dcQ, 1.6 * S);
  }
  return true;
}

/* 这个位置周围的空旷半径（米），用来找马路中间 */
const _orQ = new THREE.Quaternion(), _orU = new THREE.Vector3();
function openRadius(q, max = 7 * S) {
  for (let r = S; r <= max; r += S) {
    for (let a = 0; a < 8; a++) {
      _orQ.copy(q);
      turn(_orQ, a * Math.PI / 4);
      advance(_orQ, r);
      if (blockedDir(fUp(_orQ, _orU))) return r - S;
    }
  }
  return max;
}

/* 车道判定要看一小片、不能只看脚底一点：路面和草地共用边界顶点，
   光栅化时会把车道标记漏进邻格，只查中心点会把人放到路缘外的绿化带上。 */
const _daU = new THREE.Vector3(), _daF = new THREE.Vector3();
const _daR = new THREE.Vector3(), _daT = new THREE.Vector3();
function driveAt(q, r = 1.5 * S) {
  fUp(q, _daU);
  if (!driveDir(_daU)) return false;
  if (!GRID.surf || !r) return true;
  fFwd(q, _daF); fRight(q, _daR);
  for (let i = 0; i < 4; i++) {
    _daT.copy(_daU).multiplyScalar(PLANET.R)
      .addScaledVector(_daR, i === 0 ? r : i === 1 ? -r : 0)
      .addScaledVector(_daF, i === 2 ? r : i === 3 ? -r : 0)
      .normalize();
    if (!driveDir(_daT)) return false;
  }
  return true;
}

/* 地表比基准半径高出这么多以内算平地（路面 / 人行道 / 路缘）；再高就是山，不生成任务点 */
const FLAT = 6;
const _isU = new THREE.Vector3();
function onFlatRoad(q) {
  fUp(q, _isU);
  return groundR(_isU) <= PLANET.R + FLAT && paveDir(_isU) && !blockedDir(_isU);
}

/* 随机找一个「路面上」的 frame：平地 + 不挡路 + 周围有一定空旷度。
   near 给定时只在它周围 maxDist 米内找；pave 为真时人行道也算。 */
const _frU = new THREE.Vector3(), _frD = new THREE.Vector3();
function findRoadFrame(minOpen = 3 * S, near = null, maxDist = 0, pave = false) {
  const q = new THREE.Quaternion();
  for (let i = 0; i < 1500; i++) {
    if (near && maxDist) {
      q.copy(near);
      turn(q, rand(0, Math.PI * 2));
      advance(q, rand(maxDist * 0.35, maxDist));
    } else {
      /* 球面均匀采样：z 均匀分布才不会在两极堆点 */
      const z = rand(-1, 1), a = rand(0, Math.PI * 2), s = Math.sqrt(Math.max(0, 1 - z * z));
      frameFromDir(_frD.set(s * Math.cos(a), z, s * Math.sin(a)), null, q);
    }
    fUp(q, _frU);
    if (groundR(_frU) > PLANET.R + FLAT) continue;
    if (!(pave ? paveDir(_frU) : driveAt(q))) continue;
    if (blockedDir(_frU)) continue;
    if (openRadius(q, minOpen + S) < minOpen) continue;
    turn(q, rand(0, Math.PI * 2));
    return q;
  }
  return frameFromDir(YAXIS, null, q);
}

function pickSpawn() {
  let best = null;
  for (let i = 0; i < 100; i++) {
    const q = findRoadFrame(3 * S);
    const up = fUp(q, new THREE.Vector3());
    // The sampler can fall back to the north pole. Never accept that fallback
    // unless it really is a drivable, correctly baked piece of ground.
    if (!driveAt(q, CFG.bikeRadius) || blockedDir(up)
        || groundR(up) < PLANET.R - 4 || groundR(up) > PLANET.R + FLAT) continue;
    const r = openRadius(q, 7 * S);
    if (r < 3 * S) continue;
    for (let k = 0; k < 4; k++) {
      if (dirClear(q, 22 * S, 1.2 * S)) {
        const score = r * 10 + 22 * S;
        if (!best || score > best.score) best = { q: q.clone(), score };
        break;
      }
      turn(q, Math.PI / 2);
    }
    if (best && best.score > 90 * S) break;
  }
  if (best) return best.q;
  for (let i = 0; i < 30; i++) {
    const q = findRoadFrame(S);
    const up = fUp(q, new THREE.Vector3());
    if (driveAt(q, CFG.bikeRadius) && !blockedDir(up)
        && groundR(up) >= PLANET.R - 4 && groundR(up) <= PLANET.R + FLAT) return q;
  }
  throw new Error('没有找到安全的道路出生点，请重试');
}

function iconSprite(color) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  g.beginPath();
  g.arc(64, 55, 48, Math.PI*.68, Math.PI*2.32);
  g.lineTo(64, 122);
  g.closePath();
  g.fillStyle = color;
  g.fill();
  g.strokeStyle = '#fff5dc';
  g.lineWidth = 7;
  g.stroke();
  g.lineJoin = 'round';
  g.strokeRect(37, 36, 54, 38);
  g.beginPath();
  g.moveTo(37, 37);
  g.lineTo(64, 58);
  g.lineTo(91, 37);
  g.stroke();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite:false }));
}

function makeMarker(color) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.7, 0.13, 8, 28),
    new THREE.MeshBasicMaterial({ color })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.14;
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(.68, 1.1, 1.8, 14, 1, true),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false })
  );
  beam.position.y = .95;
  const sp = iconSprite('#' + color.toString(16).padStart(6, '0'));
  sp.position.y = 3.2;
  sp.scale.setScalar(1.6);
  g.add(ring, beam, sp);
  g.userData.ring = ring;
  g.userData.beam = beam;
  g.userData.icon = sp;
  /* 光柱按整组放大：updateMarkers 里的 3.2 / 0.22 也就自动跟着放大了 */
  g.scale.setScalar(S);
  scene.add(g);
  return g;
}

/* 光柱得沿着当地的「上」立起来，不然在星球侧面会歪着躺下去 */
function placeMarker(m, q) {
  framePos(q, 0, m.position);
  m.quaternion.copy(q);
  m.visible = true;
}

/* ---------- 玩家（电动车 + 骑手） ----------
   容器的 position / quaternion 每帧由球面 frame 算出；
   rig 的 rotation.y = -π/2 这类本地修正照旧有效，因为 frame 的本地轴语义没变。 */
const player = new THREE.Group();
scene.add(player);
const rig = new THREE.Group();       // 模型朝 +X，转成朝 +Z
rig.rotation.y = -Math.PI / 2;
player.add(rig);
const bikeHolder = new THREE.Group();
const riderHolder = new THREE.Group();
rig.add(bikeHolder, riderHolder);

/* 下车后在世界里独立行走的角色容器 */
const walker = new THREE.Group();
walker.visible = false;
scene.add(walker);
const walkerRig = new THREE.Group();
walkerRig.rotation.y = -Math.PI / 2;
walker.add(walkerRig);

const foot = { speed: 0, vy: 0, air: false, swimming: false, h: 0, q: new THREE.Quaternion(), camOff: 0, forwardTime: 0, autoRun: false };

function contactShadow(parent, width, length) {
  const material = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-2,
    uniforms:{strength:{value:.46}},
    vertexShader:`varying vec2 offset;
      void main() {
        offset = 2.0*uv-1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      }`,
    fragmentShader:`varying vec2 offset;
      uniform float strength;
      void main() {
        float fade = max(0.0, 1.0-dot(offset,offset));
        gl_FragColor = vec4(.012,.009,.016, strength*fade*fade);
      }`
  });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(width*S,length*S),material);
  shadow.rotation.x = -Math.PI/2;
  shadow.position.y = .09;
  parent.add(shadow);
  return shadow;
}
contactShadow(player, 1.85, 3.25);
const footShadow = contactShadow(walker, 1.5, 1.35);

/* ---------- 骨骼动画 ---------- */
const boy = { pivot: null, mixer: null, actions: {}, cur: '', seat: new THREE.Vector3() };

function playAnim(name, { fade = 0.18, once = false, speed = 1 } = {}) {
  const a = boy.actions[name];
  if (!a) return null;
  a.timeScale = speed;
  if (boy.cur === name) return a;
  const prev = boy.actions[boy.cur];
  a.reset();
  if (once) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
  else a.setLoop(THREE.LoopRepeat, Infinity);
  a.fadeIn(fade).play();
  if (prev && prev !== a) prev.fadeOut(fade);
  boy.cur = name;
  return a;
}

function setRideBtn() {
  const b = $('btnRide');
  if (b) {
    const action = state.onBike ? '下车' : '上车';
    b.setAttribute('aria-label', action);
    b.title = action;
  }
}

const _dmQ = new THREE.Quaternion();
function dismount() {
  if (!state.onBike || !boy.pivot) return;
  if (Math.abs(state.speed) > 3.2) { toast('停稳后才能下车'); return; }
  state.speed = 0;
  state.onBike = false;
  state.stopTime = landingTime = 0;
  walkerRig.add(boy.pivot);
  boy.pivot.position.set(0, 0, 0);

  /* 从车侧下来：先转 90° 走一个车宽，再把朝向转回和车一致 */
  const side = q => { turn(q, Math.PI / 2); advance(q, 1.15 * S); turn(q, -Math.PI / 2); };
  _dmQ.copy(state.q);
  side(_dmQ);
  if (blockedAt(_dmQ, CFG.footRadius, false, false, state.gr ?? groundR(fUp(state.q, _sbU)))) {
    _dmQ.copy(state.q);
    turn(_dmQ, -Math.PI / 2); advance(_dmQ, 1.15 * S); turn(_dmQ, Math.PI / 2);
  }
  if (blockedAt(_dmQ, CFG.footRadius, false, false, state.gr ?? groundR(fUp(state.q, _sbU)))) _dmQ.copy(state.q);
  foot.q.copy(_dmQ);
  foot.h = 0;
  foot.gr = state.gr;                  // Preserve the deck level when dismounting.
  foot.camOff = state.camOff;
  foot.forwardTime = 0; foot.autoRun = false;
  foot.speed = 0; foot.vy = 0; foot.air = false; foot.swimming = false;
  syncBody(walker, foot.q, 0, foot, 1);
  footShadow.visible = true;
  footShadow.position.y = .09;
  footShadow.material.uniforms.strength.value = .46;
  walker.visible = true;
  // Preserve the previous action so playAnim can fade the riding pose out.
  playAnim('idle', { fade: 0.12 });
  sound.cue('dismount');
  setRideBtn();
  toast('下车 · 持续向前自动跑，轻点空白处跳跃');
}

function mount() {
  if (state.onBike || !boy.pivot) return;
  if (foot.swimming) { toast('先游回岸边再上车'); return; }
  if (walker.position.distanceTo(player.position) > CFG.mountRange) { toast('走到电动车旁再上车'); return; }
  state.onBike = true;
  state.camOff = foot.camOff;
  foot.forwardTime = 0; foot.autoRun = false; jumpBuffer = 0;
  walkerRig.scale.setScalar(1);
  walker.visible = false;
  riderHolder.add(boy.pivot);
  boy.pivot.position.copy(boy.seat);
  // Fade out the on-foot action when returning to the saddle.
  playAnim('sit', { fade: 0.15 });
  sound.cue('mount');
  setRideBtn();
  toast('上车 · 摇杆前推加速，后拉减速或倒车');
}

function toggleRide() { if(!riding())state.onBike ? dismount() : mount(); }

const trip={phase:'ashore',returnByBike:false,yaw:0,wide:false,blend:0,rotation:new THREE.Quaternion()};
const passengerDirection=new THREE.Vector3(),stationMiddle=lakePoint(28,61,602);
const stationSign=$('trainAction');
const riding=()=>trip.phase!=='ashore';
function atStation(){
  if(!lakeRail||loading||scenicView||riding()||(!state.onBike&&(foot.air||foot.swimming)))return false;
  const playerPoint=focusPos();
  const distance=playerPoint.distanceTo(lakeRail.stop.dock);
  return distance<11||playerPoint.distanceTo(railLookout)<10||playerPoint.distanceTo(stationMiddle)<15;
}
function stationAction(){
  if(!lakeRail||loading||scenicView||$('mask').classList.contains('on'))return;
  const stop=lakeRail.stop;
  if(riding()){
    if(trip.phase!=='riding')return;
    if(stop.phase==='running'&&lakeRail.length-stop.distance>46){
      lakeRail.wait();
      toast('即将返回湖畔站');
    }
    return;
  }
  if(!atStation()||stationSign.disabled)return;
  sound.cue('tap');
  if(stop.phase!=='open'){
    lakeRail.wait();
    toast('请在码头候车');
    return;
  }
  resetMovement();
  trip.returnByBike=state.onBike;
  trip.rotation.copy(focusFrame());
  if(state.onBike){
    state.speed=0;
    state.onBike=false;
    walkerRig.add(boy.pivot);
    boy.pivot.position.setScalar(0);
  }
  walker.visible=true;
  walkerRig.scale.setScalar(1);
  foot.h=foot.vy=foot.speed=0;
  foot.swimming=foot.air=false;
  footShadow.visible=false;
  trip.phase='riding';
  sound.cue('board');
  trip.yaw=0;
  trip.blend=0;
  trip.wide=false;
  $('trainView').textContent='列车全景';
  $('btnRide').hidden=true;
  document.body.classList.add('train-trip');
  boy.pivot.position.copy(boy.seat);
  boy.pivot.position.y-=.42;
  playAnim('sit',{fade:0});
  lakeRail.depart();
  updatePassenger();
  updateCamera(1);
  updateStationPrompt();
}
function updatePassenger(){
  const stop=lakeRail.stop;
  if(stop.phase!=='open'||stop.timer<=3){
    walker.position.set(.99,.01,4.35).applyQuaternion(stop.frame).add(stop.position);
    passengerDirection.set(-1,0,0).applyQuaternion(stop.frame);
    foot.q.copy(frameFromDir(fUp(stop.frame),passengerDirection));
    walker.quaternion.copy(foot.q);
    return;
  }
  sound.speak('panda','到啦');
  boy.pivot.position.setScalar(0);
  trip.phase='ashore';
  stop.timer=10;
  document.body.classList.remove('train-trip');
  $('btnRide').hidden=false;
  foot.q.copy(trip.rotation);
  foot.gr=undefined;
  foot.camOff=0;
  footShadow.visible=true;
  syncBody(walker,foot.q,0,foot,1);
  resetMovement();
  playAnim('idle',{fade:.14});
  if(trip.returnByBike)mount();
  toast('已回到湖畔站');
}
function updateStationPrompt(){
  const stop=lakeRail?.stop;
  $('trainView').hidden=trip.phase!=='riding'||scenicView;
  const visible=stop&&!scenicView&&(atStation()||riding());
  stationSign.hidden=!visible;
  if(!visible)return;
  const moving=stop.phase==='running';
  const open=stop.phase==='open';
  const waiting=moving&&lakeRail.length-stop.distance>46;
  let title=waiting?'候车 · 快进到站':moving?'列车进站中':stop.phase==='opening'?'正在开门':'车门关闭中';
  if(open)title='上车环湖 · '+Math.ceil(stop.timer)+' 秒';
  if(trip.phase==='riding'&&waiting)title='提前回站';
  else if(trip.phase==='riding'&&open)title='即将发车';
  stationSign.disabled=riding()?trip.phase!=='riding'||!waiting:!open&&!waiting;
  const label=(!stationSign.disabled&&!IS_MOBILE?'E · ':'')+title;
  if(stationSign.textContent!==label)stationSign.textContent=label;
}
stationSign.onclick=stationAction;
$('trainView').onclick=()=>{
  sound.cue('tap');
  trip.wide=!trip.wide;
  $('trainView').textContent=trip.wide?'车窗近景':'列车全景';
};


function focusFrame() { return state.onBike ? state.q : foot.q; }
function focusPos() { return state.onBike ? player.position : walker.position; }
function focusSpeed() { return riding()?lakeRail.stop.speed:state.onBike ? state.speed : foot.speed; }

/* ---------- HUD ---------- */
let toastTimer = 0;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1400);
}
function syncHud() {
  $('coin').textContent = state.coin >= 10000 ? (state.coin / 10000).toFixed(1) + '万' : state.coin;
  $('parcel').textContent = state.parcel;
  $('lvNum').textContent = state.lv;
  $('lvFill').style.width = (state.xp / state.xpMax * 100) + '%';
  $('lvTxt').textContent = state.xp + '/' + state.xpMax;
}
function addXp(n) {
  state.xp += n;
  while (state.xp >= state.xpMax) {
    state.xp -= state.xpMax;
    state.lv++;
    sound.cue('level');
    state.xpMax = Math.round(state.xpMax * 1.35);
    toast('升级！Lv.' + state.lv);
  }
  syncHud();
}

const pickupMarker = makeMarker(0xf24428);
const dropMarker = makeMarker(0x18a16b);
let deliverySites=[],deliveryPicker=null;
let destination=null, sender=null, goods='', reward=0, outfitter;
const packages=['一包雏菊种子','一篮刚烤好的面包','一盒草莓茶','一本旅行手记'];
const neighbors=neighborhood(scene,gltfLoader,S,CFG.riderHeight,IS_MOBILE,lightRig.apply);
function waitingSpot(site){
  const forward=fFwd(site.q,new THREE.Vector3()),right=fRight(site.q,new THREE.Vector3());
  for(const [x,z] of [[1.55,.1],[-1.55,.1],[1.2,.72],[-1.2,.72],[1.09,0],[-1.09,0],[0,1.32]]){
    const up=site.position.clone().sub(PLANET.C).addScaledVector(right,x*S).addScaledVector(forward,z*S).normalize();
    const q=frameFromDir(up,forward);
    if(paveDir(up)&&!driveDir(up)&&!blockedAt(q,1.05))return {q,position:PLANET.C.clone().addScaledVector(up,groundR(up))};
  }
}
dropMarker.visible = false;
function showTaskNotice() {
  const bar = document.querySelector('.taskbar');
  bar.hidden = false;
  bar.dataset.phase = state.phase;
  $('taskCount').textContent = '已送 ' + state.delivered;
}

function nextTask(previewSite) {
  const site=previewSite||deliveryPicker.next(focusPos(),state.resident?.kind,state.resident?null:fFwd(focusFrame()));
  state.resident=site;
  state.target=site.position.clone();
  state.targetQ=site.q.clone();
  neighbors.arrive(site);
  const pickup=state.phase==='pickup';
  if(pickup){
    destination=null;
    sender=site;
    goods=packages[state.delivered%packages.length];
  }
  placeMarker(pickup?pickupMarker:dropMarker,state.targetQ);
  (pickup?dropMarker:pickupMarker).visible=false;
  $('taskTitle').textContent=pickup?'找'+site.name+'接单':'送给'+site.name;
  $('taskDesc').textContent=pickup?'靠近后与居民交谈':goods;
  $('approach').hidden=true;
  showTaskNotice();
}

function canTalk() {
  return !riding() && !loading && !scenicView && state.target && arcDist(focusPos(),state.target)<CFG.reachRadius &&
    (state.onBike ? Math.abs(state.speed)<2*S : !foot.air && !foot.swimming);
}
function talk() {
  if(!canTalk() || $('mask').classList.contains('on'))return;
  state.speed=foot.speed=0;
  neighbors.greet();
  if(state.phase==='pickup'&&!destination){
    destination=deliveryPicker.next(focusPos(),sender.kind);
    reward=120+Math.round(destination.distance/S*.32);
  }
  openPanel('talk');
}
function reachTarget() {
  if(!canTalk()||!destination)return;
  neighbors.greet();
  state.stopTime=state.onBike ? .32 : 0;
  if(state.phase==='pickup'){
    state.parcel=1;
    sound.cue('accept');
    state.phase='deliver';
    if(!reducedMotion.matches)flyLetter();
    nextTask(destination);
    toast('已接单 · 送给'+destination.name);
  }else{
    state.parcel=0;
    state.coin+=reward;
    state.delivered++;
    sound.cue('delivery');
    addXp(35);
    outfitter.save();
    state.phase='pickup';
    toast('已送达 · +'+reward+' 金币 · +35 经验');
    if(!reducedMotion.matches)celebrate();
    nextTask();
  }
  syncHud();
}
$('approach').onclick=talk;
$('confirmJob').onclick=()=>{
  if($('confirmJob').hidden)return;
  $('pClose').click();
  reachTarget();
};

/* ---------- 输入 ---------- */
const keys = {};
addEventListener('keydown', e => {
  if (loading || $('mask').classList.contains('on') || e.defaultPrevented || scenicView) return;
  if (e.code === 'Space' && e.target.closest('button,[role=button]') && e.target.matches(':focus-visible')) return;
  keys[e.code] = true;
  if (e.code === 'Space') e.preventDefault();
});
addEventListener('keyup', e => { keys[e.code] = false; });

$('hint').textContent = IS_MOBILE
  ? '左侧移动 · 右侧拖动镜头 · 持续向前跑 · 轻点跳'
  : 'WASD 移动 · 右侧拖动/鼠标右键转镜头 · F 上下车 · 空格跳';
addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
addEventListener('gesturestart', e => e.preventDefault());
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('dblclick', e => e.preventDefault());
addEventListener('orientationchange', () => setTimeout(resize, 250));
document.addEventListener('visibilitychange', () => { if (!document.hidden) clock.getDelta(); });

const stick = $('stick'), knob = $('knob');
const joystick = installFloatingStick({stage:$('stage'),canvas,stick,knob,
  enabled:() => !riding() && !loading && !scenicView && !$('mask').classList.contains('on') && !document.body.classList.contains('quiet')});
const stickVec = joystick.vector;

let gasOn = false, brakeOn = false, jumpBuffer = 0, landingTime = 0;
function queueJump() { jumpBuffer = .14; }
let cameraPitch = 0;
const cameraDrag=installCameraDrag({stage:$('stage'),canvas,
  enabled:() => !loading && !scenicView && !$('mask').classList.contains('on'),
  rotate:(yaw,pitch) => {
    if(riding()){trip.yaw+=yaw;return;}
    const actor=state.onBike?state:foot;
    actor.camOff=THREE.MathUtils.euclideanModulo(actor.camOff+yaw+Math.PI,Math.PI*2)-Math.PI;
    cameraPitch=clamp(cameraPitch+pitch,-.22,.65);
  }});
installTapJump({stage:$('stage'),
  acceptsTarget:target => target === canvas || target === $('stage') || stick.contains(target),
  enabled:() => !riding() && !state.onBike && !foot.swimming && !loading && !scenicView && !$('mask').classList.contains('on'),
  jump:queueJump});
function resetMovement() {
  for (const key of Object.keys(keys)) delete keys[key];
  joystick.reset();
  cameraDrag.reset();
  gasOn = false; brakeOn = false;
  foot.forwardTime = 0; foot.autoRun = false; jumpBuffer = 0;
}
addEventListener('blur',resetMovement);
document.addEventListener('visibilitychange',() => { if (document.hidden) resetMovement(); });
if ($('btnRide')) $('btnRide').addEventListener('click', toggleRide);
addEventListener('keydown', e => {
  if (e.repeat || loading || scenicView || $('mask').classList.contains('on')) return;
  if(e.code==='KeyE'){if(!stationSign.hidden)stationAction();else talk();}
  if(riding())return;
  if (e.code === 'KeyF' && !scenicView) toggleRide();
  if (e.code === 'Space' && keys.Space && !state.onBike && !foot.swimming && !scenicView) queueJump();
});

function openPanel(panel) {
  resetMovement();
  sound.cue(panel==='talk'||panel==='help'?'tap':panel);
  const list = $('pList');
  outfitter.close();
  list.replaceChildren();
  $('mask').dataset.panel=panel;
  $('confirmJob').hidden=panel!=='talk';
  $('pClose').textContent=panel==='talk'?'稍后再来':'返回街道';
  const line = (label,value) => {
    const row = document.createElement('div');
    const detail = document.createElement('b');
    detail.textContent = value;
    row.append(label,detail);
    list.append(row);
  };
  if(panel==='talk'){
    const pickup=state.phase==='pickup';
    $('pTitle').textContent=state.resident.name;
    const message=document.createElement('p');
    message.className='speech';
    message.textContent=pickup?'能帮我把'+goods+'送给'+destination.name+'吗？':'是'+sender.name+'寄来的'+goods+'！辛苦你跑这一趟啦。';
    list.append(message);
    sound.speak(state.resident.kind,message.textContent);
    line('送给'+destination.name,Math.round(destination.distance/S)+' 米');
    line('委托报酬',reward+' 金币 · 35 经验');
    $('confirmJob').textContent=pickup?'接受委托':'交付包裹';
  } else if (panel === 'task') {
    $('pTitle').textContent = '任务笔记';
    line($('taskTitle').textContent, $('dist').textContent);
    line($('taskDesc').textContent, IS_MOBILE?'点击对话':'按 E 对话');
    line('本次送达', state.delivered + ' 单');
    if(destination)line('委托报酬',reward+' 金币 · 35 经验');
  } else if (panel==='bag'||panel==='shop'){
    $('pTitle').textContent=panel==='bag'?'小熊背包':'星球车行';
    outfitter.open(panel,list,state.parcel?goods:'暂无包裹');
  } else {
    $('pTitle').textContent = '设置与操作';
    sound.controls(list);
    line('居民委托',IS_MOBILE?'靠近后点对话':'靠近后按 E 对话');
    line('骑行', IS_MOBILE?'左侧上推加速，下拉减速':'WASD 或方向键 · 空格刹车');
    line('上下车', IS_MOBILE?'停稳后点爪印':'停稳后按 F');
    line('步行', IS_MOBILE?'持续前推跑步，轻点空白跳跃':'持续前进跑步，空格跳跃');
    line('转动镜头', '拖动画面右侧');
    line('远眺星球', IS_MOBILE?'点击小地图':'V 或点击小地图');
  }
  $('mask').classList.add('on');
  (panel==='talk'?$('confirmJob'):$('pClose')).focus();
}
document.querySelectorAll('.bbtn').forEach(button => button.addEventListener('click', () => openPanel(button.dataset.panel)));
document.querySelectorAll('.bbtn').forEach(b => b.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); b.click(); }
}));
$('pClose').onclick = () => {
  sound.hush();
  sound.cue('close');
  $('mask').classList.remove('on');
  $('confirmJob').hidden=true;
  outfitter.close();
};
$('btnGear').onclick = () => openPanel('help');
function syncMapView() {
  for (const id of ['mini', 'mapLocation']) {
    const target = $(id);
    target.setAttribute('aria-pressed', String(scenicView));
    target.setAttribute('aria-label', scenicView ? '返回骑行视角' : '星球远眺');
    target.title = scenicView ? '再次点击地图：返回骑行视角' : '点击地图：星球远眺';
  }
}
function toggleView() {
  sound.cue('map');
  scenicView = !scenicView;
  resetMovement();
  syncMapView();
}
for (const id of ['mini', 'mapLocation']) {
  const target = $(id);
  target.addEventListener('click', toggleView);
  target.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault(); e.stopPropagation();
    if (!e.repeat) toggleView();
  });
}
$('btnQuiet').onclick = () => {
  sound.cue('tap');
  joystick.reset();
  const quiet = document.body.classList.toggle('quiet');
  $('btnQuiet').textContent = quiet ? '显示界面' : '收起界面';
  $('btnQuiet').setAttribute('aria-pressed', String(quiet));
};
addEventListener('keydown', e => {
  if (e.repeat || loading) return;
  if ($('mask').classList.contains('on')) {
    if (e.code === 'Escape') $('pClose').click();
    return;
  }
  if (e.code === 'KeyV') toggleView();
  if (e.code === 'KeyH') $('btnQuiet').click();
});
syncMapView();
document.querySelector('.taskbar').addEventListener('click', () =>
  document.querySelector('.bbtn[data-panel="task"]').click());
document.querySelectorAll('.res .plus').forEach(p => p.addEventListener('click', e => {
  e.stopPropagation();
  document.querySelector('.bbtn[data-panel="shop"]').click();
}));

/* ---------- 小地图：角色前方朝上，与距离箭头共用屏幕左右基准 ---------- */
const mini = $('mini'), mg = mini.getContext('2d');
function buildMiniImage() {
  const W = GRID.gw, H = GRID.gh;
  if (!GRID.ground) return;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const img = g.createImageData(W, H);
  for (let v = 0; v < H; v++) {
    const theta = (v + 0.5) / H * Math.PI;
    for (let u = 0; u < W; u++) {
      const i = v * W + u;
      const rel = GRID.ground[i] - PLANET.R;
      const oi = Math.min(GRID.oh - 1, (v * GRID.oh / H) | 0) * GRID.ow +
        Math.min(GRID.ow - 1, (u * GRID.ow / W) | 0);
      let r, gg, b;
      const phi = ((u + 0.5) / W - 0.5) * Math.PI * 2;
      _lakeWorld.set(Math.sin(theta) * Math.sin(phi), Math.cos(theta), Math.sin(theta) * Math.cos(phi)).multiplyScalar(600).add(PLANET.C);
      if (isLakeWater(_lakeWorld)) { r = 89; gg = 148; b = 145; }
      else if (GRID.occ && GRID.occ[oi]) { r = 186; gg = 178; b = 166; }   // 楼 / 树 / 石
      else if (GRID.surf && (GRID.surf[oi] & M_DRIVE)) { r = 71; gg = 76; b = 84; }   // 车道，跟 CITY_TINT 一致
      else if (GRID.surf && GRID.surf[oi]) { r = 120; gg = 116; b = 106; }           // 人行道
      else if (rel > FLAT * 2) { r = 150; gg = 132; b = 104; }        // 山
      else { r = 96; gg = 118; b = 84; }                              // 草地 / 空地
      img.data[i * 4] = r; img.data[i * 4 + 1] = gg; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  GRID.miniPixels=img.data;
  GRID.img = cv;
}

const _mmU = new THREE.Vector3(), _mmN = new THREE.Vector3(), _mmE = new THREE.Vector3();
const _mmD = new THREE.Vector3(),_navOffset=new THREE.Vector2();
let miniRaster=null;
function drawMini() {
  /* PX 是画布像素边长，RV 是小地图半径对应的世界米数（跟着巨人尺度放大） */
  const PX = mini.width, RV = 62 * S;
  mg.fillStyle = '#1a222a';
  mg.fillRect(0, 0, PX, PX);
  const fq = focusFrame(), fp = focusPos();
  navigationAxes(fq,_mmU,_mmN,_mmE);
  const k = PX / (RV * 2);

  if (GRID.miniPixels) {
    if(!miniRaster||miniRaster.width!==PX)miniRaster=mg.createImageData(PX,PX);
    renderHeadingMap(GRID.miniPixels,GRID.gw,GRID.gh,miniRaster.data,PX,PLANET.R,RV,_mmU,_mmN,_mmE);
    mg.putImageData(miniRaster,0,0);
  }

  const dot = (pos, color, r) => {
    _mmD.copy(pos).sub(fp);
    const x = PX / 2 + _mmD.dot(_mmE) * k, y = PX / 2 - _mmD.dot(_mmN) * k;
    if (Math.abs(x - PX / 2) > PX / 2 - r || Math.abs(y - PX / 2) > PX / 2 - r) return;
    mg.fillStyle = color;
    mg.beginPath(); mg.arc(x, y, r, 0, 7); mg.fill();
  };

  if (state.target) {
    /* 目标可能在视野外，把它压到边缘上 */
    _mmD.copy(state.target).sub(fp);
    let dx = _mmD.dot(_mmE), dy = _mmD.dot(_mmN);
    const d = Math.hypot(dx, dy);
    const edge=RV*(1-18/PX);
    if (d > edge) { dx *= edge / d; dy *= edge / d; }
    mg.fillStyle = state.phase === 'pickup' ? '#ff5a4a' : '#38c76a';
    mg.beginPath(); mg.arc(PX / 2 + dx * k, PX / 2 - dy * k, 7, 0, 7); mg.fill();
  }
  if (!state.onBike) dot(player.position, '#ff9d2e', 4);
  for (const car of traffic) if (car.alive) dot(car.mesh.position, '#10161c', 2.5);

  /* 角色前方固定朝上；道路和目标跟随角色转向。 */
  mg.save();
  mg.translate(PX / 2, PX / 2);
  mg.fillStyle = '#ffd24a';
  mg.beginPath();
  mg.moveTo(0, -10); mg.lineTo(7, 9); mg.lineTo(0, 4); mg.lineTo(-7, 9);
  mg.closePath();
  mg.fill();
  mg.restore();
}

/* ---------- 物理 ---------- */
/* 地表半径在路缘、草坡处会跳一下，直接贴上去人会瞬移，拿上一帧的值做平滑。
   跳变超过 8 米当成重生 / 传送，直接贴过去不平滑。 */
const _sbU = new THREE.Vector3();
function syncBody(obj, q, h, ent, k) {
  fUp(q, _sbU);
  let gr = groundR(_sbU);
  if (ent === foot && ent.swimming) gr = waterSurfaceR(_sbU) - 0.65 * S;
  /* 天桥楼梯 / 桥面：脚下一步之内有桥面就踩上去（桥下马路上不受影响） */
  else if ((ent === foot || ent === state) && footbridgeWalk) {
    const support = footbridgeWalk.support(_sbU, (ent.gr ?? gr) + h);
    if (Number.isFinite(support) && support > gr) {
      gr = support;
      // The collision height must follow the ramp immediately. Smoothing it
      // behind a moving bike makes the next frame see the ramp as a wall.
      ent.gr = gr;
    }
  }
  if (ent) {
    if (ent.gr === undefined || Math.abs(gr - ent.gr) > 8) ent.gr = gr;
    else ent.gr += (gr - ent.gr) * k;
    gr = ent.gr;
  }
  obj.position.copy(PLANET.C).addScaledVector(_sbU, gr + h);
  obj.quaternion.copy(q);
}

/* 撞墙时沿墙滑行：朝斜前方试着挪一点，但朝向不变。返回是否畅通。
   allowWater 只有步行会传：步行同时按天桥的楼梯 / 桥面 / 栏杆来判断 */
function slide(q, out, step, r, allowWater = false) {
  const ent = allowWater ? foot : state;
  const jumpHeight = allowWater ? foot.h : 0;
  let feetR = (ent.gr ?? groundR(fUp(q, _sbU))) + jumpHeight;
  const clear = sweepSphere(q, out, step, r, PLANET.R, (trial, radius) => {
    if (blockedAt(trial, radius, allowWater, allowWater, feetR)) return true;
    fUp(trial, _sbU);
    feetR = Math.max(groundR(_sbU), footbridgeWalk?.support(_sbU, feetR) ?? -Infinity) + jumpHeight;
    return false;
  });
  if (footbridgeWalk && Number.isFinite(footbridgeWalk.support(fUp(out, _sbU), feetR)))
    ent.gr = feetR - jumpHeight;
  return clear;
}
/* ?auto 时自动朝任务点打方向，用来无人值守跑一遍「取信 -> 送达」全流程 */
const _asU = new THREE.Vector3(), _asF = new THREE.Vector3();
const _asD = new THREE.Vector3(), _asC = new THREE.Vector3();
function autoSteer(q) {
  if (!state.target) return 0;
  fUp(q, _asU);
  _asD.copy(state.target).sub(PLANET.C).normalize();
  _asD.addScaledVector(_asU, -_asD.dot(_asU));
  if (_asD.lengthSq() < 1e-8) return 0;
  _asD.normalize();
  fFwd(q, _asF);
  return clamp(Math.atan2(_asC.crossVectors(_asF, _asD).dot(_asU), _asF.dot(_asD)) * 1.6, -1, 1);
}

const _plQ = new THREE.Quaternion();
function updatePlayer(dt) {
  state.stopTime = Math.max(0, state.stopTime - dt);
  let th = 0, st = 0;
  /* 自动驾驶（?auto / 自测）：朝任务点打方向。两个必须处理的细节——
     一是快到了要收油（到达判定要求车速低于 6m/s，全油门会以 50km/h 冲过标记）；
     二是顶上墙角后 slide 只能左右偏一点、出不来，得倒车脱困。 */
  if (AUTO || state.autoDrive) {
    if (state.esc > 0) {
      state.esc -= dt;
      th -= 1;
      st += state.escS;
    } else {
      if (state.speed < 0.2 * S) {
        state.slowT = (state.slowT || 0) + dt;
        if (state.slowT > 0.5) { state.esc = 1.1; state.escS = Math.random() < 0.5 ? -1 : 1; state.slowT = 0; }
      } else state.slowT = 0;
      st += autoSteer(state.q);
      const near = state.target && arcDist(player.position, state.target) < 4 * S;
      th += near ? (state.speed > 1.3 * S ? -1 : 0.15) : 1;
    }
  }
  if (keys.KeyW || keys.ArrowUp || gasOn) th += 1;
  if (keys.KeyS || keys.ArrowDown || brakeOn) th -= 1;
  if (keys.KeyA || keys.ArrowLeft) st += 1;
  if (keys.KeyD || keys.ArrowRight) st -= 1;
  st -= stickVec.x;
  if (stickVec.y < -0.25) th += -stickVec.y;
  if (stickVec.y > 0.25) th -= stickVec.y;
  th = clamp(th, -1, 1);
  st = clamp(st, -1, 1);
  state.braking=!!keys.Space||th*state.speed<0;
  state.motorLoad=state.braking?0:Math.abs(th);

  if (th > 0) state.speed += CFG.accel * th * dt;
  else if (th < 0) {
    if (state.speed > 0.1 * S) state.speed -= CFG.brake * (-th) * dt;
    else state.speed -= CFG.accel * 0.5 * (-th) * dt;
  }
  state.speed -= state.speed * CFG.drag * dt;
  if (keys.Space) state.speed = Math.sign(state.speed) * Math.max(0, Math.abs(state.speed) - CFG.brake * 1.2 * dt);
  if (state.stopTime > 0) {
    state.speed = 0;
  }
  if (state.target) {
    const remaining = arcDist(player.position, state.target) - CFG.reachRadius;
    if (remaining < 6 * S) {
      const limit = Math.sqrt((1.25 * S) ** 2 + 2 * CFG.brake * Math.max(0, remaining));
      state.speed = clamp(state.speed, -limit, limit);
      if(remaining<0 && !th)state.speed=0;
    }
  }
  state.speed = clamp(state.speed, -5 * S, CFG.maxSpeed);
  if (Math.abs(state.speed) < 0.05 * S) state.speed = 0;

  /* 车速太低时轮胎「抓不住地」，转向也就打不动 */
  const grip = clamp(Math.abs(state.speed) / (3.5 * S), 0, 1);
  turn(state.q, st * CFG.steer * dt * grip * Math.sign(state.speed || 1));

  const step = state.speed * dt;
  if (!slide(state.q, _plQ, step, CFG.bikeRadius)) {
    if(Math.abs(state.speed)>4*S)sound.cue('bump');
    state.speed *= 0.35;
    state.hits = (state.hits || 0) + 1;
  }
  state.q.copy(_plQ);
  syncBody(player, state.q, 0, state, Math.min(1, dt * 8));

  const lean = -st * clamp(Math.abs(state.speed) / CFG.maxSpeed, 0, 1) * 0.3;
  rig.rotation.z += (lean - rig.rotation.z) * Math.min(1, dt * 8);
}

/* ---------- 步行 / 跑 / 跳 ---------- */
const camF = new THREE.Vector3(), camR = new THREE.Vector3(), moveDir = new THREE.Vector3();
const _ftU = new THREE.Vector3(), _ftF = new THREE.Vector3(), _ftC = new THREE.Vector3();
const _ftQ = new THREE.Quaternion();
function updateFoot(dt) {
  /* 操作是「相对镜头」的：先把镜头朝向投到脚下那块切平面上 */
  fUp(foot.q, _ftU);
  camera.getWorldDirection(camF);
  camF.addScaledVector(_ftU, -camF.dot(_ftU));
  if (camF.lengthSq() < 1e-8) fFwd(foot.q, camF);
  camF.normalize();
  camR.crossVectors(camF, _ftU).normalize();          // 屏幕右方向

  moveDir.set(0, 0, 0);
  moveDir.addScaledVector(camF, -stickVec.y).addScaledVector(camR, stickVec.x);
  if (keys.KeyW || keys.ArrowUp) moveDir.add(camF);
  if (keys.KeyS || keys.ArrowDown) moveDir.sub(camF);
  if (keys.KeyD || keys.ArrowRight) moveDir.add(camR);
  if (keys.KeyA || keys.ArrowLeft) moveDir.sub(camR);
  /* ?auto 步行时也直奔任务点，没有任务点就一直往前走 */
  if (AUTO) {
    if (state.target) moveDir.add(_asD.copy(state.target).sub(PLANET.C).normalize()
      .addScaledVector(_ftU, -_asD.dot(_ftU)));
    else moveDir.add(camF);
  }

  let mag = Math.min(1, moveDir.length());
  const forward = -stickVec.y + Number(!!(keys.KeyW || keys.ArrowUp)) - Number(!!(keys.KeyS || keys.ArrowDown));
  const horizontal = stickVec.x + Number(!!(keys.KeyD || keys.ArrowRight)) - Number(!!(keys.KeyA || keys.ArrowLeft));
  const orbitStep = cameraDrag.active ? 0 : walkOrbitDelta(horizontal,forward,dt);
  const autoRun = updateAutoRun(foot, dt, forward, mag > .08, foot.swimming);
  const running = autoRun || gasOn || keys.ShiftLeft || keys.ShiftRight;
  if (mag > 0.08) {
    moveDir.addScaledVector(_ftU, -moveDir.dot(_ftU)).normalize();
    const target = (foot.swimming ? (running ? 2.2 : 1.35) * S : running ? CFG.runSpeed : CFG.walkSpeed) * mag;
    foot.speed += (target - foot.speed) * Math.min(1, dt * 9);
    fFwd(foot.q, _ftF);
    const dh = Math.atan2(_ftC.crossVectors(_ftF, moveDir).dot(_ftU), _ftF.dot(moveDir));
    const step = dh * Math.min(1, dt * CFG.footTurn);
    turn(foot.q, step);
    foot.camOff -= step; // Keep camera heading independent of facing, including walking toward the camera.
  } else {
    mag = 0;
    foot.speed += (0 - foot.speed) * Math.min(1, dt * 12);
    if (foot.speed < 0.05 * S) foot.speed = 0;
  }

  if (!slide(foot.q, _ftQ, foot.speed * dt, CFG.footRadius, true)) foot.speed *= 0.3;
  foot.q.copy(_ftQ);
  if(foot.swimming)lakeRail?.clearSwimmer(foot.q);
  foot.camOff += orbitStep;
  fUp(foot.q, _ftU);
  const inWater = isLakeWater(_lakeWorld.copy(_ftU).multiplyScalar(600).add(PLANET.C));
  const swimming = inWater && waterSurfaceR(_ftU) - groundR(_ftU) > (foot.swimming ? .58 : .68) * S;
  if (swimming !== foot.swimming) {
    sound.cue('splash');
    foot.swimming = swimming;
    if (swimming) { jumpBuffer = 0; foot.air = false; foot.vy = 0; foot.h = 0; toast('开始游泳 · 摇杆划水'); }
  }

  /* 高度只在「离地」这一维上算重力，方向由 frame 的本地 up 给出 */
  if (foot.air) {
    foot.vy -= CFG.gravity * dt;
    foot.h += foot.vy * dt;
    if (foot.h <= 0 && foot.vy < 0) {
      foot.h = 0;
      foot.air = false;
      landingTime = .18;
      sound.cue('land');
      foot.vy = 0;
      boy.cur = '';
    }
  } else {
    foot.h += (0 - foot.h) * Math.min(1, dt * 10);
  }
  if (jumpBuffer > 0 && !foot.air && !foot.swimming) {
    jumpBuffer = landingTime = 0;
    foot.air = true;
    foot.vy = CFG.jumpVel;
    sound.cue('jump');
    boy.cur = '';
    playAnim('jump', { fade: .06, once: true, speed: 1.35 });
  }
  jumpBuffer = Math.max(0, jumpBuffer - dt);
  landingTime = Math.max(0, landingTime - dt);
  const stretch = reducedMotion.matches || foot.swimming ? 0 :
    foot.air ? .06 * Math.abs(foot.vy / CFG.jumpVel) : -.10 * Math.sin(Math.PI * landingTime / .18);
  walkerRig.scale.set(1 - stretch * .5, 1 + stretch, 1 - stretch * .5);
  syncBody(walker, foot.q, foot.h, foot, Math.min(1, dt * 10));
  footShadow.visible = !foot.swimming;
  footShadow.position.y = .09 - foot.h;
  footShadow.material.uniforms.strength.value = .46 / (1 + foot.h);

  if (!foot.air) {
    if (foot.swimming) playAnim('swim', { fade: .25, speed: foot.speed > .2 ? clamp(foot.speed / (1.35 * S), .7, 1.4) : .55 });
    else if (foot.speed > CFG.walkSpeed * 1.15) playAnim('run', { fade: 0.16, speed: clamp(foot.speed / CFG.runSpeed, 0.65, 1.5) });
    else if (foot.speed > 0.2) playAnim('walk', { fade: 0.16, speed: clamp(foot.speed / CFG.walkSpeed, 0.5, 1.6) });
    else playAnim('idle', { fade: 0.2 });
  }
}

const camGoal = new THREE.Vector3(), lookGoal = new THREE.Vector3();
const camQ = new THREE.Quaternion();
const _cUp = new THREE.Vector3(), _cDir = new THREE.Vector3();
const _cdU = new THREE.Vector3(), _cdQ = new THREE.Quaternion(), _scenicDir = new THREE.Vector3();
const INSPECT = /(\?|&)insp/.test(location.search);
/* ?top=200 从正上方看，用来核对出生点、路面掩码、车流是不是真在马路上 */
const TOPDOWN = parseFloat((location.search.match(/[?&]top=?(\d*)/) || [])[1] || 0) ||
  (/(\?|&)top/.test(location.search) ? 60 * S : 0);

/* 镜头往后退时撞到楼就拉近一点 */
function cameraDistance(want) {
  const compact=inTown(focusPos(),14);
  for (let d = compact?S:3*S; d <= want; d += compact ? .45*S : .9*S) {
    _cdQ.copy(camQ);
    turn(_cdQ, Math.PI);
    advance(_cdQ, d);
    if (blockedDir(fUp(_cdQ, _cdU), true)) return Math.max((compact?1.5:5.5)*S, d - 0.9 * S);
  }
  return want;
}

function updateCamera(dt) {
  if(riding()&&!scenicView){
    const station=lakeRail.stop;
    const full=trip.wide?1:0;
    trip.blend=reducedMotion.matches?full:THREE.MathUtils.damp(trip.blend,full,4.2,dt);
    const angle=trip.yaw+trip.blend*(camera.aspect<.8?1.22:.66);
    const radius=THREE.MathUtils.lerp(camera.aspect<.8?22:26,Math.min(128,121/Math.min(camera.aspect,1.64)),trip.blend);
    _cUp.set(0,1,0).applyQuaternion(station.frame);
    camera.up.copy(_cUp);
    _cDir.set(-Math.cos(angle),0,-Math.sin(angle)).applyQuaternion(station.frame);
    const aim=lookGoal.copy(walker.position).addScaledVector(_cUp,2.95);
    aim.addScaledVector(fFwd(station.frame),-16*trip.blend);
    camera.position.copy(aim).addScaledVector(_cDir,radius).addScaledVector(_cUp,1.28+23*trip.blend);
    camera.lookAt(aim);
    if(camera.fov!==48){camera.fov=48;camera.updateProjectionMatrix();}
    return;
  }
  const q = focusFrame();
  const p = focusPos();

  /* Orbit responds only to current input; no delayed recentering after release. */
  camQ.copy(q);
  turn(camQ, state.onBike ? state.camOff : foot.camOff);
  fUp(camQ, _cUp);
  fFwd(camQ, _cDir);
  /* 必须同步 up：否则 lookAt 拿世界 +Y 当上方，跑到星球另一面镜头就倒过来了 */
  camera.up.copy(_cUp);

  if (TOPDOWN) {
    camera.position.copy(p).addScaledVector(_cUp, TOPDOWN);
    camera.up.copy(_cDir);
    camera.lookAt(p);
    return;
  }

  if (INSPECT) {
    fRight(camQ, _rt);
    camera.position.copy(p).addScaledVector(_rt, 3.4 * S).addScaledVector(_cUp, 1.2 * S).addScaledVector(_cDir, 0.6 * S);
    camera.lookAt(lookGoal.copy(p).addScaledVector(_cUp, 0.9 * S));
    return;
  }

  /* 跟随镜头按场景尺度 S 定位；速度本身已经乘过 S。 */
  const wide = scenicView;
  const rush = wide || !state.onBike || reducedMotion.matches ? 0 : THREE.MathUtils.smoothstep(state.speed / S, 3, 13);
  const fov = wide ? 48 : THREE.MathUtils.damp(camera.fov, 48 + 5 * rush, 5, dt);
  if (Math.abs(camera.fov - fov) > .001) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  const overviewNoFog = scenicView;
  const fogNear = overviewNoFog ? 1000000 : CFG.fog[0];
  const fogFar = overviewNoFog ? 1000001 : CFG.fog[1];
  scene.fog.near += (fogNear - scene.fog.near) * Math.min(1, dt * 6);
  scene.fog.far += (fogFar - scene.fog.far) * Math.min(1, dt * 6);
  atmosphere.setOverview(overviewNoFog);
  if (wide) {
    // Scenic view is an actual orbital shot: aim at the planet centre and
    // place the camera far enough out that the complete sphere fits on both
    // desktop and portrait phone viewports.
    const scenicDistance = overviewDistance(PLANET.R, camera.fov, camera.aspect);
    _scenicDir.copy(_cUp).normalize();
    camGoal.copy(PLANET.C).addScaledVector(_scenicDir, scenicDistance);
    camera.position.lerp(camGoal, Math.min(1, dt * 2.4));
    camera.up.copy(_cDir);
    camera.lookAt(PLANET.C);
    return;
  }
  const base = state.onBike ? 8.0 * S + Math.abs(state.speed) * 0.11 : 7.2 * S + foot.speed * 0.2;
  const back = cameraDistance(base);
  // Bike camera sits a little closer and lower, aimed slightly higher, so the
  // view is flatter (~23° down instead of ~29°) and more of the street frontage shows.
  const shore=1-THREE.MathUtils.smoothstep(p.distanceTo(railLookout),25,99);
  const high = (state.onBike ? 3.1 : 3.0) * S + back * cameraPitch+1.3*shore;
  camGoal.copy(p).addScaledVector(_cDir, -back).addScaledVector(_cUp, high + back * (state.onBike ? 0.18 : 0.22));
  lookGoal.copy(p).addScaledVector(_cDir, (state.onBike ? -0.8 : 4.2) * S).addScaledVector(_cUp, (state.onBike ? 1.5 : 1.1) * S);
  lookGoal.addScaledVector(_cUp,shore*4.3);
  camera.position.copy(camGoal);
  camera.lookAt(lookGoal);
}

function updateMarkers(dt, time) {
  neighbors.update(dt,time,focusPos(),scenicView,camera);
  [pickupMarker, dropMarker].forEach(m => {
    if (!m.visible) return;
    m.userData.ring.rotation.z += dt * 1.6;
    updateTaskMarker(m,{overview:scenicView,camera,viewportHeight:canvas.clientHeight||innerHeight,baseScale:S,time});
  });
  if (!state.target) return;
  const p = focusPos();
  const d = arcDist(p, state.target);
  /* 世界是 S 倍巨人尺度，HUD 上换算回真人尺度：
     不然一辆电动车会显示 150km/h、送一趟信要跑 900 米。 */
  $('dist').textContent = Math.round(d / S) + ' m';
  navigationOffset(focusFrame(),p,state.target,_navOffset);
  $('arw').style.transform = `rotate(${distanceArrowRotation(_navOffset) * 180 / Math.PI}deg)`;
  const angle=Math.atan2(_navOffset.x,-_navOffset.y)*180/Math.PI;
  const direction=Math.abs(angle)>145?'在身后':Math.abs(angle)<17?'正前方':(angle<0?'左':'右')+(Math.abs(angle)<90?'前方':'后方');
  const desc=canTalk()?'可以交谈':direction+' · '+(state.phase==='pickup'?'委托人':'收件人');
  if($('taskDesc').textContent!==desc)$('taskDesc').textContent=desc;
  const action=(IS_MOBILE?'':'E  ·  ')+(state.phase==='pickup'?'与'+state.resident.name+'交谈':'交给'+state.resident.name);
  $('approach').hidden=!canTalk();
  if($('approach').textContent!==action)$('approach').textContent=action;
}

/* ---------- 主循环 ---------- */
const clock = new THREE.Clock();
/* 舞台高度自己算，不靠 100dvh。安卓 Chrome 横屏里 dvh 比真正能看见的那块高
   （地址栏、手势条各算一次），舞台一超出去，底下那排摇杆、油门、刹车就掉到
   屏幕外面点不到了。宽度交给 CSS 的 100vw，只压高度这一轴。
   每帧对一次：地址栏收起是个动画，只听 resize 会停在中间那个尺寸。 */
const stage = $('stage');
let stageH = 0;
function fitStage() {
  const vv = window.visualViewport;
  const h = Math.round(Math.min(innerHeight || 1e9, vv ? vv.height : 1e9));
  if (h > 0 && h !== stageH) { stageH = h; stage.style.height = h + 'px'; return true; }
  return false;
}
let renderScale=1,frameBudget=0,frameCount=0,slowWindows=0,fastWindows=0;
function adjustResolution(raw){
  if(bench||loading||document.hidden||raw>.9||raw<=0)return;
  frameBudget+=Math.min(.25,raw);frameCount++;
  if(frameBudget<1.5)return;
  const fps=frameCount/frameBudget;frameCount=frameBudget=0;
  slowWindows=fps<47?slowWindows+1:0;fastWindows=fps>57?fastWindows+1:0;
  if(slowWindows<2&&fastWindows<6)return;
  const next=clamp(renderScale+(slowWindows>=2?-.1:.05),IS_MOBILE ? .68 : .75,1);
  slowWindows=fastWindows=0;
  if(Math.abs(next-renderScale)>.01){renderScale=next;resize();}
}
function resize() {
  fitStage();
  if(DEBUG&&new URLSearchParams(location.search).has('bench1080')){
    renderer.setPixelRatio(1);renderer.setSize(1920,1080,false);
    camera.aspect=16/9;camera.updateProjectionMatrix();return;
  }
  const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
  const ratio=Math.min(devicePixelRatio,CFG.maxDpr,Math.sqrt((IS_MOBILE?1200000:2350000)/(w*h)))*renderScale;
  if(Math.abs(renderer.getPixelRatio()-ratio)>.001)renderer.setPixelRatio(ratio);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
if (window.visualViewport) visualViewport.addEventListener('resize', resize);

/* DEBUG 用：真正会被提交绘制的网格数，以及它们一共有多少个材质分组
   （一个 mesh 挂 N 个材质就是 N 次 draw call） */
function countDrawn(o, acc) {
  if (!o.visible) return acc;
  if (o.isMesh || o.isSprite) {
    acc.n++;
    acc.g += Array.isArray(o.material) ? o.material.length : 1;
    if (o.castShadow) acc.s++;
  }
  for (const c of o.children) countDrawn(c, acc);
  return acc;
}

/* 太阳、天空、云都得跟着「当地的上方」走，否则跑到星球侧面时
   阳光会从地下打上来、天空渐变会横过来。 */
const _lpU = new THREE.Vector3(), _lpN = new THREE.Vector3(), _lpE = new THREE.Vector3();
const bench=DEBUG&&new URLSearchParams(location.search).has('bench');
let benchStart=0,benchDone=false;
const samples=[],draws=[];
function measureFrame(time,raw){
  if(benchDone)return;
  if(!benchStart)benchStart=time;
  if(time-benchStart<3)return;
  samples.push(raw*1000);draws.push(renderer.info.render.calls);
  if(time-benchStart<11)return;
  samples.sort((a,b)=>a-b);draws.sort((a,b)=>a-b);
  const out=document.createElement('div');out.id='benchResult';
  out.textContent=`BENCH ${canvas.width}x${canvas.height} fps=${(1000*samples.length/samples.reduce((a,b)=>a+b,0)).toFixed(1)} p95=${samples[Math.floor(samples.length*.95)].toFixed(1)}ms calls=${draws[draws.length>>1]} rigs=${scene.children.filter(o=>o.name.startsWith('Neighbor_')).length}`;
  out.textContent+=` p99=${samples[Math.floor(samples.length*.99)].toFixed(1)}ms max=${samples.at(-1).toFixed(1)}ms slow=${samples.filter(ms=>ms>25).length} dist=${Math.round((state.odo||0)/S)}m`;
  out.style.cssText='position:fixed;left:0;top:34%;z-index:9999;background:#152936;color:white;font:14px monospace;max-width:100%;overflow-wrap:anywhere';document.body.append(out);benchDone=true;
}
function loop() {
  requestAnimationFrame(loop);
  if (fitStage()) resize();
  const raw=clock.getDelta(),dt = Math.min(raw, 0.05);
  const time = clock.elapsedTime;
  if(bench)measureFrame(time,raw);
  adjustResolution(raw);
  const paused = $('mask').classList.contains('on') || scenicView;
  lakeRail?.update(paused?0:dt,focusPos(),scenicView,riding());
  if (!loading && !paused) {
    if(riding())updatePassenger();
    else if (state.onBike) updatePlayer(dt);
    else updateFoot(dt);
  }
  updateStationPrompt();
  if (boy.mixer && !paused) boy.mixer.update(dt);
  if (!paused && !riding()) updateTraffic(dt);
  updateCamera(dt);
  updatePlanetClipping(camera, PLANET.C, PLANET.R);
  if (!loading && !$('mask').classList.contains('on')) updateMarkers(dt, time);

  const fp = focusPos();
  fUp(focusFrame(), _lpU);
  const shoreDistance=fp.distanceTo(railLookout);
  const dock=shoreDistance<55&&fp.distanceTo(stationMiddle)<30;
  const terrain=dock?'wood':beachRadius(fp)?'sand':paveDir(_lpU)?'paving':'grass';
  sound.update(dt,{
    throttle:state.motorLoad||0,braking:state.braking,
    speed:Math.abs(focusSpeed())/S,bike:state.onBike,air:foot.air,swimming:foot.swimming&&!state.onBike,
    walking:(!riding()&&!state.onBike),passenger:riding(),paused,terrain,
    lake:1-THREE.MathUtils.smoothstep(lakeMetric(fp),1,1.43),
    trainDistance:fp.distanceTo(lakeRail.stop.position),trainSpeed:lakeRail.stop.speed,trainPhase:lakeRail.stop.phase
  });
  horizonCull(focusFrame());
  selectSurfaces?.(camera,scenicView);
  village?.update(camera,scenicView);
  avenue?.update(camera,scenicView);
  updateBeach?.(camera,scenicView);
  streetDressing.root.visible=!scenicView;
  if(!scenicView)streetDressing.update(camera.position,false,performance.now(),camera);
  sunnyStreets?.update(camera.position,scenicView,performance.now(),camera);
  _lpN.copy(YAXIS).addScaledVector(_lpU, -YAXIS.dot(_lpU));
  if (_lpN.lengthSq() < 1e-6) fFwd(focusFrame(), _lpN);
  _lpN.normalize();
  _lpE.crossVectors(_lpN, _lpU).normalize();

  atmosphere.update(camera, fp, _lpU, _lpE, _lpN);
  lightRig.orient(_lpU);
  updateSeeds(time, fp, _lpU, _lpE, _lpN, camera, !scenicView && !reducedMotion.matches && !paveDir(_lpU));
  lakeside?.update(time);
  beachPrints?.update(time,walker.position,!loading&&!scenicView&&!state.onBike&&!foot.air&&!foot.swimming&&foot.speed>.2);
  updateGardens?.(fp,scenicView);
  if (meadowPlants) {
    meadowPlants.setVisible(!scenicView);
    if (!scenicView) meadowPlants.update(time, fp);
  }


  $('spd').textContent = Math.round(Math.abs(focusSpeed()) * 3.6 / S);
  if (DEBUG) {
    if (state.odoP) state.odo = (state.odo || 0) + state.odoP.distanceTo(fp);
    else state.odoP = new THREE.Vector3();
    state.odoP.copy(fp);
  }
  if (DEBUG && time - (state.dbgT || 0) > 0.5) {
    state.dbgT = time;
    const r = renderer.info.render;
    const cd = countDrawn(scene, { n: 0, g: 0, s: 0 });
    /* 车流有没有跑出车道：alive 的车逐个查一下自己脚下的车道掩码，
       分母是活着的车。正常应该一直是 n/n，出现 x/n 就是有车压上草地了。 */
    let carN = 0, carOn = 0;
    const carWhy = {};
    for (const c of traffic) {
      if (!c.alive) continue;
      carN++;
      if (driveAt(c.q, LANE_R)) carOn++;
      carWhy[c.why || '-'] = (carWhy[c.why || '-'] || 0) + 1;
    }
    $('dbg').textContent = `draw=${r.calls} tri=${(r.triangles / 1000) | 0}k fps=${(1 / Math.max(raw, 0.001)) | 0}\n` +
      `R=${groundR(_lpU).toFixed(1)}/${PLANET.R.toFixed(0)} 方位=${(frameBearing(focusFrame()) * 57.3).toFixed(0)}°` +
      ` ${state.onBike ? '骑车' : '步行 ' + boy.cur} 地平线内=${state.hzOn}/${horizon.length}\n` +
      `提交=${cd.n} 分组=${cd.g} 投影=${cd.s} 速=${(focusSpeed() * 3.6).toFixed(0)} 撞=${state.hits || 0}` +
      ` 车流在道=${carOn}/${carN}@${(state.carVs / Math.max(0.01, state.carTs) * 3.6 / S).toFixed(0)}km/h ` +
      Object.keys(carWhy).map(k => k + ':' + carWhy[k]).join(' ') + ` 重投=${state.carResp || 0}` +
      ` 里程=${(state.odo || 0).toFixed(0)}m/${time.toFixed(0)}s`;
  }
  if (time - (state.miniTime || 0) > .10) { drawMini(); state.miniTime = time; }
  renderScene();
}

/* ---------- 启动 ---------- */
async function boot() {
  resize();
  const environmentReady=lightRig.load(fetchAsset).catch(error=>console.warn('Sky light unavailable',error));
  const staticColliders=fetchAsset('./assets/japan/footprints-v10.bin').then(decodeFootprints).catch(()=>null);
  const c = await openCache();
  if (c) {
    const cached = await withTimeout(c.match('./assets/city-anchors-v1.bin'), 6000, null);
    setTip(cached ? '正在读取本机缓存…' : '首次加载需要下载场景资源，建议使用 Wi-Fi');
  } else {
    setTip('本机缓存不可用（需要 https 打开），每次都要重新下载');
  }
  setProgress(0.03, '加载星球城市…');
  const cityURL='./assets/city-anchors-v1.bin';
  const city=cityFromAnchors(await withRetry(cityURL,()=>fetchAsset(cityURL,f=>setProgress(.03+f*.40))));
  setProgress(0.45, '整理网格…');
  state.geoUnique=city.children.length;
  toonify(city, { palette: true, castShadow: !IS_MOBILE });
  /* 地表要单独处理两件事：
     一是 Roads 那层里有一半三角形绕序朝内（法线也跟着朝内，是模型自带的毛病），
     单面渲染会把它们整片剔掉，路面就一条条露出下面 2 米处的草地，看着像镂空破洞，
     所以地表整层改双面渲染，把被剔掉的那一半补回来；
     二是地表不投影——球壳一个面 29 单位宽、阴影图一像素 0.15 单位，
     自投影只会在地上糊出一片片脏斑（shadow acne），楼和树投影就够了。 */
  city.traverse(o => {
    if (!o.isMesh || !TERRAIN.test(o.name)) return;
    o.castShadow = false;
    for (const m of (Array.isArray(o.material) ? o.material : [o.material])) m.side = THREE.DoubleSide;
  });
  /* ?mat：地表按材质刷成纯色，天空藏起来、背景刷洋红。
     地上要是真有洞，洞里会是洋红；黑斑其实是路面的话，就会变成红色。 */
  if (/(\?|&)mat/.test(location.search)) {
    const DC = {
      City_Road: 0xff2200, City_RoadLine: 0xffffff, City_Sidewalk: 0x2266ff,
      City_Curb: 0xffee00, City_Grass: 0x00cc44, City_Meadow: 0x00ffd0, City_Rock: 0xcc00ff
    };
    city.traverse(o => {
      if (!o.isMesh || !TERRAIN.test(o.name)) return;
      for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
        if (DC[m.name] === undefined) continue;
        m.map = null; m.color.setHex(DC[m.name]); m.needsUpdate = true;
      }
    });
    atmosphere.sky.visible = false;
    scene.background = new THREE.Color(0xff00ff);
  }
  scene.add(city);
  await new Promise(r => setTimeout(r, 16));

  setProgress(0.52, '测量星球…');
  fitPlanet(city);
  setProgress(0.54, '连接圆弧路口…');
  const [roundedRoads, junctionFurniture, softTerrain, terrainProps, buildingLayout, trafficData, roadsideProps, buildingManifest, buildingMeshes, buildingAtlas, crosswalkSignals, treeAsset, treeLeafMask,grassTexture,bark,detail] = await Promise.all([
    withRetry('./assets/roads-rounded-v16.bin', () => fetchAsset('./assets/roads-rounded-v16.bin')),
    withRetry('./assets/junction-furniture-v4.json', () => fetchAsset('./assets/junction-furniture-v4.json')),
    withRetry('./assets/terrain-soft-v1.bin', () => fetchAsset('./assets/terrain-soft-v1.bin')),
    withRetry('./assets/terrain-props-v1.json', () => fetchAsset('./assets/terrain-props-v1.json')),
    withRetry('./assets/japan/districts-v4.json', () => fetchAsset('./assets/japan/districts-v4.json')),
    withRetry('./assets/traffic-lanes-v1.json', () => fetchAsset('./assets/traffic-lanes-v1.json')),
    withRetry('./assets/japan/landscape-layout-v1.json', () => fetchAsset('./assets/japan/landscape-layout-v1.json')),
    withRetry('./assets/japan/buildings-v1.json', () => fetchAsset('./assets/japan/buildings-v1.json')),
    withRetry('./assets/japan/buildings-v1.bin', () => fetchAsset('./assets/japan/buildings-v1.bin')),
    loadTex('./assets/japan/buildings-bay-v1.webp'),
    withRetry('./assets/crosswalk-signals-v1.json', () => fetchAsset('./assets/crosswalk-signals-v1.json')),
    Promise.all([
      withRetry(TREE_MESH_URL, () => fetchAsset(TREE_MESH_URL)),
      withRetry(TREE_META_URL, () => fetchAsset(TREE_META_URL))
    ]).then(([bytes,manifest])=>withLeafCards(decodeAuthoredTree(bytes,JSON.parse(new TextDecoder().decode(manifest))))),
    loadTex(TREE_LEAF_MASK_URL),loadTex(GRASS_TEXTURE_URL),loadTex(TREE_BARK_URL),loadTex(TREE_DETAIL_URL)
  ]);
  installRoadGeometry(city, decodeRoadGeometry(roundedRoads));
  installJunctionFurniture(city, JSON.parse(new TextDecoder().decode(junctionFurniture)));
  trafficLanes=createTrafficLanes(JSON.parse(new TextDecoder().decode(trafficData)),PLANET.C);
  installSoftTerrain(city, decodeRoadGeometry(softTerrain), JSON.parse(new TextDecoder().decode(terrainProps)));
  setProgress(0.57, '铺开湖岸与木码头…');
  lakeside = createLakeside(city);
  if (DEBUG) console.info('Lakeside:', lakeside.stats);
  const density = reduceSceneDensity(city);
  if (DEBUG) console.info('Scene density:', density);
  // Replace every original building, including the old lakeside landmark.
  // Each shared variant has its entrance along +Z; offline placements rotate
  // that axis toward its street and leave one clear row of frontages.
  const districts=reserveTown(JSON.parse(new TextDecoder().decode(buildingLayout)));
  const [sourceBytes,sourceAtlas]=await Promise.all([
    withRetry('./assets/japan/town-resort-v2.bin',()=>fetchAsset('./assets/japan/town-resort-v2.bin')),loadTex('./assets/japan/town-resort-v1.webp')
  ]);
  const library=decodeIdyllic(sourceBytes);
  const buildingStats = installJapanBuildings(city,
    decodeJapanAssets(buildingMeshes, JSON.parse(new TextDecoder().decode(buildingManifest))),
    japanMaterials(buildingAtlas, 'buildings'), districts.placements, IS_MOBILE);
  installBlocks(city,districts.blocks);
  village=installIdyllic(city,library,sourceAtlas,IS_MOBILE);
  if (DEBUG) console.info('Japan buildings:', JSON.stringify(buildingStats));
  installBuildingRoadLayout(city,JSON.parse(new TextDecoder().decode(roadsideProps)));

  setProgress(0.575, '替换路灯与街道组件…');
  const streetKit = await loadGLB('./assets/street-components-v1.glb');
  const streetKitStats = installStreetComponents(city, streetKit.scene, {
    radius: 602 + (604.6 - 602) / 3,
    scale: 3,
    toonify,
    crosswalkSignals: JSON.parse(new TextDecoder().decode(crosswalkSignals)),
    mobile: IS_MOBILE
  });
  if (DEBUG) console.info('Street components:', streetKitStats);

  setProgress(0.577, '架起人行天桥…');
  /* 四座双梯天桥：放在四条相距较远的双车道路段中点，楼梯塔落在两侧人行道上 */
  const footbridgeSource = await loadOne(FOOTBRIDGE_URL);
  const footbridges = installFootbridges(city, footbridgeSource, trafficLanes, {
    corridors: [0, 7, 13, 14],
    makeMaterial: (name, { color, glass }) => pastel(new THREE.MeshLambertMaterial({
      name, color, transparent: !!glass, opacity: glass ? .42 : 1, depthWrite: !glass,
      side: glass ? THREE.DoubleSide : THREE.FrontSide
    }))
  });
  if (DEBUG) console.info('Footbridges:', footbridges);
  footbridgeWalk = createFootbridgeWalk(footbridges.walkers, PLANET.C);

  const grassLevel = raiseGrassLevel(city);
  if (DEBUG) console.info('Grass level:', grassLevel);
  setProgress(0.58, '种下三渲二树木…');
  const trees = installAuthoredTrees(city, treeAsset, { mobile: IS_MOBILE, leafMask:treeLeafMask, bark, detail });
  if (DEBUG) console.info(treeAsset.source, JSON.stringify(trees));
  /* 场景里不要石头：去掉城市自带的 Rock_* 模型（在烘焙地面 / 碰撞 / 撒草之前，草会长满原来的位置） */
  const rockMeshes = [];
  city.traverse(o => { if (o.isMesh && /^Rock_/.test(o.name)) rockMeshes.push(o); });
  for (const o of rockMeshes) o.removeFromParent();
  if (DEBUG) console.info('Removed rocks:', rockMeshes.length);
  const terrainNormals = smoothTerrainNormals(city);
  if (DEBUG) console.info('Soft terrain:', terrainNormals);
  setProgress(0.59, '铺设草地与街道纹理…');
  const surfaces = await installSurfaceMaterials(city, renderer, loadTex);
  if (DEBUG) console.info('Surface textures:', surfaces);
  setProgress(0.595, '布置招牌、店铺、庭院与架空线…');
  const [dressingBytes,dressingManifest,dressingLayout,dressingAtlas]=await Promise.all([
    fetchAsset('./assets/japan/props-v1.bin'),fetchAsset('./assets/japan/props-v1.json'),
    fetchAsset('./assets/japan/dressing-layout-v4.json'),loadTex('./assets/japan/props-atlas-cn-v1.webp')
  ]);
  const sunnyProps=decodeJapanAssets(dressingBytes,JSON.parse(new TextDecoder().decode(dressingManifest)));
  sunnyStreets=installSunnyStreets(city,clearFrontages(JSON.parse(new TextDecoder().decode(dressingLayout)),districts.placements),sunnyProps,{mobile:IS_MOBILE});
  streetDressing=installJapanDressing(city,sunnyProps,japanMaterials(dressingAtlas,'props'),sunnyStreets.layout,{mobile:IS_MOBILE});
  if(DEBUG)console.info('Japan street dressing:',JSON.stringify(streetDressing.stats));
  bakeGround(city);
  beachPrints=createBeachPrints(scene,PLANET.C,paveDir,S);
  await new Promise(r => setTimeout(r, 16));

  setProgress(0.6, '计算碰撞地图…');
  bakeOcc(city,await staticColliders);
  avenue=createAvenue(scene,trafficLanes,library,sourceAtlas,JSON.parse(new TextDecoder().decode(crosswalkSignals)),collisionWorld,districts.blocks,surfaces.iron);
  updateBeach=beachGarden(scene,library,sourceAtlas,collisionWorld);
  lakeRail=createLakeRail(scene,sunnyProps,japanMaterials(dressingAtlas,'train').material,collisionWorld,lakeside.root.userData.railReflection,library,sourceAtlas);
  updateGardens=treeGardens(scene,city,up=>!paveDir(up)&&!blockedDir(up));
  setProgress(0.63, '种下雏菊和蒲公英…');
  const meadowField = scatterMeadow(city.getObjectByName('Planet'), (point, up) => {
    const cell = cellOf(up, GRID.ow, GRID.oh), x = cell % GRID.ow, y = Math.floor(cell / GRID.ow);
    // Leave a full raster-cell margin around pavement and solid footprints.
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const row = Math.max(0, Math.min(GRID.oh - 1, y + dy));
      const index = row * GRID.ow + (x + dx + GRID.ow) % GRID.ow;
      if (GRID.surf?.[index] || GRID.occ?.[index]) return false;
    }
    return true;
  });
  setProgress(0.64, '铺设半透明插片草…');
  plantCourts(meadowField,districts.blocks,collisionWorld.blocked);
  const grassAsset = createGrassCards(grassTexture, surfaces.grassAppearance);
  meadowPlants = createMeadowPlants(scene, meadowField, { mobile: IS_MOBILE, model: grassAsset });
  meadowPlants.setVisible(!scenicView);
  if (DEBUG) console.info('Meadow plants:', meadowPlants.stats);
  buildMiniImage();
  await new Promise(r => setTimeout(r, 16));

  setProgress(0.66, '铺开街道与树影…');
  // Buildings retain their original geometry count and horizon culling. Ink
  // is part of the surface shader; roads, vegetation, and props are untouched.
  if (OBJECT_INK) city.traverse(o => {
    if (o.isMesh && /^Bld_/.test(o.name)) applyObjectInk(o, 1.0);
  });
  /* 减少场景物件后再创建描边；地表本身不能描边，避免包住整个星球。 */
  const inked = [];
  const isStreetComponent = o => { for (let p = o; p; p = p.parent) if (p.userData.streetComponent) return true; return false; };
  city.traverse(o => { if (o.isMesh && !o.userData.collisionOnly && !o.userData.japanDressingBatch && !isStreetComponent(o) && !TERRAIN.test(o.name) && !/^Grass/i.test(o.name) && !o.userData.stylizedTree) inked.push(o); });
  for (const o of inked) addOutline(o, 0.015 * S);
  // Street-kit components are outlined even when the optional global outline
  // debug flag is off; their small shells keep the authored kit readable.
  streetKitRoot=city.getObjectByName('StreetComponents_14_Source');
  if (streetKitRoot) addOutline(streetKitRoot, 0.015 * S, true);
  /* 天桥：先套反向壳描出剪影，再在表面画折角墨线（玻璃单独一块网格，不描边） */
  footbridges.root.traverse(o => {
    if (!o.isMesh || o.userData.footbridge !== 'body') return;
    addOutline(o, 0.015 * S, true);
    if (OBJECT_INK) applyObjectInk(o, 1.0);
  });
  /* 地平线剔除要在描边之后建表：它顺手记下每个物体的描边壳，好按距离单独关掉 */
  prepareHorizon(city);
  await new Promise(r => setTimeout(r, 16));

  setProgress(0.7, '加载电动车…');
  const [bikeRoot,bikeTexture]=await Promise.all([loadOne('./assets/motuo.fbx'),loadTex('./assets/scooter-bay-v1.webp')]);
  const bikeSize = normalize(bikeRoot, { span: CFG.bikeLen });
  toonify(bikeRoot, { map: inkTexture(bikeTexture, { threshold: 0.16 }) });
  const bikeFlat = flatten(bikeRoot);
  const bikeMesh = new THREE.Mesh(bikeFlat.geometry, bikeFlat.material);
  bikeMesh.name='BikeBody';
  bikeMesh.castShadow = true;
  bikeMesh.receiveShadow = true;
  if (OBJECT_INK) applyObjectInk(bikeMesh, 1.05);
  bikeHolder.add(bikeMesh);
  addOutline(bikeHolder, 0.021 * S);

  setProgress(0.78, '加载汽车…');
  const [carBytes,carManifest,carAtlas]=await Promise.all([
    fetchAsset('./assets/vehicles/cars-v1.bin'),fetchAsset('./assets/vehicles/cars-v1.json'),loadTex('./assets/vehicles/cars-bay-v1.webp')
  ]);
  carFleet=createToonVehicleFleet(carBytes,JSON.parse(new TextDecoder().decode(carManifest)),carAtlas);
  carVariants.push(...carFleet.geometries);CAR_MAT=carFleet.material;
  if(DEBUG)console.info('Toon vehicle fleet:',JSON.stringify({variants:carVariants.length,names:carVariants.map(g=>g.userData.vehicleName)}));

  setProgress(0.85, '加载小熊猫与骨骼动作…');
  const boyRoot = await withRetry(PANDA_URL, async () => loadPanda(await fetchAsset(PANDA_URL)));
  normalize(boyRoot, { height: CFG.riderHeight });
  if (OUTLINE) addCharacterOutline(boyRoot, CFG.riderHeight * .0032);

  boy.pivot = new THREE.Group();
  boy.pivot.add(boyRoot);
  boy.mixer = new THREE.AnimationMixer(boyRoot);

  // Only sit is replaced with a fixed handlebar pose; the other GLB clips stay intact.
  for (const clip of boyRoot.animations) boy.actions[clip.name] = boy.mixer.clipAction(clip);

  /* 用骑坐姿势下的骨盆高度对齐座垫，避免人浮在车上或陷进车里 */
  scene.add(boy.pivot);
  boy.pivot.position.set(0, 0, 0);
  playAnim('sit', { fade: 0 });
  boy.mixer.update(0.001);
  boy.pivot.updateMatrixWorld(true);
  const pelvis = boyRoot.getObjectByName('Pelvis') || boyRoot.getObjectByName('Hip');
  const pelvisY = pelvis ? pelvis.getWorldPosition(new THREE.Vector3()).y : CFG.riderHeight * 0.5;
  const pelvisX = pelvis ? pelvis.getWorldPosition(new THREE.Vector3()).x : 0;
  boy.seat.set(-0.10 * S - pelvisX, bikeSize.y * 0.60 - pelvisY, 0);
  scene.remove(boy.pivot);
  riderHolder.add(boy.pivot);
  boy.pivot.position.copy(boy.seat);
  setRideBtn();

  rig.updateWorldMatrix(true,true);
  const rides=await Promise.all(['Sunset','Forest'].map(async name=>{
    const geometry=library.find('Resort_'+name).geometry;
    const texture=await loadTex('./assets/japan/'+name.toLowerCase()+'-resort-v1.webp');
    texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
    const model=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({name:'Resort_'+name,map:texture,roughness:.57,metalness:.09,side:THREE.DoubleSide}));
    model.name='Resort_'+name;
    model.scale.setScalar(CFG.bikeLen/geometry.boundingBox.getSize(new THREE.Vector3()).x);
    model.castShadow=model.receiveShadow=true;
    return model;
  }));
  outfitter=createOutfitter({rig,boyRoot,bikeHolder,bikeMesh,rides,state,syncHud,sound});
  lightRig.apply(bikeHolder);
  syncHud();
  setProgress(0.93, '寻找街坊…');
  const districtCode=new URLSearchParams(location.search).get('district')||'idyllic';
  const arrival=districts.blocks.find(block=>block.type===districtCode&&block.corridor===2)||districts.blocks.find(block=>block.type===districtCode);
  const flowerShop=districtCode==='flowers';
  const entrance=arrival?blockPoint(arrival,arrival.entry,3):flowerShop?townPoint(124,258):townPoint(166,285);
  const aim=arrival?blockPoint(arrival,arrival.entry,45):flowerShop?townPoint(119,249):townPoint(191,285);
  const start=frameFromDir(entrance.clone().normalize(),aim.sub(entrance));
  if(districtCode==='exit'||districtCode==='meadow'){
    const meadow=districtCode==='meadow';
    const here=meadow?townPoint(97,229):townPoint(120,258.6);
    const toward=meadow?townPoint(100,210):townPoint(68,258.6);
    start.copy(frameFromDir(here.clone().normalize(),toward.sub(here)));
  }
  if(districtCode==='villas'){
    const plaza=townPoint(78,286);
    start.copy(frameFromDir(plaza.clone().normalize(),townPoint(93,277).sub(plaza)));
  }
  if(districtCode==='crossing'){
    trafficLanes.sample({path:0,distance:454},new THREE.Vector3(),start);
    turn(start,Math.PI/2);
    advance(start,15.6);
    turn(start,-Math.PI/2-.19);
    cameraPitch=-.135;
  }
  state.q.copy(!DEBUG&&!SELFTEST&&!blockedAt(start)&&dirClear(start,flowerShop?8:15,CFG.bikeRadius)?start:pickSpawn());
  // Reproducible art review point; ordinary gameplay keeps its normal spawn.
  const reviewBuilding = new URLSearchParams(location.search).get('streetview');
  if (DEBUG && reviewBuilding) {
    const b=city.getObjectByName('Bld_Japan_'+reviewBuilding.padStart(4,'0'));
    if(b){
      const target=b.getWorldPosition(new THREE.Vector3());
      const forward=new THREE.Vector3(0,0,1).transformDirection(b.matrixWorld);
      const right=new THREE.Vector3(1,0,0).transformDirection(b.matrixWorld);
      b.geometry.computeBoundingBox();
      const front=b.geometry.boundingBox.max.z*b.getWorldScale(new THREE.Vector3()).x;
      const p=target.clone().addScaledVector(forward,front+25).addScaledVector(right,-18);
      const q=frameFromDir(p.clone().sub(PLANET.C).normalize(),target.clone().sub(p));
      if(driveAt(q,CFG.bikeRadius)&&!blockedAt(q,CFG.bikeRadius))state.q.copy(q);
    }
  }
  // Shareable lake view: start on the existing street facing the new scenery.
  if (new URLSearchParams(location.search).has('lake')) {
    const lakeTarget = lakePoint(0, -165);
    let best = null;
    for (let x = -230; x <= 30; x += 8) for (let z = 160; z <= 290; z += 8) {
      const p = lakePoint(x, z, 602), up = p.clone().sub(PLANET.C).normalize();
      const q = frameFromDir(up, lakeTarget.clone().sub(p));
      if (!driveAt(q, CFG.bikeRadius) || blockedAt(q, 3 * S)) continue;
      const score = Math.abs(x + 180) + Math.abs(z - 215);
      if (!best || score < best.score) best = { q: q.clone(), score };
    }
    if (best) state.q.copy(best.q);
  }
  if(new URLSearchParams(location.search).has('rail')){
    state.q.copy(frameFromDir(railLookout.clone().normalize(),lakePoint(10,16).sub(railLookout)));
  }
  if(new URLSearchParams(location.search).has('resort')){
    const shore=resortPoint(1.397,1.05);
    state.q.copy(frameFromDir(shore.clone().normalize(),resortPoint(1.324,1.028).sub(shore)));
  }
  const beachView=DEBUG&&new URLSearchParams(location.search).has('beach');
  if(beachView){
    for(let i=0;i<64;i++){
      const a=1.9+i*Math.PI/32;
      const p=lakePoint(...lakePolar(a,1.049),601),up=p.clone().sub(PLANET.C).normalize();
      const q=frameFromDir(up,lakePoint(...lakePolar(a,.91)).sub(p));
      if(beachRadius(p)&&!paveDir(up)&&!blockedAt(q,2*S)){state.q.copy(q);break;}
    }
  }
  atmosphere.orientSun(state.q);
  state.gr = undefined;
  syncBody(player, state.q, 0, state, 1);
  updateCamera(1);                      // dt=1 让镜头一次就位，不然开局会从远处飞过来

  const projectDoorPoint=p=>{
    const up=p.clone().sub(PLANET.C).normalize();
    return PLANET.C.clone().addScaledVector(up,groundR(up));
  };
  const doorstepClear=(site,forward,project)=>{
    const up=fUp(site.q,new THREE.Vector3());
    if(!paveDir(up)||driveDir(up)||blockedAt(site.q,2.5))return false;
    // The door approach must connect to the street without a wall/tree/pole.
    for(let d=2;d<=42;d+=2){
      const point=project(site.position.clone().addScaledVector(forward,d));
      const q=frameFromDir(point.sub(PLANET.C).normalize(),forward);
      if(blockedAt(q,1.5))return false;
      if(driveDir(fUp(q,new THREE.Vector3()))||(d>=10&&paveDir(up)&&paveDir(fUp(q))))return true;
    }
    return false;
  };
  deliverySites=collectDeliverySites(city,{center:PLANET.C,project:projectDoorPoint,accept:doorstepClear});
  for(const house of village.sites){
    const facing=house.forward.clone().projectOnPlane(house.position.clone().normalize()).normalize();
    for(const gap of [3.5,5,7]){
      const position=projectDoorPoint(house.position.clone().addScaledVector(facing,gap));
      const site={id:house.id,position,q:frameFromDir(position.clone().sub(PLANET.C).normalize(),facing)};
      if(doorstepClear(site,facing,projectDoorPoint)){deliverySites.push(site);break;}
    }
  }
  if(deliverySites.length<4)throw new Error('未找到足够的安全街边站位');
  if(DEBUG)console.info('Doorstep sites:',JSON.stringify({count:deliverySites.length}));
  setProgress(0.96, '布置车流与街景…');
  placeParked(carVariants.length-(IS_MOBILE?4:6));
  selectSurfaces=surfaceCulling(scene);

  await new Promise(r => setTimeout(r, 16));

  initTraffic(IS_MOBILE ? 4 : 6);
  const routes=sidewalkRoutes(trafficLanes,PLANET.C,(up,forward)=>{
    if(!paveDir(up)||driveDir(up)||blockedDir(up))return null;
    const q=frameFromDir(up,forward);
    if(blockedAt(q,1.15))return null;
    return {q,position:framePos(q,.025,new THREE.Vector3())};
  });
  const population=await neighbors.populate(deliverySites,waitingSpot,routes);
  deliverySites=deliverySites.map(neighbors.resident).filter(Boolean);
  if(new Set(deliverySites.map(site=>site.kind)).size<2)throw new Error('居民模型尚未加载，请重试');
  deliveryPicker=createDeliveryPicker(deliverySites,{distance:arcDist,scale:S});
  if(DEBUG)console.info('Town',population,sunnyStreets.stats);
  if(DEBUG)console.info('Toon traffic models:',JSON.stringify(traffic.map(c=>({name:c.mesh.userData.vehicleName,alive:c.alive}))));
  if (beachView||/(\?|&)foot/.test(location.search)) dismount();
  if (DEBUG && new URLSearchParams(location.search).has('pandatest')) {
    const { verifyPandaGame } = await import('./tools/panda-game-check.js?v=bay1');
    verifyPandaGame({T:THREE,foot,state,boy,walker,player,PLANET,S,CFG,keys,camera,
      updateFoot,updateCamera,syncBody,dismount,mount,blockedAt,frameFromDir,turn,
      queueJump});
  }

  syncHud();
  const preview=DEBUG&&new URLSearchParams(location.search).get('neighbors');
  nextTask(preview&&deliverySites.find(site=>site.kind===preview));
  if(preview){
    const dir=fFwd(state.targetQ,new THREE.Vector3());
    const up=state.target.clone().sub(PLANET.C).addScaledVector(dir,5.5*S).normalize();
    state.q.copy(frameFromDir(up,dir.negate()));state.speed=0;state.gr=undefined;
    syncBody(player,state.q,0,state,1);updateCamera(1);
    const badge=document.createElement('small');badge.textContent=`常驻 ${population.homes} · 散步 ${population.walkers}`;
    badge.style.cssText='position:absolute;bottom:4px;left:45%;color:white;background:#253a39cc;padding:3px;z-index:999;pointer-events:none';
    stage.appendChild(badge);
  }
  if(bench&&new URLSearchParams(location.search).has('ridebench')){
    const lane=trafficLanes.lanes.reduce((a,b)=>a.length>b.length?a:b);
    trafficLanes.sample({path:lane.id,distance:16},new THREE.Vector3(),state.q);
    state.gr=undefined;syncBody(player,state.q,0,state,1);updateCamera(1);gasOn=true;
    setTimeout(()=>{gasOn=false;},12000);
  }
  if(DEBUG&&new URLSearchParams(location.search).has('mailtest')){
    const {verifyDoorstepTasks}=await import('./tools/verify-doorstep-game.js');
    verifyDoorstepTasks({state,player,PLANET,collisionWorld,nextTask,framePos,frameFromDir,syncBody,updateCamera});
  }
  if (/(\?|&)fx/.test(location.search)) setInterval(() => { flyLetter(); coinPop(128); }, 700);
  setProgress(1, '出发！');
  await environmentReady;
  lightRig.apply(scene);
  horizonCull(focusFrame());
  selectSurfaces(camera,scenicView);
  loading=false;
  sound.ready();
  $('loading').style.display = 'none';
  renderScene();

  if (/(\?|&)footest/.test(location.search)) {
    const boneOf = boyRoot.getObjectByName('R_Thigh');
    const snap = () => boneOf ? boneOf.quaternion.clone() : null;
    const res = [];
    const run2 = (label, secs, opts) => {
      gasOn = !!opts.run;
      stickVec.x = 0; stickVec.y = -1;
      if (opts.stop) { stickVec.y = 0; gasOn = false; }
      if (opts.jump) queueJump();
      const p0 = walker.position.clone();
      const q0 = snap();
      let air = 0, maxH = 0;
      const n = Math.round(secs * 60);
      for (let i = 0; i < n; i++) {
        updateFoot(1 / 60);
        boy.mixer.update(1 / 60);
        if (foot.air) air += 1 / 60;
        maxH = Math.max(maxH, foot.h);
      }
      const q1 = snap();
      const bone = q0 && q1 ? (1 - Math.abs(q0.dot(q1))).toFixed(4) : 'n/a';
      res.push(`${label}: 位移${p0.distanceTo(walker.position).toFixed(2)}m 速度${foot.speed.toFixed(2)}m/s ` +
        `动作=${boy.cur} 骨骼变化=${bone} 滞空${air.toFixed(2)}s 最高${maxH.toFixed(2)}m`);
    };
    dismount();
    run2('走 2s', 2, {});
    run2('跑 2s', 2, { run: true });
    run2('跳', 1.6, { jump: true, run: false });
    run2('站 1s', 1, { stop: true });
    stickVec.x = stickVec.y = 0; gasOn = false;
    $('dbg').textContent = res.join('\n');
    renderScene();
    return;
  }

  if (SELFTEST) {
    gasOn = true;
    const res = [];
    for (let t = 0; t < 6; t++) {
      state.q.copy(pickSpawn());
      state.gr = undefined;
      state.speed = 0;
      state.hits = 0;
      syncBody(player, state.q, 0, state, 1);
      let dist = 0;
      const p0 = player.position.clone();
      const before = new THREE.Vector3();
      for (let i = 0; i < 1200; i++) {
        before.copy(player.position);
        updatePlayer(1 / 60);
        dist += before.distanceTo(player.position);
      }
      res.push(`#${t} 行驶${dist.toFixed(0)}m 直线${arcDist(p0, player.position).toFixed(0)}m ` +
        `撞击${state.hits}次 末速${(state.speed * 3.6).toFixed(0)}km/h`);
    }
    /* 再跑一遍完整任务流程：自动朝任务点打方向，看能不能取到信、送到家。
       headless 里 requestAnimationFrame 一秒只走几帧，只能像这样同步空转。 */
    state.autoDrive = true;
    gasOn = false;                      // 油门交给自动驾驶，不然收不了油
    state.q.copy(pickSpawn());
    state.gr = undefined; state.speed = 0; state.hits = 0;
    syncBody(player, state.q, 0, state, 1);
    state.phase = 'pickup';
    nextTask();
    let got = 0, put = 0, odo = 0;
    const prev = new THREE.Vector3();
    for (let i = 0; i < 12000; i++) {
      prev.copy(player.position);
      updatePlayer(1 / 60);
      odo += prev.distanceTo(player.position);
      if (state.target && arcDist(player.position, state.target) < CFG.reachRadius
        && Math.abs(state.speed) < 6) {
        if (state.phase === 'pickup') got++; else put++;
        if (!destination) destination=deliveryPicker.next(focusPos(),sender.kind);
        reachTarget();
      }
    }
    state.autoDrive = false;
    /* 撞击次数会很高：自动驾驶是「直线追踪」，没有寻路，一路蹭着墙走。
       只要「取信 / 送达」不是 0，就说明球面上的任务闭环是通的。 */
    res.push(`任务 200s 取信${got} 送达${put} 里程${odo | 0}m 撞击${state.hits}次 ` +
      `终距${state.target ? arcDist(player.position, state.target).toFixed(0) : '-'}m`);
    $('dbg').textContent = `R=${PLANET.R.toFixed(1)} 几何体=${state.geoUnique} ` +
      `地形三角=${((state.terrainTris || 0) / 1000) | 0}k 占用物=${state.occObjects || 0}\n` + res.join('\n');
    renderScene();
    return;
  }

  /* ?cartest：车道约束的同步压测。headless 里 rAF 一秒只走几帧
     （HUD 上 696 秒也只推进了不到 1 秒的物理），光看那行「车流在道」
     测到的永远是刚出生那一瞬间，必须像 selftest 一样空转步进。 */
  if (/(\?|&)cartest/.test(location.search)) {
    const savedPlayer=player.position.clone();
    const freeflow=new URLSearchParams(location.search).has('freeflow');
    // Also test unrestricted throughput without a stationary player blocking
    // an intersection for all five simulated minutes.
    if(freeflow)player.position.addScaledVector(fUp(state.q,new THREE.Vector3()),100);
    const N = 9000, step = 1 / 30;
    let mid = 0, wide = 0, body = 0, samples = 0, vsum = 0, worst = 0;
    const networkFailures=[],testP=new THREE.Vector3(),testQ=new THREE.Quaternion();
    for(const path of trafficLanes.paths) for(let distance=0;distance<path.length;distance+=3) {
      trafficLanes.sample({path:path.id,distance},testP,testQ);
      if(!carBodyClear(testQ)){networkFailures.push(path.id+':'+carBlockReason);break;}
    }
    const resp0 = state.carResp || 0;
    const u = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      updateTraffic(step);
      let bad = 0;
      for (const c of traffic) {
        if (!c.alive) continue;
        samples++; vsum += c.v;
        if(!carBodyClear(c.q)) body++;
        if (!driveDir(fUp(c.q, u))) { mid++; bad++; }        // 车心在不在车道上
        if (!driveAt(c.q, 1.6 * S)) wide++;                  // 半个车身范围全在车道上吗
      }
      if (bad > worst) worst = bad;
    }
    $('dbg').textContent =
      `车流压测 ${(N * step).toFixed(0)}s × ${traffic.length} 辆  采样 ${samples} 次` +
      '\n' +
      `车心出车道 ${mid} 次 (${(mid / samples * 100).toFixed(2)}%)  同一帧最多 ${worst} 辆\n` +
      `半车身出车道 ${wide} 次 (${(wide / samples * 100).toFixed(2)}%)\n` +
      `完整车身越界或碰撞 ${body} 次\n` +
      `平均速度 ${(vsum / samples * 3.6 / S).toFixed(1)}km/h（巡航 ${(CAR_SPEED * 3.6 / S).toFixed(0)}）` +
      `  重投 ${(state.carResp || 0) - resp0} 次 ` +
      Object.keys(state.rs).map(k => k + ':' + state.rs[k]).join(' ') + '\n' +
      '全路网阻挡: '+(networkFailures.join(' / ')||'0')+'\n'+
      traffic.map(c=>c.id+':'+c.why+' 路径'+c.nav?.path+' '+(c.wallReason||'')).join(' / ');
    player.position.copy(savedPlayer);
    renderScene();
    return;
  }

  clock.getDelta();
  if(!atStation())toast(IS_MOBILE?'沿箭头找居民 · 靠近后点对话':'WASD 骑行 · 靠近居民按 E 对话');
  loop();
}

function goFullscreen() {
  const el = document.documentElement;
  const fn = el.requestFullscreen || el.webkitRequestFullscreen;
  if (fn && !document.fullscreenElement) fn.call(el).catch(() => {});
  /* 不锁方向：横竖两套 HUD 都在，玩家转手机就跟着转。
     锁过 landscape 的话竖着拿会被系统硬转回来，反而更别扭。 */
}

boot().catch(e => {
  const msg = (e && (e.message || e)) + '';
  setTip('');
  $('ldErr').textContent = '加载失败：' + msg +
    '\n\n多半是网络中断。点下面「重试」会接着用已下载好的缓存继续，不用从头再来。';
  const btn = $('ldRetry');
  if (btn) btn.classList.add('on');
});

if ($('ldRetry')) $('ldRetry').addEventListener('click', () => location.reload());
