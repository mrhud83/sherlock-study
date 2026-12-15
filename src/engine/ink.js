// Pen-and-ink rendering for the study.
//
//  * createInkMaterial(): unlit node material. Baked light x surface tone picks a hatching
//    density. Hatching is built from hand-drawn pen strokes: short, broken dashes that wander,
//    bend and taper, laid in world space on the surface's dominant plane but always spaced a
//    few *pixels* apart (two power-of-two spacings cross-faded), so it neither shimmers nor
//    turns to moire at a distance. Light tones get sparse, gappy strokes; darker tones add
//    crossing layers; the darkest are densely crossed but never solid. Patterns and decals are inked on top. The fire is
//    the only colour: flat cel-shaded bands that hop between stop-motion poses.
//  * createInkPipeline(): post pass that draws outlines wherever depth, surface orientation
//    or material changes, then lays paper grain over everything.
//
// Per-face data comes from the GLB colour attribute: (albedo, pattern / 32, emit, 1).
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
export const PAPER = linear('#f2ece0');
export const INK = linear('#1d1915');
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
    const isBook = is(PAT.BOOK);
    const bookVar = ink.z;                                    // each volume's own number, 0..1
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
    // in an engraving a thing's own colour counts for more than the light on it: white marble stays
    // white in the shade of the mantel, so lift the tone curve for pale stuff (indoors)
    // round the hearth the plate leaves the marble bare and the firebox bright with the fire: pale stone
    // within a metre or so of the fire, and the sooty back of the grate, take the fire's light
    const fireDist = length(positionWorld.sub(inkParams.firePos));
    const hearthGlow = smoothstep(1.25, 0.7, fireDist).mul(smoothstep(0.86, 0.92, albedo)).mul(ink.w).mul(dimIn.oneMinus()).toVar();
    const fireboxLit = smoothstep(0.75, 0.35, fireDist).mul(select(is(PAT.SOOT), 1.0, 0.0)).mul(ink.w).toVar();
    // the lamps and the fire light the lower room; above, the tall walls fall away into shadow toward
    // a dark ceiling, as in the plate (indoors only)
    const gloom = smoothstep(2.4, 6.2, positionWorld.y).pow(0.8).mul(0.62).mul(ink.w);
    const shade = mix(mix(shade0, shade0.sqrt(), smoothstep(0.72, 0.95, albedo).mul(inkParams.paleKeep).mul(ink.w)), float(1), hearthGlow.mul(0.6))
      .mul(gloom.oneMinus());
    // indoors, the light of lamps and fire at table height fades toward the high ceiling: the upper
    // walls and ceiling sink into hatching (positionWorld.y is height in metres)
    const falloff = mix(float(1), float(1).sub(smoothstep(2.2, 7.0, positionWorld.y).mul(0.45)), ink.w);
    // books: each its own leather, and the light on them pressed a little harder, so the pools of
    // lamp- and firelight and the shadow under each shelf read across the rows
    // Books are shaded by the lights themselves: each lamp's light falls off with distance and turns
    // away from spines that face away from it, so the rows brighten toward a lamp and sink into
    // hatching away from it; each volume has its own leather and sits a little further back or forward.
    const bookLit = (L) => {
      const to = L.xyz.sub(positionWorld);
      const lam = dot(normalWorld, normalize(to)).mul(0.85).add(0.15).max(0);
      return L.w.mul(lam).div(dot(to, to).add(0.25));
    };
    const fireB = bookLit(inkParams.bookLight3).mul(fireWave.mul(inkParams.fireFlicker).mul(0.8).add(1.0));
    const bookL = bookLit(inkParams.bookLight0).add(bookLit(inkParams.bookLight1)).add(bookLit(inkParams.bookLight2)).mul(dimIn.oneMinus()).add(fireB);
    const bookShade = clamp(bookL.mul(exposure).add(shade.mul(0.2)), 0, 0.92).pow(1.25);
    const bookTone = select(isBook, hash(bookVar.mul(911).add(7)).mul(0.7).add(0.6), float(1));
    const value = albedo.mul(bookTone).min(1).mul(select(isBook, bookShade, shade)).mul(falloff).toVar();
    // the rug is lit by the fire: pale on the hearth side, sinking into shadow across the room
    const rugFire = smoothstep(4.2, 1.2, fireDist);
    value.assign(select(is(PAT.RUG), value.mul(rugFire.mul(0.55).add(0.72)).min(1), value));
    // the sky dome: drawn by direction, not position — darkest overhead, paler toward the
    // horizon, and a glow of pale paper round the moon
    const isSky = is(PAT.SKY);
    const sdir = normalize(positionWorld.sub(cameraPosition));
    const elev = asin(clamp(sdir.y, -1, 1));
    const azim = atan(sdir.x, sdir.z);
    const glow = smoothstep(0.82, 0.997, dot(sdir, inkParams.moonDir.normalize()));
    const skyTone = mix(inkParams.skyHorizon, inkParams.skyZenith, smoothstep(0.0, 0.7, elev)).add(glow.mul(inkParams.moonGlow));
    value.assign(select(isSky, clamp(skyTone, 0, 1), value));
    value.assign(select(is(PAT.SOOT), mix(float(0.02), float(0.26).mul(fireWave.mul(0.12).add(1)), fireboxLit), value));
    // labelled art (spines, pictures, signs) keeps its own drawing legible: hatch it lightly
    // Nothing goes solid black. As in Gorey's plates, the darkest things are the most densely crossed
    // lines, with paper still showing between them; black stuff (ebony, soot) is only a little denser.
    const deepest = mix(float(0.905), float(0.94), smoothstep(0.16, 0.04, albedo));
    const dark = clamp(float(0.94).sub(value).div(0.86), 0, 1).min(deepest).mul(select(is(PAT.ATLAS), 0.45, 1.0)).toVar();

    // ---- hatch plane: world coordinates on the dominant axis of the surface normal
    const n = normalWorld.abs();
    const p = positionWorld;
    const isY = n.y.greaterThan(max(n.x, n.z));
    const isX = n.x.greaterThan(n.z);
    const q = select(isSky, vec2(azim, elev).mul(60.0), select(isY, p.xz, select(isX, p.zy, p.xy))).toVar();
    // metres per pixel, and the stroke spacing that keeps pen lines ~strokePx apart
    const fp = max(length(fwidth(q)).mul(0.7071), 1e-5).toVar();
    const BASE = 0.003;
    // the rug is shaded with a finer pen than the rest, as the plate does it
    const lvl = log2(fp.mul(inkParams.strokePx).mul(select(is(PAT.RUG), 0.75, 1.0)).div(BASE)).max(0);
    const l0 = floor(lvl);
    const fade = smoothstep(0.0, 1.0, fract(lvl));
    const sp0 = exp2(l0).mul(BASE);
    const sp1 = sp0.mul(2);

    // primary strokes run along the floorboards on floors and horizontally elsewhere, with a
    // slight per-material tilt so neighbouring surfaces don't line up like a machine drew them
    const tilt = hash(albedo.mul(997).add(pid.mul(31)).add(64)).sub(0.5).mul(0.22);
    // a book's spine is hatched along its length or across it, each a little askew of the next
    const bookUp = isBook.and(isY.not()).and(bookVar.lessThan(0.55));
    const bookTilt = hash(bookVar.mul(577).add(3)).sub(0.5).mul(0.3);
    // walls, panelling and the sides of furniture are engraved upright, as in the plate; floors and
    // table tops along their boards; books by their own rule
    const a0 = select(bookUp, float(Math.PI / 2).add(bookTilt),
      select(isY.and(isSky.not()), float(Math.PI / 2), select(isBook, float(0), float(Math.PI / 2))).add(select(isBook, bookTilt, tilt.mul(0.4))));
    const d0 = vec2(cos(a0), sin(a0));
    // as an engraver builds tone: along the form, then across at ~43 degrees, then nearly square to
    // the first (diamonds, never the triangles three 60-degree families make)
    const a1 = a0.add(0.75), a2 = a0.add(1.48);
    const d1 = vec2(cos(a1), sin(a1)), d2 = vec2(cos(a2), sin(a2));
    const half = vec2(d0.y.negate(), d0.x);

    // the pen takes over from the wash only in the deeper shadow: hd is that part of the shade, 0..1,
    // and with no wash at all (wash 0) it is the whole of it, as before
    const hd = mix(dark, clamp(dark.sub(inkParams.hatchFrom).div(inkParams.hatchFrom.oneMinus()), 0, 1).mul(0.94), inkParams.wash).toVar();
    const pres1 = smoothstep(0.03, 0.32, hd), pres2 = smoothstep(0.3, 0.56, hd);
    const pres3 = smoothstep(0.52, 0.76, hd), pres4 = smoothstep(0.72, 0.9, hd), pres5 = smoothstep(0.86, 0.94, hd);
    // the engraver's fine line: sparse in the light, closer in the shade, always thin
    const presE = inkParams.engrave.mul(smoothstep(0.06, 0.72, dark).mul(0.78).add(0.16)).mul(select(is(PAT.ATLAS), 0.3, 1.0));
    const hatchAt = (sp) => {
      const LE = strokes(q.add(half.mul(sp.mul(0.25))), d0, sp.mul(0.5), fp, presE, float(0.16), 6).mul(0.55);
      const L1 = strokes(q, d0, sp, fp, pres1, hd.mul(0.1).add(0.12), 1).mul(inkParams.hatchWeight);
      // in the deepest shadow the pen presses harder: strokes thicken, so it is dark but never solid
      const heavy = pres5.mul(0.9).add(1.0);
      const L2 = strokes(q, d1, sp.mul(1.07), fp, pres2, heavy.mul(0.14), 2);
      const L3 = strokes(q, d2, sp.mul(0.94), fp, pres3, heavy.mul(0.14), 3);
      const L4 = strokes(q.add(half.mul(sp.mul(0.5))), d0, sp, fp, pres4, heavy.mul(0.16), 4);
      // the deepest shadow: one more crossing, the other diagonal, still with paper between
      const a3 = a0.sub(0.75);
      const L5 = strokes(q, vec2(cos(a3), sin(a3)), sp.mul(1.03), fp, pres5, heavy.mul(0.15), 5);
      // floorboards take only the long strokes along the grain, never a cross-hatch: their shade is the wash's
      const w = inkParams.hatchWeight.mul(select(is(PAT.FLOOR), 0.0, 1.0));
      return LE.oneMinus().mul(L1.oneMinus()).mul(L2.mul(w).oneMinus()).mul(L3.mul(w).oneMinus()).mul(L4.mul(w).oneMinus()).mul(L5.mul(w).oneMinus()).oneMinus();
    };
    const hatch = mix(hatchAt(sp0), hatchAt(sp1), fade).toVar();

    // ---- patterns and decals (ink coverage 0..1)
    const rugPat = float(0);   // (the rug carries no stamped pattern: the plate shades it in etched line alone)
    const pat = texture(patterns, uv0.div(0.4)).x.oneMinus().mul(select(is(PAT.DAMASK), 1.0, 0.0))
      .add(texture(patterns, uv0.div(0.14)).y.oneMinus().mul(select(is(PAT.FLEUR), 0.9, 0.0)))
      .add(rugPat)
      .add(texture(patterns, uv0).w.oneMinus().mul(select(is(PAT.NOTE), 1.0, 0.0)));
    const d = texture(decals, uv0);
    const dec = d.x.oneMinus().mul(select(is(PAT.TREE), 1.0, 0.0))
      .add(d.y.oneMinus().mul(select(is(PAT.BOTANICAL), 1.0, 0.0)))
      .add(d.z.oneMinus().mul(select(is(PAT.BOX_FRONT), 1.0, 0.0)))
      .add(d.w.oneMinus().mul(select(is(PAT.BOX_TOP), 1.0, 0.0)));
    // floorboards: seams between 0.16 m boards, staggered butt joints, a few long grain strokes
    const fpu = max(length(fwidth(uv0)).mul(0.7071), 1e-5);
    const board = floor(uv0.x.div(0.16));
    const seam = rule(uv0.x, 0.16, fpu, 0.9);
    const joint = rule(uv0.y.add(hash(board.add(4096)).mul(2.4)), 2.4, fpu, 0.8);
    const grainQ = vec2(uv0.y, uv0.x.add(sin(uv0.y.mul(1.7).add(board.mul(3.7))).mul(0.01)));
    const grain = strokes(grainQ, vec2(1, 0), float(0.02), fpu, float(0.35), float(0.12), 7);
    const floorInk = max(max(seam, joint), grain.mul(0.85)).mul(select(is(PAT.FLOOR), 1.0, 0.0));
    const fringe = rule(uv0.x, 0.012, fpu, 1.0).mul(select(is(PAT.FRINGE), 1.0, 0.0));
    const art = texture(atlas, vec2(uv0.x, uv0.y.oneMinus())).x.oneMinus().mul(select(is(PAT.ATLAS), 1.0, 0.0));
    // brick: 75 mm courses with staggered perpends, fading to tone when they get too fine
    const course = floor(uv0.y.div(0.075));
    const bed = rule(uv0.y, 0.075, fpu, 0.7);
    const perp = rule(uv0.x.add(mod(course, 2).mul(0.1125)), 0.225, fpu, 0.7);
    const brick = max(bed, perp).mul(0.8).mul(select(is(PAT.BRICK), 1.0, 0.0));
    const extra = clamp(pat.add(dec).add(floorInk).add(fringe).add(art).add(brick), 0, 1);

    // raised bands across the spines (gilt on the dark ones, inked on the pale), and a label on some
    const spine = isBook.and(isY.not()).and(isX.not());
    const fv = uv0.y, fvw = max(fwidth(fv), 1e-4);
    const band = (c, w) => smoothstep(w, w.add(fvw), fv.sub(c).abs()).oneMinus();
    const banded = bookVar.greaterThan(0.12).and(bookVar.lessThan(0.6)).and(albedo.greaterThan(0.35));
    const bands = band(0.07, float(0.012)).add(band(0.115, float(0.008))).add(band(0.885, float(0.008))).add(band(0.93, float(0.012)))
      .add(select(hash(bookVar.mul(313)).greaterThan(0.45), band(0.76, float(0.04)).mul(0.8), float(0)))
      .min(1).mul(select(spine.and(banded), 1.0, 0.0));
    const coverage0 = hatch.oneMinus().mul(extra.oneMinus()).oneMinus();
    const coverage = max(coverage0, bands.mul(0.6));
    // the wash: deeper where the shade is, uneven as pigment settles (two scales of granulation),
    // laid on the paper under the ink
    const gq = positionWorld.mul(9.0);
    const gran = mx_noise_float(gq).mul(0.6).add(mx_noise_float(gq.mul(4.3)).mul(0.4));
    const keepsLight = is(PAT.PAPER).or(is(PAT.GLOW)).or(is(PAT.FLAME)).or(isSky);
    const wBase = inkParams.washBase.mul(hearthGlow.mul(-0.85).add(1)).mul(fireboxLit.mul(-0.7).add(1));
    const washDark = mix(dark, dark.mul(wBase.oneMinus()).add(wBase), select(keepsLight, 0.0, 1.0));
    const washAmt = clamp(washDark.mul(inkParams.wash).mul(gran.mul(inkParams.washGrain).add(1)), 0, 1)
      .mul(select(is(PAT.ATLAS), 0.5, 1.0));
    const washed = mix(color(PAPER), color(PAPER).mul(inkParams.washTint), washAmt.pow(0.9)).toVar();
    // black things (the cat, the raven, iron, ebony) are laid in nearly solid, as the engraver inks a
    // silhouette: only a breath of paper shows through where the light is on them
    const inky = smoothstep(0.12, 0.035, albedo).mul(select(keepsLight.or(is(PAT.ATLAS)), 0.0, 1.0)).mul(fireboxLit.oneMinus());
    washed.assign(mix(washed, color(INK).mul(shade.mul(0.45).add(1.0)), inky.mul(0.97)));
    let col = mix(washed, color(INK), coverage);

    // ---- the fire, drawn: bright paper, with fine wavering lines running up each tongue that crowd
    // toward its tip (the white-hot heart is left bare), redrawn with each stop-motion frame
    const ft = fk;
    const fx = wpos.x.add(wpos.z.mul(0.6));
    const fw = fx.div(0.0072).add(sin(fh.mul(36.0).sub(ftime.mul(4.0)).add(fx.mul(55.0))).mul(0.6))
      .add(sin(fh.mul(91.0).sub(ftime.mul(9.0))).mul(0.18));
    const fLine = rule(fw, 1.0, max(fwidth(fw), 1e-4), 0.55);
    const fireInk = fLine.mul(smoothstep(0.12, 0.55, ft)).mul(0.9);
    col = select(is(PAT.FLAME), mix(color(FIRE_PAPER), color(INK), fireInk), col);
    // paper and lamp-glass keep their own light, until the lamps go out (indoors)
    col = select(is(PAT.PAPER), mix(color(PAPER), col, dimIn), col);
    col = select(is(PAT.GLOW), mix(mix(color(PAPER), vec3(1.0, 0.93, 0.78), 0.35), col, dimIn), col);
    col = mix(col, color(PAPER), fogAmount().mul(select(isSky, 0.0, 1.0)));
    // the letter on the desk: the game's landing page, exactly as the page itself will look
    if (letter) col = select(is(PAT.LETTER), texture(letter, vec2(uv0.x, uv0.y.oneMinus())).xyz.mul(dimIn.mul(-0.55).add(1)), col);
    // the projected drawing, where the surface lies in its box and faces its camera
    {
      const ep = inkParams.etchVP.mul(vec4(positionWorld, 1));
      const en = ep.xy.div(ep.w);
      const R = inkParams.etchRect;
      const eu = en.x.mul(0.5).add(0.5).sub(R.x).div(R.z), ev = en.y.mul(-0.5).add(0.5).sub(R.y).div(R.w);
      const inR = stepE(0, eu).mul(stepE(eu, 1)).mul(stepE(0, ev)).mul(stepE(ev, 1)).mul(stepE(0, ep.w));
      const pw = positionWorld, mn = inkParams.etchMin, mx = inkParams.etchMax;
      const inB = stepE(mn.x, pw.x).mul(stepE(pw.x, mx.x)).mul(stepE(mn.y, pw.y)).mul(stepE(pw.y, mx.y)).mul(stepE(mn.z, pw.z)).mul(stepE(pw.z, mx.z));
      const faces = smoothstep(0.02, 0.2, dot(normalWorld, normalize(inkParams.etchPos.sub(pw))));
      const k = inR.mul(inB).mul(faces).mul(inkParams.etchOn);
      col = mix(col, texture(etchTexture, vec2(eu, ev.oneMinus())).xyz, k);
    }
    const v = inkParams.view;
    const dbg = select(v.equal(1), vec3(value), select(v.equal(2), vec3(hatch),
      select(v.equal(3), vec3(pat.add(dec)), select(v.equal(4), vec3(floorInk),
      // 5: inside glow box 0 (a mask, for look tests); 6: the view-space normal
      select(v.equal(5), vec3(glowBox0()), select(v.equal(6), normalView.mul(0.5).add(0.5), col))))));
    return vec4(dbg, 1);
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
  scenePass.setMRT(mrt({ output, normal: packNormalToRGB(normalView), ids: vec4(inkAttr.x, idPat, fogAmount(), glowMask()) }));
  const colorTex = scenePass.getTextureNode('output');
  const normalTex = scenePass.getTextureNode('normal');
  const idsTex = scenePass.getTextureNode('ids');
  const depthTex = scenePass.getTextureNode('depth');
  const lineWidth = uniform(1.0);

  const debug = uniform(0);   // 0 final, 1 colour, 2 edges, 3 normals, 4 ids
  pipeline.outputNode = Fn(() => {
    const uvc = screenUV;
    // a slow wobble so outlines look drawn, not ruled
    // two scales: a slow drift of the hand, and a finer tremor of the nib
    const wob = vec2(sin(uvc.y.mul(83.0).add(uvc.x.mul(7.0))), sin(uvc.x.mul(71.0).add(uvc.y.mul(5.0)))).mul(0.22)
      .add(vec2(sin(uvc.y.mul(410.0).add(uvc.x.mul(37.0))), sin(uvc.x.mul(380.0).add(uvc.y.mul(29.0)))).mul(0.08));
    const px = vec2(1).div(screenSize).mul(lineWidth);
    const at = (o) => uvc.add(o.add(wob).mul(px));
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
    const idDiff = (o) => length(idsTex.sample(at(o)).xy.sub(idC));
    const eIds = smoothstep(0.015, 0.04, max(max(idDiff(vec2(1, 0)), idDiff(vec2(-1, 0))), max(idDiff(vec2(0, 1)), idDiff(vec2(0, -1)))));

    // flames are drawn with a fine line, not a heavy outline
    const flameHere = abs(idC.y.sub(PAT.FLAME / 32)).lessThan(0.008);
    const edge = max(max(eDepth, eNormal), eIds).mul(idsTex.sample(uvc).z.oneMinus()).mul(select(flameHere, 0.3, 1.0));
    const base = colorTex.sample(uvc).xyz;
    // pen pressure: the outline swells and thins along its length, and now and then the nib lifts
    // and leaves a hair of a gap, as a drawn line does
    const pq = vec3(uvc.mul(screenSize).div(38.0), 0.0);
    const press = mx_noise_float(pq).mul(0.5).add(0.5);
    const lift = smoothstep(0.80, 0.86, mx_noise_float(pq.mul(2.7).add(vec3(5.1, 1.3, 0))).mul(0.5).add(0.5));
    // Leave fine interior creases light and give silhouettes a firmer nib.
    const pressure = press.mul(0.38).add(0.48).add(eDepth.mul(0.34));
    const inked = mix(base, color(INK), edge.mul(pressure).mul(lift.mul(0.7).oneMinus()).min(1).mul(0.9));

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
      const RINGS = [[1.5, 0.0, 10], [3.0, 0.6, 10], [5.5, 0.4, 12]];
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
