// Playing something: here, the violin on the settee.
//
// Seated on the settee facing the fire, the violin and its bow are taken up (they leave the
// cushion) and the music plays; leaving lays them back where they were. The music is a recording
// (room.performance.audio, e.g. public/audio/violin.mp3) when there is one, with a synthesised air as
// a stand-in when there is not.
import * as THREE from 'three/webgpu';
import { createViolin } from './music.js';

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

function recording(url) {
  // a looping recording, faded in and out
  const el = new Audio();
  el.src = url; el.loop = true; el.preload = 'none'; el.volume = 0;   // fetched only when first played
  let ok = true, fade = 0;
  el.addEventListener('error', () => { ok = false; });
  const ramp = (to, ms) => {
    clearInterval(fade);
    const from = el.volume, t0 = performance.now();
    fade = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      el.volume = from + (to - from) * k;
      if (k >= 1) { clearInterval(fade); if (to === 0) el.pause(); }
    }, 30);
  };
  return {
    el,
    get ok() { return ok; },
    async play() { try { await el.play(); ramp(0.85, 1200); return true; } catch { return false; } },
    stop() { ramp(0, 900); },
    // Browsers only let sound start in answer to a press. The press comes seconds before one is
    // seated, so start (silently) and pause at once while the press is still fresh.
    prime() { el.muted = true; el.play().then(() => { el.pause(); el.muted = false; }).catch(() => { el.muted = false; }); },
  };
}

export function createPerformance({ root, names, base = '' }) {
  const violin = pivoted(root.getObjectByName(names.instrument));
  const bow = pivoted(root.getObjectByName(names.bow));
  if (!violin || !bow) { console.warn('[performance] missing objects'); return null; }
  const rec = names.audio ? recording(`${base}${names.audio}`) : null;
  const synth = createViolin();
  let state = 'idle', using = null;

  return {
    get active() { return state !== 'idle'; },
    get playing() { return state === 'playing'; },
    prime() { rec?.prime(); },
    async start() {
      if (state !== 'idle') return;
      state = 'playing';
      violin.visible = bow.visible = false;            // taken up off the cushion
      if (rec && rec.ok && await rec.play()) { using = rec; return; }
      if (rec && rec.ok && !navigator.userActivation?.hasBeenActive) {
        // a browser plays nothing until the page has been touched: begin at the first touch or key
        using = rec;
        const go = () => {
          removeEventListener('pointerdown', go, true); removeEventListener('keydown', go, true);
          if (state === 'playing' && using === rec) rec.play();
        };
        addEventListener('pointerdown', go, true); addEventListener('keydown', go, true);
        return;
      }
      synth.play(); using = synth;
    },
    async stop() {
      if (state === 'idle') return;
      using?.stop();
      using = null;
      state = 'idle';
      await new Promise((r) => setTimeout(r, 400));
      violin.visible = bow.visible = true;             // and laid back
    },
    update() {},
  };
}
