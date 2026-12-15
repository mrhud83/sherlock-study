// Moving about a room as a person does.
//
//   * Pressing a thing walks you to it by the shortest way, stepping round only what is in the way
//     (furniture, the walls either side of a doorway), on gently rounded corners.
//   * You turn toward the way out as you begin, slowly, to walk; while walking you look where you are
//     going, and as soon as the thing you came to see is roughly ahead you turn your eyes to it, so
//     you are already facing it when you arrive. Nothing is left for a last-moment turn.
//   * If you must face away from the way you came (a seat), you walk to the spot in front of it at
//     standing height, turn round the shorter way, and then lower yourself into it.
//   * Every angle is followed by a critically damped spring, and speed is eased in and out, so the
//     view never jerks, even when one walk interrupts another.
//
// Floor-plan coordinates are Blender's (x east, y north); three.js positions are (x, z, -y).
import * as THREE from 'three/webgpu';

const inside = (p, r, m = 0) => p[0] > r[0] - m && p[0] < r[2] + m && p[1] > r[1] - m && p[1] < r[3] + m;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const yawOf = (dx, dy) => Math.atan2(-dx, dy);              // floor-plan direction -> camera yaw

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

/** Straight runs joined by rounded corners: the path one actually walks. */
function filleted(pts) {
  const path = new THREE.CurvePath();
  if (pts.length < 3) { path.add(new THREE.LineCurve(pts[0], pts[pts.length - 1])); return path; }
  let cur = pts[0];
  for (let i = 1; i < pts.length - 1; i++) {
    const A = pts[i - 1], P = pts[i], B = pts[i + 1];
    const r = Math.min(0.8, A.distanceTo(P) * 0.5, B.distanceTo(P) * 0.5);
    const p1 = P.clone().add(A.clone().sub(P).normalize().multiplyScalar(r));
    const p2 = P.clone().add(B.clone().sub(P).normalize().multiplyScalar(r));
    if (cur.distanceTo(p1) > 1e-4) path.add(new THREE.LineCurve(cur, p1));
    path.add(new THREE.QuadraticBezierCurve(p1, P, p2));
    cur = p2;
  }
  path.add(new THREE.LineCurve(cur, pts[pts.length - 1]));
  return path;
}

/** One step of a critically damped spring (implicit, so stable at any frame rate). */
export function spring(x, v, target, omega, dt) {
  const f = 1 + 2 * dt * omega, oo = omega * omega, hoo = dt * oo, hhoo = dt * hoo;
  const inv = 1 / (f + hhoo);
  return [(f * x + dt * v + hhoo * target) * inv, (v + hoo * (target - x)) * inv];
}

const SPEED = 1.15, ACC = 0.75, OMEGA = 1.0;     // m/s walking pace; m/s^2 easing; bends: rad/s at most
const TURN = 1.5;                                 // rad/s, turning on the spot
const SEAT_TURN = 1.25;                           // rad/s, turning round to sit
const SPRING = 3.8;                               // how closely the eyes follow (1/s)
const MAX_TURN = 1.3;                             // rad/s, the fastest the head ever turns

/**
 * Plan a move. from: {pos (three.js), yaw, pitch, yawRate?, pitchRate?, v?}
 * to: {pos, yaw, pitch, at (Vector3 looked at), sit?: bool, stand?: [x, y] (where one stands to sit)}
 * opts: {obstacles, eye (standing eye height)}
 */
export function planWalk(from, to, { obstacles = [], eye = 1.62, groundHeight = () => 0, stairRoute } = {}) {
  const a = [from.pos.x, -from.pos.z];
  const c = to.sit && to.stand ? to.stand : [to.pos.x, -to.pos.z];
  const points = stairRoute ? stairRoute(a, c, obstacles, route) : route(a, c, obstacles);
  const pts = points.map((p) => new THREE.Vector2(p[0], p[1]))
    .filter((p, i, arr) => i === 0 || p.distanceTo(arr[i - 1]) > 0.05);
  const walking = pts.length > 1 && pts[0].distanceTo(pts[pts.length - 1]) > 0.25;
  const curve = walking ? filleted(pts) : null;
  const length = curve ? curve.getLength() : 0;

  // the pace along the path: walking speed, slower round bends, eased in and out (and starting at
  // the speed one already had, if this interrupts another walk)
  const N = 300, ts = new Float32Array(N + 1);
  if (curve) {
    const ds = length / N, ang = [], cap = new Float32Array(N + 1), v = new Float32Array(N + 1);
    for (let i = 0; i <= N; i++) { const d = curve.getTangentAt(Math.min(0.9999, i / N)); ang.push(Math.atan2(d.y, d.x)); }
    for (let i = 0; i <= N; i++) {
      const i0 = Math.max(0, i - 3), i1 = Math.min(N, i + 3);
      const curv = Math.abs(wrap(ang[i1] - ang[i0])) / (ds * (i1 - i0));
      cap[i] = Math.max(0.25, Math.min(SPEED, OMEGA / Math.max(curv, 1e-3) + 0.25));
    }
    v[0] = Math.min(cap[0], Math.max(from.v ?? 0, 0.05));
    for (let i = 1; i <= N; i++) v[i] = Math.min(cap[i], Math.sqrt(v[i - 1] ** 2 + 2 * ACC * ds));
    v[N] = 0;                                     // come to rest, not to a stop
    for (let i = N - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * ACC * ds));
    for (let i = 1; i <= N; i++) ts[i] = ts[i - 1] + ds / Math.max(0.015, (v[i] + v[i - 1]) / 2);
  }
  const tWalk = curve ? ts[N] : 0;

  // the turn at the end (a seat) and the sitting down
  let tTurn = 0, tSit = 0;
  if (to.sit) {
    const endHeading = curve ? (() => { const d = curve.getTangentAt(0.9999); return yawOf(d.x, d.y); })() : from.yaw;
    tTurn = 0.9 + Math.abs(wrap(to.yaw - endHeading)) / SEAT_TURN;
    tSit = 1.6;
  } else if (!curve) {
    tTurn = 0.4 + (Math.abs(wrap(to.yaw - from.yaw)) + Math.abs(to.pitch - from.pitch)) / TURN;
  }
  // a seat: begin to turn as one slows to the spot, and begin to sit while still finishing the turn,
  // so walking, turning and sitting are one movement
  const tTurn0 = to.sit ? Math.max(0, tWalk - Math.min(0.9, tWalk * 0.5)) : 0;
  const tSit0 = tTurn0 + tTurn * 0.62;
  const T = to.sit ? tSit0 + tSit : Math.max(tWalk, tTurn);
  return {
    from, to, curve, length, ts, tWalk, tTurn, tSit, tTurn0, tSit0, T, eye, groundHeight, start: performance.now(),
    // the followed state: yaw and pitch with their rates (carried over from any walk interrupted)
    yaw: from.yaw, yawV: from.yawRate ?? 0, pitch: from.pitch, pitchV: from.pitchRate ?? 0,
    des: from.yaw, endYaw: undefined, lastT: 0,
  };
}

function distanceAt(w, t) {
  if (t <= 0) return 0;
  if (t >= w.tWalk) return w.length;
  let lo = 0, hi = w.ts.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (w.ts[m] < t) lo = m; else hi = m; }
  return (lo + (t - w.ts[lo]) / Math.max(1e-6, w.ts[hi] - w.ts[lo])) / (w.ts.length - 1) * w.length;
}

/**
 * Advance a move; writes view.pos / yaw / pitch. Returns true while moving.
 */
export function stepWalk(w, view, now) {
  const t = (now - w.start) / 1000;
  const dt = Math.min(0.5, Math.max(0, t - w.lastT));       // (followed in small steps below)
  w.lastT = t;
  const { from, to } = w;
  const at = to.at;
  const standY = w.eye;

  // ---- where one is
  let px, py, s = 0;
  const stand = to.sit && to.stand ? to.stand : [to.pos.x, -to.pos.z];
  if (w.curve) {
    s = distanceAt(w, t);
    const p = w.curve.getPointAt(Math.min(1, s / w.length));
    px = p.x; py = p.y;
  } else {
    const k = smooth(0, Math.max(0.6, to.sit ? w.tTurn : w.T), t);
    px = THREE.MathUtils.lerp(from.pos.x, stand[0], k);
    py = THREE.MathUtils.lerp(-from.pos.z, stand[1], k);
  }
  const L = w.length;
  const progress = w.curve ? s / L : smooth(0, Math.max(0.6, w.T), t);
  // eye height: standing up (if one was sitting) as one sets off; at a standing place, settle to its height
  let y = THREE.MathUtils.lerp(from.pos.y - w.groundHeight(from.pos.x, -from.pos.z), standY, smooth(0, 0.9, t));
  if (!to.sit) y = THREE.MathUtils.lerp(y, to.pos.y - w.groundHeight(to.pos.x, -to.pos.z), smooth(0.0, 1.0, progress));

  y += w.groundHeight(px, py);

  // ---- where one looks: the desired yaw, kept continuous (unwrapped against the last frame's)
  const toward = (ax, ay) => yawOf(ax - px, ay - py);
  let des, desPitch;
  if (w.curve) {
    const d = w.curve.getTangentAt(Math.min(0.999, Math.max(0.001, (s + 0.45) / L)));
    const heading = yawOf(d.x, d.y);
    // the thing one came to see (a seat is not looked round at: one simply turns and sits in it)
    const look = to.sit ? heading : toward(at.x, -at.z);
    // kept continuous from frame to frame, so a target straight behind can never flip sides
    const diff = w.diff === undefined ? wrap(look - heading) : w.diff + wrap(wrap(look - heading) - w.diff);
    w.diff = diff;
    // look at it as soon as it is roughly ahead (a glance is easier than a turn of the body)
    const ahead = (1 - smooth(0.45, 1.0, Math.abs(diff))) * smooth(0, Math.min(1.2, L * 0.3), s);
    const end = to.sit ? 0 : smooth(Math.max(0, L - 1.3), L, s);
    des = heading + diff * Math.max(ahead, end);
    // turn from the old view toward the way out while one starts, slowly, to walk
    const rel0 = w.rel === undefined ? wrap(des - from.yaw) : w.rel + wrap(des - from.yaw - w.rel);
    w.rel = rel0;
    if (w.leadT === undefined) w.leadT = 0.7 + Math.abs(rel0) / 2.2;
    const lead = smooth(0, w.leadT, t);
    des = from.yaw + rel0 * lead;
    const aheadFloor = w.groundHeight(px + d.x * 0.6, py + d.y * 0.6);
    const slopePitch = Math.atan2(aheadFloor - w.groundHeight(px, py), 0.6);
    desPitch = THREE.MathUtils.lerp(from.pitch, -0.06 + 0.55 * slopePitch, lead);
    if (!to.sit) desPitch = THREE.MathUtils.lerp(desPitch, to.pitch, Math.max(ahead * 0.5, end));
  } else {
    des = to.yaw; desPitch = to.pitch;
  }
  des = w.des + wrap(des - w.des);
  if (!to.sit && t > w.tWalk && w.curve) des = w.des + wrap(to.yaw - w.des);
  // a seat: at the spot in front of it, turn round (the shorter way from wherever one is facing)
  if (to.sit) {
    const kt = smooth(w.tTurn0, w.tTurn0 + w.tTurn, t);
    if (kt > 0) {
      if (w.endYaw === undefined) w.endYaw = w.des + wrap(to.yaw - w.des);
      des = des + (w.endYaw - des) * kt;
      desPitch = THREE.MathUtils.lerp(desPitch, -0.02, kt);
    }
    // then lower oneself into it, stepping back onto the seat, the head dipping a little as one goes
    const sit = smooth(w.tSit0, w.tSit0 + w.tSit, t);
    if (sit > 0) {
      px = THREE.MathUtils.lerp(stand[0], to.pos.x, sit);
      py = THREE.MathUtils.lerp(stand[1], -to.pos.z, sit);
      y = THREE.MathUtils.lerp(standY, to.pos.y, sit);
      desPitch = THREE.MathUtils.lerp(desPitch, to.pitch, sit) - 0.12 * Math.sin(Math.PI * sit);
    }
  }
  w.des = des;

  // ---- follow, smoothly: the aim moves no faster than a head turns, and the eyes follow the aim
  if (w.aim === undefined) w.aim = from.yaw;
  for (let left = dt; left > 1e-6; left -= 1 / 120) {       // the same at any frame rate
    const h = Math.min(1 / 120, left);
    const lim = MAX_TURN * h;
    w.aim += Math.max(-lim, Math.min(lim, des - w.aim));
    [w.yaw, w.yawV] = spring(w.yaw, w.yawV, w.aim, SPRING, h);
    [w.pitch, w.pitchV] = spring(w.pitch, w.pitchV, desPitch, SPRING, h);
  }
  view.pos.set(px, y, -py);
  view.yaw = w.yaw;
  view.pitch = w.pitch;
  const goal = to.sit ? (w.endYaw ?? des) : des;
  const settled = Math.abs(w.yaw - goal) < 0.012 && Math.abs(w.yawV) < 0.06
    && Math.abs(w.pitch - to.pitch) < 0.012 && Math.abs(w.pitchV) < 0.06;
  const done = t >= w.T && (settled || t > w.T + 4);
  if (done) {
    // the last little way is handed back as `residual`, for the caller to let die away smoothly
    // (the view itself is put exactly at the station, but nothing on screen jumps)
    const yawAt = w.yaw + wrap(to.yaw - w.yaw);
    w.residual = { yaw: w.yaw - yawAt, pitch: w.pitch - to.pitch, pos: view.pos.clone().sub(to.pos) };
    view.pos.copy(to.pos); view.yaw = yawAt; view.pitch = to.pitch;
  }
  return !done;
}

// ----------------------------------------------------------------------------- walking freely
/**
 * Free movement (the dial, or WASD): velocities eased toward what the controls ask for, held to the
 * floor and kept out of the furniture and the walls.
 * floor: [[x0, y0, x1, y1], ...] the walkable floor (Blender plan); obstacles as for route().
 */
export function createRoam({ floor, obstacles, eye = 1.62, groundHeight = () => 0 }) {
  const st = { fwd: 0, side: 0, turn: 0, eyeV: 0, pitchV: 0 };
  const onFloor = (x, y) => floor.some((r) => inside([x, y], r));
  const free = (x, y) => onFloor(x, y) && !obstacles.some((o) => inside([x, y], o.rect, 0.1));
  return {
    get moving() { return Math.abs(st.fwd) + Math.abs(st.side) > 0.02 || Math.abs(st.turn) > 0.02; },
    get speed() { return Math.hypot(st.fwd, st.side); },
    get turnRate() { return st.turn; },
    reset(v = 0) { st.fwd = v; st.side = 0; st.turn = 0; st.eyeV = 0; st.pitchV = 0; },
    /** input: {fwd, side, turn} wanted (m/s, m/s, rad/s); level 0..1: how firmly to level the gaze */
    step(view, input, dt, level = 0) {
      const k = 1 - Math.exp(-dt / 0.28);
      st.fwd += (input.fwd - st.fwd) * k;
      st.side += (input.side - st.side) * k;
      st.turn += (input.turn - st.turn) * k;
      view.yaw += st.turn * dt;
      const sn = Math.sin(view.yaw), cs = Math.cos(view.yaw);
      // camera forward on the floor plan is (-sin yaw, cos yaw); its right is (cos yaw, sin yaw)
      const dx = (-sn * st.fwd + cs * st.side) * dt, dy = (cs * st.fwd + sn * st.side) * dt;
      const x = view.pos.x, y = -view.pos.z;
      if (free(x + dx, y + dy) || (!free(x, y) && onFloor(x + dx, y + dy))) { view.pos.x += dx; view.pos.z -= dy; }   // (or getting up off a seat)
      else if (free(x + dx, y)) view.pos.x += dx;            // slide along whatever is in the way
      else if (free(x, y + dy)) view.pos.z -= dy;
      else { st.fwd *= 0.5; st.side *= 0.5; }
      // stand (one may have been sitting) and, when asked, level the gaze
      [view.pos.y, st.eyeV] = spring(view.pos.y, st.eyeV, eye + groundHeight(view.pos.x, -view.pos.z), 8, dt);
      if (level > 0) [view.pitch, st.pitchV] = spring(view.pitch, st.pitchV, -0.03, 2.4 * level, dt);
      else st.pitchV = 0;
    },
  };
}
