// Per-face data comes from the GLB colour attribute: (albedo, pattern / 32, emit, 1).
import { floorDrawing } from './floor-drawing.js';
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, uv, texture, vec2, vec3, vec4, float, color, uniform, positionWorld, normalWorld,
  positionLocal, fwidth, fract, abs, min, max, clamp, mix, smoothstep, select, sin, cos, floor, dot,
  time, mrt, output, normalView, packNormalToRGB, unpackRGBToNormal, pass, screenUV, screenSize,
  perspectiveDepthToViewZ, cameraNear, cameraFar, hash, length, log2, exp2,
  modelWorldMatrix, modelWorldMatrixInverse, cameraPosition, mod, normalize, asin, atan, positionView, step, If,
  mx_noise_float,
} from 'three/tsl';

export const PAT = {
  PLAIN: 0, DAMASK: 1, FLEUR: 2, RUG: 3, FLOOR: 4, BOOK: 5, FLAME: 6, PAPER: 7,
  TREE: 8, BOTANICAL: 9, BOX_FRONT: 10, BOX_TOP: 11, NOTE: 12, FRINGE: 13, GLOW: 14,
  ATLAS: 15, BRICK: 16, LETTER: 17, SKY: 18, SOOT: 19, GLASS: 20,
};
const linear = (hex) => new THREE.Color(hex);           // sRGB hex -> linear working colour
export const PAPER = linear('#f8f2e5');
export const INK = linear('#261f20');
const FIRE_PAPER = linear('#fff7e2');   // the fire is drawn, like everything else: bright paper and fine lines
const GLOW_HALO = PAPER;                // the outline glow is the paper's own cream, no new colour
const GLOW_RIM = PAPER;

export const inkParams = {
  // a drawing projected onto the room from a fixed camera (look tests: see setEtch)
  etchOn: uniform(0), etchVP: uniform(new THREE.Matrix4()), etchRect: uniform(new THREE.Vector4(0, 0, 1, 1)),
  etchPos: uniform(new THREE.Vector3()), etchMin: uniform(new THREE.Vector3(0, -100, 0)), etchMax: uniform(new THREE.Vector3(0, -100, 0)),
  exposure: uniform(1.15),       // baked light -> 0..1 shade
  outdoorExposure: uniform(1.0), // extra factor out of doors (below 1 for night)
  gamma: uniform(0.6),           // tone curve indoors: higher = deeper shadow, lit pools kept bright
  outdoorGamma: uniform(0.6),    // the same out of doors
  // the night sky: tone overhead, at the horizon, and in the moon's glow; the moon's direction
  skyZenith: uniform(0.16), skyHorizon: uniform(0.42), moonGlow: uniform(0.5),
  moonDir: uniform(new THREE.Vector3(0, 0.45, 0.89)),
  strokePx: uniform(4.0),        // target spacing between pen strokes, in render pixels
  fogNear: uniform(3.0), fogFar: uniform(70.0), fogMax: uniform(0.78), fogMin: uniform(0.12),
  view: uniform(0),              // debug: 0 final, 1 value, 2 hatch, 3 patterns, 4 floor
  // one small light drawn live (not baked): a candle lit when one comes to look at something
  lampPos: uniform(new THREE.Vector3(0, -100, 0)), lampPower: uniform(0),
  // the fire: its baked light on the room nearby wavers a little with the flames (0 = steady)
  firePos: uniform(new THREE.Vector3(0, -100, 0)), fireFlicker: uniform(0), firePower: uniform(0.22),
  // the lights the books are shaded by, drawn live (xyz position, w strength); the bake's own light
  // in a shelved alcove is too even to model rows of spines
  bookLight0: uniform(new THREE.Vector4(0, -100, 0, 0)), bookLight1: uniform(new THREE.Vector4(0, -100, 0, 0)),
  bookLight2: uniform(new THREE.Vector4(0, -100, 0, 0)), bookLight3: uniform(new THREE.Vector4(0, -100, 0, 0)),
  // the lamps put out (0 lit .. 1 out): indoors only the fire is left to light the room; out of
  // doors nothing changes
  dim: uniform(0),
  // a thing picked out with a soft glow round its outline (the first look round the room): whatever
  // is drawn inside either box (three.js axes) glows, at `glow` strength (0 none .. 1 full)
  glow: uniform(0),
  glowMin0: uniform(new THREE.Vector3(0, -100, 0)), glowMax0: uniform(new THREE.Vector3(0, -100, 0)),
  glowMin1: uniform(new THREE.Vector3(0, -100, 0)), glowMax1: uniform(new THREE.Vector3(0, -100, 0)),
  glowPx: uniform(1),             // the halo's reach scales with the device pixel ratio
  // ---- how the shade is laid down. Broad light and shadow go on as a wash (a warm grey watercolour,
  // a little granular, as pigment settles in the paper's tooth); the pen hatches only the deeper
  // shadow, over the wash; and a fine engraver's line runs over every surface, lightly, so things
  // read as drawn even where they are lit
  wash: uniform(0.35),            // 0 = all shade by hatching .. 1 = all by wash
  washTint: uniform(new THREE.Vector3(0.22, 0.2, 0.18)),   // the wash at its deepest, as a fraction of paper
  washGrain: uniform(0.16),       // granulation: how unevenly the pigment settles
  hatchFrom: uniform(0.15),       // the shade (0 lit .. 1 deepest) at which the pen starts to hatch
  hatchWeight: uniform(1.0),      // how heavy that hatching is
  engrave: uniform(1.0),         // the fine line over everything (0 none .. 1 dense)
  washBase: uniform(0.12),
  paleKeep: uniform(0.8),         // pale things (marble, paper, linen) hold their light, as an engraver leaves them        // even lit surfaces carry this much wash: the plate is toned, not bare paper
};

// ---- a drawing projected from a camera onto what lies in a box (a matte painting, in film terms)
const stepE = step;   // (the material code has a local `step` of its own)
const etchBlank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
etchBlank.needsUpdate = true;
let etchTexture = etchBlank;
/**
 * Project an image (a crop of a frame) onto the surfaces inside a box, from the camera it was drawn
 * from. Call before materials are made. cam: { pos, yaw, pitch, fov, aspect } in three.js units;
 * rect: [left, top, width, height] of the crop within the frame, 0..1; box: { min, max } (three.js).
 */
export function setEtch(tex, { cam, rect, box }) {
  etchTexture = tex;
  const c = new THREE.PerspectiveCamera(cam.fov, cam.aspect, 0.05, 100);
  c.position.set(...cam.pos); c.rotation.set(cam.pitch, cam.yaw, 0, 'YXZ');
  c.updateProjectionMatrix(); c.updateMatrixWorld(true);
  inkParams.etchVP.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
  inkParams.etchRect.value.set(...rect);
  inkParams.etchPos.value.copy(c.position);
  inkParams.etchMin.value.set(...box.min); inkParams.etchMax.value.set(...box.max);
  inkParams.etchOn.value = 1;
}

/** 1 inside glow box 0 whether or not anything glows (debug view 5). */
function glowBox0() {
  const p = positionWorld, mn = inkParams.glowMin0, mx = inkParams.glowMax0;
  return step(mn.x, p.x).mul(step(p.x, mx.x)).mul(step(mn.y, p.y)).mul(step(p.y, mx.y)).mul(step(mn.z, p.z)).mul(step(p.z, mx.z));
}
/** 1 where a surface lies inside one of the glow boxes, else 0. */
function glowMask() {
  const p = positionWorld;
  const inBox = (mn, mx) => step(mn.x, p.x).mul(step(p.x, mx.x)).mul(step(mn.y, p.y)).mul(step(p.y, mx.y)).mul(step(mn.z, p.z)).mul(step(p.z, mx.z));
  return max(inBox(inkParams.glowMin0, inkParams.glowMax0), inBox(inkParams.glowMin1, inkParams.glowMax1)).mul(step(0.001, inkParams.glow));
}


// ----------------------------------------------------------------------------- pen strokes
// hash() takes an unsigned seed, so keep the inputs positive
const h3 = (a, b, c) => hash(a.add(8192).mul(131.0).add(b.add(8192).mul(7.0)).add(c));

/**
 * One family of hand-drawn hatching: parallel strokes `spacing` metres apart along `dir`, each
 * broken into dashes that wander, bend and taper, about `wFrac` of the spacing wide.
 * `presence` (0..1) is the chance a dash gets drawn, so light tones read as sparse, broken lines.
 * `fp` is metres per render pixel; widths and antialiasing are worked out in pixels.
 */
function strokes(q, dir, spacing, fp, presence, wFrac, salt) {
  const perp = vec2(dir.y.negate(), dir.x);
  const c = dot(q, perp).div(spacing);
  const k = floor(c);
  const along = dot(q, dir);
  const segLen = spacing.mul(h3(k, float(0), float(salt)).mul(18).add(22));      // long, confident strokes
  const sc = along.div(segLen).add(h3(k, float(1), float(salt)));
  const seg = floor(sc);
  const t = fract(sc);
  const r1 = h3(k, seg, float(salt + 11));
  const r2 = h3(k, seg, float(salt + 23));
  const r3 = h3(k, seg, float(salt + 37));
  // a hand, not a ruler: each line sits a little off its place (so the spacing is uneven), each
  // dash leans a touch off true and bows, and along its length it drifts slowly and trembles finely.
  // The drift is three incommensurate waves with their own phase per line, so nothing repeats.
  const lane = h3(k, float(2), float(salt + 5)), ph = lane.mul(6.283);
  const u = along.div(spacing);
  const drift = sin(u.mul(0.105).add(ph)).mul(0.055)
    .add(sin(u.mul(0.29).add(ph.mul(2.3))).mul(0.03))
    .add(sin(u.mul(1.37).add(ph.mul(5.1))).mul(0.011));
  const bend = sin(t.mul(Math.PI)).mul(r3.sub(0.5)).mul(0.12);
  const lean = t.sub(0.5).mul(r3.sub(0.5).mul(0.16));
  const offset = lane.sub(0.5).mul(0.26).add(r2.sub(0.5).mul(0.06)).add(bend).add(lean).add(drift);
  const distPx = abs(c.sub(k).sub(0.5).sub(offset)).mul(spacing).div(fp);
  const spacingPx = spacing.div(fp);
  const taper = sin(t.mul(Math.PI)).max(0).pow(0.6);
  // pen pressure: a touch of ink pooled where the nib lands, swelling through the stroke, lifting off at the end
  const press = taper.mul(0.45).add(0.55).add(smoothstep(0.08, 0.0, t).mul(0.3));
  const wPx = spacingPx.mul(wFrac).mul(press).mul(r1.mul(0.4).add(0.8)).mul(lane.mul(0.3).add(0.85)).max(0.35);
  const ends = smoothstep(0.0, 0.05, t).mul(smoothstep(0.0, 0.05, t.oneMinus()));
  const drawn = select(r1.lessThan(presence), 1.0, 0.0);
  const line = smoothstep(wPx.sub(0.5), wPx.add(0.5), distPx).oneMinus();
  // where strokes crowd closer than ~2.5 px on screen (surfaces seen edge-on, like a road), draw
  // their average tone instead of the strokes themselves: no moire, no wavy interference
  const crowd = smoothstep(0.24, 0.42, fwidth(c));
  const avg = wPx.mul(2).div(spacingPx).min(1).mul(presence).mul(0.8);
  return mix(line.mul(drawn).mul(ends), avg, crowd);
}

/** A ruled line family (board seams, fringe) `widthPx` wide; fades to flat tone when too dense. */
function rule(coord, spacing, fp, widthPx) {
  const c = coord.div(spacing);
  const f = fract(c);
  const spPx = float(spacing).div(fp);
  const distPx = min(f, f.oneMinus()).mul(spacing).div(fp);
  const line = smoothstep(float(widthPx - 0.6), float(widthPx + 0.6), distPx).oneMinus();
  return mix(float(widthPx).div(spPx).min(1), line, smoothstep(2.5, 6.0, spPx));
}

/** London fog: out-of-doors surfaces (colour alpha 0) fade toward the paper with distance. */
export function fogAmount() {
  const outdoor = attribute('color', 'vec4').w.oneMinus();
  const dist = length(positionWorld.sub(cameraPosition));
  return outdoor.mul(smoothstep(inkParams.fogNear, inkParams.fogFar, dist).mul(inkParams.fogMax).add(inkParams.fogMin));
}

/**
 * The ink material. `lightmap` is the baked light (or null for unbaked things such as people and the
 * sky, which take `lightScale` as their light). `letter` is a colour texture drawn as-is on LETTER faces.
 */
export function createInkMaterial({ lightmap, lightScale = 1, patterns, decals, atlas, letter }) {
  const m = new THREE.MeshBasicNodeMaterial();
  const ink = attribute('color', 'vec4');
  const albedo = ink.x;
  const pid = floor(ink.y.mul(32).add(0.5));
  const is = (id) => pid.equal(id);
  const uv0 = uv(0);

  // ---- stop-motion fire. Positions are quantized in the GLB (local units are not metres), so
  // pose the flames in world space and map back.
  const ftime = time;                                       // the fire moves continuously, not in frames
  const wpos = modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz;
  const fh = uv0.x.max(0);                                  // metres above this flame's own base
  const fsize = uv0.y.max(0.01);                            // and the flame's height
  const fbase = wpos.y.sub(fh);
  // each flame sways on slow incommensurate waves, stretches and shrinks, and a ripple runs up it
  // that throws the tip about more than the root: a lick, not a lean
  const fk = fh.div(fsize).clamp(0, 1);
  const lean = sin(ftime.mul(1.7).add(wpos.x.mul(9.0)).add(wpos.z.mul(5.0))).mul(0.2)
    .add(sin(ftime.mul(2.9).add(wpos.z.mul(8.0))).mul(0.1));
  const stretch = sin(ftime.mul(3.3).add(wpos.x.mul(21.0)).add(wpos.z.mul(13.0))).mul(0.1)
    .add(sin(ftime.mul(5.3).add(wpos.x.mul(7.0))).mul(0.05)).add(1.0);
  const lick = sin(fh.mul(16.0).sub(ftime.mul(6.5)).add(wpos.x.mul(40.0))).mul(0.018).mul(fk.mul(fk));
  const posed = vec3(wpos.x.add(lean.mul(fh)).add(lick), fh.mul(stretch).add(fbase), wpos.z.add(lean.mul(fh).mul(0.4)));
  // the flame is cut into tongues that rise and break off: noise drifting upward, the cut climbing
  // with height, so the root is whole and the tips tear into licks
  const tq = vec3(wpos.x.add(wpos.z.mul(0.6)).mul(42.0), fh.mul(4.0).sub(ftime.mul(2.4)), wpos.z.mul(6.0));
  const tongue = mx_noise_float(tq).mul(0.85).add(mx_noise_float(tq.mul(2.1)).mul(0.15)).mul(0.5).add(0.5);
  const flameCut = tongue.add(0.56).sub(fk.pow(1.1).mul(1.05));
  m.positionNode = select(is(PAT.FLAME), modelWorldMatrixInverse.mul(vec4(posed, 1)).xyz, positionLocal);

  m.colorNode = Fn(() => {
    // ---- light and tone
    
    // the fire's light on what is near it wavers with the flames' own stop-motion frames
    // (strongest on what faces the fire and is near it: the hearth, the breast, the walls either side)
    const toFire = inkParams.firePos.sub(positionWorld);
    const fireNear = float(1).div(dot(toFire, toFire).mul(0.28).add(1.0));
    const fireFace = dot(normalWorld, normalize(toFire)).mul(0.7).add(0.3).max(0);
    // (it drifts smoothly and slowly, never jumping with the flames' frames)
    const ft_ = time.mul(2.7);
    const fireWave = sin(ft_.mul(2.93)).mul(0.5).add(sin(ft_.mul(1.71).add(1.1)).mul(0.3)).add(sin(ft_.mul(5.37).add(2.3)).mul(0.2));
    const dimIn = inkParams.dim.mul(ink.w);                   // lamps out (indoors only)
    const fireMod = fireWave.mul(fireNear).mul(fireFace).mul(inkParams.fireFlicker).mul(dimIn.mul(1.5).add(1)).mul(ink.w).add(1.0);
    const light0 = (lightmap ? texture(lightmap, uv(1)).x.mul(lightScale) : float(lightScale)).mul(fireMod);
    // with the lamps out, what is left is the part of the light the fire gave: strong on the hearth and
    // what faces it, falling away across the room (the bake's own shadows are kept)
    const fireShare = float(1.3).div(dot(toFire, toFire).mul(0.7).add(1.0)).min(1).mul(fireFace.mul(0.75).add(0.25));
    const light = mix(light0, light0.mul(fireShare).mul(fireWave.mul(0.12).add(1)), dimIn);
    // the live candle: falls off with distance, wraps a little round the form, indoors only
    const toLamp = inkParams.lampPos.sub(positionWorld);
    const lampD2 = dot(toLamp, toLamp);
    const lampLam = dot(normalWorld, normalize(toLamp)).mul(0.8).add(0.2).max(0);
    const lampAdd = inkParams.lampPower.mul(lampLam).div(lampD2.mul(4.0).add(0.06)).mul(ink.w).mul(dimIn.oneMinus());
    const outdoor = ink.w.oneMinus();
    const exposure = inkParams.exposure.mul(mix(float(1), inkParams.outdoorExposure, outdoor));
    // the fire as a live, warm source: it throws light out across the hearth, the rug and the fronts of
    // things that face it, falling away with distance and wavering with the flames (indoors only; the
    // bake keeps the shadows, this lifts what the fire can see)
    const fireAdd = inkParams.firePower.mul(fireFace.pow(1.5)).div(dot(toFire, toFire).mul(0.42).add(0.35))
      .mul(fireWave.mul(0.18).add(1)).mul(ink.w).mul(select(is(PAT.SOOT), 0.0, 1.0));
    const shade0 = clamp(light.add(lampAdd).add(fireAdd).mul(exposure), 0, 1).pow(mix(inkParams.gamma, inkParams.outdoorGamma, outdoor));
    // Leave the lit planes as bare stock. Only the lowest values take a flat
    // sweep of diluted ink. Black fur, iron and the grate take the full brush.
    const shadow = smoothstep(0.12, 0.26, shade0).oneMinus();
    const darkStock = mix(color(PAPER), color(0xada39a), shadow.mul(0.55));
    const silhouette = smoothstep(0.045, 0.17, albedo).oneMinus();
    let col = mix(darkStock, color(INK), silhouette);
    const night = mix(color(0x575362), color(0xb5a6a4), smoothstep(-0.1, 0.85, normalize(positionWorld.sub(cameraPosition)).y).oneMinus());
    col = select(is(PAT.SKY), night, col);
    col = mix(col, color(0x403941), dimIn.mul(fireShare.oneMinus()).mul(0.93));
    // Keep the artist's identifying marks on clues, the writing and portraits.
    const d = texture(decals, uv0);
    const drawing = select(is(PAT.BOX_FRONT), d.z, select(is(PAT.BOX_TOP), d.w,
      select(is(PAT.TREE), d.x, select(is(PAT.BOTANICAL), d.y, select(is(PAT.NOTE), texture(patterns, uv0).w, float(1))))));
    const printed = texture(atlas, vec2(uv0.x, uv0.y.oneMinus())).x;
    const mark = select(is(PAT.ATLAS), smoothstep(0.22, 0.62, printed), drawing);
    const floorUV = vec2(positionWorld.x.div(6.4), positionWorld.z.add(5.2).div(7.8));
    const floorMark = texture(floorDrawing, floorUV).x;
    const onFloor = is(PAT.FLOOR).or(is(PAT.RUG)).and(normalWorld.y.greaterThan(0.8))
      .and(positionWorld.y.abs().lessThan(0.045));
    col = mix(color(INK), col, select(onFloor, floorMark, mark));
    col = select(is(PAT.FLAME), color(0xffda98), col);
    col = select(is(PAT.GLOW), mix(color(0xffeed2),col,dimIn), col);
    if (letter) col = select(is(PAT.LETTER), texture(letter, vec2(uv0.x, uv0.y.oneMinus())).xyz, col);
    return vec4(col, 1);
  })();

  // glass is drawn as an engraver draws it: only its rim, where it turns away from the eye
  const facing = abs(dot(normalView, normalize(positionView).negate()));
  // candles and lamp flames go out with the lamps; the fire's own flames (near firePos) burn on
  const awayFromFire = length(wpos.sub(inkParams.firePos)).greaterThan(1.1);
  const snuffed = is(PAT.FLAME).and(awayFromFire).and(inkParams.dim.mul(ink.w).greaterThan(0.5));
  m.opacityNode = select(snuffed, float(0), select(is(PAT.GLASS), smoothstep(0.42, 0.22, facing),
    select(is(PAT.FLAME), step(0.5, flameCut), float(1))));
  m.alphaTest = 0.5;
  return m;
}

/** Paper colour for meshes without ink data (the sky outside the window). */
export function createPaperMaterial() {
  const m = new THREE.MeshBasicNodeMaterial();
  m.colorNode = color(PAPER);
  return m;
}

export function createInkPipeline(renderer, scene, camera) {
  const pipeline = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  // ids = (tone, pattern) from the per-face ink attribute, so wallpaper/plaster boundaries get a line
  // ids.z carries the fog, so outlines thin out into it along with everything else
  // (atlas art leaves its pattern id out, so a drawing straight on the plaster gets no border)
  const inkAttr = attribute('color', 'vec4');
  const idPat = select(floor(inkAttr.y.mul(32).add(0.5)).equal(PAT.ATLAS), float(0), inkAttr.y);
  // ids.w is the glow mask: what lies inside the glow boxes
  scenePass.setMRT(mrt({ output, normal: vec4(packNormalToRGB(normalView), mx_noise_float(positionWorld.mul(2.7)).mul(0.5).add(0.5)), ids: vec4(inkAttr.x, idPat, fogAmount(), glowMask()) }));
  const colorTex = scenePass.getTextureNode('output');
  const normalTex = scenePass.getTextureNode('normal');
  const idsTex = scenePass.getTextureNode('ids');
  const depthTex = scenePass.getTextureNode('depth');
  const lineWidth = uniform(1.0);

  const debug = uniform(0);   // 0 final, 1 colour, 2 edges, 3 normals, 4 ids
  pipeline.outputNode = Fn(() => {
    const uvc = screenUV;
    // Weight follows the subject as the camera turns; the stroke keeps its footing.
    const pressure = smoothstep(0.23, 0.76, normalTex.sample(uvc).w);
    const px = vec2(1).div(screenSize).mul(lineWidth).mul(pressure.mul(1.75).add(0.68));
    const at = (o) => uvc.add(o.mul(px));
    const invZ = (u) => float(-1).div(perspectiveDepthToViewZ(depthTex.sample(u).x, cameraNear, cameraFar));

    const iz = invZ(uvc);
    const izL = invZ(at(vec2(-1, 0))), izR = invZ(at(vec2(1, 0)));
    const izD = invZ(at(vec2(0, -1))), izU = invZ(at(vec2(0, 1)));
    // 1/z is linear across a plane on screen, so its Laplacian is ~0 except at edges and creases
    const lap = max(abs(izL.add(izR).sub(iz.mul(2))), abs(izD.add(izU).sub(iz.mul(2)))).div(iz);
    const eDepth = smoothstep(0.01, 0.035, lap);

    const nC = unpackRGBToNormal(normalTex.sample(uvc).xyz);
    const nDiff = (o) => dot(nC, unpackRGBToNormal(normalTex.sample(at(o)).xyz)).oneMinus();
    const eNormal = smoothstep(0.12, 0.35, max(max(nDiff(vec2(1, 0)), nDiff(vec2(-1, 0))), max(nDiff(vec2(0, 1)), nDiff(vec2(0, -1)))));

    const idC = idsTex.sample(uvc).xy;
    const facing = dot(nC,vec3(-0.45,0.78,0.42));
    const shadowSide = smoothstep(-0.18, 0.48, facing).oneMinus();
    const crease = smoothstep(0.52, 0.94, eNormal).mul(shadowSide).mul(pressure).mul(0.62);
    // Let the nib lift on the light side; keep the weight on the outer turn.
    const edge = max(eDepth, crease).mul(idsTex.sample(uvc).z.oneMinus());
    const base = colorTex.sample(uvc).xyz;
    const deposit = pressure.mul(0.66).add(0.34).mul(shadowSide.mul(0.36).add(0.64));
    const inked = mix(base, color(INK), edge.mul(deposit));

    // paper: fine grain plus soft mottling
    const pix = uvc.mul(screenSize);
    const grain = hash(floor(pix.x).add(floor(pix.y).mul(1931.0))).sub(0.5).mul(0.04);
    const mott = sin(uvc.x.mul(9.0).add(sin(uvc.y.mul(7.0)))).mul(sin(uvc.y.mul(11.0))).mul(0.012);
    // no paper grain on the letter's page, so it matches the live page laid over it exactly
    const isLetter = abs(idsTex.sample(uvc).y.sub(PAT.LETTER / 32)).lessThan(0.008);
    const grained = select(isLetter, inked, inked.mul(float(1).add(grain).add(mott)));

    // the glow: a soft lamplit halo spreading out round the outline of what is picked out, a fine gilt
    // line along the outline itself, and the thing a shade lighter, as if a lamp were held up to it
    // (only worked out while something glows: the branch is the same for every pixel, so it costs
    // nothing the rest of the time)
    const g = inkParams.glow;
    const final = grained.toVar();
    If(g.greaterThan(0.001), () => {
      const gpx = vec2(1).div(screenSize).mul(inkParams.glowPx);
      const maskAt = (o) => idsTex.sample(uvc.add(o.mul(gpx))).w;
      const mC = maskAt(vec2(0, 0));
      let halo = float(0), rim = float(0);
      const RINGS = [[1.5, 0.0, 6], [3.0, 0.6, 6], [5.5, 0.4, 8]];
      for (const [rad, wgt, n] of RINGS) {
        for (let k = 0; k < n; k++) {
          const a = (k / n + rad * 0.07) * Math.PI * 2;
          const s = maskAt(vec2(Math.cos(a) * rad, Math.sin(a) * rad));
          if (wgt === 0) rim = max(rim, s); else halo = halo.add(s.mul(wgt / n));
        }
      }
      const haloOut = clamp(halo.div(0.75), 0, 1).pow(0.8).mul(mC.oneMinus()).mul(g);
      const rimOut = rim.mul(mC.oneMinus()).mul(g);
      // only a thin glow hugging the outside of the outline: the thing itself is left as drawn
      const lit = mix(grained, color(GLOW_HALO), haloOut.mul(0.7)).toVar();
      final.assign(mix(lit, color(GLOW_RIM), rimOut.mul(0.95)));
    });
    const dbg = select(debug.equal(1), base,
      select(debug.equal(2), vec3(edge.oneMinus()),
        select(debug.equal(3), normalTex.sample(uvc).xyz,
          select(debug.equal(4), vec3(idsTex.sample(uvc).xy, 0), final))));
    return vec4(dbg, 1);
  })();

  return { pipeline, lineWidth, debug };
}
