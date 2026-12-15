// Dev only: photograph the cat in each pose and through a walk cycle, for checking her by eye.
//   await (await import('/src/engine/catcam.js')).catShots(__study, { tag: 'v1' })
// Frames go to build/shots/cat_<tag>_<view>_<what>.png; scripts/sheet.mjs tiles them.
import * as THREE from 'three/webgpu';
import { grab, toPNG } from './grab.js';
import { b } from './coords.js';

const SPOT = [4.75, 2.05, 0.012];          // a clear patch of floor (Blender)

export async function catShots(study, { tag = 'v1', w = 360, h = 260, pr = 2, poses = null, walk = 8, trot = 0, views = ['side', 'front3q'] } = {}) {
  const { renderer, camera, cat: C } = study;
  const { cat, POSES, draw } = C._debug;
  renderer.setAnimationLoop(null);
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  const save = { ...cat, pose: { ...cat.pose }, look: { ...cat.look }, queue: cat.queue, act: cat.act };
  const out = [];
  const view = (kind) => {
    const c = b(SPOT[0], SPOT[1], 0.16);
    // the cat faces +x (heading 0); side: from her left (+y); front3q: ahead and to her left
    const off = kind === 'side' ? [0, 1.25, 0.1] : kind === 'front' ? [1.25, 0, 0.1] : kind === 'top' ? [0.3, 0.3, 1.1] : [0.9, 0.8, 0.22];
    camera.position.copy(b(SPOT[0] + off[0], SPOT[1] + off[1], 0.17 + off[2]));
    camera.lookAt(c);
    camera.fov = 26; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  };
  const snap = async (name) => {
    const px = await grab(study, w * pr, h * pr);
    await fetch(`/__shot?name=${encodeURIComponent(name)}`, { method: 'POST', body: toPNG(px, w * pr, h * pr) });
    out.push(name);
  };
  Object.assign(cat, { x: SPOT[0], y: SPOT[1], z: SPOT[2], heading: 0, speed: 0, gaitW: 0, lick: 0, eyeOpen: 1, sleepy: false, wiggle: 0, tailTwitch: 0, tailLiftBoost: 0 });
  cat.look.yaw = 0; cat.look.pitch = 0;
  for (const v of views) {
    view(v);
    for (const name of poses ?? Object.keys(POSES)) {
      cat.want = name; cat.pose = { ...POSES[name] }; cat.gaitW = 0; cat.speed = 0; cat.sleepy = name === 'sleep';
      cat.t = 1.3; draw();
      await snap(`cat_${tag}_${v}_${name}`);
    }
    for (const [kind, n, speed] of [['walk', walk, 0.42], ['trot', trot, 0.95]]) {
      for (let i = 0; i < n; i++) {
        cat.want = kind; cat.pose = { ...POSES[kind] }; cat.gaitW = 1; cat.speed = speed; cat.gait = i / n;
        cat.t = i / 12; draw();
        await snap(`cat_${tag}_${v}_${kind}${i}`);
      }
    }
  }
  Object.assign(cat, save);
  draw();
  return out;
}

// A filmstrip of one real jump: from the floor up onto a ledge `up` m high, `dist` m ahead (or down
// from it, with down: true), in `n` frames from her side.
export async function jumpShots(study, { tag = 'j1', n = 12, up = 0.45, dist = 0.55, down = false, w = 360, h = 300, pr = 2 } = {}) {
  const { renderer, camera, cat: C } = study;
  const { cat, POSES, draw, act } = C._debug;
  renderer.setAnimationLoop(null);
  renderer.setPixelRatio(pr); renderer.setSize(w, h, false); camera.aspect = w / h;
  const z0 = down ? up : 0, z1 = down ? 0 : up;
  Object.assign(cat, { x: SPOT[0], y: SPOT[1], z: z0, heading: 0, speed: 0, gaitW: 0, wiggle: 0, tailTwitch: 0 });
  cat.look.yaw = 0; cat.look.pitch = 0;
  camera.position.copy(b(SPOT[0] + dist / 2, SPOT[1] + 1.25, 0.25 + up / 2));
  camera.lookAt(b(SPOT[0] + dist / 2, SPOT[1], 0.1 + up / 2));
  camera.fov = 44; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  const out = [];
  const snap = async (name) => {
    const px = await grab(study, w * pr, h * pr);
    await fetch(`/__shot?name=${encodeURIComponent(name)}`, { method: 'POST', body: toPNG(px, w * pr, h * pr) });
    out.push(name);
  };
  // standing, then crouched to spring
  cat.want = 'stand'; cat.pose = { ...POSES.stand }; for (let i = 0; i < 10; i++) draw(0.1);
  await snap(`jump_${tag}_00`);
  cat.want = down ? 'crouch' : 'sitjump'; for (let i = 0; i < 6; i++) draw(0.1);
  await snap(`jump_${tag}_01`);
  const J = act.jump([SPOT[0] + dist, SPOT[1], z1]); J.start();
  const dt = 1 / 60; let t = 0, k = 2;
  const every = (J.T + 0.3) / n;
  let next = 0, done = false;
  while (!done || t < J.T + 0.3) {
    if (!done) done = J.step(dt); else cat.want = 'stand';
    draw(dt);
    t += dt;
    if (t >= next) { next += every; await snap(`jump_${tag}_${String(k++).padStart(2, '0')}`); }
    if (t > 4) break;
  }
  return out;
}
