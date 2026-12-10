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
const inRoom = (p, b) => !b || (p[0] > b[0] && p[0] < b[2] && p[1] > b[1] && p[1] < b[3]);

/**
 * Straight runs joined by gentle rounded corners: the path one actually walks.
 */
function filleted(pts) {
  const path = new THREE.CurvePath();
  if (pts.length < 3) { path.add(new THREE.LineCurve(pts[0], pts[pts.length - 1])); return path; }
  let cur = pts[0];
  for (let i = 1; i < pts.length - 1; i++) {
    const A = pts[i - 1], P = pts[i], B = pts[i + 1];
    const r = Math.min(1.0, A.distanceTo(P) * 0.5, B.distanceTo(P) * 0.5);
    const p1 = P.clone().add(A.clone().sub(P).normalize().multiplyScalar(r));
    const p2 = P.clone().add(B.clone().sub(P).normalize().multiplyScalar(r));
    if (cur.distanceTo(p1) > 1e-4) path.add(new THREE.LineCurve(cur, p1));
    path.add(new THREE.QuadraticBezierCurve(p1, P, p2));
    cur = p2;
  }
  path.add(new THREE.LineCurve(cur, pts[pts.length - 1]));
  return path;
}

/**
 * Plan a walk. from/to: {pos: Vector3 (three.js), yaw, pitch, sit?, approach?: [x, y]}.
 *
 * The rule: one walks the way one faces. So the route ends with a straight run *along the
 * direction one will be looking* at the destination; arriving, one is already facing the thing.
 * The only turning is at the start (toward the way out), at a person's pace, before stepping off,
 * and — for a seat — the turn to sit down.
 * opts: {obstacles, eye, speed, bounds: [x0, y0, x1, y1] (floor plan of the room)}
 */
export function planWalk(from, to, { obstacles = [], eye = 1.62, speed = 1.0, bounds = null, v0 = 0 } = {}) {
  const a = [from.pos.x, -from.pos.z], c = [to.pos.x, -to.pos.z];
  const dist = Math.hypot(c[0] - a[0], c[1] - a[1]);
  const rects = obstacles.map((o) => o.rect);
  const free = (p) => inRoom(p, bounds) && !rects.some((r) => p[0] > r[0] && p[0] < r[2] && p[1] > r[1] && p[1] < r[3]);
  // the run-up: a point behind the destination along its view, as far back as is clear (<= 1.2 m)
  let pre = null;
  if (to.approach) pre = to.approach;
  else if (dist > 0.6) {
    const fx = -Math.sin(to.yaw), fy = Math.cos(to.yaw);          // floor-plan forward of the destination view
    // only when one comes at it from in front: a run-up behind a place one has already passed would
    // mean walking by and doubling back
    const toward = ((c[0] - a[0]) * fx + (c[1] - a[1]) * fy) / dist;
    if (toward > 0.25)
    for (let d = Math.min(1.2, dist * 0.6); d >= 0.35; d -= 0.15) {
      const p = [c[0] - fx * d, c[1] - fy * d];
      if (free(p) && route(p, c, obstacles).length === 2) { pre = p; break; }
    }
  }
  const path = pre ? [...route(a, pre, obstacles), c] : route(a, c, obstacles);
  const pts = path.map((p) => new THREE.Vector2(p[0], p[1]))
    .filter((p, i, arr) => i === 0 || p.distanceTo(arr[i - 1]) > 0.05);
  const length = dist < 0.05 || pts.length < 2 ? 0 : (pts.length > 1 ? filleted(pts).getLength() : 0);
  const curve = length > 0 ? filleted(pts) : null;

  // walking speed against distance: a gentle start and stop, slower round corners
  const N = 400, OMEGA = 0.85, ACC = 0.45;          // an unhurried start and stop
  const ts = new Float32Array(N + 1);
  if (curve) {
    const ang = [];
    for (let i = 0; i <= N; i++) { const d = curve.getTangentAt(Math.min(0.9999, i / N)); ang.push(Math.atan2(d.y, d.x)); }
    const ds = length / N;
    // the fastest one would go at each step: walking pace, slower where the path bends
    const cap = new Float32Array(N + 1);
    for (let i = 0; i <= N; i++) {
      const a0 = ang[Math.max(0, i - 2)], a1 = ang[Math.min(N, i + 2)];
      const curv = Math.abs(wrap(a1 - a0)) / (ds * (Math.min(N, i + 2) - Math.max(0, i - 2)));
      cap[i] = Math.max(0.12, Math.min(Math.max(speed, v0), OMEGA / Math.max(curv, 1e-3)));
    }
    // then limit acceleration both ways, so one eases into and out of every bend: start at the pace
    // one was already going (if this walk interrupted another), finish at a standstill
    const v = new Float32Array(N + 1);
    v[0] = Math.min(cap[0], Math.max(v0, 0.04));
    for (let i = 1; i <= N; i++) v[i] = Math.min(cap[i], Math.sqrt(v[i - 1] * v[i - 1] + 2 * ACC * ds));
    v[N] = Math.min(v[N], 0.04);
    for (let i = N - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] * v[i + 1] + 2 * ACC * ds));
    for (let i = 1; i <= N; i++) ts[i] = ts[i - 1] + ds / Math.max(0.03, (v[i] + v[i - 1]) / 2);
  }
  const headingAt = (u) => { const d = curve.getTangentAt(Math.min(0.9999, Math.max(0.0001, u))); return Math.atan2(-d.x, d.y); };
  const TURN = 1.1;                                              // rad/s, a person's pace
  const h0 = curve ? headingAt(0) : to.yaw;
  const hEnd = curve ? headingAt(1) : to.yaw;
  // turn toward the way out first (stepping off once mostly round); turn in place if not walking
  // with a run-up, follow the path (turning toward it first); without one (a short reposition, or a
  // spot with a wall behind it), turn steadily from the old view to the new over the whole move
  const follow = !!pre || !!to.sit || dist > 1.5;      // a real walk follows the path; a step or two just turns
  // the turn toward the way out, made while one begins (slowly) to walk
  const lead = curve && follow ? Math.max(0.9, Math.abs(wrap(h0 - from.yaw)) / TURN + 0.3) : 0;
  const settle = !curve ? (Math.abs(wrap(to.yaw - from.yaw)) + Math.abs(to.pitch - from.pitch)) / TURN + 0.3
    : to.sit ? Math.abs(wrap(to.yaw - hEnd)) / TURN + 0.6 : 0;   // a seat: turn round and sit down
  const walkStart = 0;                                           // set off at once, turning as one goes
  const turnAll = Math.abs(wrap(to.yaw - from.yaw)) / TURN;
  const dur = (follow ? walkStart + ts[N] + settle : Math.max(ts[N], turnAll) + 0.2) * 1000;
  return { from, to, curve, length, ts, walkStart, walkTime: ts[N], lead, settle, dur, eye, hEnd, follow,
    start: performance.now(), headingAt };
}

/** Distance along the path at walk time tw (seconds since stepping off). */
function distanceAt(w, tw) {
  if (tw <= 0) return 0;
  if (tw >= w.walkTime) return w.length;
  let lo = 0, hi = w.ts.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (w.ts[m] < tw) lo = m; else hi = m; }
  return (lo + (tw - w.ts[lo]) / Math.max(1e-6, w.ts[hi] - w.ts[lo])) / (w.ts.length - 1) * w.length;
}

/**
 * Advance a walk; writes view.pos / yaw / pitch. Returns true while walking. Every quantity is a
 * continuous function of time, so nothing can jump.
 */
export function stepWalk(w, view, now) {
  const T = (now - w.start) / 1000;
  const { from, to } = w;
  const WALK_PITCH = -0.05;                                      // nearly level: looking where one goes
  if (!w.curve) {
    const e = smooth(0, w.settle, T);
    view.pos.copy(from.pos);
    view.yaw = from.yaw + wrap(to.yaw - from.yaw) * e;
    view.pitch = THREE.MathUtils.lerp(from.pitch, to.pitch, e);
    return T < w.settle;
  }
  const s = distanceAt(w, T - w.walkStart);
  const u = s / w.length;
  const p = w.curve.getPointAt(Math.min(1, u));
  const left = w.length - s;
  // eye height: from the old station's to the new one's, evenly over the whole way
  const y = THREE.MathUtils.lerp(from.pos.y, to.pos.y, smooth(0, w.length, s));
  view.pos.set(p.x, y, -p.y);

  if (!w.follow) {                                 // a reposition: one smooth turn over the whole move
    const e = smooth(0, w.dur / 1000, T);
    view.pos.y = THREE.MathUtils.lerp(from.pos.y, to.pos.y, e);
    view.yaw = from.yaw + wrap(to.yaw - from.yaw) * e;
    view.pitch = THREE.MathUtils.lerp(from.pitch, to.pitch, e);
    const done = T >= w.dur / 1000;
    if (done) { view.pos.copy(to.pos); view.yaw = to.yaw; view.pitch = to.pitch; }
    return !done;
  }
  // heading: the way the path is going, a little ahead, unwrapped against the last frame's so it can
  // never flip to the other way round (that flip was the "jump")
  let ahead = w.headingAt(u + 0.35 / w.length);
  if (w.lastAhead === undefined) ahead = from.yaw + wrap(ahead - from.yaw);
  else {
    // a head turns at a human pace however sharply the path bends: at most ~70 degrees a second
    const dtw = Math.max(0, T - (w.lastT ?? T));
    const step = wrap(ahead - w.lastAhead), lim = 1.2 * dtw + 1e-4;
    ahead = w.lastAhead + Math.max(-lim, Math.min(lim, step));
  }
  w.lastAhead = ahead; w.lastT = T;
  // at the start, turn from where one was looking toward the way out
  const e0 = smooth(0, w.lead, T);
  let yaw = from.yaw + (ahead - from.yaw) * e0;
  let pitch = THREE.MathUtils.lerp(from.pitch, WALK_PITCH, e0);
  // arriving: the run-up is already along the view; ease the last few degrees and the tilt over it
  const near = smooth(Math.min(1.4, w.length * 0.5), 0, left);
  if (w.endYaw === undefined && near > 0) w.endYaw = yaw + wrap(to.yaw - yaw);   // fixed once, so it cannot flip
  if (!to.sit && near > 0) yaw = yaw + (w.endYaw - yaw) * near;
  pitch = THREE.MathUtils.lerp(pitch, to.pitch, near);
  // a seat: once there, turn round and sit
  const tArrive = w.walkStart + w.walkTime;
  if (to.sit) {
    const e1 = smooth(tArrive - 0.2, tArrive + w.settle, T);
    if (w.sitYaw === undefined && e1 > 0) w.sitYaw = yaw + wrap(to.yaw - yaw);
    if (e1 > 0) yaw = yaw + (w.sitYaw - yaw) * e1;
    pitch = THREE.MathUtils.lerp(pitch, to.pitch, e1);
    view.pos.y = THREE.MathUtils.lerp(view.pos.y, to.pos.y, e1);
  }
  view.yaw = yaw;
  view.pitch = pitch;
  const done = T >= w.dur / 1000;
  if (done) { view.pos.copy(to.pos); view.yaw = to.yaw; view.pitch = to.pitch; }
  return !done;
}
