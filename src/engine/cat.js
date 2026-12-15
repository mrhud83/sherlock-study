// The study cat: a small black cat, drawn in the same ink as the room, who lives here and pleases
// herself.
//
//   * She is one animal, not a stack of parts: a single skin laid along her spine from a real cat's
//     cross-sections (haunch, waist, deep chest, neck), legs that are tubes along their bones, and a
//     head that rides on the neck but holds itself level. She stands on her toes: the hind legs
//     zig-zag (thigh, shin, the long hind foot up to the hock); wrists and hocks fold as a paw lifts.
//     She walks as cats walk (left hind, left fore, right hind, right fore), each paw planted while it
//     bears weight, so nothing slides; the tail sways from the root, lags when she turns, curls round
//     her feet when she sits, and stands straight up when she is alarmed.
//   * She moves "on twos", as a hand-drawn cartoon does: her pose is worked out every frame but
//     drawn twelve times a second, so she belongs with the stop-motion people outside.
//   * She has places she likes (room.cat.perches): the mantel, the seat of the chair, the open book
//     on the desk, the hearth, the window-sill, the settee, the rug. At each she sits, loafs, washes,
//     looks about, blinks, flicks an ear, and sometimes sleeps; after a while she gets up, stretches,
//     and goes somewhere else: down, across the floor round the furniture, and up with a leap.
//   * Go to where she is (a station that names her perch in `disturbedBy`, or simply come close) and
//     she looks round at you, gets up and leaves (if you come at her fast and close, her back goes up
//     first).
//   * Press her: she looks at you, gives you a slow blink and purrs, her tail curling up. Press her
//     again and she has had enough: she gets up and goes.
//
//   const cat = createCat({ root, material, room: room.cat, obstacles });
//   each frame: cat.update(dt, now, { camPos, target })   camPos three.js, target: station slug or null
//   cat.pick(raycaster) -> distance or null;  cat.tap()
import * as THREE from 'three/webgpu';
import { route } from './walk.js';
import { b } from './coords.js';
import { createCatModel } from './catmodel.js';

const PAT = { PLAIN: 0, SOOT: 19, GLOW: 14 };
const FUR = 0.045;                        // a black cat: as dark as anything in the room
const STEP_FPS = 12;                      // drawn on twos
const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const rnd = (a, b_) => a + Math.random() * (b_ - a);
const pickW = (items) => {                // [[value, weight], ...]
  const total = items.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [v, w] of items) { if ((r -= w) <= 0) return v; }
  return items[items.length - 1][0];
};
const toRad = (d) => (d * Math.PI) / 180;

// ------------------------------------------------------------------ poses
// She is drawn as one animal, not a stack of parts: a single skin is laid along her spine (tail root,
// croup, loin, ribs, withers, neck), from the cross-sections of a real cat; the legs are tubes along
// their bones, the head rides on the neck. Every pose is a handful of numbers for that skeleton:
//   hipH, shH: the height of her back line over the pelvis and over the withers (m)
//   len: the length of her back between them; arch: how far it bows up between them (- sags)
//   neck: the neck's angle up from level; head: the head's own pitch, nose down, against level (the
//     head is held level by itself, as a cat's is, whatever the body does)
//   fz, fy, fa: where a front paw goes (ahead of the shoulder, lifted), and the wrist's angle (the
//     bones of the forefoot from upright: + leans the wrist back over the pad, - folds the paw under)
//   bz, by, bb: the same for a hind paw, and the hock's angle (0 the foot upright, ~1.5 flat on the
//     ground, as when she sits); a cat stands on its toes, so the hind leg zig-zags: thigh forward to
//     the knee, shin back to the hock, foot down to the paw
//   tailLift, tailCurl, tailWrap: the tail's base angle up from straight back, its bend along its
//     length (- curls the tip over forward), and its turn sideways (round her feet); puff: fur on end
const POSES = {
  stand: { hipH: 0.24, shH: 0.232, len: 0.28, arch: 0.01, neck: 0.45, head: 0.22, fz: 0.0, fy: 0, fa: 0.3, bz: 0.0, by: 0, bb: 0.38, tailLift: 0.45, tailCurl: -0.7, tailWrap: 0, puff: 1 },
  walk: { hipH: 0.235, shH: 0.225, len: 0.285, arch: 0.006, neck: 0.22, head: 0.32, fz: 0.02, fy: 0, fa: 0.3, bz: -0.01, by: 0, bb: 0.38, tailLift: 0.7, tailCurl: -0.9, tailWrap: 0, puff: 1 },
  trot: { hipH: 0.232, shH: 0.222, len: 0.29, arch: 0.002, neck: 0.15, head: 0.3, fz: 0.02, fy: 0, fa: 0.3, bz: -0.01, by: 0, bb: 0.4, tailLift: 0.22, tailCurl: -0.25, tailWrap: 0, puff: 1 },
  sit:     { hipH: 0.088, shH: 0.25, len: 0.22, arch: 0.03, neck: 1.2, head: 0.08, fz: 0.05, fy: 0, fa: 0.22, bz: 0.105, by: 0, bb: 1.5, tailLift: -1.25, tailCurl: 0.1, tailWrap: 0.33, puff: 1 },
  loaf:    { hipH: 0.125, shH: 0.122, len: 0.21, arch: 0.035, neck: 0.78, head: 0.12, fz: -0.045, fy: 0.012, fa: -1.45, bz: 0.035, by: 0.006, bb: 1.5, tailLift: -0.35, tailCurl: 0.0, tailWrap: 0.3, puff: 1.03 },
  sleep:   { hipH: 0.112, shH: 0.1, len: 0.2, arch: 0.05, neck: 0.12, head: 0.62, fz: -0.02, fy: 0.012, fa: -1.45, bz: 0.04, by: 0.006, bb: 1.5, tailLift: -0.3, tailCurl: 0.0, tailWrap: 0.38, puff: 1.04 },
  arch: { hipH: 0.3, shH: 0.31, len: 0.275, arch: 0.105, neck: 1.05, head: 0.12, fz: 0.06, fy: 0, fa: 0.05, bz: 0.015, by: 0, bb: 0.12, tailLift: 1.5, tailCurl: 0.35, tailWrap: 0, puff: 1.14 },
  stretch: { hipH: 0.25, shH: 0.085, len: 0.29, arch: -0.04, neck: 0.35, head: 0.05, fz: 0.24, fy: 0, fa: 1.35, bz: -0.05, by: 0, bb: 0.3, tailLift: 1.1, tailCurl: -0.4, tailWrap: 0, puff: 1 },
  crouch:  { hipH: 0.16, shH: 0.135, len: 0.22, arch: 0.015, neck: 0.3, head: 0.28, fz: 0.025, fy: 0, fa: 0.55, bz: 0.06, by: 0, bb: 1.05, tailLift: 0.05, tailCurl: 0.1, tailWrap: 0, puff: 1 },
  // a jump, in the phases Muybridge's plates of a leaping cat show: she drives off the hind legs with
  // the body thrown up steeply and both forelegs reaching up and forward ahead of her face (launch);
  // in the air she is stretched long, forelegs out toward where she will land, hind legs trailing
  // straight behind (reach); she lands on the forefeet with the hind legs swinging up under her
  // (land). Jumping down, she goes nose first, forelegs reaching down (dive).
  sitjump: { hipH: 0.1, shH: 0.24, len: 0.24, arch: 0.03, neck: 0.75, head: 0.0, fz: 0.04, fy: 0, fa: 0.25, bz: 0.09, by: 0, bb: 1.45, tailLift: -0.6, tailCurl: 0.1, tailWrap: 0, puff: 1 },
  launch: { hipH: 0.15, shH: 0.4, len: 0.29, arch: -0.02, neck: 0.9, head: 0.0, fz: 0.1, fy: 0.3, fa: -0.15, bz: -0.02, by: 0.0, bb: 0.35, tailLift: -0.4, tailCurl: 0.2, tailWrap: 0, puff: 1 },
  reach: { hipH: 0.2, shH: 0.36, len: 0.3, arch: -0.02, neck: 0.6, head: 0.05, fz: 0.18, fy: 0.22, fa: -0.15, bz: -0.16, by: 0.04, bb: 0.25, tailLift: -0.2, tailCurl: 0.3, tailWrap: 0, puff: 1 },
  land:    { hipH: 0.2, shH: 0.215, len: 0.215, arch: 0.045, neck: 0.5, head: 0.16, fz: 0.06, fy: 0.0, fa: 0.42, bz: 0.07, by: 0.03, bb: 0.95, tailLift: 0.3, tailCurl: -0.3, tailWrap: 0, puff: 1 },
  dive:    { hipH: 0.3, shH: 0.2, len: 0.285, arch: -0.01, neck: 0.05, head: 0.4, fz: 0.2, fy: 0.02, fa: 0.15, bz: -0.17, by: 0.1, bb: 0.3, tailLift: 0.55, tailCurl: 0.1, tailWrap: 0, puff: 1 },
  leap:    { hipH: 0.225, shH: 0.235, len: 0.265, arch: -0.012, neck: 0.32, head: 0.1, fz: 0.15, fy: 0.05, fa: -0.4, bz: -0.14, by: 0.05, bb: 0.9, tailLift: 0.2, tailCurl: 0.2, tailWrap: 0, puff: 1 },
};
const KEYS = Object.keys(POSES.stand);

// the walk is a lateral sequence, as a cat walks: left hind, left fore, right hind, right fore, a
// quarter of a stride apart, each paw down for most of it; the trot goes in diagonal pairs
const GAITS = {
  walk: { duty: 0.62, phase: { fl: 0.25, fr: 0.75, bl: 0.0, br: 0.5 } },
  trot: { duty: 0.45, phase: { fl: 0.5, fr: 0.0, bl: 0.0, br: 0.5 } },
};
// her back, from the tail root to the withers, in cross-section: [s along the back, width, depth]
// (the depth hangs from the back line: haunch, a waist, the deep chest)
const BACK = [[0, 0.08, 0.095], [0.12, 0.092, 0.112], [0.25, 0.088, 0.11], [0.4, 0.077, 0.104], [0.55, 0.082, 0.116],
  [0.7, 0.09, 0.13], [0.85, 0.093, 0.134], [1, 0.086, 0.122]];
const profile = (s) => {
  for (let i = 1; i < BACK.length; i++) {
    if (s <= BACK[i][0]) {
      const [s0, w0, d0] = BACK[i - 1], [s1, w1, d1] = BACK[i];
      const k = (s - s0) / (s1 - s0), e = k * k * (3 - 2 * k);
      return [w0 + (w1 - w0) * e, d0 + (d1 - d0) * e];
    }
  }
  return [BACK.at(-1)[1], BACK.at(-1)[2]];
};
const LEG = {
  // (the upper arm and the thigh lie inside the body's outline, as a cat's do: what shows below the
  // chest is the forearm and wrist; below the belly, the shin and the long hind foot. Their muscle is
  // a blob each, laid along the bone)
  front: { bones: [0.08, 0.094], foot: 0.03, rw: [0.019, 0.0165, 0.0135, 0.0125], rd: [0.027, 0.021, 0.015, 0.0125], pole: [0, -0.35, -1],
    muscle: [0.021, 0.029, 0.4] },
  back: { bones: [0.104, 0.112], foot: 0.07, rw: [0.021, 0.016, 0.0125, 0.0118], rd: [0.034, 0.023, 0.0145, 0.0125], pole: [0, -0.2, 1],
    muscle: [0.026, 0.04, 0.45] },
};
const TAIL_N = 14, TAIL_LEN = 0.28;

// ------------------------------------------------------------------ geometry
function inked(g, albedo, pat = PAT.PLAIN) {
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) c.set([albedo, pat / 32, 0, 1], i * 4);
  g.setAttribute('color', new THREE.BufferAttribute(c, 4));
  return g;
}
/** An ellipsoid with a little roughness in its outline, like fur drawn with a pen. */
function furBall(rx, ry, rz, albedo = FUR, fur = 0.04, pat = PAT.PLAIN, segs = [18, 12]) {
  const g = new THREE.SphereGeometry(1, segs[0], segs[1]);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 1 + fur * (Math.sin(x * 23.1 + y * 7.3) * Math.sin(z * 19.7 - y * 11.1) + 0.3 * Math.sin(x * 51 + z * 37));
    p.setXYZ(i, x * rx * n, y * ry * n, z * rz * n);
  }
  g.computeVertexNormals();
  return inked(g, albedo, pat);
}
/**
 * A tube of `rings` elliptical cross-sections, `segs` round, closed with a rounded cap at each end,
 * rebuilt from a path each drawn frame. set(centres, laterals, ups, widths, depths) — half-axes.
 * A fixed, gentle roughness per vertex keeps the outline from looking turned on a lathe.
 */
function tube(rings, segs, fur = 0.03, seed = 1) {
  const n = rings * segs + 2;
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const uv = new Float32Array(n * 2);                      // the ink shader samples uv: around, along
  for (let r = 0; r < rings; r++) for (let s = 0; s < segs; s++) uv.set([s / segs, r / (rings - 1)], (r * segs + s) * 2);
  uv.set([0.5, 0, 0.5, 1], rings * segs * 2);
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const idx = [];
  for (let r = 0; r < rings - 1; r++) for (let s = 0; s < segs; s++) {
    const a = r * segs + s, b_ = r * segs + (s + 1) % segs, c = a + segs, d = b_ + segs;
    idx.push(a, c, b_, b_, c, d);
  }
  const cap0 = rings * segs, cap1 = cap0 + 1;
  for (let s = 0; s < segs; s++) {
    idx.push(cap0, s, (s + 1) % segs);
    const a = (rings - 1) * segs;
    idx.push(cap1, a + (s + 1) % segs, a + s);
  }
  g.setIndex(idx);
  inked(g, FUR);
  const rough = new Float32Array(rings * segs);
  for (let i = 0; i < rough.length; i++) {
    const r = Math.floor(i / segs), s = i % segs;
    rough[i] = 1 + fur * (Math.sin(r * 2.7 + s * 1.9 + seed) * Math.sin(r * 1.3 - s * 2.3 + seed * 3) + 0.4 * Math.sin(s * 5.1 + r * 0.7 + seed));
  }
  const cs = [], sn = [];
  for (let s = 0; s < segs; s++) { const a = (s / segs) * Math.PI * 2; cs.push(Math.cos(a)); sn.push(Math.sin(a)); }
  // fur standing on end (g.bristle, 0..~0.3): tufts that stick out unevenly, most along the back
  const spike = new Float32Array(rings * segs);
  for (let i = 0; i < spike.length; i++) {
    const h = Math.abs(Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453) % 1;
    spike[i] = Math.pow(h, 2.2) * (0.35 + 0.65 * Math.max(0, sn[i % segs]));
  }
  g.bristle = 0;
  const attr = g.attributes.position;
  g.set = (C, X, U, W, D, capOut = [0.6, 0.6]) => {
    for (let r = 0; r < rings; r++) {
      const c = C[r], x = X[r], u = U[r];
      for (let s = 0; s < segs; s++) {
        const k = rough[r * segs + s] + g.bristle * spike[r * segs + s], i = (r * segs + s) * 3;
        const ax = cs[s] * W[r] * k, au = sn[s] * D[r] * k;
        pos[i] = c.x + x.x * ax + u.x * au; pos[i + 1] = c.y + x.y * ax + u.y * au; pos[i + 2] = c.z + x.z * ax + u.z * au;
      }
    }
    // rounded ends: a point a little beyond each end ring, along the path
    const e0 = C[0].clone().sub(C[1]).normalize().multiplyScalar(Math.min(W[0], D[0]) * capOut[0]).add(C[0]);
    const e1 = C[rings - 1].clone().sub(C[rings - 2]).normalize().multiplyScalar(Math.min(W[rings - 1], D[rings - 1]) * capOut[1]).add(C[rings - 1]);
    pos.set([e0.x, e0.y, e0.z], cap0 * 3); pos.set([e1.x, e1.y, e1.z], cap1 * 3);
    attr.needsUpdate = true;
    g.computeVertexNormals();
    g.computeBoundingSphere();
  };
  return g;
}

export function createCat({ root, material, room, obstacles = [], blocked = () => false, model = null }) {
  if (!room) return null;
  const group = new THREE.Group();
  group.name = 'StudyCat';
  root.add(group);
  const meshes = [];
  const mesh = (geo, parent, pos = [0, 0, 0]) => {
    const m = new THREE.Mesh(geo, material);
    m.position.set(...pos);
    m.frustumCulled = false;
    parent.add(m);
    meshes.push(m);
    return m;
  };
  const node = (parent, pos = [0, 0, 0]) => { const o = new THREE.Group(); o.position.set(...pos); parent.add(o); return o; };

  // ---- the skin along her back (forward is local +Z, up +Y, her left +X; the root is on the floor
  // under her, between her paws)
  const BODY_RINGS = 21, BODY_SEGS = 20;
  const bodyGeo = tube(BODY_RINGS, BODY_SEGS, 0.028, 2);
  mesh(bodyGeo, group);
  // ---- the head: skull, the ruff of the cheeks, muzzle and chin, ears, eyes and whiskers
  const head = node(group);
  head.rotation.order = 'YXZ';
  mesh(furBall(0.041, 0.036, 0.043, FUR, 0.03), head, [0, 0.008, -0.004]);
  mesh(furBall(0.046, 0.029, 0.034, FUR, 0.05), head, [0, -0.012, 0.006]);            // cheeks
  mesh(furBall(0.02, 0.0155, 0.018, FUR, 0.02), head, [0, -0.017, 0.037]);            // muzzle
  mesh(furBall(0.013, 0.009, 0.014, FUR, 0.02), head, [0, -0.029, 0.029]);            // chin
  mesh(inked(new THREE.SphereGeometry(0.006, 8, 6), 0.02, PAT.SOOT), head, [0, -0.008, 0.054]);
  const ears = [];
  for (const sx of [-1, 1]) {
    // a cat's ear: a broad, thin, slightly cupped triangle, set wide and turned a little out
    const ear = node(head, [0.025 * sx, 0.034, -0.004]);
    const eg = inked(new THREE.ConeGeometry(0.023, 0.044, 3, 1), FUR);
    eg.translate(0, 0.022, 0); eg.scale(1, 1, 0.38);
    mesh(eg, ear);
    const ig = inked(new THREE.ConeGeometry(0.014, 0.03, 3, 1), 0.3);
    ig.translate(0, 0.016, 0); ig.scale(1, 1, 0.25);
    mesh(ig, ear, [0, 0.002, 0.0045]);
    ears.push({ o: ear, sx });
  }
  const eyes = [];
  for (const sx of [-1, 1]) {
    const eye = node(head, [0.0185 * sx, 0.006, 0.036]);
    eye.rotation.y = 0.38 * sx;
    mesh(inked(new THREE.SphereGeometry(1, 12, 8).scale(0.0118, 0.0098, 0.006), 1.0, PAT.GLOW), eye);
    const pupil = mesh(inked(new THREE.SphereGeometry(1, 8, 6).scale(0.0028, 0.0088, 0.003), 0.02, PAT.SOOT), eye, [0, 0, 0.0045]);
    eyes.push({ o: eye, pupil });
  }
  for (const sx of [-1, 1]) {                  // whiskers, pale against the black
    for (let k = 0; k < 3; k++) {
      const w = mesh(inked(new THREE.CylinderGeometry(0.0006, 0.0003, 0.07, 3), 0.92), head, [0.049 * sx, -0.02 - 0.004 * k, 0.035]);
      w.rotation.z = Math.PI / 2 + sx * (0.14 - k * 0.13);
      w.rotation.y = -0.4 * sx;
    }
  }
  // ---- the legs: a tube each along its bones, and a paw
  const legs = [];
  for (const [key, kind, sx] of [['fl', 'front', 1], ['fr', 'front', -1], ['bl', 'back', 1], ['br', 'back', -1]]) {
    const L = LEG[kind];
    const rings = 10;
    legs.push({ key, kind, sx, L, rings, geo: tube(rings, 10, 0.03, sx * 3 + (kind === 'front' ? 1 : 7)),
      paw: null, target: new THREE.Vector3(), pole: new THREE.Vector3(...L.pole).normalize() });
  }
  for (const lg of legs) {
    mesh(lg.geo, group);
    lg.muscle = mesh(furBall(1, 1, 1, FUR, 0.05, PAT.PLAIN, [14, 10]), group);
    lg.paw = mesh(lg.kind === 'front' ? furBall(0.0165, 0.0115, 0.022, FUR, 0.05, PAT.PLAIN, [12, 8]) : furBall(0.016, 0.0115, 0.025, FUR, 0.05, PAT.PLAIN, [12, 8]), group);
  }
  // ---- the tail
  const tailGeo = tube(TAIL_N + 1, 10, 0.04, 5);
  mesh(tailGeo, group);

  // ------------------------------------------------------------------ state
  const perches = room.perches.map((p) => ({ ...p, from: p.from ?? null, disturbedBy: p.disturbedBy ?? [] }));
  const byName = Object.fromEntries(perches.map((p) => [p.name, p]));
  const start = byName[room.start] ?? perches[0];
  const cat = {
    x: start.at[0], y: start.at[1], z: start.at[2], heading: toRad(room.startFace ?? start.face ?? 0),
    perch: start, resting: true, pose: { ...POSES[room.startPose ?? 'sit'] }, want: room.startPose ?? 'sit', poseRate: 0.25,
    speed: 0, gait: 0, gaitW: 0, lick: 0, lickWant: 0, eyeOpen: 1, eyeWant: 1, sleepy: false,
    look: { yaw: 0, pitch: 0, wantYaw: 0, wantPitch: 0, at: null, next: 0 },
    ears: { flick: 0, back: 0, next: 2 }, blinkAt: 2, blinkT: 0, slowBlink: 0,
    tailSway: 0.08, tailSpeed: 1.1, tailTwitch: 0, wiggle: 0,
    queue: [], act: null, dwell: room.startHold ?? 30, taps: 0, tapT: -99, purr: 0,
    t: 0, step: -1, breathe: 0,
  };
  const camPlan = new THREE.Vector3();

  // ------------------------------------------------------------------ actions
  // each is { start?(), step(dt) -> true when done }
  const act = {
    pose: (name, dur, rate = 0.25, extra = {}) => ({
      t: 0, start() { cat.want = name; cat.poseRate = rate; cat.sleepy = name === 'sleep'; Object.assign(cat, extra); },
      step(dt) { this.t += dt; return this.t >= dur; },
    }),
    wait: (dur, fn) => ({ t: 0, step(dt) { this.t += dt; fn?.(dt, this.t); return this.t >= dur; } }),
    call: (fn) => ({ step() { fn(); return true; } }),
    face: (heading, rate = 3.2) => ({
      step(dt) {
        const e = wrap(heading - cat.heading);
        const s = Math.sign(e) * Math.min(Math.abs(e), rate * dt);
        cat.heading += s;
        cat.gaitW = Math.max(cat.gaitW, Math.min(1, Math.abs(e) * 2)) * 0.6; cat.speed = 0;
        cat.gait += Math.abs(s) * 0.5;                    // little steps round
        return Math.abs(e) < 0.04;
      },
    }),
    walk: (pts, speed) => ({
      i: 1,
      start() { cat.want = speed > 0.6 ? 'trot' : 'walk'; cat.poseRate = 0.18; cat.resting = false; cat.sleepy = false; },
      step(dt) {
        const p = pts[this.i];
        const dx = p[0] - cat.x, dy = p[1] - cat.y, d = Math.hypot(dx, dy);
        const last = this.i === pts.length - 1;
        if (d < 1e-6) {
          if (last) { cat.speed = 0; return true; }
          this.i++; return false;
        }
        const want = Math.atan2(dy, dx);
        const e = wrap(want - cat.heading);
        cat.heading += Math.sign(e) * Math.min(Math.abs(e), 4.2 * dt);
        const slow = last ? clamp(d / 0.35, 0.25, 1) : 1;
        const v = speed * Math.max(0.12, Math.cos(e)) * slow;
        cat.speed += (v - cat.speed) * (1 - Math.exp(-dt / 0.2));
        const stride = Math.min(d, cat.speed * dt);
        cat.x += dx / d * stride;
        cat.y += dy / d * stride;
        cat.z = surface(cat.x, cat.y);
        return false;
      },
    }),
    jump: (to) => ({
      t: 0,
      start() {
        this.x0 = cat.x; this.y0 = cat.y; this.z0 = cat.z;
        Object.assign(this, flight([this.x0,this.y0,this.z0], to));
        cat.want = 'launch'; cat.poseRate = 0.05; cat.resting = false;
      },
      step(dt) {
        this.t = Math.min(this.T, this.t + dt);
        const k = this.t / this.T;
        cat.x = lerp(this.x0, to[0], k);
        cat.y = lerp(this.y0, to[1], k);
        cat.z = this.z0 + this.vz * this.t - 0.5 * this.gravity * this.t ** 2;
        const vz = this.vz - this.gravity * this.t;
        cat.flightPitch = clamp(Math.atan2(vz, 2) * 0.4, -0.42, 0.52);
        cat.want = vz > this.vz * 0.55 ? 'launch' : vz > -0.5 ? 'reach' : 'dive';
        if (this.t >= this.T) {
          cat.z = to[2]; cat.want = 'land'; cat.flightPitch = null;
          return true;
        }
        return false;
      },
    }),
  };

  // at first she holds the pose she was found in (her back up, on the mantel), watching you
  cat.queue = [act.wait(room.startHold ?? 0)];
  cat.look.at = 'cam'; cat.look.next = room.startHold ?? 0;
  cat.dwell = (room.startHold ?? 0) + 30;

  function surface(x, y) {
    for (const s of room.surfaces ?? []) if (x > s[0] && x < s[2] && y > s[1] && y < s[3]) return s[4];
    return 0;
  }

  // ------------------------------------------------------------------ behaviour
  function settleAt(p) {
    const opts = p.poses ?? ['sit', 'loaf'];
    const first = opts.includes('sit') ? 'sit' : opts[0];
    return [act.face(toRad(p.face ?? 0)), act.pose(first, 0.6, 0.2), act.call(() => {
      cat.perch = p; cat.resting = true; cat.dwell = rnd(25, 60) * (p.linger ?? 1);
    })];
  }
  function flight(from,to) {
    const d = Math.hypot(to[0]-from[0],to[1]-from[1]), dz = to[2]-from[2];
    const gravity = 9.81, clearance = 0.08 + Math.min(0.14,d*0.12);
    const vz = Math.sqrt(2*gravity*(Math.max(0,dz)+clearance));
    return {gravity,vz,T:vz/gravity + Math.sqrt(2*(Math.max(0,-dz)+clearance)/gravity)};
  }
  function clearLeg(from,to,jump) {
    const arc = jump ? flight(from,to) : null;
    const steps = Math.max(1, Math.ceil(Math.hypot(to[0]-from[0],to[1]-from[1])/.08), arc ? Math.ceil(arc.T*60) : 0);
    let prev = from;
    for(let i=1;i<=steps;i++) {
      const k=i/steps, x=lerp(from[0],to[0],k), y=lerp(from[1],to[1],k);
      const t=arc ? arc.T*k : 0;
      const next=[x,y,arc ? from[2]+arc.vz*t-.5*arc.gravity*t*t : surface(x,y)];
      if(blocked(prev,next)) return false;
      prev=next;
    }
    return true;
  }
  function goTo(p, { hurry = false } = {}) {
    const q = [];
    const speed = hurry ? 0.95 : 0.42;
    // up on something: first a stretch (unless in a hurry), then down
    if (!hurry && cat.want !== 'stand') q.push(act.pose('stretch', 1.3, 0.3), act.pose('stand', 0.4, 0.2));
    else q.push(act.pose('stand', hurry ? 0.15 : 0.35, 0.1));
    let at = [cat.x, cat.y];
    const here = perches.find((pp) => Math.hypot(pp.at[0] - cat.x, pp.at[1] - cat.y) < 0.2 && Math.abs(pp.at[2] - cat.z) < 0.08);
    if (cat.z > 0.1 && here?.from) {
      const down = here.from;
      q.push(act.face(Math.atan2(down[1] - cat.y, down[0] - cat.x), 5), act.pose('crouch', 0.25, 0.08), act.jump([down[0], down[1], surface(down[0], down[1])]), act.pose('crouch', 0.18, 0.06));
      at = down;
    }
    const goal = p.from ?? p.at;
    const path = route(at, [goal[0], goal[1]], obstacles);
    const groundPoint = ([x,y]) => [x,y,surface(x,y)];
    const safe = (!here?.from || clearLeg(here.at, groundPoint(here.from), true))
      && path.slice(1).every((point,i) => clearLeg(groundPoint(path[i]), groundPoint(point), false))
      && (!p.from || clearLeg(groundPoint(p.from),p.at,true));
    if (!safe) {
      cat.resting = true; cat.perch = here; cat.dwell = rnd(3,7);
      cat.queue = [act.pose('sit',0.5)]; cat.act = null;
      return;
    }
    cat.resting = false; cat.perch = null;
    q.push(act.walk(path, speed));
    if (p.from) {
      q.push(act.face(Math.atan2(p.at[1] - goal[1], p.at[0] - goal[0]), 5));
      q.push(act.pose('sitjump', hurry ? 0.22 : 0.34, 0.14, { wiggle: hurry ? 0 : 1 }), act.call(() => { cat.wiggle = 0; }));
      q.push(act.jump(p.at), act.pose('crouch', 0.2, 0.07));
    }
    q.push(...settleAt(p));
    cat.queue = q; cat.act = null;
  }
  function choosePerch(ctx) {
    const camX = camPlan.x, camY = camPlan.y;
    const ok = perches.filter((p) => p !== cat.perch && !p.disturbedBy.includes(ctx.target) &&
      Math.hypot(p.at[0] - camX, p.at[1] - camY) > 1.3);
    return pickW((ok.length ? ok : perches.filter((p) => p !== cat.perch)).map((p) => [p, p.weight ?? 1]));
  }
  function idle() {
    const opts = cat.perch?.poses ?? ['sit', 'loaf'];
    const cur = cat.want;
    const choices = [[() => [act.wait(rnd(1.5, 4))], 3]];
    if (cur === 'sit' && opts.includes('groom')) choices.push([() => groom(), 1.4]);
    if (cur === 'sit' && opts.includes('loaf')) choices.push([() => [act.pose('loaf', rnd(0.8, 1.2), 0.45)], 1]);
    if (cur === 'loaf' && opts.includes('sleep')) choices.push([() => [act.pose('sleep', rnd(14, 34), 0.6), act.pose('loaf', 1.2, 0.4)], 1.2]);
    if (cur === 'loaf') choices.push([() => [act.pose('sit', 1.0, 0.35)], 0.8]);
    if (cur !== 'sit' && cur !== 'loaf' && cur !== 'sleep') choices.push([() => [act.pose(opts.includes('sit') ? 'sit' : opts[0], 0.8, 0.3)], 5]);
    choices.push([() => [act.wait(0.6, () => { cat.ears.next = 0; }), act.wait(rnd(1, 2.5))], 1]);
    cat.queue = pickW(choices)();
  }
  function groom() {
    return [
      act.pose('sit', 0.3, 0.2),
      act.wait(rnd(3.5, 6.5), (dt, t) => {
        cat.lickWant = 1;
        cat.look.wantYaw = 0.25; cat.look.wantPitch = 0.45 + 0.12 * Math.sin(t * 9);
        cat.eyeWant = 0.25;
      }),
      act.call(() => { cat.lickWant = 0; cat.eyeWant = 1; }),
      act.wait(0.4),
    ];
  }
  function disturbed(ctx, close) {
    // she looks round first, and if you come at her fast and close, her back goes up
    const q = [act.wait(rnd(0.2, 0.45), () => { cat.look.at = 'cam'; cat.ears.back = 0; cat.eyeWant = 1; cat.lickWant = 0; cat.sleepy = false; })];
    if (cat.want === 'sleep') q.unshift(act.pose('loaf', 0.5, 0.15));
    if (close) q.push(act.pose('arch', 0.9, 0.08, { tailSway: 0.02 }), act.call(() => { cat.tailSway = 0.08; }));
    cat.queue = q; cat.act = null;
    cat.queue.push(act.call(() => goTo(choosePerch(ctx), { hurry: true })));
    cat.resting = false;
  }

  // ------------------------------------------------------------------ pressing her
  let audio = null;
  function purr(sec) {
    try {
      audio ??= new (window.AudioContext || window.webkitAudioContext)();
      const ac = audio, t0 = ac.currentTime;
      const len = Math.ceil(ac.sampleRate * sec);
      const buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const t = i / ac.sampleRate;
        last = last * 0.96 + (Math.random() * 2 - 1) * 0.04;            // a soft rumble
        const flutter = 0.55 + 0.45 * Math.sin(2 * Math.PI * 26 * t);     // 26 times a second
        const breath = 0.6 + 0.4 * Math.sin(2 * Math.PI * 0.55 * t);
        d[i] = last * flutter * flutter * breath * 7;
      }
      const src = ac.createBufferSource(); src.buffer = buf;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
      const g = ac.createGain();
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.22, t0 + 0.4);
      g.gain.setValueAtTime(0.22, t0 + sec - 0.6); g.gain.linearRampToValueAtTime(0, t0 + sec);
      src.connect(lp).connect(g).connect(ac.destination);
      src.start();
    } catch { /* no sound, then */ }
  }
  function tap(ctx = lastCtx) {
    const again = cat.t - cat.tapT < 6;
    cat.tapT = cat.t;
    cat.taps = again ? cat.taps + 1 : 1;
    if (!cat.resting) {                          // on her way somewhere: a glance, and on she goes
      cat.look.at = 'cam'; cat.look.next = cat.t + 1.5; cat.ears.next = 0;
      return;
    }
    if (cat.taps >= 2) {
      cat.queue = [act.wait(0.25, () => { cat.look.at = 'cam'; cat.ears.back = 0.6; cat.tailTwitch = 1; }),
        act.call(() => goTo(choosePerch(ctx)))];
      cat.act = null;
      return;
    }
    if (cat.want === 'sleep') cat.queue = [act.pose('loaf', 0.6, 0.2)]; else cat.queue = [];
    cat.queue.push(act.wait(2.8, (dt, t) => {
      cat.look.at = 'cam'; cat.look.next = cat.t + 3;
      cat.slowBlink = t > 0.5 && t < 1.6 ? 1 : 0;                   // a slow blink: the way cats say it
      cat.tailLiftBoost = 0.6;
    }), act.call(() => { cat.slowBlink = 0; cat.tailLiftBoost = 0; }));
    cat.act = null;
    cat.dwell = Math.max(cat.dwell, 12);
    purr(3.6);
  }

  // ------------------------------------------------------------------ the pose, worked out
  const V3 = () => new THREE.Vector3();
  const pool = (n) => Array.from({ length: n }, V3);
  const AX = new THREE.Vector3(1, 0, 0);
  const bTop = pool(BODY_RINGS), bC = pool(BODY_RINGS), bX = pool(BODY_RINGS), bU = pool(BODY_RINGS);
  const bW = new Array(BODY_RINGS).fill(0), bD = new Array(BODY_RINGS).fill(0);
  const perp = (t, out) => out.set(0, t.z, -t.y).normalize();          // up, square to a direction in her mid-plane
  const quad = (a, c, e, s, out) => out.set(0, 0, 0).addScaledVector(a, (1 - s) * (1 - s)).addScaledVector(c, 2 * s * (1 - s)).addScaledVector(e, s * s);
  const v1 = V3(), v2 = V3(), v3 = V3(), v4 = V3();
  const Ph = V3(), Sh = V3(), ctrl = V3(), chord = V3(), up0 = V3(), t0 = V3(), tEnd = V3(), TR = V3(), NB = V3(), NT = V3(), nd = V3(), nctrl = V3();

  // two-bone IK: from A towards T, bending toward `pole`; writes the middle joint, returns the end
  function ik(A, T, L1, L2, pole, outMid, outEnd) {
    v2.subVectors(T, A);
    let d = v2.length();
    const dir = v2.normalize();
    d = clamp(d, Math.abs(L1 - L2) + 1e-3, L1 + L2 - 1e-4);
    const cosA = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
    v3.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
    outMid.copy(A).addScaledVector(dir, L1 * cosA).addScaledVector(v3, L1 * Math.sqrt(1 - cosA * cosA));
    return outEnd.copy(A).addScaledVector(dir, d);
  }
  // frames along a path: tangent by differences; the side axis carried along from `side`
  function frames(C, X, U, n, side) {
    let sx = side.clone();
    for (let i = 0; i < n; i++) {
      const a = C[Math.max(0, i - 1)], c = C[Math.min(n - 1, i + 1)];
      v1.subVectors(c, a).normalize();                       // tangent
      sx.addScaledVector(v1, -sx.dot(v1)).normalize();
      X[i].copy(sx);
      U[i].crossVectors(v1, sx).normalize();
    }
  }

  // per leg, the points along it (10 rings) and its radii
  for (const lg of legs) {
    lg.C = pool(10); lg.X = pool(10); lg.U = pool(10); lg.W = new Array(10).fill(0); lg.D = new Array(10).fill(0);
    lg.J = V3(); lg.up = V3(); lg.mid = V3(); lg.wrist = V3(); lg.end = V3(); lg.toe = V3();
  }
  const tC = pool(TAIL_N + 1), tX = pool(TAIL_N + 1), tU = pool(TAIL_N + 1);
  const tW = new Array(TAIL_N + 1).fill(0), tD = new Array(TAIL_N + 1).fill(0);

  function draw(dt = 0.6) {
    if (M) {                                   // (by hand, from the dev harness: let her settle into it)
      group.position.copy(b(cat.x, cat.y, cat.z));
      group.rotation.set(0, cat.heading + Math.PI / 2, 0);
      for (let i = 0; i < 6; i++) M.update(cat, dt / 6);
      return;
    }
    const P = cat.pose;
    group.position.copy(b(cat.x, cat.y, cat.z));
    group.rotation.set(0, cat.heading + Math.PI / 2, 0);
    const gw = cat.gaitW, g = cat.gait * Math.PI * 2;
    const G = GAITS[cat.want === 'trot' ? 'trot' : 'walk'];
    const puff = P.puff;
    const wig = cat.wiggle * Math.sin(cat.t * 16) * 0.012;      // the rump's wiggle before a leap

    // ---- the back: pelvis and withers, the bow between them, the croup down to the tail root,
    // the neck up out of the withers. The girdles bob a little at each step, and sway side to side.
    const hipY = P.hipH + gw * 0.004 * Math.cos(2 * g), shY = P.shH + gw * 0.003 * Math.cos(2 * g + 1.3);
    const dy = shY - hipY, dz = Math.sqrt(Math.max(0.004, P.len * P.len - dy * dy));
    Ph.set(wig + gw * 0.004 * Math.sin(g), hipY, -dz * 0.52);
    Sh.set(-gw * 0.003 * Math.sin(g), shY, dz * 0.48);
    chord.subVectors(Sh, Ph).normalize();
    perp(chord, up0);
    ctrl.addVectors(Ph, Sh).multiplyScalar(0.5).addScaledVector(up0, 2 * P.arch);
    t0.subVectors(ctrl, Ph).normalize();
    tEnd.subVectors(Sh, ctrl).normalize();
    TR.copy(Ph).addScaledVector(t0, -0.05).addScaledVector(perp(t0, v1), -0.02);
    nd.set(0, Math.sin(P.neck), Math.cos(P.neck));
    NB.copy(Sh).addScaledVector(tEnd, 0.02);
    nctrl.copy(NB).addScaledVector(tEnd, 0.025);
    NT.copy(nctrl).addScaledVector(nd, 0.052);
    const br = 1 + (cat.sleepy ? 0.03 : 0.014) * Math.sin(cat.breathe);
    let r = 0;
    bTop[r].copy(TR); bW[r] = 0.042; bD[r] = 0.042; r++;
    bTop[r].lerpVectors(TR, Ph, 0.55); bW[r] = 0.064; bD[r] = 0.072; r++;
    for (let k = 0; k <= 11; k++, r++) {
      const s = k / 11;
      quad(Ph, ctrl, Sh, s, bTop[r]);
      const [w, d] = profile(s);
      bW[r] = w; bD[r] = d * (s > 0.5 ? br : 1);
    }
    for (let k = 0; k < 7; k++, r++) {          // the neck, out of the withers and up
      const f = (k + 1) / 7;
      quad(Sh, nctrl, NT, f, bTop[r]);
      const e = f * f * (3 - 2 * f);
      bW[r] = lerp(0.084, 0.06, e); bD[r] = lerp(0.115, 0.072, e);
    }
    for (let i = 0; i < BODY_RINGS; i++) {
      const a = bTop[Math.max(0, i - 1)], c = bTop[Math.min(BODY_RINGS - 1, i + 1)];
      v1.subVectors(c, a).normalize();
      perp(v1, bU[i]);
      bX[i].copy(AX);
      bW[i] *= 0.5 * puff; bD[i] *= 0.5 * puff;
      // the back line is the top of the skin: the cross-section hangs below it
      bC[i].copy(bTop[i]).addScaledVector(bU[i], -(bD[i] - 0.004));
    }
    const bristle = clamp((puff - 1) / 0.14, 0, 1);
    bodyGeo.bristle = bristle * 0.28; tailGeo.bristle = bristle * 0.4;
    bodyGeo.set(bC, bX, bU, bW, bD, [0.5, 0.2]);

    // ---- the head, on the end of the neck, held level by itself
    head.position.copy(NT).addScaledVector(nd, 0.016).add(v1.set(0, -0.008, 0.006));
    head.rotation.set(P.head + cat.look.pitch, cat.look.yaw, cat.look.yaw * -0.15 + (cat.sleepy ? 0.3 : 0));
    head.scale.setScalar(1.12 * Math.min(puff, 1.05));
    for (const e of ears) {
      e.o.rotation.set(-0.12 - cat.ears.back * 0.95, e.sx * (cat.ears.flick * (e.sx > 0 ? 1 : 0.2) + 0.25), e.sx * (-0.28 - cat.ears.back * 0.7 - cat.ears.flick * 0.4));
    }
    const open = Math.max(0.06, cat.eyeOpen);
    for (const e of eyes) e.o.scale.set(1, open, 1);
    group.updateMatrixWorld(true);

    // ---- legs: shoulder and hip joints hang below the back; each paw is planted and swept back
    // under her while it bears weight (so it never slides on the floor), then lifted, the wrist or
    // hock folding, and brought forward
    const stride = 0.11 + cat.speed * 0.16;
    for (const lg of legs) {
      const front = lg.kind === 'front', L = lg.L;
      const s = front ? 0.9 : 0.1;
      quad(Ph, ctrl, Sh, s, v4);
      v1.subVectors(quad(Ph, ctrl, Sh, Math.min(1, s + 0.02), v2), quad(Ph, ctrl, Sh, Math.max(0, s - 0.02), v3)).normalize();
      perp(v1, lg.up);
      lg.J.copy(v4).addScaledVector(lg.up, front ? -0.09 * puff : -0.058 * puff).addScaledVector(v1, front ? 0.008 : -0.01);
      lg.J.x = lg.sx * (front ? 0.031 : 0.036) * puff;
      const ph = (cat.gait + G.phase[lg.key]) % 1;
      let off = 0, lift = 0, fold = 0;
      if (ph < G.duty) off = lerp(stride / 2, -stride / 2, ph / G.duty);
      else {
        const k = (ph - G.duty) / (1 - G.duty), e = k * k * (3 - 2 * k);
        off = lerp(-stride / 2, stride / 2, e);
        lift = Math.sin(Math.PI * Math.pow(k, 0.8)) * (front ? 0.032 : 0.036);
        fold = Math.sin(Math.PI * k);
      }
      const pawH = 0.0115;
      lg.toe.set(lg.sx * (front ? 0.027 : 0.032) * puff, pawH + (front ? P.fy : P.by) + lift * gw, lg.J.z + (front ? P.fz : P.bz) + off * gw);
      let ang = front ? P.fa - 1.5 * fold * gw : P.bb + 0.7 * fold * gw;
      if (front && lg.sx > 0 && cat.lick > 0.01) {                   // a forepaw up to her mouth, to wash it
        v1.copy(head.position).add(v4.set(0.008, -0.04, 0.045));
        lg.toe.lerp(v1, cat.lick); ang = lerp(ang, -0.9, cat.lick);
      }
      // the wrist (hock) stands over the back of the pad, the forefoot (hind foot) sloping to it
      lg.wrist.copy(lg.toe).add(v1.set(0, L.foot * Math.cos(ang), -L.foot * Math.sin(ang) - 0.008));
      ik(lg.J, lg.wrist, L.bones[0], L.bones[1], lg.pole, lg.mid, lg.end);
      // if the wrist could not be reached, the paw hangs from where it got to
      v1.subVectors(lg.end, lg.wrist); lg.toe.add(v1); lg.wrist.copy(lg.end);
      const C = lg.C;
      C[0].copy(lg.J).addScaledVector(lg.up, front ? 0.04 : 0.035);
      C[1].copy(lg.J);
      C[2].lerpVectors(lg.J, lg.mid, 1 / 3); C[3].lerpVectors(lg.J, lg.mid, 2 / 3);
      C[4].copy(lg.mid);
      C[5].lerpVectors(lg.mid, lg.wrist, 1 / 3); C[6].lerpVectors(lg.mid, lg.wrist, 2 / 3);
      C[7].copy(lg.wrist);
      C[8].lerpVectors(lg.wrist, lg.toe, 0.5);
      C[9].copy(lg.toe).add(v1.set(0, 0, 0.004));
      const key = [0, 0, 0.33, 0.67, 1, 1.33, 1.67, 2, 2.5, 3];      // where each ring falls along rw/rd
      for (let i = 0; i < 10; i++) {
        const k = key[i], a = Math.floor(Math.min(k, 2.999)), f = k - a;
        lg.W[i] = lerp(L.rw[a], L.rw[a + 1], f) * puff * (i === 0 ? 1.15 : 1);
        lg.D[i] = lerp(L.rd[a], L.rd[a + 1], f) * puff * (i === 0 ? 1.15 : 1);
      }
      frames(C, lg.X, lg.U, 10, AX);
      lg.geo.set(C, lg.X, lg.U, lg.W, lg.D, [0.3, 0.4]);
      // the muscle of the shoulder or thigh, along the upper bone
      const M = L.muscle;
      v1.subVectors(lg.mid, lg.J); const ml = v1.length(); v1.normalize();
      lg.muscle.position.lerpVectors(lg.J, lg.mid, M[2]);
      lg.muscle.quaternion.setFromUnitVectors(v3.set(0, 1, 0), v1);
      lg.muscle.scale.set(M[0] * puff, ml * 0.62 * puff, M[1] * puff);
      lg.paw.position.copy(lg.toe).add(v1.set(0, -0.001, 0.004));
      lg.paw.rotation.set(front ? Math.max(0, -ang) * 0.6 : Math.max(0, ang - 1.0) * -0.3, 0, 0);
      lg.paw.scale.setScalar(puff > 1.05 ? 1.05 : 1);
    }

    // ---- the tail: out of the croup, its base angle and the bend along it set by the pose, swaying
    // slowly from the root, the tip doing as it pleases, and dragged a little behind when she turns
    const lift = P.tailLift + (cat.tailLiftBoost ?? 0);
    let pitch = lift, yaw = 0;
    const seg = TAIL_LEN / TAIL_N;
    const sway = cat.tailSway, sp = cat.tailSpeed;
    const fat = puff > 1.05 ? 1.7 : 1;
    tC[0].copy(TR).addScaledVector(t0, 0.012);
    for (let k = 1; k <= TAIL_N; k++) {
      const s = k / TAIL_N;
      pitch += P.tailCurl * s * 0.27;
      yaw += P.tailWrap * (0.35 + s) * 0.62 + sway * Math.sin(cat.t * sp * 2.2 - k * 0.5) * (0.25 + s) * 0.9
        - (cat.turnRate ?? 0) * 0.05 * s
        + (k > TAIL_N - 4 ? cat.tailTwitch * 0.3 * Math.sin(cat.t * 22) : 0);
      const dir = v1.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
      tC[k].copy(tC[k - 1]).addScaledVector(dir, seg * puff);
      const rr = lerp(0.0175, 0.0105, s) * fat;
      if (tC[k].y < rr) { tC[k].y = rr; pitch = Math.max(pitch, -0.05); }  // lying along what she sits on
    }
    for (let k = 0; k <= TAIL_N; k++) {
      const s = k / TAIL_N;
      tW[k] = tD[k] = lerp(0.0175, 0.0105, s) * (k === TAIL_N ? 0.75 : 1) * fat;
    }
    frames(tC, tX, tU, TAIL_N + 1, AX);
    tailGeo.set(tC, tX, tU, tW, tD, [0.3, 0.9]);
  }


  // the real model, if there is one: it takes the place of the drawn-up skeleton above
  const M = model ? createCatModel(model, material, { inked, FUR, PAT }) : null;
  if (M) {
    for (const m of meshes) m.visible = false;
    meshes.length = 0; meshes.push(...M.meshes);
    group.add(M.holder);
  }

  // ------------------------------------------------------------------ each frame
  let lastCtx = { target: null };
  function update(dt, now, ctx) {
    lastCtx = ctx;
    cat.t += dt;
    camPlan.set(ctx.camPos.x, -ctx.camPos.z, ctx.camPos.y);
    const camD = Math.hypot(camPlan.x - cat.x, camPlan.y - cat.y);
    const camDz = Math.abs(camPlan.z - (cat.z + 0.25));

    // something to do
    if (cat.resting && !cat.act && !cat.queue.length) {
      if (cat.dwell <= 0) goTo(choosePerch(ctx)); else idle();
    }
    if (cat.resting) cat.dwell -= dt;
    // somebody coming
    if (cat.resting && cat.perch) {
      const forMe = ctx.target && cat.perch.disturbedBy.includes(ctx.target);
      const near = camD < (cat.perch.near ?? 0.75) && camDz < 1.3;
      if (forMe || near) disturbed(ctx, near && camD < 0.55 && (ctx.speed ?? 0) > 0.5);
    }
    if (!cat.act && cat.queue.length) { cat.act = cat.queue.shift(); cat.act.start?.(); }
    if (cat.act && cat.act.step(dt)) cat.act = null;

    // the pose eases toward what she is doing
    const want = POSES[cat.want] ?? POSES.sit;
    const k = 1 - Math.exp(-dt / Math.max(0.03, cat.poseRate));
    for (const key of KEYS) cat.pose[key] += (want[key] - cat.pose[key]) * k;
    const moving = cat.speed > 0.03 || cat.want === 'walk' || cat.want === 'trot';
    cat.gaitW += ((moving ? 1 : 0) - cat.gaitW) * (1 - Math.exp(-dt / 0.15));
    const stride = 0.11 + cat.speed * 0.16;
    cat.gait += (cat.speed * GAITS[cat.want === 'trot' ? 'trot' : 'walk'].duty / stride) * dt;
    // how fast she is turning (the tail lags behind it)
    cat.turnRate = lerp(cat.turnRate ?? 0, wrap(cat.heading - (cat.prevHeading ?? cat.heading)) / Math.max(dt, 1e-3), 1 - Math.exp(-dt / 0.25));
    cat.prevHeading = cat.heading;
    cat.lick += (cat.lickWant - cat.lick) * (1 - Math.exp(-dt / 0.25));
    cat.breathe += dt * Math.PI * 2 * (cat.sleepy ? 0.28 : 0.45);

    // where she looks: at you, sometimes, if you are in front of her; otherwise about the room
    const L = cat.look;
    if (cat.t > L.next && cat.lickWant < 0.5) {
      const facingYou = Math.abs(wrap(Math.atan2(camPlan.y - cat.y, camPlan.x - cat.x) - cat.heading)) < 1.9;
      L.at = !cat.sleepy && camD < 5 && facingYou && Math.random() < (camD < 2.5 ? 0.6 : 0.35) ? 'cam' : 'about';
      if (L.at === 'about') { L.wantYaw = rnd(-0.9, 0.9); L.wantPitch = rnd(-0.25, 0.25); }
      L.next = cat.t + rnd(1.2, 4.2);
    }
    // arched and bristling, she stares straight at you, and keeps staring
    if (cat.want === 'arch') L.at = 'cam';
    if (cat.sleepy) { L.wantYaw = 0.55; L.wantPitch = 0.1; }
    else if (L.at === 'cam' && cat.lickWant < 0.5) {
      const ang = wrap(Math.atan2(camPlan.y - cat.y, camPlan.x - cat.x) - cat.heading);
      L.wantYaw = clamp(ang, cat.want === 'arch' ? -1.6 : -1.25, cat.want === 'arch' ? 1.6 : 1.25);                          // (her left is her head's +yaw)
      const dh = camPlan.z - (cat.z + 0.28);
      L.wantPitch = clamp(-Math.atan2(dh, Math.max(0.3, camD)), -0.7, 0.5);
    }
    if (moving && L.at !== 'cam') { L.wantYaw *= 0.3; L.wantPitch = 0.05; }
    const lk = 1 - Math.exp(-dt / 0.14);
    L.yaw += (L.wantYaw - L.yaw) * lk; L.pitch += (L.wantPitch - L.pitch) * lk;

    // blinking, and the ears
    if (cat.t > cat.blinkAt) { cat.blinkT = 0.16; cat.blinkAt = cat.t + rnd(2.5, 7); }
    cat.blinkT = Math.max(0, cat.blinkT - dt);
    const eyeTarget = cat.sleepy ? 0 : cat.slowBlink ? 0.08 : cat.blinkT > 0 ? 0.05 : cat.eyeWant * (cat.want === 'loaf' ? 0.7 : 1);
    cat.eyeOpen += (eyeTarget - cat.eyeOpen) * (1 - Math.exp(-dt / (cat.slowBlink ? 0.3 : 0.04)));
    if (cat.t > cat.ears.next) { cat.ears.flick = 1; cat.ears.next = cat.t + rnd(3, 9); }
    cat.ears.flick *= Math.exp(-dt / 0.09);
    const cross = cat.want === 'arch' ? 1 : 0;
    cat.ears.back += (cross - cat.ears.back) * (1 - Math.exp(-dt / 0.15));
    cat.tailTwitch *= Math.exp(-dt / 0.6);
    if (Math.random() < dt * 0.08) cat.tailTwitch = 1;
    cat.tailSpeed = moving ? 2.2 : cat.sleepy ? 0.4 : 1.1;

    if (M) {
      group.position.copy(b(cat.x, cat.y, cat.z));
      group.rotation.set(0, cat.heading + Math.PI / 2, 0);
      M.update(cat, dt);
      return;
    }
    // drawn on twos
    const step = Math.floor(now / 1000 * STEP_FPS);
    if (step !== cat.step) { cat.step = step; draw(); }
  }

  function pick(raycaster) {
    const hit = raycaster.intersectObjects(meshes, false)[0];
    return hit ? hit.distance : null;
  }

  draw();
  return {
    update, pick, tap, meshes, group,
    get state() { return { x: cat.x, y: cat.y, z: cat.z, want: cat.want, perch: cat.perch?.name ?? null, resting: cat.resting }; },
    goTo: (name) => byName[name] && goTo(byName[name]),
    _debug: { cat, POSES, draw, model: M, act },          // for the dev harness: pose her and draw a frame by hand
  };
}
