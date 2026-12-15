// The first look round the room. As the view pans slowly from left to right, each of the main places
// one can go to is picked out in turn: a soft lamplit glow spreads round its outline, and its name
// appears on a slip of paper above it. Then the view comes back to rest. Any touch, key or walk ends it.
//
//   const tour = createTour({ items: room.tour, stations, bySlug, camera, view, look, renderer });
//   tour.start(t0)          t0: performance.now() time to begin
//   tour.update(now)        each frame while it runs; false once it has finished
//   tour.cancel()           fades out whatever is lit
//
// room.tour: [{ slug, boxes: [[min, max], ...] }] in Blender coordinates (metres). Whatever is drawn
// inside a box glows, so the boxes are drawn tight round the thing, short of the walls and floor.
import * as THREE from 'three/webgpu';
import { inkParams } from './ink.js';
import { b } from './coords.js';

const HOLD = 1900;            // ms each place is lit
const FADE = 420;             // ms to light up, and to go out
const SETTLE = 1100;          // ms to come back to rest at the end
const smoother = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * x * (x * (x * 6 - 15) + 10); };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function createTour({ items, stations, bySlug, camera, view, look, renderer }) {
  const layer = document.createElement('div');
  layer.id = 'tour';
  layer.setAttribute('aria-hidden', 'true');
  document.body.append(layer);
  const list = (items ?? []).filter((it) => bySlug[it.slug] !== undefined).map((it) => {
    const boxes = it.boxes.map(([mn, mx]) => {
      const p = b(...mn), q = b(...mx);
      return new THREE.Box3(p.clone().min(q), p.clone().max(q));
    });
    const all = boxes.reduce((u, bx) => u.union(bx), new THREE.Box3());
    const centre = all.getCenter(new THREE.Vector3());
    const top = new THREE.Vector3(centre.x, all.max.y + 0.06, centre.z);
    const s = stations[bySlug[it.slug]];
    const el = document.createElement('p');
    el.className = 'tour-label';
    el.textContent = it.label ?? s.label;
    layer.append(el);
    return { ...it, boxes, centre, top, el };
  });

  let run = null, fading = 0;
  const v = new THREE.Vector3();

  function setGlow(it) {
    const [a, c = a] = it.boxes;
    inkParams.glowMin0.value.copy(a.min); inkParams.glowMax0.value.copy(a.max);
    inkParams.glowMin1.value.copy(c.min); inkParams.glowMax1.value.copy(c.max);
  }

  function start(t0) {
    if (!list.length) return;
    // where to turn the eyes for each, so it sits well inside the view; and the order, left to right
    const vfov = THREE.MathUtils.degToRad(camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    const lim = (hfov / 2) * 0.5;
    const plan = list.map((it) => {
      v.subVectors(it.centre, view.pos);
      const yaw = Math.atan2(-v.x, -v.z), pitch = Math.asin(v.y / v.length());
      const d = wrap(yaw - view.yaw);
      const need = d - Math.sign(d) * Math.min(Math.abs(d), lim);
      const ly = Math.abs(need) > Math.abs(d * 0.32) ? need : d * 0.32;
      return { it, d, yaw: THREE.MathUtils.clamp(ly, -1.1, 1.1), pitch: THREE.MathUtils.clamp((pitch - view.pitch) * 0.3, -0.1, 0.1) };
    }).sort((p, q) => q.d - p.d);                     // a larger yaw is further left
    run = { t0, plan, cur: -1 };
    inkParams.glowPx.value = renderer.getPixelRatio();
  }

  function labelAt(it, on) {
    it.el.classList.toggle('on', on);
    if (!on) return;
    v.copy(it.top).project(camera);
    const behind = v.z > 1;
    const x = (v.x * 0.5 + 0.5) * innerWidth, y = (-v.y * 0.5 + 0.5) * innerHeight;
    it.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    if (behind) it.el.classList.remove('on');
  }

  function update(now) {
    if (!run) {
      if (fading) {                                    // cancelled: let the glow go out quickly
        inkParams.glow.value = Math.max(0, inkParams.glow.value - 0.08);
        if (!inkParams.glow.value) fading = 0;
      }
      return false;
    }
    const { t0, plan } = run;
    const t = now - t0;
    if (t < 0) return true;
    const n = plan.length;
    const end = n * HOLD + SETTLE;
    // the pan: from rest, through each place's look, and back to rest
    const keys = [[0, 0, 0], ...plan.map((p, i) => [i * HOLD + HOLD * 0.5, p.yaw, p.pitch]), [end, 0, 0]];
    let k = 0;
    while (k < keys.length - 2 && t > keys[k + 1][0]) k++;
    const [ta, ya, pa] = keys[k], [tb, yb, pb] = keys[k + 1];
    const e = smoother((t - ta) / Math.max(1, tb - ta));
    look.yaw = ya + (yb - ya) * e;
    look.pitch = pa + (pb - pa) * e;
    // the glow and the name: one place at a time
    const i = Math.floor(t / HOLD);
    for (const [j, p] of plan.entries()) if (j !== i) p.it.el.classList.remove('on');
    if (i < n) {
      const p = plan[i];
      if (run.cur !== i) { run.cur = i; setGlow(p.it); }
      const local = t - i * HOLD;
      const env = Math.min(smoother(local / FADE), 1 - smoother((local - (HOLD - FADE)) / FADE));
      inkParams.glow.value = env;
      labelAt(p.it, env > 0.25);
    } else inkParams.glow.value = 0;
    if (t >= end) { look.yaw = look.pitch = 0; finish(); return false; }
    return true;
  }

  function finish() {
    run = null;
    for (const it of list) it.el.classList.remove('on');
  }
  function cancel() {
    if (!run) return;
    finish();
    fading = 1;
  }

  return { start, update, cancel, get running() { return !!run; } };
}
