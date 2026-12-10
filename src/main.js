import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createInkMaterial, createInkPipeline, inkParams, PAPER } from './ink.js';
import { createDive } from './dive.js';
import { STATIONS, HOTSPOTS, OBSTACLES, b } from './stations.js';
import './style.css';

const BASE = import.meta.env.BASE_URL;
const V = `?v=${__ASSET_VERSION__}`;   // cache-bust baked assets per content hash
const FRAME_ASPECT = 9 / 16;           // stations are composed for portrait
const MAX_HFOV = 96;
const PITCH_LIMIT = THREE.MathUtils.degToRad(80);
const TAP_PX = 7, TAP_MS = 450;

// ---------------------------------------------------------------- renderer
const canvas = document.querySelector('#view');
const forceWebGL = new URLSearchParams(location.search).has('webgl');
const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, forceWebGL });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.NoToneMapping;       // it's a drawing: paper is paper
await renderer.init();
const backend = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
document.documentElement.dataset.backend = backend;

const scene = new THREE.Scene();
scene.background = PAPER.clone();
const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 200);
const ink = createInkPipeline(renderer, scene, camera);

// ---------------------------------------------------------------- load
const loading = document.querySelector('#loading');
const bar = loading.querySelector('.bar > i');
const manager = new THREE.LoadingManager();
const ktx2 = new KTX2Loader(manager).setTranscoderPath(`${BASE}basis/`).detectSupport(renderer);
const loader = new GLTFLoader(manager).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
const texLoader = new THREE.TextureLoader(manager);
const loadPattern = async (name, repeat = true) => {
  const t = await texLoader.loadAsync(`${BASE}ink/${name}.png${V}`);
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
};
const [gltf, patterns, decals, atlas] = await Promise.all([
  loader.loadAsync(`${BASE}study.glb${V}`, (e) => { if (e.total) bar.style.transform = `scaleX(${e.loaded / e.total})`; }),
  loadPattern('patterns'),
  loadPattern('decals', false),
  loadPattern('atlas', false),
]);

const pickables = [];
gltf.scene.traverse((o) => {
  if (!o.isMesh) return;
  const src = o.material;
  const lightmap = src.emissiveMap ?? null;
  if (lightmap) lightmap.colorSpace = THREE.SRGBColorSpace;
  o.material = createInkMaterial({ lightmap, lightScale: lightmap ? src.emissiveIntensity ?? 1 : 1, patterns, decals, atlas });
  src.dispose();
  pickables.push(o);
});
scene.add(gltf.scene);
gltf.scene.updateMatrixWorld(true);

// ---------------------------------------------------------------- stations
const roman = (n) => [['X', 10], ['IX', 9], ['V', 5], ['IV', 4], ['I', 1]]
  .reduce((acc, [s, v]) => { while (n >= v) { acc += s; n -= v; } return acc; }, '');
STATIONS.forEach((s, i) => {
  s.numeral = roman(i + 1);
  s.position = b(...s.pos);
  const dir = b(...s.at).sub(s.position).normalize();
  s.yaw = Math.atan2(-dir.x, -dir.z);
  s.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
});
const bySlug = Object.fromEntries(STATIONS.map((s, i) => [s.slug, i]));

const view = { pos: new THREE.Vector3(), yaw: 0, pitch: 0, fov: 60, raw: false };
const look = { yaw: 0, pitch: 0, zoom: 1 };
let current = 0;
let travel = null;
let intro = null;

function fovFor(stationFov, zoom) {
  const aspect = camera.aspect;
  const t = Math.tan(THREE.MathUtils.degToRad(stationFov * zoom) / 2);
  // Narrower than 9:16 keeps the composed width; wider keeps the height, with a cap.
  const v = aspect < FRAME_ASPECT ? 2 * Math.atan(t * FRAME_ASPECT / aspect) : 2 * Math.atan(t);
  const maxV = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(MAX_HFOV) / 2) / aspect);
  return THREE.MathUtils.radToDeg(Math.min(v, maxV));
}
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// ---- walking around furniture: a tiny visibility graph over the corners of the obstacles
const inside = (p, r, m = 0) => p[0] > r[0] - m && p[0] < r[2] + m && p[1] > r[1] - m && p[1] < r[3] + m;
function segHits(a, c, r) {
  // Liang-Barsky against the (slightly shrunk) rectangle interior
  const e = 1e-3, dx = c[0] - a[0], dy = c[1] - a[1];
  let t0 = 0, t1 = 1;
  for (const [p, q] of [[-dx, a[0] - (r[0] + e)], [dx, (r[2] - e) - a[0]], [-dy, a[1] - (r[1] + e)], [dy, (r[3] - e) - a[1]]]) {
    if (Math.abs(p) < 1e-9) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return t0 < t1;
}
function route(a, c) {
  const rects = OBSTACLES.filter((r) => !inside(a, r) && !inside(c, r));
  const clear = (p, q) => rects.every((r) => !segHits(p, q, r));
  if (clear(a, c)) return [a, c];
  const nodes = [a, c];
  for (const r of rects) {
    const m = 0.08;
    for (const p of [[r[0] - m, r[1] - m], [r[2] + m, r[1] - m], [r[2] + m, r[3] + m], [r[0] - m, r[3] + m]]) {
      if (!rects.some((o) => inside(p, o))) nodes.push(p);
    }
  }
  const dist = nodes.map(() => Infinity), prev = nodes.map(() => -1), done = nodes.map(() => false);
  dist[0] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < nodes.length; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0 || u === 1) break;
    done[u] = true;
    for (let w = 0; w < nodes.length; w++) {
      if (done[w] || !clear(nodes[u], nodes[w])) continue;
      const d = dist[u] + Math.hypot(nodes[w][0] - nodes[u][0], nodes[w][1] - nodes[u][1]);
      if (d < dist[w]) { dist[w] = d; prev[w] = u; }
    }
  }
  if (prev[1] < 0) return [a, c];
  const path = [];
  for (let i = 1; i >= 0; i = prev[i]) path.unshift(nodes[i]);
  return path;
}
function travelCurve(from, to) {
  const a = [from.x, -from.z], c = [to.x, -to.z];
  const path = route(a, c);
  const lens = [0];
  for (let i = 1; i < path.length; i++) lens.push(lens[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const total = lens[lens.length - 1] || 1;
  const pts = path.map((p, i) => new THREE.Vector3(p[0], THREE.MathUtils.lerp(from.y, to.y, lens[i] / total), -p[1]));
  pts[0].copy(from); pts[pts.length - 1].copy(to);
  const curve = pts.length > 2 ? new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5) : new THREE.LineCurve3(pts[0], pts[1]);
  return { curve, length: curve.getLength() };
}

function goTo(i, { instant = false } = {}) {
  const s = STATIONS[i];
  if (dive.busy) return;
  intro = null;
  if (STATIONS[current].desk && !s.desk) dive.depart();
  if (s.desk) dive.preload();
  const from = { pos: view.pos.clone(), yaw: view.yaw + look.yaw, pitch: view.pitch + look.pitch, fov: view.raw ? view.fov : fovFor(view.fov, look.zoom) };
  current = i;
  look.yaw = look.pitch = 0; look.zoom = 1;
  if (instant) {
    view.pos.copy(s.position); view.yaw = s.yaw; view.pitch = s.pitch; view.fov = s.fov; travel = null;
    if (s.desk) dive.arrive();
  } else {
    const { curve, length } = travelCurve(from.pos, s.position);
    const turn = Math.abs(wrap(s.yaw - from.yaw)) + Math.abs(s.pitch - from.pitch);
    const dur = THREE.MathUtils.clamp(800 + length * 380 + turn * 260, 1100, 3600);
    // fov is tweened in "station" units: recover the station fov that produced the current view
    travel = { curve, from, start: performance.now(), dur };
    view.yaw = from.yaw; view.pitch = from.pitch;
  }
  ui.select(i);
}

// ---------------------------------------------------------------- pressing things
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const grown = new THREE.Box3();
function pick(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  camera.updateMatrixWorld();
  raycaster.setFromCamera(ndc, camera);
  const hit = raycaster.intersectObjects(pickables, false)[0];
  const far = hit ? hit.distance : Infinity;
  let best = null;
  if (hit) {
    for (const h of HOTSPOTS) {
      if (grown.copy(h.box).expandByScalar(0.03).containsPoint(hit.point) && (!best || h.volume < best.volume)) best = h;
    }
  }
  if (!best) {
    let bestT = Infinity;
    const p = new THREE.Vector3();
    for (const h of HOTSPOTS) {
      if (!h.pass || h.box.containsPoint(camera.position)) continue;
      if (raycaster.ray.intersectBox(h.box, p)) {
        const t = p.distanceTo(raycaster.ray.origin);
        if (t < far && t < bestT) { bestT = t; best = h; }
      }
    }
  }
  return best;
}
function press(h) {
  if (!h) return;
  if (h.slug === 'letter') {
    if (STATIONS[current].desk && !travel) dive.enter(); else goTo(bySlug.desk);
    return;
  }
  const i = bySlug[h.slug];
  if (i !== current || travel) goTo(i);
}

// ---------------------------------------------------------------- input
const pointers = new Map();
let pinch0 = 0, zoom0 = 1, down = null;
canvas.addEventListener('pointerdown', (e) => {
  try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  down = pointers.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 } : null;
  if (pointers.size === 2) {
    const [a, c] = [...pointers.values()];
    pinch0 = Math.hypot(a.x - c.x, a.y - c.y); zoom0 = look.zoom;
  }
  intro = null;
  ui.hideHint();
});
canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) { if (e.pointerType === 'mouse') hover(e); return; }
  if (dive.busy) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (down) down.moved += Math.abs(dx) + Math.abs(dy);
  if (pointers.size === 1) {
    if (down && down.moved < TAP_PX) return;          // still might be a tap
    const k = THREE.MathUtils.degToRad(camera.fov) / canvas.clientHeight;
    look.yaw += dx * k;                                   // all the way round, if you like
    const pitch = THREE.MathUtils.clamp(view.pitch + look.pitch + dy * k, -PITCH_LIMIT, PITCH_LIMIT);
    look.pitch = pitch - view.pitch;
  } else if (pointers.size === 2) {
    const [a, c] = [...pointers.values()];
    const d = Math.hypot(a.x - c.x, a.y - c.y);
    if (pinch0 > 0) look.zoom = THREE.MathUtils.clamp(zoom0 * pinch0 / d, 0.55, 1.1);
  }
});
const up = (e) => {
  const wasTap = down && pointers.size === 1 && down.moved < TAP_PX && performance.now() - down.t < TAP_MS;
  pointers.delete(e.pointerId); pinch0 = 0;
  if (wasTap && e.type === 'pointerup' && !dive.busy) press(pick(e.clientX, e.clientY));
  down = null;
};
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointercancel', up);
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  look.zoom = THREE.MathUtils.clamp(look.zoom * Math.exp(e.deltaY * 0.001), 0.55, 1.1);
}, { passive: false });
const plates = STATIONS.map((s, i) => (s.plate ? i : -1)).filter((i) => i >= 0);
window.addEventListener('keydown', (e) => {
  if (dive.busy) return;
  const n = Number(e.key);
  if (n >= 1 && n <= plates.length) goTo(plates[n - 1]);
  const at = plates.indexOf(current);
  if (e.key === 'ArrowRight') goTo(plates[(at + 1) % plates.length]);
  if (e.key === 'ArrowLeft') goTo(plates[(at + plates.length - 1) % plates.length]);
});

// hovering with a mouse: say what a press would do
const tip = document.createElement('p');
tip.id = 'tip';
document.body.append(tip);
let hoverAt = 0;
function hover(e) {
  const now = performance.now();
  if (now - hoverAt < 90 || dive.busy || travel) return;
  hoverAt = now;
  const h = pick(e.clientX, e.clientY);
  const label = !h ? '' : h.slug === 'letter' ? (STATIONS[current].desk ? 'Read the letter' : 'The Desk')
    : bySlug[h.slug] === current ? '' : STATIONS[bySlug[h.slug]].label;
  canvas.style.cursor = label ? 'pointer' : '';
  tip.textContent = label;
  tip.classList.toggle('on', !!label);
  tip.style.transform = `translate(${e.clientX + 14}px, ${e.clientY + 16}px)`;
}
canvas.addEventListener('pointerleave', () => { tip.classList.remove('on'); canvas.style.cursor = ''; });

// ---------------------------------------------------------------- UI
const ui = (() => {
  const nav = document.querySelector('#stations');
  const caption = document.querySelector('#caption');
  const plateNo = document.querySelector('#plate-no');
  const hint = document.querySelector('#hint');
  const buttons = plates.map((i) => {
    const s = STATIONS[i];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.innerHTML = `<span class="n">${s.numeral}</span><span class="l">${s.label}</span>`;
    btn.addEventListener('click', () => goTo(i));
    nav.append(btn);
    return [i, btn];
  });
  return {
    select(i) {
      buttons.forEach(([j, btn]) => btn.setAttribute('aria-pressed', String(i === j)));
      caption.textContent = STATIONS[i].caption;
      plateNo.textContent = `Plate ${STATIONS[i].numeral}`;
      history.replaceState(null, '', `#${STATIONS[i].slug}`);
    },
    hideHint() { hint.classList.add('gone'); },
  };
})();

// ---------------------------------------------------------------- loop
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  ink.lineWidth.value = Math.max(1, renderer.getPixelRatio() * 0.75);
}
new ResizeObserver(resize).observe(canvas);
resize();

// ---------------------------------------------------------------- the desk letter -> the game
let renderLoop = null;
const dive = createDive({
  camera, canvas, view, look,
  letter: gltf.scene.getObjectByName('GAME_LETTER'),
  seat: () => {
    const s = STATIONS[bySlug.desk];
    return { pos: s.position, yaw: s.yaw, pitch: s.pitch, fov: fovFor(s.fov, 1), stationFov: s.fov };
  },
  onBusy: (busy) => document.body.classList.toggle('diving', busy),
  onSleep: () => renderer.setAnimationLoop(null),
  onWake: () => renderer.setAnimationLoop(renderLoop),
  onExit: () => { look.zoom = 1; ui.select(current); },
});

const start = bySlug[location.hash.slice(1)] ?? 0;
goTo(start, { instant: true });
if (start === 0) intro = { t0: performance.now() + 900, dur: 6500 };   // a glance round the room

renderLoop = (now) => {
  const s = STATIONS[current];
  if (travel) {
    const k = Math.min(1, (now - travel.start) / travel.dur);
    const e = ease(k);
    view.pos.copy(travel.curve.getPointAt(e));
    view.yaw = travel.from.yaw + wrap(s.yaw - travel.from.yaw) * e;
    view.pitch = THREE.MathUtils.lerp(travel.from.pitch, s.pitch, e);
    view.raw = true;
    view.fov = THREE.MathUtils.lerp(travel.from.fov, fovFor(s.fov, 1), e);
    if (k >= 1) {
      travel = null;
      view.raw = false; view.fov = s.fov;
      if (s.desk) dive.arrive();
    }
  }
  if (intro && now > intro.t0) {
    // look left, then right, then settle back: one slow sine, eased in and out
    const k = Math.min(1, (now - intro.t0) / intro.dur);
    look.yaw = 0.7 * Math.sin(2 * Math.PI * ease(k));
    if (k >= 1) { look.yaw = 0; intro = null; }
  }
  // no idle sway: a still camera keeps the pen strokes still
  camera.position.copy(view.pos);
  camera.rotation.set(view.pitch + look.pitch, view.yaw + look.yaw, 0, 'YXZ');
  camera.fov = view.raw ? view.fov : fovFor(view.fov, look.zoom);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  dive.update();
  ink.pipeline.render();
};
renderer.setAnimationLoop(renderLoop);

loading.classList.add('done');
setTimeout(() => loading.remove(), 800);
console.info(`[study] ${backend}`);
window.__study = { renderer, scene, camera, goTo, inkParams, ink, view, look, dive, STATIONS, pick };
