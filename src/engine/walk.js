// Walking from one place to another as a person would: up at eye height, round the furniture
// rather than over it, the head turned the way one is going, a glance down at whatever one is
// stepping round, and only at the end a turn to look at the thing one came to see.
//
// Floor-plan coordinates are Blender's (x east, y north); three.js positions are (x, z, -y).
import * as THREE from 'three/webgpu';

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

/** Shortest path from a to c (floor plan) round the obstacle rectangles, via their corners. */
export function route(a, c, obstacles) {
  const rects = obstacles.map((o) => o.rect).filter((r) => !inside(a, r) && !inside(c, r));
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

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Plan a walk. from/to: {pos: Vector3 (three.js), yaw, pitch}. Returns a walk object for step().
 * opts: {obstacles, eye, speed}
 */
export function planWalk(from, to, { obstacles = [], eye = 1.62, speed = 0.95 } = {}) {
  const a = [from.pos.x, -from.pos.z], c = [to.pos.x, -to.pos.z];
  const path = route(a, c, obstacles);
  const flat = path.map((p) => new THREE.Vector2(p[0], p[1]));
  let length = 0;
  for (let i = 1; i < flat.length; i++) length += flat[i].distanceTo(flat[i - 1]);
  const curve = flat.length > 2
    ? new THREE.SplineCurve(flat)                       // rounds the corners as feet do
    : new THREE.LineCurve(flat[0], flat[flat.length - 1]);
  length = curve.getLength();
  const turn = Math.abs(wrap(to.yaw - from.yaw)) + Math.abs(to.pitch - from.pitch);
  // a short pause to turn before setting off, the walk itself, and a moment to settle at the end
  const walkTime = length / speed;
  const dur = Math.max(0.9 + turn * 0.35, walkTime + 1.3) * 1000;
  return { from, to, curve, length, dur, start: performance.now(), eye, obstacles,
    look: { yaw: from.yaw, pitch: from.pitch }, settled: false };
}

/**
 * Advance a walk; writes view.pos / yaw / pitch. Returns true while walking.
 * The body moves along the path with an easy start and stop; the head is smoothed separately so
 * it leads and lags the way a real one does.
 */
export function stepWalk(w, view, now, dt) {
  const T = w.dur / 1000;
  const t = Math.min(1, (now - w.start) / w.dur);
  const lead = Math.min(0.35, T * 0.15) / T;           // turn toward the way out before stepping off
  const tail = Math.min(0.6, T * 0.25) / T;            // settle and look at the thing at the end
  const k = smooth(lead * 0.5, 1 - tail * 0.4, t);      // progress along the path (eased)
  const p2 = w.curve.getPointAt(Math.min(1, k));
  // eye height: rise to standing eye height for the walk, then settle to the station's height
  const walking = w.length > 0.25 ? smooth(0, 0.18, k) * (1 - smooth(0.82, 1, k)) : 0;
  const baseY = THREE.MathUtils.lerp(w.from.pos.y, w.to.pos.y, smooth(0.6, 1, k));
  // a faint step in the gait, only while moving
  const bob = walking * Math.sin(k * w.length * Math.PI * 1.7) * 0.012;
  view.pos.set(p2.x, THREE.MathUtils.lerp(baseY, w.eye, walking) + bob, -p2.y);

  // where the head wants to point
  let yaw, pitch;
  const toEnd = smooth(1 - tail * 1.6, 1, t);
  if (w.length > 0.25) {
    const tan = w.curve.getTangentAt(Math.min(0.999, Math.max(0.001, k + 0.06)));
    const headYaw = Math.atan2(-tan.x, tan.y);          // facing along the path (three.js yaw)
    let headPitch = -0.14;                               // eyes a little down, watching the floor ahead
    // glance down at anything we are stepping round
    let glanceYaw = 0, glanceW = 0;
    for (const o of w.obstacles) {
      const [x0, y0, x1, y1] = o.rect;
      const cx = THREE.MathUtils.clamp(p2.x, x0, x1), cy = THREE.MathUtils.clamp(p2.y, y0, y1);
      const d = Math.hypot(p2.x - cx, p2.y - cy);
      const g = smooth(1.0, 0.35, d) * walking;
      if (g > glanceW) {
        const ox = (x0 + x1) / 2, oy = (y0 + y1) / 2;
        glanceW = g;
        glanceYaw = Math.atan2(-(ox - p2.x), oy - p2.y);
        const horiz = Math.max(0.3, Math.hypot(ox - p2.x, oy - p2.y));
        headPitch = THREE.MathUtils.lerp(headPitch, -Math.atan2(view.pos.y - (o.height ?? 0.7), horiz), g * 0.8);
      }
    }
    const walkYaw = headYaw + wrap(glanceYaw - headYaw) * glanceW * 0.35;
    const startW = 1 - smooth(0, lead * 1.4, t);
    yaw = walkYaw + wrap(w.from.yaw - walkYaw) * startW;
    pitch = THREE.MathUtils.lerp(headPitch, w.from.pitch, startW);
    yaw = yaw + wrap(w.to.yaw - yaw) * toEnd;
    pitch = THREE.MathUtils.lerp(pitch, w.to.pitch, toEnd);
  } else {
    const e = smooth(0, 1, t);
    yaw = w.from.yaw + wrap(w.to.yaw - w.from.yaw) * e;
    pitch = THREE.MathUtils.lerp(w.from.pitch, w.to.pitch, e);
  }
  // the head follows its target with a little lag (critically damped), never snapping
  // (the lag fades out over the last moment, so the walk lands without a snap)
  const a = THREE.MathUtils.lerp(1 - Math.exp(-dt * 7.5), 1, smooth(0.9, 1, t));
  w.look.yaw += wrap(yaw - w.look.yaw) * a;
  w.look.pitch += (pitch - w.look.pitch) * a;
  if (t >= 1) {
    // land exactly on the station
    view.pos.copy(w.to.pos);
    w.look.yaw = w.to.yaw; w.look.pitch = w.to.pitch;
  }
  view.yaw = w.look.yaw;
  view.pitch = w.look.pitch;
  return t < 1;
}
