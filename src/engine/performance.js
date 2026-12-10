// Picking something up and playing it: here, the violin on the settee.
//
// Seated, two hands come up from below, reach over to the violin and its bow, lift them, and the
// violin goes up under the chin while the bow crosses the strings; then it plays, the bow arm
// following each note. Leaving reverses it: violin and bow go back where they lay, the hands
// withdraw. Everything is posed in the camera's frame while held, in the room's frame at rest.
//
// The GLB's local axes (glTF is Y-up): the violin's scroll points along local -Z, its front along
// +Y; the hands' fingers point along -Z with the back of the hand +Y and the sleeve toward +Z; the
// bow runs from its frog (the origin) toward its tip.
import * as THREE from 'three/webgpu';
import { createViolin } from './music.js';

const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** A rotation taking the orthonormal frame (a1, b1) to (a2, b2). */
function frameRotation(a1, b1, a2, b2) {
  const m1 = new THREE.Matrix4().makeBasis(a1, b1, new THREE.Vector3().crossVectors(a1, b1));
  const m2 = new THREE.Matrix4().makeBasis(a2, b2, new THREE.Vector3().crossVectors(a2, b2));
  return new THREE.Quaternion().setFromRotationMatrix(m2.multiply(m1.transpose()));
}
const ortho = (a, b) => b.clone().sub(a.clone().multiplyScalar(a.dot(b))).normalize();

/**
 * Compression moves a mesh node's origin (it folds dequantisation into the node transform), so
 * the bake records each movable's true pivot (Blender location + rotation) in extras.pivot. Put the
 * mesh under an empty at that pivot and move the empty instead.
 */
export function pivoted(o) {
  if (!o) return null;
  const pv = o.userData.pivot;
  if (!pv) return o;
  const [x, y, z, qw, qx, qy, qz] = pv;
  const p = new THREE.Object3D();
  p.name = `${o.name}_pivot`;
  p.position.set(x, z, -y);
  p.quaternion.set(qx, qz, -qy, qw);
  o.parent.add(p);
  p.updateMatrixWorld(true);
  p.attach(o);
  return p;
}

export function createPerformance({ root, camera, view, look, names }) {
  const violin = pivoted(root.getObjectByName(names.instrument));
  const bow = pivoted(root.getObjectByName(names.bow));
  const hands = names.hands.map((n) => pivoted(root.getObjectByName(n)));
  if (!violin || !bow || hands.some((h) => !h)) { console.warn('[performance] missing objects'); return null; }
  for (const h of hands) h.visible = false;
  const rest = [violin, bow].map((o) => ({ pos: o.position.clone(), quat: o.quaternion.clone() }));

  // the bow's axis in its own frame: toward the vertex farthest from the frog
  const bowMesh = bow.children[0];
  const bp = bowMesh.geometry.attributes.position;
  const bowAxis = new THREE.Vector3();
  { let best = 0; const p = new THREE.Vector3();
    bow.updateMatrixWorld(true);
    const toPivot = bowMesh.matrix;                         // mesh -> pivot frame
    for (let i = 0; i < bp.count; i++) { p.fromBufferAttribute(bp, i).applyMatrix4(toPivot); const d = p.lengthSq(); if (d > best) { best = d; bowAxis.copy(p); } }
    bowAxis.normalize(); }
  const bowUp = ortho(bowAxis, V(0, 1, 0));

  // ---- the playing pose, in the camera's frame (camera looks down -Z, up +Y, right +X)
  const chin = V(0.03, -0.19, -0.3);                        // where the chinrest sits (low, just in view)
  const along = V(-0.46, 0.2, -0.87).normalize();            // the violin points forward and to the left
  const top = ortho(along, V(0.38, 0.92, 0.05));             // its front faces up, tipped to the right
  const violinQ = frameRotation(V(0, 0, -1), V(0, 1, 0), along, top);
  const chinLocal = V(-0.045, 0.05, 0.17);                   // the chinrest in the violin's frame
  const violinPos = chin.clone().sub(chinLocal.clone().applyQuaternion(violinQ));
  const contactLocal = V(0, 0.068, -0.03);                   // on the strings between bridge and fingerboard
  const bowDir = new THREE.Vector3().crossVectors(top, along).normalize();   // across the strings, tip to the left
  if (bowDir.x > 0) bowDir.negate();
  const bowQ = frameRotation(bowAxis, bowUp, bowDir, top);

  // grips, in the frame of the thing held
  const leftGrip = { pos: V(-0.02, -0.03, -0.25), fingers: V(0.7, 0.7, 0).normalize(), back: V(-0.6, 0.2, 0.75).normalize() };  // under the neck, fingers over the board
  const rightGrip = { pos: null, fingers: null, back: null };                                                                      // at the frog (set below)

  // off-screen starting places for the hands, in the camera's frame
  const away = [V(-0.22, -0.62, -0.25), V(0.24, -0.62, -0.25)];

  const music = createViolin();
  let state = 'idle', t0 = 0, done = null;

  const camQ = new THREE.Quaternion(), camP = new THREE.Vector3();
  const tmpQ = new THREE.Quaternion(), tmpP = new THREE.Vector3();

  /** world pose of a camera-frame pose */
  const fromCamera = (p, q, outP, outQ) => { outP.copy(p).applyQuaternion(camQ).add(camP); outQ.copy(camQ).multiply(q); };

  function handPose(i, holderPos, holderQ, grip, outP, outQ) {
    // a hand's world pose from its grip on something posed at holderPos/holderQ
    outP.copy(grip.pos).applyQuaternion(holderQ).add(holderPos);
    const f = grip.fingers.clone().applyQuaternion(holderQ), b = ortho(f, grip.back.clone().applyQuaternion(holderQ));
    outQ.copy(frameRotation(V(0, 0, -1), V(0, 1, 0), f, b));
  }

  function poseHeld(k, bowStroke, sway = 0) {
    // k: 0 at rest on the settee .. 1 in playing position
    fromCamera(violinPos, violinQ, tmpP, tmpQ);
    const lift = Math.sin(Math.PI * k) * 0.12;                // raised in an arc, not dragged
    violin.position.lerpVectors(rest[0].pos, tmpP, k); violin.position.y += lift;
    violin.quaternion.slerpQuaternions(rest[0].quat, tmpQ, k);
    if (sway) violin.rotateOnAxis(V(0, 0, 1), sway);
    // bow: its contact point slides along the stick as it is drawn
    const s = THREE.MathUtils.lerp(0.18, 0.6, bowStroke);
    const contactW = contactLocal.clone().applyQuaternion(violin.quaternion).add(violin.position);
    const qPlay = camQ.clone().multiply(bowQ);
    const pPlay = contactW.clone().sub(bowAxis.clone().applyQuaternion(qPlay).multiplyScalar(s));
    bow.position.lerpVectors(rest[1].pos, pPlay, k); bow.position.y += lift;
    bow.quaternion.slerpQuaternions(rest[1].quat, qPlay, k);
  }

  function update(now) {
    if (state === 'idle') return;
    camera.updateMatrixWorld();
    camera.getWorldQuaternion(camQ); camera.getWorldPosition(camP);
    const T = (now - t0) / 1000;
    let reach = 0, held = 0, stroke = 0.5, sway = 0;
    if (state === 'in') {
      reach = easeInOut(clamp01(T / 1.4));
      held = easeInOut(clamp01((T - 1.5) / 1.7));
      if (T > 3.4) { state = 'playing'; music.play(); done?.(); }
    } else if (state === 'playing') {
      reach = 1; held = 1;
      const b = music.bow();
      stroke = b.dir === 0 ? 0.5 : (b.dir > 0 ? b.progress : 1 - b.progress);
      // the gentle sway of someone playing
      sway = Math.sin(now / 1000 * 0.9) * 0.025;           // the gentle sway of someone playing
    } else if (state === 'out') {
      held = 1 - easeInOut(clamp01(T / 1.3));
      reach = 1 - easeInOut(clamp01((T - 1.2) / 0.9));
      if (T > 2.2) {
        state = 'idle';
        for (const h of hands) h.visible = false;
        violin.position.copy(rest[0].pos); violin.quaternion.copy(rest[0].quat);
        bow.position.copy(rest[1].pos); bow.quaternion.copy(rest[1].quat);
        done?.();
        return;
      }
    }
    poseHeld(held, stroke, sway);
    // the right hand holds the bow just above its frog, fingers round the stick
    rightGrip.pos = bowAxis.clone().multiplyScalar(0.05).add(bowUp.clone().multiplyScalar(0.03));
    rightGrip.fingers = bowUp.clone().negate().add(bowAxis.clone().multiplyScalar(0.3)).normalize();
    rightGrip.back = new THREE.Vector3().crossVectors(bowAxis, bowUp).normalize().negate();
    const grips = [[violin, leftGrip], [bow, rightGrip]];
    hands.forEach((h, i) => {
      const [obj, grip] = grips[i];
      handPose(i, obj.position, obj.quaternion, grip, tmpP, tmpQ);
      // from off-screen to the grip
      const offP = away[i].clone().applyQuaternion(camQ).add(camP);
      const offQ = camQ.clone().multiply(frameRotation(V(0, 0, -1), V(0, 1, 0), V(0, 0.35, -1).normalize(), V(0, 1, 0.35).normalize()));
      h.position.lerpVectors(offP, tmpP, reach);
      h.quaternion.slerpQuaternions(offQ, tmpQ, reach);
      h.visible = reach > 0.001;
    });
    // during the reach, glance down at the violin, then up to the fire as it is lifted
    if (state === 'in') {
      const toV = rest[0].pos.clone().sub(camP);
      const yawTo = Math.atan2(-toV.x, -toV.z), pitchTo = Math.atan2(toV.y, Math.hypot(toV.x, toV.z));
      const g = Math.sin(Math.PI * clamp01(T / 2.9)) * 0.75;
      look.yaw = Math.atan2(Math.sin(yawTo - view.yaw), Math.cos(yawTo - view.yaw)) * g;
      look.pitch = (pitchTo - view.pitch) * g;
    } else if (state === 'out') {
      look.yaw *= 0.9; look.pitch *= 0.9;
    }
  }

  return {
    get active() { return state !== 'idle'; },
    get playing() { return state === 'playing'; },
    start() {
      if (state !== 'idle') return Promise.resolve();
      state = 'in'; t0 = performance.now();
      return new Promise((r) => { done = r; });
    },
    stop() {
      if (state === 'idle') return Promise.resolve();
      music.stop();
      state = 'out'; t0 = performance.now();
      return new Promise((r) => { done = r; });
    },
    update,
  };
}
