import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.js';
import { loadCity } from './load-city.mjs';
import { installTestTerrain } from './install-test-terrain.mjs';
import { createLakeside, lakeMetric } from '../lakeside.js';
import { reduceSceneDensity } from '../scene-density.js';
import { raiseGrassLevel } from '../grass-level.js';
import { scatterMeadow, createMeadowPlants } from '../meadow-plants.js';
import {surfaceCulling} from '../surface-culling.js';

const { city } = loadCity();
installTestTerrain(city); createLakeside(city); reduceSceneDensity(city); raiseGrassLevel(city);
const planet = city.getObjectByName('Planet');
const original = planet.geometry.attributes.position.array.slice();
// A hemisphere exclusion stands in for road/obstacle masks; no rejected root may survive.
const field = scatterMeadow(planet, p => p.x > 0);
let roots=0,flowers=0;
const p = new T.Vector3(), ray = new T.Raycaster(), tested = [];
for (const cell of field.cellRecords) {
  const data=field.populate(cell);
  roots+=data.length/5;
  for (let i = 0; i < data.length; i += 5) {
    p.fromArray(data, i); assert.ok(p.x > 0 && lakeMetric(p) >= 1.13);
    flowers+=data[i+4];
  }
  if (data.length && tested.length < 20) tested.push(new T.Vector3().fromArray(data));
}
assert.ok(roots>20000&&flowers>1000);
planet.material = new T.MeshBasicMaterial({ side: T.DoubleSide });
for (const point of tested) {
  const up = point.clone().normalize(); ray.set(up.clone().multiplyScalar(800), up.clone().negate());
  assert.ok(ray.intersectObject(planet, false)[0].point.distanceTo(point) < .002, 'Roots must lie on the actual triangle surface');
}
const scene = new T.Scene(), plants = createMeadowPlants(scene, field);
const nearby=field.cellRecords.filter(cell=>cell.center.distanceTo(tested[0])<95);
const before=nearby.map(cell=>field.populate(cell));
const select=surfaceCulling(city);
for(const overview of [false,true,false]){
  select({position:tested[0]},overview);
  for(const [index,cell] of nearby.entries())assert.deepEqual(field.populate(cell),before[index]);
}
plants.update(0, tested[0]);
assert.ok(plants.grass.count > 0 && plants.blooms.count > 0);
assert.equal(plants.stems.count, plants.blooms.count);
assert.ok(plants.grass.count <= plants.stats.maxGrass);
assert.equal(scene.children.length, 4);
plants.update(1, new T.Vector3(-5000, 0, 0));
assert.equal(plants.grass.count, 0, 'Moving to an empty region must clear old instances');
assert.deepEqual(planet.geometry.attributes.position.array, original, 'Decoration cannot change terrain/collision geometry');
console.log(JSON.stringify({ result: 'PASS', ...field.stats, roots,flowers,terrainRayChecks: tested.length, maxDrawCalls: 4 }, null, 2));
