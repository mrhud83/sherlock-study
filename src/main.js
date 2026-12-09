import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createInkMaterial, createPaperMaterial, createInkPipeline, inkParams, PAPER } from './ink.js';
import { createDive } from './dive.js';
import './style.css';

const BASE = import.meta.env.BASE_URL;
const V = `?v=${__ASSET_VERSION__}`;   // cache-bust baked assets per content hash
const STATIONS = [
  { cam: 'CAM_00_Overview', slug: 'study', numeral: 'I', label: 'The Study',
    caption: 'The study, at a quarter past four.' },
  { cam: 'CAM_01_ThinkingChair', slug: 'chair', numeral: 'II', label: 'The Chair',
    caption: 'The chair, in which a great deal of thinking was done.' },
  { cam: 'CAM_02_Desk', slug: 'desk', numeral: 'III', label: 'The Desk', dive: true,
    caption: 'The desk, on which a letter had been left.' },
  { cam: 'CAM_03_PuzzleBox', slug: 'box', numeral: 'IV', label: 'The Box',
    caption: 'The box, which nobody had yet contrived to open.' },
];
const FRAME_ASPECT = 9 / 16;     // plates are composed for portrait
const MAX_HFOV = 96;
const LOOK = { yaw: THREE.MathUtils.degToRad(18), pitch: THREE.MathUtils.degToRad(10) };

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
const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 60);
const ink = createInkPipeline(renderer, scene, camera);

// ---------------------------------------------------------------- load
const loading = document.querySelector('#loading');
const bar = loading.querySelector('.bar > i');
const manager = new THREE.LoadingManager();
const ktx2 = new KTX2Loader(manager).setTranscoderPath(`${BASE}basis/`).detectSupport(renderer);
const loader = new GLTFLoader(manager).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
const texLoader = new THREE.TextureLoader(manager);
const loadPattern = async (name) => {
  const t = await texLoader.loadAsync(`${BASE}ink/${name}.png${V}`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
};
const [gltf, patterns, decals] = await Promise.all([
  loader.loadAsync(`${BASE}study.glb${V}`, (e) => { if (e.total) bar.style.transform = `scaleX(${e.loaded / e.total})`; }),
  loadPattern('patterns'),
  loadPattern('decals'),
]);
decals.wrapS = decals.wrapT = THREE.ClampToEdgeWrapping;

const paperMat = createPaperMaterial();
gltf.scene.traverse((o) => {
  if (!o.isMesh) return;
  const src = o.material;
  const lightmap = src.emissiveMap ?? null;
  if (lightmap && o.geometry.attributes.color) {
    lightmap.colorSpace = THREE.SRGBColorSpace;
    o.userData.lightmap = lightmap; o.userData.lightScale = src.emissiveIntensity;
    o.material = createInkMaterial({ lightmap, lightScale: src.emissiveIntensity ?? 1, patterns, decals });
  } else {
    o.material = paperMat;
  }
  src.dispose();
});
scene.add(gltf.scene);
gltf.scene.updateMatrixWorld(true);

// ---------------------------------------------------------------- stations
for (const s of STATIONS) {
  const cam = gltf.scene.getObjectByName(s.cam);
  if (!cam) throw new Error(`missing camera ${s.cam}`);
  s.position = cam.getWorldPosition(new THREE.Vector3());
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.getWorldQuaternion(new THREE.Quaternion()));
  s.yaw = Math.atan2(-dir.x, -dir.z);
  s.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
  s.fov = cam.userData.vfov_deg ?? cam.fov;
}

const view = { pos: new THREE.Vector3(), yaw: 0, pitch: 0, fov: 60 };
const look = { yaw: 0, pitch: 0, zoom: 1 };
let current = 0;
let tween = null;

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

function goTo(i, instant = false) {
  const s = STATIONS[i];
  if (dive?.active) return;
  if (s.dive && !instant) { current = i; look.yaw = look.pitch = 0; look.zoom = 1; tween = null; ui.select(i); ui.hideHint(); dive.start(); return; }
  const from = { pos: view.pos.clone(), yaw: view.yaw + look.yaw, pitch: view.pitch + look.pitch, fov: view.fov };
  current = i;
  look.yaw = look.pitch = 0; look.zoom = 1;
  if (instant) {
    view.pos.copy(s.position); view.yaw = s.yaw; view.pitch = s.pitch; view.fov = s.fov; tween = null;
  } else {
    tween = { from, start: performance.now(), dur: 1500 };
  }
  ui.select(i);
}

// ---------------------------------------------------------------- input
const pointers = new Map();
let pinch0 = 0, zoom0 = 1;
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinch0 = Math.hypot(a.x - b.x, a.y - b.y); zoom0 = look.zoom;
  }
  ui.hideHint();
});
canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p || dive.active) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (pointers.size === 1) {
    const k = THREE.MathUtils.degToRad(camera.fov) / canvas.clientHeight;
    look.yaw = THREE.MathUtils.clamp(look.yaw + dx * k, -LOOK.yaw, LOOK.yaw);
    look.pitch = THREE.MathUtils.clamp(look.pitch + dy * k, -LOOK.pitch, LOOK.pitch);
  } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch0 > 0) look.zoom = THREE.MathUtils.clamp(zoom0 * pinch0 / d, 0.65, 1.08);
  }
});
const up = (e) => { pointers.delete(e.pointerId); pinch0 = 0; };
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointercancel', up);
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  look.zoom = THREE.MathUtils.clamp(look.zoom * Math.exp(e.deltaY * 0.001), 0.65, 1.08);
}, { passive: false });
window.addEventListener('keydown', (e) => {
  if (dive.active) return;
  const n = Number(e.key);
  if (n >= 1 && n <= STATIONS.length) goTo(n - 1);
  if (e.key === 'ArrowRight') goTo((current + 1) % STATIONS.length);
  if (e.key === 'ArrowLeft') goTo((current + STATIONS.length - 1) % STATIONS.length);
});

// ---------------------------------------------------------------- UI
const ui = (() => {
  const nav = document.querySelector('#stations');
  const caption = document.querySelector('#caption');
  const plateNo = document.querySelector('#plate-no');
  const hint = document.querySelector('#hint');
  const buttons = STATIONS.map((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = `<span class="n">${s.numeral}</span><span class="l">${s.label}</span>`;
    b.addEventListener('click', () => goTo(i));
    nav.append(b);
    return b;
  });
  return {
    select(i) {
      buttons.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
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
  camera, view,
  letter: gltf.scene.getObjectByName('GAME_LETTER'),
  onSleep: () => renderer.setAnimationLoop(null),
  onWake: () => renderer.setAnimationLoop(renderLoop),
  onExit: () => goTo(0),
});

const start = STATIONS.findIndex((s) => `#${s.slug}` === location.hash);
goTo(0, true);
if (start > 0) setTimeout(() => goTo(start, STATIONS[start].dive ? false : true), STATIONS[start].dive ? 900 : 0);

renderLoop = (now) => {
  const s = STATIONS[current];
  if (tween) {
    const k = Math.min(1, (now - tween.start) / tween.dur);
    const e = ease(k);
    view.pos.lerpVectors(tween.from.pos, s.position, e);
    view.yaw = tween.from.yaw + wrap(s.yaw - tween.from.yaw) * e;
    view.pitch = THREE.MathUtils.lerp(tween.from.pitch, s.pitch, e);
    view.fov = THREE.MathUtils.lerp(tween.from.fov, s.fov, e);
    if (k >= 1) tween = null;
  }
  // no idle sway: a still camera keeps the pen strokes still
  camera.position.copy(view.pos);
  camera.rotation.set(view.pitch + look.pitch, view.yaw + look.yaw, 0, 'YXZ');
  camera.fov = view.raw ? view.fov : fovFor(view.fov, look.zoom);
  camera.updateProjectionMatrix();
  ink.pipeline.render();
};
renderer.setAnimationLoop(renderLoop);

loading.classList.add('done');
setTimeout(() => loading.remove(), 800);
console.info(`[study] ${backend}`);
window.__study = { renderer, scene, camera, goTo, inkParams, ink };
