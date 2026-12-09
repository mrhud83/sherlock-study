import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createAtmosphere } from './atmosphere.js';
import './style.css';

const BASE = import.meta.env.BASE_URL;
const STATIONS = [
  { id: 'STA_00_Overview', cam: 'CAM_00_Overview', label: 'The Study',
    caption: 'Late afternoon. The sun comes in low through the east window.' },
  { id: 'STA_01_ThinkingChair', cam: 'CAM_01_ThinkingChair', label: 'Thinking Chair',
    caption: 'The oxblood chair, angled toward the hearth, with a throw over the arm.' },
  { id: 'STA_02_Desk', cam: 'CAM_02_Desk', label: 'Desk',
    caption: 'Papers, a cold mug and a pile of books, lit from the side by the window.' },
  { id: 'STA_03_PuzzleBox', cam: 'CAM_03_PuzzleBox', label: 'Puzzle Box',
    caption: 'In the lit curio cabinet, a box nobody has managed to open.' },
];
const FRAME_ASPECT = 9 / 16;     // stations are composed for portrait
const MAX_HFOV = 100;            // keep landscape screens from going fisheye
const LOOK = { yaw: THREE.MathUtils.degToRad(38), pitch: THREE.MathUtils.degToRad(24) };

// ---------------------------------------------------------------- renderer
const canvas = document.querySelector('#view');
// WebGPU where available, WebGL2 otherwise (add ?webgl to force the fallback).
const forceWebGL = new URLSearchParams(location.search).has('webgl');
const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 2.0;   // Blender scene exposure +1 stop
await renderer.init();
const backend = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
document.documentElement.dataset.backend = backend;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0907);
const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 60);

// ---------------------------------------------------------------- load
const loading = document.querySelector('#loading');
const bar = loading.querySelector('.bar > i');
const manager = new THREE.LoadingManager();
const ktx2 = new KTX2Loader(manager).setTranscoderPath(`${BASE}basis/`).detectSupport(renderer);
const loader = new GLTFLoader(manager).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);

const gltf = await loader.loadAsync(`${BASE}study.glb`, (e) => {
  if (e.total) bar.style.transform = `scaleX(${e.loaded / e.total})`;
});
const maxAniso = renderer.getMaxAnisotropy?.() ?? 4;

// Baked atlases arrive as emissive materials; show them unlit.
gltf.scene.traverse((o) => {
  if (!o.isMesh) return;
  const src = o.material;
  const color = src.emissive.clone().multiplyScalar(src.emissiveIntensity ?? 1);
  const map = src.emissiveMap ?? null;
  if (map) { map.anisotropy = Math.min(8, maxAniso); map.colorSpace = THREE.SRGBColorSpace; }
  o.material = new THREE.MeshBasicNodeMaterial({ map, color, name: src.name });
  src.dispose();
});
scene.add(gltf.scene);
gltf.scene.updateMatrixWorld(true);

const quality = matchMedia('(max-width: 600px)').matches ? 0.6 : 1;
const atmosphere = createAtmosphere(scene, { quality });

// ---------------------------------------------------------------- stations
const tmpQ = new THREE.Quaternion();
for (const s of STATIONS) {
  const cam = gltf.scene.getObjectByName(s.cam);
  const target = gltf.scene.getObjectByName(s.id);
  if (!cam) throw new Error(`missing camera ${s.cam}`);
  s.position = cam.getWorldPosition(new THREE.Vector3());
  const dir = target
    ? target.getWorldPosition(new THREE.Vector3()).sub(s.position).normalize()
    : new THREE.Vector3(0, 0, -1).applyQuaternion(cam.getWorldQuaternion(tmpQ));
  s.yaw = Math.atan2(-dir.x, -dir.z);
  s.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
  s.fov = cam.fov;               // vertical, composed for 9:16
}

const view = { pos: new THREE.Vector3(), yaw: 0, pitch: 0, fov: 60 };
const look = { yaw: 0, pitch: 0, zoom: 1 };   // user offsets inside a station
let current = 0;
let tween = null;

function fovFor(stationFov, zoom) {
  const vfov = stationFov * zoom;
  const aspect = camera.aspect;
  const t = Math.tan(THREE.MathUtils.degToRad(vfov) / 2);
  // Narrower than 9:16: keep the composed horizontal extent. Wider: keep vertical, cap hfov.
  let v = aspect < FRAME_ASPECT ? 2 * Math.atan(t * FRAME_ASPECT / aspect) : 2 * Math.atan(t);
  const maxV = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(MAX_HFOV) / 2) / aspect);
  return THREE.MathUtils.radToDeg(Math.min(v, maxV));
}

const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function goTo(i, instant = false) {
  const s = STATIONS[i];
  const from = { pos: view.pos.clone(), yaw: view.yaw, pitch: view.pitch, fov: view.fov };
  current = i;
  look.yaw = look.pitch = 0; look.zoom = 1;
  if (instant) {
    view.pos.copy(s.position); view.yaw = s.yaw; view.pitch = s.pitch; view.fov = s.fov;
    tween = null;
  } else {
    tween = { from, start: performance.now(), dur: 1400 };
  }
  ui.select(i);
}

// ---------------------------------------------------------------- input: drag to look, pinch/wheel to zoom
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
  if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (pointers.size === 1) {
    const k = THREE.MathUtils.degToRad(camera.fov) / canvas.clientHeight;
    look.yaw = THREE.MathUtils.clamp(look.yaw + dx * k, -LOOK.yaw, LOOK.yaw);
    look.pitch = THREE.MathUtils.clamp(look.pitch + dy * k, -LOOK.pitch, LOOK.pitch);
  } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch0 > 0) look.zoom = THREE.MathUtils.clamp(zoom0 * pinch0 / d, 0.55, 1.1);
  }
});
const up = (e) => { pointers.delete(e.pointerId); pinch0 = 0; };
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointercancel', up);
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  look.zoom = THREE.MathUtils.clamp(look.zoom * Math.exp(e.deltaY * 0.001), 0.55, 1.1);
}, { passive: false });
window.addEventListener('keydown', (e) => {
  const n = Number(e.key);
  if (n >= 1 && n <= STATIONS.length) goTo(n - 1);
  if (e.key === 'ArrowRight') goTo((current + 1) % STATIONS.length);
  if (e.key === 'ArrowLeft') goTo((current + STATIONS.length - 1) % STATIONS.length);
});

// ---------------------------------------------------------------- UI
const ui = (() => {
  const nav = document.querySelector('#stations');
  const caption = document.querySelector('#caption');
  const hint = document.querySelector('#hint');
  const buttons = STATIONS.map((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = `<span class="n">${String(i).padStart(2, '0')}</span><span class="l">${s.label}</span>`;
    b.addEventListener('click', () => goTo(i));
    nav.append(b);
    return b;
  });
  return {
    select(i) {
      buttons.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
      caption.textContent = STATIONS[i].caption;
      history.replaceState(null, '', `#${STATIONS[i].cam.slice(7).toLowerCase()}`);
    },
    hideHint() { hint.classList.add('gone'); },
  };
})();

// ---------------------------------------------------------------- loop
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
}
window.addEventListener('resize', resize);
resize();

const start = STATIONS.findIndex((s) => `#${s.cam.slice(7).toLowerCase()}` === location.hash);
goTo(Math.max(0, start), true);

const t0 = performance.now();
renderer.setAnimationLoop((now) => {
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
  // gentle handheld drift so the still frame breathes
  const t = (now - t0) / 1000;
  const swayY = Math.sin(t * 0.21) * 0.006, swayP = Math.sin(t * 0.17 + 1.3) * 0.004;
  camera.position.copy(view.pos);
  // grab-style: dragging moves the scene with the finger
  camera.rotation.set(view.pitch + look.pitch + swayP, view.yaw + look.yaw + swayY, 0, 'YXZ');
  const fov = fovFor(view.fov, look.zoom);
  if (Math.abs(fov - camera.fov) > 1e-3) { camera.fov = fov; }
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
});

loading.classList.add('done');
setTimeout(() => loading.remove(), 800);
console.info(`[study] ${backend}`);
window.__study = { renderer, scene, goTo, atmosphere };
