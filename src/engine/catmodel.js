// The cat, as a real rigged and animated model ("Somali Cat Animated ver 1.2" by DreamNoms, CC BY 4.0,
// https://sketchfab.com/3d-models/somali-cat-animated-ver-12-e185c3fd92b64c32b4515a32b29252fc),
// drawn in ink as a black cat: solid black fur, pale eyes with black pupils, pale whiskers.
//
// Its own clips carry the everyday motion (Idle, WalkClean, SitDown, SittingIdle, StandUp); what it
// lacks (the arched back, the stretch, the phases of a jump, turning the head to look) is laid over
// the clip by bending its bones about the cat's own axes, so it fits whatever the clip is doing.
import * as THREE from 'three/webgpu';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';

const LENGTH = 0.30;         // nose-of-skull to the root of the tail, metres: a grown cat
const WALK_SPEED = 0.34;     // the speed (m/s) the walk clip is made for, so the feet do not slide

/** Builds the model for one cat. inked(geometry, albedo, pat) gives a geometry its ink colour. */
export function createCatModel(gltf, material, { inked, FUR, PAT }) {
  const root = clone(gltf.scene);
  const holder = new THREE.Group();          // feet on y = 0, facing +Z, the cat's own size
  const pivot = new THREE.Group();           // turned about the hips for a leap or a stretch
  holder.add(pivot); pivot.add(root);
  const meshes = [], pupilGuides = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (!o.isSkinnedMesh) { o.visible = false; return; }            // a stray helper cube
    const n = o.material.name;
    if (n === 'Glass') { o.visible = false; return; }               // the eyes' clear cover
    if (n === 'Pupils.001') { pupilGuides.push(o); o.visible = false; return; }
    const [albedo, pat] = n === 'Whiskers' ? [0.92, PAT.PLAIN]
      : [FUR, PAT.PLAIN];
    o.geometry = inked(o.geometry.clone(), albedo, pat);
    o.material = material;
    o.frustumCulled = false;
    o.castShadow = o.receiveShadow = false;
    meshes.push(o);
  });
  const bone = (name) => { const n = name.replace(/\./g, ''); let f = null; root.traverse((o) => { if (!f && o.isBone && o.name.replace(/\./g, '').startsWith(n)) f = o; }); return f; };
  const B = {
    root: bone('Root'), spine0: bone('LowerSpine'), spine1: bone('UpperSpine'), collar: bone('Collarbone'),
    neck: bone('Neck'), head: bone('Head'),
    armL: bone('UpperArm.L'), armR: bone('UpperArm.R'), thighL: bone('Thigh.L'), thighR: bone('Thigh.R'),
    tail0: bone('TailBase_'), tail1: bone('TailBaseMiddle'), tail2: bone('TailTipMiddle'),
    earL: bone('Ear.L'), earR: bone('Ear.R'),
    // (the paws and hind feet are bones of their own, off the root: they stay planted where they are
    // put, and the legs reach to them)
    spineRoot: bone('SpineRoot'), pawL: bone('Paw.L'), pawR: bone('Paw.R'), footL: bone('Foot.L'), footR: bone('Foot.R'),
  };
  const TAIL_THIN = 0.62;
  // ---- size and face her: forward from the tail root to the head, scaled to a grown cat, feet down
  const mixer = new THREE.AnimationMixer(root);
  const clips = Object.fromEntries(gltf.animations.map((c) => [c.name, c]));
  mixer.clipAction(clips.Idle).play(); mixer.update(0);
  root.updateMatrixWorld(true);
  const h = B.head.getWorldPosition(new THREE.Vector3()), t = B.tail0.getWorldPosition(new THREE.Vector3());
  const fwd = h.clone().sub(t); fwd.y = 0;
  root.rotation.y = Math.atan2(fwd.x, fwd.z) * -1 + root.rotation.y;   // turn her to face +Z
  root.updateMatrixWorld(true);
  const s = LENGTH / fwd.length();
  root.scale.multiplyScalar(s);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root, true);
  root.position.y -= box.min.y;
  const ctr = box.getCenter(new THREE.Vector3());
  root.position.x -= ctr.x; root.position.z -= ctr.z;
  // the hips, about which she tips up to leap
  root.updateMatrixWorld(true);
  const hip = B.spine0.getWorldPosition(new THREE.Vector3());
  pivot.position.copy(hip); root.position.sub(hip);
  // how high the paw and foot bones sit above the floor as she stands (their pads are below them)
  holder.updateMatrixWorld(true);
  const PAD = Math.min(...['pawL', 'pawR', 'footL', 'footR'].map(k => B[k].getWorldPosition(new THREE.Vector3()).y));
  // Locate each pupil from the skinned idle pose. Keep the socket black and
  // draw one almond and one tapered slit on the face, both following the skull.
  const almond = new THREE.Shape();
  almond.moveTo(-.012,0); almond.quadraticCurveTo(.001,.013,.012,.002);
  almond.quadraticCurveTo(.001,-.009,-.012,0);
  const slit = new THREE.Shape();
  slit.moveTo(0,.006); slit.quadraticCurveTo(.004,.001,.0005,-.004);
  slit.quadraticCurveTo(-.003,0,0,.006);
  const eyes = pupilGuides.map((guide,i) => {
    const point = new THREE.Box3().expandByObject(guide,true).getCenter(new THREE.Vector3());
    const lid = new THREE.Group();
    holder.add(lid); lid.position.copy(holder.worldToLocal(point)); lid.position.z += .006;
    lid.rotation.y = i === 0 ? .32 : -.32;
    for (const [shape,tone,depth] of [[almond,.93,0],[slit,.02,.0005]]) {
      const eye = new THREE.Mesh(inked(new THREE.ShapeGeometry(shape),tone,PAT.PLAIN),material);
      eye.position.z=depth; lid.add(eye); meshes.push(eye);
    }
    B.head.attach(lid);
    return {lid, height:lid.scale.y};
  });
  mixer.stopAllAction();

  // ---- the clips
  const act = {};
  for (const name of Object.keys(clips)) act[name] = mixer.clipAction(clips[name]);
  for (const k of ['SitDown', 'StandUp']) { act[k].setLoop(THREE.LoopOnce, 1); act[k].clampWhenFinished = true; }
  let cur = act.Idle; cur.play();
  let mode = 'stand', busy = 0;              // busy: seconds left of sitting down or getting up
  const fadeTo = (a, d = 0.25, scale = 1) => {
    if (a === cur) { a.timeScale = scale; return; }
    a.reset(); a.timeScale = scale; a.enabled = true; a.setEffectiveWeight(1); a.play();
    cur.crossFadeTo(a, d, false); cur = a;
  };
  // Keep the last sampled clip pose. The mixer may skip writing an unchanged
  // track, especially the planted paws throughout SittingIdle.
  const pose = [...new Set(Object.values(B).filter(Boolean))].map(bone => ({
    bone, position: bone.position.clone(), rotation: bone.quaternion.clone(), scale: bone.scale.clone(),
  }));
  const SITS = new Set(['sit', 'loaf', 'sleep', 'groom']);
  const AIR = new Set(['launch', 'reach', 'dive', 'land']);

  // ---- bending bones about the cat's own axes (in her holder's space: +Z forward, +Y up, +X left)
  const qp = new THREE.Quaternion(), qa = new THREE.Quaternion(), ax = new THREE.Vector3();
  const LEFT = new THREE.Vector3(1, 0, 0), UP = new THREE.Vector3(0, 1, 0);
  const holderQ = new THREE.Quaternion();
  function bend(b, axisH, ang) {
    if (!b || !ang) return;
    // the axis, from her holder's space into the bone's parent's space
    b.parent.getWorldQuaternion(qp);
    ax.copy(axisH).applyQuaternion(holderQ).applyQuaternion(qp.invert());
    b.quaternion.premultiply(qa.setFromAxisAngle(ax.normalize(), ang));
    b.updateMatrixWorld(true);
  }
  // moving a bone by (x, y, z) metres in her body's frame (+Z forward, +Y up), whatever its parent
  const bodyQ = new THREE.Quaternion(), wp = new THREE.Vector3(), wq = new THREE.Vector3(), dv = new THREE.Vector3();
  function shift(b, x, y, z) {
    if (!b) return;
    b.getWorldPosition(wp);
    wq.copy(wp).add(dv.set(x, y, z).applyQuaternion(bodyQ));
    b.parent.worldToLocal(wp); b.parent.worldToLocal(wq);
    b.position.add(wq.sub(wp));
    b.updateMatrixWorld(true);
  }
  // nose up about LEFT is a negative turn (+Z toward +Y about +X is -)
  const noseUp = (b, a) => bend(b, LEFT, -a);

  // eased amounts of each overlay
  const o = { arch: 0, crouch: 0, pitch: 0, arms: 0, legs: 0, tailUp: 0, stretch: 0 };
  const hp = new THREE.Vector3();
  const FLOOR_PAD = PAD;
  const ease = (k, v, dt, tau = 0.12) => { o[k] += (v - o[k]) * (1 - Math.exp(-dt / tau)); };

  function update(cat, dt) {
    const w = cat.want;
    // what clip: walking, standing about, or sitting (sitting down and getting up in between)
    const wantSit = SITS.has(w);
    if (AIR.has(w) || w === 'sitjump') { if (mode === 'sit') { mode = 'stand'; busy = 0; } fadeTo(act.Idle, 0.12); }
    else if (busy > 0) busy -= dt;
    else if (wantSit && mode === 'stand') { fadeTo(act.SitDown, 0.2, w === 'sitjump' ? 1.8 : 1); mode = 'sit'; busy = act.SitDown.getClip().duration / (w === 'sitjump' ? 1.8 : 1) - 0.15; }
    else if (!wantSit && mode === 'sit') { fadeTo(act.StandUp, 0.2, 1.8); mode = 'stand'; busy = act.StandUp.getClip().duration / 1.8 - 0.15; }
    else if (mode === 'sit') fadeTo(act.SittingIdle, 0.3);
    else if (w === 'walk' || w === 'trot' || cat.speed > 0.06) fadeTo(act.WalkClean, 0.2, THREE.MathUtils.clamp(cat.speed / WALK_SPEED, 0.5, 2.6));
    else fadeTo(act.Idle, 0.3);
    for (const p of pose) {
      p.bone.position.copy(p.position);
      p.bone.quaternion.copy(p.rotation);
      p.bone.scale.copy(p.scale);
    }
    mixer.update(dt);
    for (const p of pose) {
      p.position.copy(p.bone.position);
      p.rotation.copy(p.bone.quaternion);
      p.scale.copy(p.bone.scale);
    }

    // the overlays: the arch, a leap's tipping up and reaching, a stretch, the tail, the head
    // a jump, as a cat jumps: crouched on her haunches, she rears with the forepaws reaching up first,
    // springs off the hind legs stretched long toward the edge, and lands on her forefeet
    const leap = w === 'launch' ? 0.65 : w === 'reach' ? 0.45 : w === 'dive' ? 0.8 : 0;
    ease('arch', w === 'arch' ? 0.48 : 0, dt, 0.18);
    ease('crouch', w === 'sitjump' ? 1 : w === 'land' ? 0.85 : w === 'crouch' ? 0.85 : 0, dt, 0.1);
    ease('pitch', cat.flightPitch ?? (w === 'land' ? -0.12 : w === 'stretch' ? -0.28 : 0), dt, 0.08);
    ease('arms', leap, dt, 0.07);
    ease('legs', w === 'reach' ? 1 : w === 'dive' ? 0.25 : 0, dt, 0.14);
    ease('stretch', w === 'stretch' ? 1 : w === 'dive' ? 0.35 : 0, dt, 0.15);
    ease('tailUp', w === 'arch' ? 0.22 : (w === 'walk' || w === 'trot') ? 0.3 : leap ? -0.95 : 0, dt, 0.13);

    pivot.rotation.x = -o.pitch;                                    // (nose up about +X is negative)
    holder.updateMatrixWorld(true);
    holder.getWorldQuaternion(holderQ);
    pivot.getWorldQuaternion(bodyQ);
    // the arch: her back raised high on legs that straighten under it (the paws stay where they are),
    // humped in the middle (haunches and shoulders turned down from it), head up
    const a = o.arch;
    if (a > 0.001) {
      shift(B.spineRoot, 0, 0.085 * a, 0);
      noseUp(B.spine0, 0.2 * a); noseUp(B.spine1, -0.22 * a);
      noseUp(B.neck, 0.55 * a);
      // all four feet drawn in under her, close together, so the legs stand straight and tall
      shift(B.pawL, 0, 0, -0.035 * a); shift(B.pawR, 0, 0, -0.035 * a);
      shift(B.footL, 0, 0, 0.045 * a); shift(B.footR, 0, 0, 0.045 * a);
    }
    // crouched to spring: haunches down on folded hind legs, head up at where she is going
    // (a little lower, and the hind feet drawn forward under the hips so the legs fold under her,
    // not out behind)
    if (o.crouch > 0.001) { shift(B.spineRoot, 0, -0.048 * o.crouch, 0); shift(B.footL, 0, 0, 0.035 * o.crouch); shift(B.footR, 0, 0, 0.035 * o.crouch); noseUp(B.neck, 0.3 * o.crouch); }
    // Rotate the weighted upper limbs as well as the independently rigged paws.
    noseUp(B.armL, o.arms * 0.46); noseUp(B.armR, o.arms * 0.42);
    noseUp(B.thighL, -o.legs * 0.38); noseUp(B.thighR, -o.legs * 0.34);
    // forepaws reaching out along her body, ahead of her face; hind legs stretched out behind
    if (o.arms > 0.001) { shift(B.pawL, 0, -0.02 * o.arms, 0.12 * o.arms); shift(B.pawR, 0, -0.03 * o.arms, 0.1 * o.arms); noseUp(B.neck, -0.2 * o.arms); }
    if (o.legs > 0.001) { shift(B.footL, 0, 0.03 * o.legs, -0.11 * o.legs); shift(B.footR, 0, 0.035 * o.legs, -0.1 * o.legs); }
    // the stretch: forelegs laid out flat in front, chest low, rump up
    if (o.stretch > 0.001) { shift(B.pawL, 0, 0, 0.12 * o.stretch); shift(B.pawR, 0, 0, 0.11 * o.stretch); }
    // on the ground no paw goes below the surface she stands on (a nose-down stretch would sink them)
    if (!wantSit && cur !== act.StandUp && (!AIR.has(w) || w === 'land')) {
      holder.getWorldPosition(hp);
      for (const k of ['pawL', 'pawR', 'footL', 'footR']) {
        const bn = B[k]; if (!bn) continue;
        bn.getWorldPosition(wp);
        const under = hp.y + FLOOR_PAD - wp.y;
        if (under > 0) { wq.copy(wp); wq.y += under; bn.parent.worldToLocal(wp); bn.parent.worldToLocal(wq); bn.position.add(wq.sub(wp)); bn.updateMatrixWorld(true); }
      }
    }
    // the tail: up from its root, the tip turned back (a backward-pointing bone: up is "nose down")
    noseUp(B.tail0, -o.tailUp - (cat.tailTwitch ?? 0) * 0.12); noseUp(B.tail1, o.tailUp * 0.25); noseUp(B.tail2, o.tailUp * 0.3);
    // where she looks
    bend(B.head, UP, cat.look.yaw * 0.48);
    noseUp(B.head, -cat.look.pitch * 0.8);
    for (const {lid,height} of eyes) lid.scale.y = height * Math.max(.025,cat.eyeOpen ?? 1);
    // ears laid back when she is cross
    const eb = cat.ears?.back ?? 0;
    void eb;
    B.tail0.scale.x *= TAIL_THIN; B.tail0.scale.z *= TAIL_THIN;
    for (const [k, ang] of api.extra) noseUp(B[k], ang);        // (dev: try a bend by hand)
  }

  const api = { holder, meshes, update, extra: [], overlays: o, bones: B };
  return api;
}
