import * as T from 'three';

// Landmarks in the untransformed GLB meshes (+Y up, +Z forward).
// sx/sy/sz: shoulder; ex: elbow; hx/hy/hz: hip; ay/az: ankle.
const landmarks = {
  beaver:{sx:.142,sy:.559,sz:-.021,ex:.286,hx:.095,hy:.27,hz:-.007,ay:.077,az:.002,neck:.625,drop:1.19},
  bear: {sx:.166, sy:.56, sz:0, ex:.272, hx:.10, hy:.265, hz:-.01, ay:.079, az:-.01, neck:.635, drop:1.23},
  fox:  {sx:.145, sy:.525, sz:-.027, ex:.251, hx:.076, hy:.26, hz:-.019, ay:.075, az:-.024, neck:.60, drop:1.28},
  frog: {sx:.218, sy:.524, sz:-.014, ex:.308, hx:.089, hy:.277, hz:.015, ay:.085, az:.032, neck:.612, drop:1.12}
};
const cache = new WeakMap();
const foxTail = {y:.323, z:-.116};
const beaverTail = {y:.31,z:-.105};
const {smoothstep, lerp, clamp} = T.MathUtils;

// One immutable geometry per source/species. Share positions, UVs, normals and
// indices without attaching anything to the loader's cached BufferGeometry.
function weightedGeometry(base, spec) {
  let variants = cache.get(base);
  if (!variants) cache.set(base, variants = new Map());
  if (variants.has(spec)) return variants.get(spec);
  const g = new T.BufferGeometry();
  g.setIndex(base.index);
  for (const [key, attr] of Object.entries(base.attributes)) g.setAttribute(key, attr);
  for (const group of base.groups) g.addGroup(group.start, group.count, group.materialIndex);
  const p = g.attributes.position;
  const indices = new Uint8Array(p.count * 4), weights = new Float32Array(p.count * 4);
  const {sx, ex, hy, ay, neck} = spec;
  const knee = (hy + ay) / 2;
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(p.getX(i)), y = p.getY(i), z = p.getZ(i);
    // Bone order: pelvis, chest, head, then arm/elbow/thigh/knee/foot per side.
    const side = p.getX(i) < 0 ? 3 : 8, k = i * 4;
    if (spec === foxTail || spec === beaverTail) {
      // Pin the embedded base to the pelvis; blend into the two trailing joints.
      const depth = spec.z-z;
      const swing = smoothstep(depth, .012, .085), tip = smoothstep(depth, .105, .235);
      indices[k+1] = 13; indices[k+2] = 14;
      weights[k] = 1-swing; weights[k+1] = swing-tip; weights[k+2] = tip;
      continue;
    }
    // The beaver's left bracelet rises above the head cutoff in bind pose.
    // Finish the elbow blend before the beads so the whole wrist moves as one.
    if (spec === landmarks.beaver && p.getX(i) >= ex-.048 && y>.48 && y<.65) {
      const lower=smoothstep(x,ex-.048,.30);
      indices[k]=side; indices[k+1]=side+1;
      weights[k]=1-lower; weights[k+1]=lower;
      continue;
    }
    const sleeveTop = spec === landmarks.bear ? .642 : spec === landmarks.beaver ? .616 : spec === landmarks.frog ? .609 : .594;
    if (y >= neck - .013 && (x < sx-.015 || y > sleeveTop)) {
      const head = smoothstep(y, neck - .013, neck + .018);
      indices[k] = 1; indices[k+1] = 2;
      weights[k] = 1-head; weights[k+1] = head;
    } else if (y > .405) {
      const arm = smoothstep(x, sx-.032, sx+.055) * smoothstep(y, .416, .465);
      const lower = smoothstep(x, ex-.048, ex+.044);
      indices[k] = 1; indices[k+1] = side; indices[k+2] = side+1;
      weights[k] = 1-arm; weights[k+1] = arm*(1-lower); weights[k+2] = arm*lower;
    } else {
      // Keep the rear tuft, skirt hem and center seam on the pelvis.
      const leg = (1-smoothstep(y, hy-.043, hy+.041)) * smoothstep(x, .002, .023)
        * (1-smoothstep(y, .19, .24)*smoothstep(Math.abs(z-spec.hz), .095, .136));
      const shin = 1-smoothstep(y, knee-.044, knee+.044);
      const foot = 1-smoothstep(y, ay-.019, ay+.032);
      const chest = smoothstep(y, .307, .405);
      indices[k] = 0; indices[k+1] = side+2; indices[k+2] = side+3;
      indices[k+3] = chest ? 1 : side+4;
      weights[k] = (1-leg)*(1-chest); weights[k+1] = leg*(1-shin);
      weights[k+2] = leg*shin*(1-foot); weights[k+3] = chest ? (1-leg)*chest : leg*shin*foot;
    }
  }
  g.setAttribute('skinIndex', new T.BufferAttribute(indices, 4));
  g.setAttribute('skinWeight', new T.BufferAttribute(weights, 4));
  g.computeBoundingBox(); g.computeBoundingSphere();
  variants.set(spec, g);
  return g;
}

export function rigNeighbor(source, id) {
  const spec = landmarks[id];
  const {sx, sy, sz, ex, hx, hy, hz, ay, az, neck, drop} = spec;
  const root = new T.Group(), bones = [], limbs = [];
  root.name = `Rig_${id}`;
  function joint(parent, name, x, y, z) {
    const bone = new T.Bone();
    bone.name = name; bone.position.set(x,y,z);
    parent.add(bone); bones.push(bone);
    return bone;
  }
  const pelvis = joint(root, 'Pelvis', 0, hy, hz);
  const chest = joint(pelvis, 'Chest', 0, .367-hy, -hz);
  const head = joint(chest, 'Head', 0, neck-.367, 0);
  const length = (hy-ay)/2;
  for (const sign of [-1,1]) {
    const tag = sign < 0 ? '_R' : '_L';
    const arm = joint(chest, 'Arm'+tag, sign*sx, sy-.367, sz);
    const elbow = joint(arm, 'Elbow'+tag, sign*(ex-sx), 0, 0);
    const thigh = joint(pelvis, 'Thigh'+tag, sign*hx, 0, az-hz);
    const knee = joint(thigh, 'Knee'+tag, 0, -length, 0);
    const foot = joint(knee, 'Foot'+tag, 0, -length, 0);
    limbs.push({sign, arm, elbow, thigh, knee, foot});
  }
  const tailSpec=id==='fox'?foxTail:id==='beaver'?beaverTail:null;
  const tail = tailSpec && joint(pelvis, 'TailBase', 0, tailSpec.y-hy, tailSpec.z-hz);
  const tip = tail && joint(tail, 'TailTip', 0, id==='beaver'?-.146:-.086, -.167);
  root.updateMatrixWorld(true);
  const skeleton = new T.Skeleton(bones);
  let height = 0;
  source.traverse(node => {
    if (!node.isMesh) return;
    const g = weightedGeometry(node.geometry, tail && /^(Fox|Beaver)Tail$/.test(node.name) ? tailSpec : spec);
    height = Math.max(height, g.boundingBox.max.y);
    const mesh = new T.SkinnedMesh(g, node.material);
    mesh.name = node.name; mesh.castShadow = mesh.receiveShadow = true;
    mesh.bind(skeleton, new T.Matrix4());
    mesh.boundingSphere = new T.Sphere(new T.Vector3(0,.5,0), .76);
    root.add(mesh);
  });
  root.scale.setScalar(1/height);
  // Only the per-instance GPU bone texture belongs to this rig.
  root.userData.disposeRig = () => skeleton.dispose();

  let phase = 0, lastTime;
  function animate(time, speed = 0, greet = 0) {
    const dt = lastTime === undefined ? 0 : clamp(time-lastTime, 0, .12);
    lastTime = time;
    const walk = clamp(speed/1.05, 0, 1), wave = clamp(greet, 0, 1);
    phase = (phase + dt * (5.2 + Math.min(speed, 2)*3.3)) % (2*Math.PI);
    const stride = Math.sin(phase)*walk, lift = Math.cos(phase);
    const breath = Math.sin(time*2.6), glance = Math.sin(time*1.32);
    const angle = .48*stride;
    // Cancel the planted ankle's vertical arc.
    pelvis.position.y = hy - 2*length*(1-Math.cos(angle));
    if (tail) {
      tail.rotation.set(.025*breath + .065*walk*lift, .055*glance + (id==='beaver'?.21:.34)*stride, 0);
      tip.rotation.set(.038*glance + .075*stride, .055*breath + .20*walk*Math.sin(phase-.8), 0);
    }
    chest.position.y = .367-hy + .005*breath;
    chest.rotation.set(.018*breath + .055*walk, .10*stride, .019*glance + .035*walk*lift);
    head.rotation.set(.035*Math.sin(time*2.1)-.035*walk, .14*glance-.065*stride, -.03*glance-.08*wave);
    for (const {sign, arm, elbow, thigh, knee, foot} of limbs) {
      const swing = Math.max(0, sign*lift)*walk;
      const bend = 1.02*swing*swing;
      thigh.rotation.x = -sign*angle - bend/2;
      knee.rotation.x = bend;
      foot.rotation.x = sign*angle - bend/2 + .055*swing**4;
      const hello = sign === -1 ? wave : 0;
      arm.rotation.set(.45*sign*stride-.10, -sign*.12,
        sign*lerp(-drop+.025*breath, .42+.09*Math.sin(time*8), hello), 'XYZ');
      elbow.rotation.set(0, -sign*(.21+.08*walk),
        sign*lerp(-.09, .87+.34*Math.sin(time*8+.55), hello));
    }
  }
  animate(0); lastTime = undefined;
  return {root, animate};
}
