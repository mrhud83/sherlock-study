// Web-side atmosphere: golden-hour light shafts through the east window plus drifting dust.
// Both are TSL node materials, so they run on the WebGPU and the WebGL2 backends alike.
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, vec3, float, uv, time, positionWorld, smoothstep, exp, sin, mod,
  instancedBufferAttribute, length, max, min, Loop, cameraPosition, cameraNear, cameraFar,
  positionView, perspectiveDepthToViewZ, viewportDepthTexture, interleavedGradientNoise,
  screenCoordinate,
} from 'three/tsl';

// three.js space = Blender (x, z, -y). Sun travels west, slightly south, downward.
export const SUN_DIR = new THREE.Vector3(-0.86, -0.30, 0.36).normalize();
const SUN_COLOR = new THREE.Color(1.0, 0.70, 0.42);
// Window opening (Blender y 2.0-3.3, z 0.6-2.85) at the glass plane, in three.js space.
const WIN = { x: 5.06, y0: 0.6, y1: 2.85, z0: -3.3, z1: -2.0 };
const MULLION = [-2.67, -2.63];       // vertical glazing bar (three z)
const RAIL = [1.70, 1.75];            // meeting rail (three y)
const ROOM = { x: [0.15, 4.9], y: [0.05, 3.1], z: [-4.5, -0.1] };

const sunDir = vec3(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z);

const band = (v, a, b, s) => smoothstep(a, a.add(s), v).mul(float(1).sub(smoothstep(b.sub(s), b, v)));
// Shadow of a glazing bar: 1 outside [a, b], 0 inside, with soft edges.
const bar = (v, a, b, s) => float(1).sub(band(v, float(a).sub(s), float(b).add(s), s));

/** Light reaching point p through the window: 0..1, plus the distance travelled since the glass. */
const sunlight = Fn(([p]) => {
  const t = p.x.sub(WIN.x).div(SUN_DIR.x);           // distance along the ray back to the glass
  const q = p.sub(sunDir.mul(t));                     // where that ray crossed the window plane
  const soft = t.mul(0.012).add(0.015);               // penumbra widens with distance (atmospheric)
  const opening = band(q.y, float(WIN.y0), float(WIN.y1), soft)
    .mul(band(q.z, float(WIN.z0), float(WIN.z1), soft));
  const bars = bar(q.z, MULLION[0], MULLION[1], soft).mul(bar(q.y, RAIL[0], RAIL[1], soft));
  return opening.mul(bars).mul(smoothstep(0.0, 0.25, t));
});
const travelled = Fn(([p]) => p.x.sub(WIN.x).div(SUN_DIR.x));

export function createAtmosphere(scene, { quality = 1 } = {}) {
  const shaftStrength = uniform(0.075);   // scattered light per metre of beam
  const dustStrength = uniform(1.0);

  // ---- shaft: the window rectangle swept along the sun direction (an oblique prism).
  // Its back faces are rasterised with depth testing off; each pixel raymarches the part of
  // the view ray that is inside the prism and in front of the opaque scene depth.
  const L = 6.4;
  const corners = [[WIN.y0, WIN.z0], [WIN.y1, WIN.z0], [WIN.y1, WIN.z1], [WIN.y0, WIN.z1]];
  const verts = [];
  for (const [y, z] of corners) verts.push(new THREE.Vector3(WIN.x, y, z));
  for (const v of verts.slice(0, 4)) verts.push(v.clone().addScaledVector(SUN_DIR, L));
  const tris = [[0, 1, 2], [0, 2, 3], [4, 5, 6], [4, 6, 7]];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    tris.push([i, j, j + 4], [i, j + 4, i + 4]);
  }
  // Wind every triangle outward so BackSide means "far side of the prism".
  const centre = verts.reduce((a, v) => a.add(v), new THREE.Vector3()).divideScalar(verts.length);
  const idx = [];
  for (const [a, b, c] of tris) {
    const [A, B, C] = [verts[a], verts[b], verts[c]];
    const n = new THREE.Vector3().subVectors(B, A).cross(new THREE.Vector3().subVectors(C, A));
    const out = new THREE.Vector3().add(A).add(B).add(C).divideScalar(3).sub(centre);
    idx.push(...(n.dot(out) >= 0 ? [a, b, c] : [a, c, b]));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(verts);
  geo.setIndex(idx);

  const shaftMat = new THREE.MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
  });
  const STEPS = 20;
  shaftMat.colorNode = Fn(() => {
    const ro = cameraPosition;
    const toFrag = positionWorld.sub(ro);
    const fragLen = length(toFrag);
    const rd = toFrag.div(fragLen);
    // distance along this ray to the opaque surface already in the depth buffer
    const sceneZ = perspectiveDepthToViewZ(viewportDepthTexture(), cameraNear, cameraFar);
    const sceneLen = fragLen.mul(sceneZ.div(positionView.z));
    // (t, qy, qz) window-space coordinates are linear in world position, so the prism is a
    // box there: intersect the ray with three slabs.
    const toW = (v, isDir) => {
      const t = (isDir ? v.x : v.x.sub(WIN.x)).div(SUN_DIR.x);
      return vec3(t, v.y.sub(t.mul(SUN_DIR.y)), v.z.sub(t.mul(SUN_DIR.z)));
    };
    const o = toW(ro, false);
    const dv = toW(rd, true).add(1e-6);
    const s1 = vec3(0, WIN.y0, WIN.z0).sub(o).div(dv);
    const s2 = vec3(L, WIN.y1, WIN.z1).sub(o).div(dv);
    const sn = min(s1, s2), sf = max(s1, s2);
    const enter = max(max(sn.x, sn.y), max(sn.z, 0.0));
    const exit = min(min(sf.x, sf.y), min(sf.z, sceneLen));
    const ds = max(exit.sub(enter), 0.0).div(STEPS);
    const jitter = interleavedGradientNoise(screenCoordinate.xy);
    const acc = float(0).toVar();
    Loop(STEPS, ({ i }) => {
      const p = ro.add(rd.mul(enter.add(float(i).add(jitter).mul(ds))));
      const shimmer = sin(time.mul(0.6).add(p.y.mul(3.1)).add(p.z.mul(2.3))).mul(0.12).add(0.88);
      acc.addAssign(sunlight(p).mul(exp(travelled(p).mul(-0.32))).mul(shimmer));
    });
    return vec3(SUN_COLOR.r, SUN_COLOR.g, SUN_COLOR.b).mul(acc.mul(ds)).mul(shaftStrength);
  })();
  const shaft = new THREE.Mesh(geo, shaftMat);
  shaft.name = 'LightShaft';
  shaft.renderOrder = 10;
  scene.add(shaft);

  // ---- dust: instanced sprites, most seeded inside the beam, drifting and wrapping in the room
  const N = Math.round(1800 * quality);
  const seed = new Float32Array(N * 4);
  const rnd = (a, b) => a + Math.random() * (b - a);
  for (let i = 0; i < N; i++) {
    let x, y, z;
    if (i < N * 0.7) {
      const t = rnd(0.3, 5.5);
      x = WIN.x + SUN_DIR.x * t; y = rnd(WIN.y0, WIN.y1) + SUN_DIR.y * t; z = rnd(WIN.z0, WIN.z1) + SUN_DIR.z * t;
      y = Math.max(y, ROOM.y[0] + 0.05);
    } else {
      x = rnd(...ROOM.x); y = rnd(...ROOM.y); z = rnd(...ROOM.z);
    }
    seed.set([x, y, z, Math.random()], i * 4);
  }
  const attr = new THREE.InstancedBufferAttribute(seed, 4);
  const s = instancedBufferAttribute(attr, 'vec4');
  const ph = s.w.mul(6.2831);
  const tt = time.mul(0.05);
  const drift = vec3(
    sin(tt.mul(1.3).add(ph)).mul(0.08),
    tt.mul(s.w.mul(0.25).add(0.05)).negate(),          // slow settle downward
    sin(tt.mul(1.7).add(ph.mul(1.3))).mul(0.08),
  );
  const span = ROOM.y[1] - ROOM.y[0];
  const wp = s.xyz.add(drift).toVar();
  const dustPos = vec3(wp.x, mod(wp.y.sub(ROOM.y[0]), span).add(ROOM.y[0]), wp.z);

  const dustMat = new THREE.SpriteNodeMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  dustMat.positionNode = dustPos;
  dustMat.scaleNode = s.w.mul(0.006).add(0.004);
  const lit = sunlight(dustPos).mul(exp(travelled(dustPos).mul(-0.25))).add(0.025).toVarying();
  const twinkle = sin(time.mul(s.w.mul(2.0).add(0.5)).add(ph)).mul(0.35).add(0.65).toVarying();
  const disc = max(float(0), float(1).sub(length(uv().sub(0.5)).mul(2.0)));
  dustMat.colorNode = vec3(1.0, 0.86, 0.64).mul(lit).mul(twinkle).mul(disc.mul(disc)).mul(dustStrength).mul(0.9);
  const dust = new THREE.Sprite(dustMat);
  dust.count = N;
  dust.frustumCulled = false;
  dust.name = 'Dust';
  scene.add(dust);

  return { shaft, dust, shaftStrength, dustStrength };
}
