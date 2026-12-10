// Moving from one place to another: directly, round the furniture rather than through it, with one
// smooth turn from the old view to the new.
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
 * Plan a move. from/to: {pos: Vector3 (three.js), yaw, pitch}.
 *
 * The move is direct: the shortest way round the furniture, on rounded corners. The view turns
 * once, smoothly, the short way round, from where one was looking to the thing one has come to
 * see, over the same time as the walk; on a longer walk it leans a little toward the way one is
 * going in the middle, never more than that. Position and turn both start at the speed they had
 * (if this move interrupted another) and come to rest together, so nothing jerks.
 * opts: {obstacles, v0 (m/s), w0 (rad/s yaw rate)}
 */
export function planWalk(from, to, { obstacles = [], eye = 1.62, v0 = 0, w0 = 0 } = {}) {
  const a = [from.pos.x, -from.pos.z], c = [to.pos.x, -to.pos.z];
  const pts = route(a, c, obstacles).map((p) => new THREE.Vector2(p[0], p[1]))
    .filter((p, i, arr) => i === 0 || p.distanceTo(arr[i - 1]) > 0.05);
  const curve = pts.length > 1 ? filleted(pts) : null;
  const length = curve ? curve.getLength() : 0;
  const dYaw = wrap(to.yaw - from.yaw);
  const dPitch = to.pitch - from.pitch;
  const dy = Math.abs(to.pos.y - from.pos.y);
  // brisk but unhurried: about 1.5 m/s at the peak of a long walk, ~110 deg/s for a half-turn
  const tMove = length > 0.02 ? 0.7 + length / 1.45 : 0;
  const tTurn = 0.55 + (Math.abs(dYaw) + Math.abs(dPitch) * 0.7) / 1.55;
  const T = Math.max(tMove, tTurn, 0.6 + dy * 1.2);
  // initial slopes (in units of progress per unit time) so a new move carries on from the old one
  const m0 = length > 0.02 ? Math.min(2, Math.max(0, v0 * T / length)) : 0;
  const r0 = Math.abs(dYaw) > 0.05 && Math.sign(w0) === Math.sign(dYaw) ? Math.min(2, Math.abs(w0) * T / Math.abs(dYaw)) : 0;
  const lean = Math.min(0.55, Math.max(0, (length - 2.0) / 4.0));
  return { from, to, curve, length, T, dur: T * 1000, m0, r0, dYaw, lean, eye, start: performance.now() };
}

// cubic Hermite from 0 to 1 with start slope m0 and end slope 0
const hermite = (t, m0) => { const t2 = t * t, t3 = t2 * t; return (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2); };

/**
 * Advance a move; writes view.pos / yaw / pitch. Returns true while moving. Every quantity is a
 * smooth function of time, so nothing can jump.
 */
export function stepWalk(w, view, now) {
  const t = Math.min(1, (now - w.start) / 1000 / w.T);
  const { from, to } = w;
  const u = hermite(t, w.m0);
  const r = hermite(t, w.r0);
  if (w.curve) {
    const p = w.curve.getPointAt(Math.min(1, Math.max(0, u)));
    view.pos.set(p.x, THREE.MathUtils.lerp(from.pos.y, to.pos.y, r), -p.y);
  } else view.pos.lerpVectors(from.pos, to.pos, r);
  let yaw = from.yaw + w.dYaw * r;
  let pitch = THREE.MathUtils.lerp(from.pitch, to.pitch, r);
  if (w.curve && w.lean > 0) {
    // mid-walk, lean the view a little toward the way one is going (only if it is roughly ahead)
    const d = w.curve.getTangentAt(Math.min(0.999, Math.max(0.001, u)));
    const off = wrap(Math.atan2(-d.x, d.y) - yaw);
    const k = w.lean * Math.pow(Math.sin(Math.PI * t), 2) * smooth(2.0, 1.1, Math.abs(off));
    yaw += Math.max(-1.0, Math.min(1.0, off)) * k;
    pitch += (-0.04 - pitch) * k * 0.6;
  }
  view.yaw = yaw;
  view.pitch = pitch;
  if (t >= 1) { view.pos.copy(to.pos); view.yaw = from.yaw + w.dYaw; view.pitch = to.pitch; }
  return t < 1;
}
