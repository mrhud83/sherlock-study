// The letter on the desk, and the way into Dead Giveaway.
//
//  * While the camera heads for the desk, the game starts loading in an iframe sized to the
//    whole window. Once it has loaded and the camera is seated, its homepage is shown on the
//    letter itself: the iframe is mapped onto the paper's projected corners every frame with a
//    CSS perspective (homography) transform.
//  * Pressing the letter brings the camera down onto it until the page fills the window. Nothing
//    about the page changes on the way (same size, same colours, same text); it only grows. At
//    the end the transform is simply dropped and the game has the window.
//  * "Back to the study" plays the same move in reverse, and the game keeps its state.
import * as THREE from 'three/webgpu';

export const GAME_URL = new URLSearchParams(location.search).get('game') || 'https://mrhud83.github.io/dead-giveaway/';
const MAX_WAIT_MS = 10000;

// ---- CSS homography: map the rectangle (0,0)-(w,h) onto four screen points
const adj = (m) => [m[4] * m[8] - m[5] * m[7], m[2] * m[7] - m[1] * m[8], m[1] * m[5] - m[2] * m[4],
  m[5] * m[6] - m[3] * m[8], m[0] * m[8] - m[2] * m[6], m[2] * m[3] - m[0] * m[5],
  m[3] * m[7] - m[4] * m[6], m[1] * m[6] - m[0] * m[7], m[0] * m[4] - m[1] * m[3]];
const mulMM = (a, b) => {
  const c = new Array(9).fill(0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) c[3 * i + j] += a[3 * i + k] * b[3 * k + j];
  return c;
};
const mulMV = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const basis = (p) => {
  const m = [p[0][0], p[1][0], p[2][0], p[0][1], p[1][1], p[2][1], 1, 1, 1];
  const v = mulMV(adj(m), [p[3][0], p[3][1], 1]);
  return mulMM(m, [v[0], 0, 0, 0, v[1], 0, 0, 0, v[2]]);
};
function matrix3d(w, h, dst) {
  const t = mulMM(basis(dst), adj(basis([[0, 0], [w, 0], [w, h], [0, h]])));
  for (let i = 0; i < 9; i++) t[i] /= t[8];
  return `matrix3d(${[t[0], t[3], 0, t[6], t[1], t[4], 0, t[7], 0, 0, 1, 0, t[2], t[5], 0, t[8]].join(',')})`;
}

const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param ctx {camera, canvas, view, look, letter: Object3D, onSleep(), onWake(), onExit()}
 *   view/look are the app's camera state; while diving the app renders view.fov as the raw
 *   vertical fov (view.raw = true) and leaves the camera to this module.
 */
export function createDive(ctx) {
  const { camera, canvas, view, look, letter } = ctx;
  const L = letter.getWorldPosition(new THREE.Vector3());          // three.js: +x away from the chair, +y up
  const [PAGE_LEN, PAGE_W] = letter.userData.size ?? [0.297, 0.21];

  const layer = document.createElement('div');
  layer.id = 'dive';
  layer.innerHTML = `
    <div class="page"><iframe title="Dead Giveaway" loading="eager" allow="autoplay; fullscreen; gamepad"></iframe></div>
    <button type="button" class="leave">&larr; Back to the study</button>`;
  document.body.append(layer);
  const page = layer.querySelector('.page');
  const frame = layer.querySelector('iframe');
  const leave = layer.querySelector('.leave');

  let loaded = null, isLoaded = false;
  let shown = false;        // the homepage is on the letter
  let state = 'idle';       // idle | in | full | out
  let blend = 0;            // 0: page on the letter, 1: page on the window
  let region = null;

  function preload() {
    if (loaded) return loaded;
    loaded = new Promise((resolve) => {
      frame.addEventListener('load', () => { isLoaded = true; layer.classList.add('ready'); resolve(); }, { once: true });
    });
    frame.src = GAME_URL;
    return loaded;
  }

  // A rectangle on the letter with the window's aspect; screen-up is +x (away from the chair).
  function fitRegion() {
    const aspect = window.innerWidth / window.innerHeight;
    const h = Math.min(PAGE_LEN * 0.9, (PAGE_W * 0.88) / aspect);
    const w = h * aspect;
    const y = L.y + 0.0004;
    region = {
      h, w,
      corners: [   // top-left, top-right, bottom-right, bottom-left as seen from the chair
        new THREE.Vector3(L.x + h / 2, y, L.z - w / 2), new THREE.Vector3(L.x + h / 2, y, L.z + w / 2),
        new THREE.Vector3(L.x - h / 2, y, L.z + w / 2), new THREE.Vector3(L.x - h / 2, y, L.z - w / 2),
      ],
    };
  }
  fitRegion();

  // Camera straight above the region, framing it inside the canvas.
  function finalPose() {
    const r = canvas.getBoundingClientRect();
    const vf = THREE.MathUtils.degToRad(camera.fov);
    const ca = r.width / r.height;
    const halfH = Math.max(region.h / 2, region.w / 2 / ca);
    return { pos: new THREE.Vector3(L.x, L.y + 0.0004 + halfH / Math.tan(vf / 2), L.z), yaw: -Math.PI / 2, pitch: -Math.PI / 2 };
  }

  const v = new THREE.Vector3();
  /** Called by the app every frame after it has placed the camera. */
  function update() {
    if (!shown || state === 'full') return;
    const W = window.innerWidth, H = window.innerHeight;
    const r = canvas.getBoundingClientRect();
    camera.updateMatrixWorld();
    let behind = false;
    const win = [[0, 0], [W, 0], [W, H], [0, H]];
    const pts = region.corners.map((c, i) => {
      v.copy(c).applyMatrix4(camera.matrixWorldInverse);
      if (v.z > -camera.near) behind = true;
      v.copy(c).project(camera);
      const sx = r.left + (v.x + 1) / 2 * r.width, sy = r.top + (1 - v.y) / 2 * r.height;
      return [sx + (win[i][0] - sx) * blend, sy + (win[i][1] - sy) * blend];
    });
    page.style.visibility = behind ? 'hidden' : 'visible';
    if (!behind) page.style.transform = matrix3d(W, H, pts);
  }

  function sizePage() {
    const W = window.innerWidth, H = window.innerHeight;
    page.style.width = frame.style.width = `${W}px`;
    page.style.height = frame.style.height = `${H}px`;
  }
  sizePage();

  /** Seated at the desk: show the homepage on the letter (once it has loaded). */
  function arrive() {
    shown = true;
    layer.classList.add('on');
    preload();
  }
  /** Leaving the desk. */
  function depart() {
    shown = false;
    page.style.visibility = 'hidden';     // gone at once, not left fading where the letter was
    layer.classList.remove('on');
  }

  function tween(target, dur, blendTo) {
    const from = { pos: view.pos.clone(), yaw: view.yaw, pitch: view.pitch, fov: view.fov, blend };
    const t0 = performance.now();
    return new Promise((resolve) => {
      const tick = () => {
        const k = Math.min(1, (performance.now() - t0) / dur);
        const e = easeInOut(k);
        view.pos.lerpVectors(from.pos, target.pos, e);
        view.yaw = from.yaw + Math.atan2(Math.sin(target.yaw - from.yaw), Math.cos(target.yaw - from.yaw)) * e;
        view.pitch = THREE.MathUtils.lerp(from.pitch, target.pitch, e);
        if (target.fov) view.fov = THREE.MathUtils.lerp(from.fov, target.fov, e);
        // the page lets go of the letter only near the end, when it already covers the view
        blend = blendTo > from.blend ? smooth(0.6, 1.0, k) : 1 - smooth(0.0, 0.4, k);
        if (k < 1) requestAnimationFrame(tick); else resolve();
      };
      tick();
    });
  }

  /** Press the letter: into the game. */
  async function enter() {
    if (state !== 'idle' || !shown) return;
    state = 'in';
    ctx.onBusy?.(true);
    // fold the drag offsets into the view so the move starts exactly where the eye is
    view.yaw += look.yaw; view.pitch += look.pitch; look.yaw = look.pitch = 0;
    view.fov = camera.fov; view.raw = true;
    await Promise.race([preload(), wait(MAX_WAIT_MS)]);
    fitRegion();
    await tween(finalPose(), 2200, 1);
    state = 'full';
    page.style.transform = 'none';
    page.style.visibility = 'visible';
    layer.classList.add('full');
    document.body.classList.add('in-game');
    ctx.onSleep?.();
  }

  /** Back to the study: the same move, reversed, ending in the desk chair. */
  async function exit() {
    if (state !== 'full') return;
    state = 'out';
    layer.classList.remove('full');
    document.body.classList.remove('in-game');
    ctx.onWake?.();
    update();
    const seat = ctx.seat();
    await tween(seat, 1800, 0);
    view.fov = seat.stationFov;   // hand the fov back to the app (it re-derives the raw value it ended on)
    view.raw = false;
    state = 'idle';
    ctx.onBusy?.(false);
    ctx.onExit?.();
  }

  leave.addEventListener('click', exit);
  window.addEventListener('resize', () => { sizePage(); if (state === 'idle') fitRegion(); });

  return {
    preload, arrive, depart, enter, update,
    get busy() { return state !== 'idle'; },
    get ready() { return isLoaded; },
  };
}
