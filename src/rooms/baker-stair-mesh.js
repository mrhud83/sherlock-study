import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { stairs } from './baker-stairs.js';

// The former landing was baked into the house. Remove its entire enclosure
// in world coordinates, including its ceiling and the short blind staircase.
const landingBounds = new THREE.Box3(new THREE.Vector3(-1.85, -1.7, 2.67), new THREE.Vector3(3.05, 4.15, 4.65));
function openLanding(mesh) {
  const g = mesh.geometry, p = g.attributes.position, indices = g.index;
  if (!g.boundingBox) g.computeBoundingBox();
  if (!g.boundingBox.clone().applyMatrix4(mesh.matrixWorld).intersectsBox(landingBounds)) return;
  const removed = new Uint8Array(p.count), point = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    point.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
    removed[i] = landingBounds.containsPoint(point);
  }
  const kept = [];
  for (let i = 0, n = indices?.count ?? p.count; i < n; i += 3) {
    const a = indices ? indices.getX(i) : i, b = indices ? indices.getX(i + 1) : i + 1, c = indices ? indices.getX(i + 2) : i + 2;
    if (!(removed[a] && removed[b] && removed[c])) kept.push(a, b, c);
  }
  if (kept.length < (indices?.count ?? p.count)) g.setIndex(kept);
}

export function addBakerStairs(root, scene, material) {
  root.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && !o.name.startsWith('StudyDoor')) openLanding(o); });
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
  // Open stone stoop, flush with the threshold and the first tread.
  timber(1.6, -0.09, 3.45, 2.4, 0.18, 1.70, 0.78);
  for (const x of [0.46, 1.58, 2.72]) timber(x, 0.49, 4.26, 0.06, 0.98, 0.06, 0.42);
  timber(1.6, 0.99, 4.26, 2.4, 0.06, 0.06, 0.55);
  timber(0.46, 0.99, 3.48, 0.06, 0.06, 1.6, 0.55);
  timber(0.46, 0.49, 2.73, 0.06, 0.98, 0.06, 0.42);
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
