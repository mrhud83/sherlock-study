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
 * Straight runs joined by gentle rounded corners: the path one actually walks. (A spline through
 * the corner points overshoots and swings from side to side; this never leaves the straight lines
 * except to round a corner.)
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
 * Plan a walk. from/to: {pos: Vector3 (three.js), yaw, pitch}. Returns a walk object for step().
 * opts: {obstacles, eye, speed}
 */
export function planWalk(from, to, { obstacles = [], eye = 1.62, speed = 0.9 } = {}) {
  const a = [from.pos.x, -from.pos.z], c = [to.pos.x, -to.pos.z];
  const path = route(a, c, obstacles);
  const curve = filleted(path.map((p) => new THREE.Vector2(p[0], p[1])));
  const length = curve.getLength();
  // Time to turn, at the pace a person turns (about 75 degrees a second): toward the way out before
  // setting off, and toward the thing at the end once there.
  const TURN = 1.35;                                    // rad/s
  const yawAt = (u) => { const d = curve.getTangentAt(u); return Math.atan2(-d.x, d.y); };
  // Speed along the path: a gentle start and stop, and slower round corners (the turn rate of the
  // body never exceeds OMEGA), tabulated as time against distance.
  const N = 240, OMEGA = 0.75, ACC = 0.6;
  const ts = new Float32Array(N + 1);
  if (length > 0.25) {
    const ang = [];
    for (let i = 0; i <= N; i++) { const d = curve.getTangentAt(Math.min(0.9999, i / N)); ang.push(Math.atan2(d.y, d.x)); }
    const ds = length / N;
    for (let i = 1; i <= N; i++) {
      const sMid = (i - 0.5) * ds;
      const curv = Math.abs(wrap(ang[i] - ang[i - 1])) / ds;
      const v = Math.max(0.12, Math.min(speed, OMEGA / Math.max(curv, 1e-3), Math.sqrt(2 * ACC * sMid) + 0.05, Math.sqrt(2 * ACC * (length - sMid)) + 0.05));
      ts[i] = ts[i - 1] + ds / v;
    }
  }
  const walkTime = ts[N];
  let lead, tail;
  if (length > 0.25) {
    lead = 0.3 + Math.abs(wrap(yawAt(0.001) - from.yaw)) / TURN;
    tail = 0.4 + (Math.abs(wrap(to.yaw - yawAt(0.999))) + Math.abs(to.pitch + 0.14)) / TURN;
  } else {
    lead = 0; tail = 0.4 + (Math.abs(wrap(to.yaw - from.yaw)) + Math.abs(to.pitch - from.pitch)) / TURN;
  }
  // the body sets off once mostly turned, and arrives before turning to look: one moves the way one faces
  const OVERLAP = 0.25;                                 // seconds of turning-while-stepping at each end
  const dur = (length > 0.25 ? Math.max(0, lead - OVERLAP) + walkTime + Math.max(0, tail - OVERLAP) : tail) * 1000;
  return { from, to, curve, length, dur, lead, tail, ts, walkTime, OVERLAP, start: performance.now(), eye, obstacles,
    look: { yaw: from.yaw, pitch: from.pitch } };
}

/**
 * Advance a walk; writes view.pos / yaw / pitch. Returns true while walking.
 * The body moves along the path with an easy start and stop; the head is smoothed separately so
 * it leads and lags the way a real one does.
 */
export function stepWalk(w, view, now, dt) {
  const T = w.dur / 1000;
  const t = Math.min(1, (now - w.start) / w.dur);
  const lead = w.lead / T, tail = w.tail / T;           // as fractions of the whole walk
  // progress along the path, from the speed table
  let k = w.length > 1e-3 && w.length <= 0.25 ? smooth(0, 1, t) : 0;   // a step or two: just ease across
  const tw = (now - w.start) / 1000 - Math.max(0, w.lead - 0.25);
  if (w.length > 0.25 && tw > 0) {
    if (tw >= w.walkTime) k = 1;
    else {
      let lo = 0, hi = w.ts.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (w.ts[m] < tw) lo = m; else hi = m; }
      k = (lo + (tw - w.ts[lo]) / Math.max(1e-6, w.ts[hi] - w.ts[lo])) / (w.ts.length - 1);
    }
  }
  // (a turn on the spot has no path to walk)
  const p2 = w.length > 1e-3 ? w.curve.getPointAt(Math.min(1, k)) : new THREE.Vector2(w.from.pos.x, -w.from.pos.z);
  // eye height: rise to standing eye height for the walk, then settle to the station's height
  const walking = Math.min(1, Math.max(0, (w.length - 0.25) / 1.5)) * smooth(0, 0.35, k) * (1 - smooth(0.65, 1, k));
  const baseY = THREE.MathUtils.lerp(w.from.pos.y, w.to.pos.y, smooth(0, 1, k));
  // a faint step in the gait, only while moving
  const bob = walking * Math.sin(k * w.length * Math.PI * 1.7) * 0.006;
  view.pos.set(p2.x, THREE.MathUtils.lerp(baseY, w.eye, walking) + bob, -p2.y);

  // where the head wants to point
  let yaw, pitch;
  const tArrive = (Math.max(0, w.lead - 0.25) + w.walkTime) / T;     // when the body arrives
  const toEnd = w.length > 0.25 ? smooth(tArrive - 0.25 / T, 1, t) : smooth(0, 1, t);
  if (w.length > 0.25) {
    // face a point a little way ahead on the path: steady along the straights, easing round corners
    const ahead = w.curve.getPointAt(Math.min(1, k + Math.max(0.05, 0.6 / w.length)));
    const dx = ahead.x - p2.x, dy = ahead.y - p2.y;
    const headYaw = Math.hypot(dx, dy) > 0.05 ? Math.atan2(-dx, dy) : (w.lastHeadYaw ?? w.to.yaw);
    w.lastHeadYaw = headYaw;
    let headPitch = -0.14;                               // eyes a little down, watching the floor ahead
    // look down (not aside) at anything we are stepping round
    for (const o of w.obstacles) {
      const [x0, y0, x1, y1] = o.rect;
      const cx = THREE.MathUtils.clamp(p2.x, x0, x1), cy = THREE.MathUtils.clamp(p2.y, y0, y1);
      const g = smooth(0.9, 0.35, Math.hypot(p2.x - cx, p2.y - cy)) * walking;
      if (g > 0) {
        const horiz = Math.max(0.6, Math.hypot((x0 + x1) / 2 - p2.x, (y0 + y1) / 2 - p2.y));
        headPitch = Math.min(headPitch, THREE.MathUtils.lerp(-0.14, -Math.atan2(view.pos.y - (o.height ?? 0.7), horiz), g * 0.6));
      }
    }
    const startW = 1 - smooth(0, (Math.max(0, w.lead - 0.25) + 0.25) / T, t);
    yaw = headYaw + wrap(w.from.yaw - headYaw) * startW;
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
  const a = THREE.MathUtils.lerp(1 - Math.exp(-dt * 8.0), 1, smooth(0.9, 1, t));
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
