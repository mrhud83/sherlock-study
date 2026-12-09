// Plate III: sit down at the desk, read the letter, and fall into the game.
//
//  1. The plate frame falls away and the camera settles into the desk chair, looking down at
//     the letter (the GAME_LETTER empty exported from Blender).
//  2. "Dead Giveaway" is written on the letter while the game loads in a hidden iframe.
//  3. Once it has loaded, the game's homepage appears printed on the letter: the iframe is
//     mapped onto the paper's projected corners with a CSS perspective (homography) transform.
//  4. The camera comes down onto the letter, slowly and then faster, until the page exactly fills
//     the screen; then the iframe is handed the whole window and the 3D view goes to sleep.
import * as THREE from 'three/webgpu';

export const GAME_URL = new URLSearchParams(location.search).get('game') || 'https://mrhud83.github.io/dead-giveaway/';
const SEAT_BACK = 0.42, SEAT_EYE = 0.42;  // seat eye relative to the letter: back toward the chair, up
const SEAT_FOV = 50;
const MIN_READ_MS = 1600;                  // let the "loading" letter be read even on fast loads
const MAX_WAIT_MS = 10000;                 // never strand anyone at the desk on a slow or failed load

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
const easeIn = (x) => x * x * (2.2 * x - 1.2 * x * x);      // gathers speed, lands gently
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param ctx {camera, view, letter: Object3D, onSleep(), onWake(), onExit()}
 *   view is the app's {pos, yaw, pitch, fov} camera state; while diving the app must render
 *   with view.fov as the raw vertical fov (ctx.view.raw = true).
 */
export function createDive(ctx) {
  const { camera, view, letter } = ctx;
  const L = letter.getWorldPosition(new THREE.Vector3());
  const [PAGE_LEN, PAGE_W] = letter.userData.size ?? [0.297, 0.21];

  const layer = document.createElement('div');
  layer.id = 'dive';
  layer.innerHTML = `
    <div class="page">
      <div class="writing"><p class="t">Dead Giveaway</p><p class="s">a letter, unsigned &mdash; loading&hellip;</p></div>
      <iframe title="Dead Giveaway" loading="eager" allow="autoplay; fullscreen; gamepad"></iframe>
    </div>
    <button type="button" class="leave">&larr; Back to the study</button>`;
  document.body.append(layer);
  const page = layer.querySelector('.page');
  const frame = layer.querySelector('iframe');
  const leave = layer.querySelector('.leave');

  let active = false, raf = 0, region = null;

  const seatPose = () => {
    const pos = new THREE.Vector3(L.x - SEAT_BACK, L.y + SEAT_EYE, L.z);
    const dir = L.clone().sub(pos).normalize();
    return { pos, yaw: Math.atan2(-dir.x, -dir.z), pitch: Math.asin(dir.y), fov: SEAT_FOV };
  };

  // A rectangle on the letter with the window's aspect, so the final frame is exactly the page.
  // Screen-up is +x (away from the chair), screen-right is +z.
  function fitRegion() {
    const aspect = window.innerWidth / window.innerHeight;
    const h = Math.min(PAGE_LEN * 0.92, (PAGE_W * 0.9) / aspect);
    const w = h * aspect;
    const y = L.y + 0.0004;
    region = {
      h, w,
      corners: [
        new THREE.Vector3(L.x + h / 2, y, L.z - w / 2), new THREE.Vector3(L.x + h / 2, y, L.z + w / 2),
        new THREE.Vector3(L.x - h / 2, y, L.z + w / 2), new THREE.Vector3(L.x - h / 2, y, L.z - w / 2),
      ],
    };
    const vf = THREE.MathUtils.degToRad(SEAT_FOV);
    region.final = { pos: new THREE.Vector3(L.x, y + (h / 2) / Math.tan(vf / 2), L.z), yaw: -Math.PI / 2, pitch: -Math.PI / 2, fov: SEAT_FOV };
  }

  function place() {
    if (!active || !region) return;
    const W = window.innerWidth, H = window.innerHeight;
    page.style.width = `${W}px`;
    page.style.height = `${H}px`;
    frame.style.width = `${W}px`;
    frame.style.height = `${H}px`;
    camera.updateMatrixWorld();
    const pts = region.corners.map((c) => {
      const v = c.clone().project(camera);
      return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H];
    });
    page.style.transform = matrix3d(W, H, pts);
    raf = requestAnimationFrame(place);
  }

  function tweenTo(target, dur, ease) {
    const from = { pos: view.pos.clone(), yaw: view.yaw, pitch: view.pitch, fov: view.fov };
    const t0 = performance.now();
    return new Promise((resolve) => {
      const tick = () => {
        const k = Math.min(1, (performance.now() - t0) / dur);
        const e = ease(k);
        view.pos.lerpVectors(from.pos, target.pos, e);
        view.yaw = from.yaw + Math.atan2(Math.sin(target.yaw - from.yaw), Math.cos(target.yaw - from.yaw)) * e;
        view.pitch = THREE.MathUtils.lerp(from.pitch, target.pitch, e);
        view.fov = THREE.MathUtils.lerp(from.fov, target.fov, e);
        if (k < 1) requestAnimationFrame(tick); else resolve();
      };
      tick();
    });
  }

  async function start() {
    if (active) return;
    active = true;
    view.raw = true;
    document.body.classList.add('diving');
    layer.className = 'on';
    fitRegion();
    const loaded = new Promise((r) => { frame.onload = r; });
    frame.src = GAME_URL;
    const seated = tweenTo(seatPose(), 1900, easeInOut);
    await seated;
    if (!active) return;
    layer.classList.add('reading');
    place();
    await Promise.all([Promise.race([loaded, wait(MAX_WAIT_MS)]), wait(MIN_READ_MS)]);
    if (!active) return;
    layer.classList.add('printed');                  // the homepage appears on the letter
    await wait(900);
    if (!active) return;
    fitRegion();
    await tweenTo(region.final, 2600, easeIn);
    if (!active) return;
    cancelAnimationFrame(raf);
    page.style.transform = 'none';
    layer.classList.add('full');                     // hand the game the whole window
    document.body.classList.add('in-game');
    ctx.onSleep?.();
  }

  function stop() {
    active = false;
    cancelAnimationFrame(raf);
    layer.className = '';
    page.style.transform = '';
    frame.removeAttribute('src');
    frame.onload = null;
    document.body.classList.remove('diving', 'in-game');
    view.raw = false;
    ctx.onWake?.();
  }

  leave.addEventListener('click', () => { stop(); ctx.onExit?.(); });
  window.addEventListener('resize', () => { if (active && !layer.classList.contains('full')) fitRegion(); });

  return { start, stop, get active() { return active; } };
}
