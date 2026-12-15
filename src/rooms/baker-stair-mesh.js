import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { stairs } from './baker-stairs.js';

// The shipped hall is one baked mesh. Open its east end and clear the chair
// and sconce against that wall, preserving the original lightmap on the landing.
function openLanding(mesh) {
  const g = mesh.geometry, p = g.attributes.position, indices = g.index;
  const removed = new Uint8Array(p.count), point = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    point.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
    removed[i] = point.x >= 2.10 && point.x <= 3.01 && point.z >= 2.70 && point.z <= 4.42
      && point.y >= -0.015 && point.y <= 3.92;
  }
  const kept = [];
  for (let i = 0, n = indices?.count ?? p.count; i < n; i += 3) {
    const a = indices ? indices.getX(i) : i, b = indices ? indices.getX(i + 1) : i + 1, c = indices ? indices.getX(i + 2) : i + 2;
    if (!(removed[a] && removed[b] && removed[c])) kept.push(a, b, c);
  }
  g.setIndex(kept);
}

export function addBakerStairs(root, scene, material) {
  root.traverse(o => { if (o.isMesh && o.name.startsWith('BAKED_Hall')) openLanding(o); });
  const { top, center, count, tread, rise } = stairs;
  const parts = [];
  function timber(x, h, z, width, height, depth, tone, tilt = 0) {
    const g = new THREE.BoxGeometry(width, height, depth);
    g.rotateZ(tilt).translate(x, h, z);
    const colors = [];
    for (let i = 0; i < g.attributes.position.count; i++) colors.push(tone, 0, 0, 0);
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
    parts.push(g);
  }
  for (let i = 0; i < count; i++) {
    const x = top + (i + 0.5) * tread, h = -(i + 1) * rise;
    timber(x, h - rise / 2, -center, tread, rise, 1.5, 0.66);
    timber(x + tread / 2, h - 0.015, -center, 0.045, 0.03, 1.54, 0.92);
    if (i % 2 === 0) for (const side of [-0.73, 0.73])
      timber(x, h + 0.48, -center + side, 0.055, 0.96, 0.055, 0.4);
  }
  for (const side of [-0.73, 0.73])
    timber(top + count * tread / 2, 0.96 - (count + 1) * rise / 2, -center + side,
      count * Math.hypot(tread, rise), 0.065, 0.075, 0.52, -Math.atan2(rise, tread));
  const mesh = new THREE.Mesh(mergeGeometries(parts), material);
  mesh.name = 'BakerStreetStairs';
  scene.add(mesh);
  for (const g of parts) g.dispose();
}
