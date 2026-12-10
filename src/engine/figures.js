// People (and cats) outside, moved the way a stop-motion animator moves them: a few frames a
// second, each pose held, a small step or a shift of weight at a time.
//
// Each figure is a separate mesh in the GLB with its origin at its feet. A room describes what
// each one does:
//   { name, walk: { path: [[x, y], ...] (Blender floor plan), speed, pause, fps } }   pacing to and fro
//   { name, idle: { sway, fps, look } }                                               waiting, fidgeting
//   { name, arm, act: { facing, cycle, fps, keys: [[t, {arm, lean, a, flip}], ...] } } a silhouette in a
//       lit window, acting a little scene on a loop: `arm` (radians, swung forward from hanging),
//       `lean` (forward), `a` (metres along the facade), `flip` (+1/-1, which way it faces; held)
import * as THREE from 'three/webgpu';
import { pivoted } from './performance.js';

const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function createFigures(root, specs) {
  const figures = [];
  for (const spec of specs) {
    const o = pivoted(root.getObjectByName(spec.name));
    if (!o) { console.warn(`[figures] no ${spec.name}`); continue; }
    const f = { o, spec, base: o.position.clone(), yaw0: o.rotation.y, seed: figures.length * 17 + 3 };
    if (spec.arm) {
      f.arm = pivoted(root.getObjectByName(spec.arm));
      if (f.arm) { o.updateMatrixWorld(true); o.attach(f.arm); }
    }
    if (spec.walk) {
      const pts = spec.walk.path.map(([x, y]) => new THREE.Vector2(x, y));
      let total = 0;
      const lens = [0];
      for (let i = 1; i < pts.length; i++) { total += pts[i].distanceTo(pts[i - 1]); lens.push(total); }
      f.walk = { pts, lens, total };
    }
    figures.push(f);
  }

  function along(w, s) {
    for (let i = 1; i < w.pts.length; i++) {
      if (s <= w.lens[i] || i === w.pts.length - 1) {
        const k = (s - w.lens[i - 1]) / Math.max(1e-6, w.lens[i] - w.lens[i - 1]);
        const p = w.pts[i - 1].clone().lerp(w.pts[i], Math.min(1, Math.max(0, k)));
        const d = w.pts[i].clone().sub(w.pts[i - 1]);
        return { p, d };
      }
    }
    return { p: w.pts[0].clone(), d: new THREE.Vector2(0, 1) };
  }

  // a value of one property at time c of the loop: straight between keys, or held (flip)
  function sample(keys, cycle, c, prop, held) {
    const ks = keys.filter((k) => k[1][prop] !== undefined);
    if (!ks.length) return undefined;
    let i = ks.length - 1;
    for (let j = 0; j < ks.length; j++) if (ks[j][0] <= c) i = j;
    const k0 = ks[i], k1 = ks[(i + 1) % ks.length];
    if (held || ks.length === 1) return (k0[0] <= c ? k0 : ks[ks.length - 1])[1][prop];
    let t0 = k0[0], t1 = k1[0];
    let cc = c;
    if (t0 > cc) t0 -= cycle;
    if (t1 <= t0) t1 += cycle;
    if (cc < t0) cc += cycle;
    const k = Math.min(1, Math.max(0, (cc - t0) / Math.max(1e-6, t1 - t0)));
    const e = k * k * (3 - 2 * k);
    return k0[1][prop] + (k1[1][prop] - k0[1][prop]) * e;
  }

  function update(seconds) {
    for (const f of figures) {
      const { o, spec } = f;
      if (spec.walk) {
        const { speed = 0.6, pause = 2.5, fps = 5 } = spec.walk;
        const t = Math.floor(seconds * fps) / fps;          // held poses
        const leg = f.walk.total / speed;
        const cycle = 2 * (leg + pause);
        const c = (t + f.seed) % cycle;
        // out, pause, back, pause
        let s, dir, moving;
        if (c < leg) { s = (c / leg) * f.walk.total; dir = 1; moving = true; }
        else if (c < leg + pause) { s = f.walk.total; dir = 1; moving = false; }
        else if (c < 2 * leg + pause) { s = (1 - (c - leg - pause) / leg) * f.walk.total; dir = -1; moving = true; }
        else { s = 0; dir = -1; moving = false; }
        const { p, d } = along(f.walk, s);
        d.multiplyScalar(dir);
        const frame = Math.floor(seconds * fps);
        const stepUp = moving ? (frame % 2 ? 0.018 : 0) : 0;
        o.position.set(p.x, f.base.y + stepUp, -p.y);
        // face the way one walks; on a pause, half-turn as if to look back
        const heading = Math.atan2(d.x, -d.y);
        const glance = moving ? 0 : (hash(f.seed + Math.floor(seconds / 1.4)) - 0.5) * 0.9;
        o.rotation.set(0, heading + glance, moving ? (frame % 2 ? 0.025 : -0.025) : 0);
      } else if (spec.act) {
        const { fps = 6, cycle, keys, facing = 1 } = spec.act;
        const tq = Math.floor((seconds + f.seed * 0.37) * fps) / fps;     // held poses
        const c = tq % cycle;
        const a = sample(keys, cycle, c, 'a') ?? 0;
        const lean = sample(keys, cycle, c, 'lean') ?? 0;
        const arm = sample(keys, cycle, c, 'arm') ?? 0;
        const flip = sample(keys, cycle, c, 'flip', true) ?? 1;
        const a1 = sample(keys, cycle, c + 1 / fps, 'a') ?? 0;
        const stepUp = Math.abs(a1 - a) > 0.004 && Math.floor(tq * fps) % 2 ? 0.012 : 0;
        o.position.set(f.base.x, f.base.y + stepUp, f.base.z - a);       // facade 'a' is Blender y = -z here
        o.rotation.set(-lean * facing, 0, 0);
        o.scale.set(1, 1, flip);
        if (f.arm) f.arm.rotation.set(arm * facing, 0, 0);
      } else if (spec.idle) {
        const { sway = 0.03, fps = 3, look = 0.25 } = spec.idle;
        const frame = Math.floor(seconds * fps);
        // most frames hold; now and then a shift of weight or a turn of the head and shoulders
        const beat = Math.floor(frame / 3);
        const r1 = hash(f.seed + beat * 1.31), r2 = hash(f.seed + beat * 2.17 + 9);
        o.rotation.set(0, f.yaw0 + (r1 - 0.5) * 2 * look, (r2 - 0.5) * 2 * sway);
        o.position.copy(f.base);
        o.position.y += (frame % 6 === 0 && r2 > 0.6) ? 0.01 : 0;
      }
    }
  }
  return { update, figures };
}
