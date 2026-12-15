// Dev only: find the camera that best lines the render up with a reference drawing.
// It renders small frames, takes the edges of each (Sobel, blurred so near misses still count) and
// scores them against the reference's edges by normalised cross-correlation; Nelder-Mead over position,
// yaw, pitch and field of view. The reference need not be self-consistent (a drawing seldom is):
// the best fit is the camera that gets the most of it right.
//   const f = await fitCamera(study, '/art/reference/target.png', { pos, yaw, pitch, fov })
import * as THREE from 'three/webgpu';
import { grab } from './grab.js';

const W = 330;

function edges(grey, w, h) {
  const box = (src, r) => {          // separable box blur, run twice ~ gaussian
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0, n = 0;
      for (let k = -r; k <= r; k++) { const xx = x + k; if (xx >= 0 && xx < w) { s += src[y * w + xx]; n++; } }
      tmp[y * w + x] = s / n;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0, n = 0;
      for (let k = -r; k <= r; k++) { const yy = y + k; if (yy >= 0 && yy < h) { s += tmp[yy * w + x]; n++; } }
      out[y * w + x] = s / n;
    }
    return out;
  };
  const g = box(box(grey, 1), 1);
  const m = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = (dx, dy) => g[(y + dy) * w + x + dx];
    const gx = p(1, -1) + 2 * p(1, 0) + p(1, 1) - p(-1, -1) - 2 * p(-1, 0) - p(-1, 1);
    const gy = p(-1, 1) + 2 * p(0, 1) + p(1, 1) - p(-1, -1) - 2 * p(0, -1) - p(1, -1);
    m[y * w + x] = Math.hypot(gx, gy);
  }
  return box(box(m, 2), 2);
}

function ncc(a, b) {
  let ma = 0, mb = 0; const n = a.length;
  for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
  ma /= n; mb /= n;
  let s = 0, sa = 0, sb = 0;
  for (let i = 0; i < n; i++) { const da = a[i] - ma, db = b[i] - mb; s += da * db; sa += da * da; sb += db * db; }
  return s / Math.sqrt(sa * sb + 1e-9);
}

function greyOf(source, w, h) {
  let d;
  if (source.data) d = source.data;
  else {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(source, 0, 0, w, h);
    d = x.getImageData(0, 0, w, h).data;
  }
  const g = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  return g;
}

export async function fitCamera(study, refUrl, start, { iters = 120, onStep } = {}) {
  const { renderer, camera, ink } = study;
  const img = new Image(); img.src = refUrl; await img.decode();
  const H = Math.round(W * img.height / img.width);
  const refE = edges(greyOf(img, W, H), W, H);

  renderer.setAnimationLoop(null);
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  camera.aspect = W / H;
  const toCam = (v) => {
    camera.position.set(v[0], v[1], v[2]);
    camera.rotation.set(v[4], v[3], 0, 'YXZ');
    camera.fov = v[5];
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  };
  const score = async (v) => {
    toCam(v);
    return ncc(edges(greyOf({ data: await grab(study, W, H) }, W, H), W, H), refE);
  };
  // Nelder-Mead, maximising
  const x0 = [start.pos.x, start.pos.y, start.pos.z, start.yaw, start.pitch, start.fov];
  const steps = [0.25, 0.12, 0.25, 0.05, 0.03, 4];
  let simplex = [];
  for (const v of [x0, ...steps.map((s, i) => x0.map((v, j) => (j === i ? v + s : v)))]) simplex.push({ v, f: await score(v) });
  for (let it = 0; it < iters; it++) {
    simplex.sort((a, b) => b.f - a.f);
    onStep?.(it, simplex[0]);
    const n = x0.length;
    const c = new Array(n).fill(0);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += simplex[i].v[j] / n;
    const worst = simplex[n];
    const at = (t) => c.map((cj, j) => cj + t * (worst.v[j] - cj));
    const r = { v: at(-1) }; r.f = await score(r.v);
    if (r.f > simplex[0].f) {
      const e = { v: at(-2) }; e.f = await score(e.v);
      simplex[n] = e.f > r.f ? e : r;
    } else if (r.f > simplex[n - 1].f) simplex[n] = r;
    else {
      const k = { v: at(0.5) }; k.f = await score(k.v);
      if (k.f > worst.f) simplex[n] = k;
      else for (let i = 1; i <= n; i++) { simplex[i].v = simplex[i].v.map((v, j) => simplex[0].v[j] + 0.5 * (v - simplex[0].v[j])); simplex[i].f = await score(simplex[i].v); }
    }
  }
  simplex.sort((a, b) => b.f - a.f);
  const best = simplex[0];
  const startScore = await score(x0);
  toCam(best.v);
  const p = new THREE.Vector3(best.v[0], best.v[1], best.v[2]);
  return { score: best.f, start: startScore, three: p.toArray(), blender: [p.x, -p.z, p.y], yaw: best.v[3], pitch: best.v[4], fov: best.v[5] };
}
