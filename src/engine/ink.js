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
  modelWorldMatrix, modelWorldMatrixInverse, cameraPosition, mod, normalize, asin, atan, positionView,
} from 'three/tsl';

export const PAT = {
  PLAIN: 0, DAMASK: 1, FLEUR: 2, RUG: 3, FLOOR: 4, BOOK: 5, FLAME: 6, PAPER: 7,
  TREE: 8, BOTANICAL: 9, BOX_FRONT: 10, BOX_TOP: 11, NOTE: 12, FRINGE: 13, GLOW: 14,
  ATLAS: 15, BRICK: 16, LETTER: 17, SKY: 18, SOOT: 19, GLASS: 20,
};
const linear = (hex) => new THREE.Color(hex);           // sRGB hex -> linear working colour
export const PAPER = linear('#f2ece0');
export const INK = linear('#1d1915');
const FLAME_CORE = linear('#fbefc2');
const FLAME_MID = linear('#f3cf6b');
const FLAME_TIP = linear('#d9893a');
const FPS = 6;                    // stop-motion rate for the fire

export const inkParams = {
  exposure: uniform(1.15),       // baked light -> 0..1 shade
  outdoorExposure: uniform(1.0), // extra factor out of doors (below 1 for night)
  gamma: uniform(0.6),           // tone curve indoors: higher = deeper shadow, lit pools kept bright
  outdoorGamma: uniform(0.6),    // the same out of doors
  // the night sky: tone overhead, at the horizon, and in the moon's glow; the moon's direction
  skyZenith: uniform(0.16), skyHorizon: uniform(0.42), moonGlow: uniform(0.5),
  moonDir: uniform(new THREE.Vector3(0, 0.45, 0.89)),
  strokePx: uniform(3.0),        // target spacing between pen strokes, in render pixels
  fogNear: uniform(3.0), fogFar: uniform(70.0), fogMax: uniform(0.78), fogMin: uniform(0.12),
  view: uniform(0),              // debug: 0 final, 1 value, 2 hatch, 3 patterns, 4 floor
};

// ----------------------------------------------------------------------------- pen strokes
// hash() takes an unsigned seed, so keep the inputs positive
const h3 = (a, b, c) => hash(a.add(8192).mul(131.0).add(b.add(8192).mul(7.0)).add(c));

/** Smooth value noise in 2D (0..1). */
export function vnoise2(p) {
  const i = floor(p), f = fract(p);
  const u = f.mul(f).mul(f.mul(-2).add(3));
  const c = (dx, dy) => h3(i.x.add(dx), i.y.add(dy), float(3));
  return mix(mix(c(0, 0), c(1, 0), u.x), mix(c(0, 1), c(1, 1), u.x), u.y);
}
/** Smooth value noise in 3D (0..1), for gestural tone boundaries in world space. */
function vnoise3(p) {
  const i = floor(p), f = fract(p);
  const u = f.mul(f).mul(f.mul(-2).add(3));
  const c = (dx, dy, dz) => h3(i.x.add(dx), i.y.add(dy), i.z.add(dz).add(8192).mul(17.0));
  const z0 = mix(mix(c(0, 0, 0), c(1, 0, 0), u.x), mix(c(0, 1, 0), c(1, 1, 0), u.x), u.y);
  const z1 = mix(mix(c(0, 0, 1), c(1, 0, 1), u.x), mix(c(0, 1, 1), c(1, 1, 1), u.x), u.y);
  return mix(z0, z1, u.z);
}

/**
 * One family of hand-drawn hatching: parallel strokes `spacing` metres apart along `dir`, each
 * broken into dashes that wander, bend and taper, about `wFrac` of the spacing wide.
 * `presence` (0..1) is the chance a dash gets drawn, so light tones read as sparse, broken lines.
 * `fp` is metres per render pixel; widths and antialiasing are worked out in pixels.
 */
function strokes(q, dir, spacing, fp, presence, wFrac, salt, segMin = 22, segVar = 18) {
  const perp = vec2(dir.y.negate(), dir.x);
  const c = dot(q, perp).div(spacing);
  const k = floor(c);
  const along = dot(q, dir);
  const segLen = spacing.mul(h3(k, float(0), float(salt)).mul(segVar).add(segMin));
  const sc = along.div(segLen).add(h3(k, float(1), float(salt)));
  const seg = floor(sc);
  const t = fract(sc);
  const r1 = h3(k, seg, float(salt + 11));
  const r2 = h3(k, seg, float(salt + 23));
  const r3 = h3(k, seg, float(salt + 37));
  const bend = sin(t.mul(Math.PI)).mul(r3.sub(0.5)).mul(0.1);    // a slight bow, not a wobble
  const offset = r2.sub(0.5).mul(0.1).add(bend);                    // evenly ruled, as by a steady hand
  const distPx = abs(c.sub(k).sub(0.5).sub(offset)).mul(spacing).div(fp);
  const spacingPx = spacing.div(fp);
  const taper = sin(t.mul(Math.PI)).max(0).pow(0.6);
  // pen pressure: a touch of ink pooled where the nib lands, swelling through the stroke, lifting off at the end
  const press = taper.mul(0.45).add(0.55).add(smoothstep(0.08, 0.0, t).mul(0.3));
  const wPx = spacingPx.mul(wFrac).mul(press).mul(r1.mul(0.25).add(0.88)).max(0.35);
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
  const step = floor(time.mul(FPS));
  const wpos = modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz;
  const fh = uv0.x.max(0);                                  // metres above this flame's own base
  const fsize = uv0.y.max(0.01);                            // and the flame's height
  const fbase = wpos.y.sub(fh);
  const lean = sin(step.mul(2.39).add(wpos.x.mul(9.0)).add(wpos.z.mul(5.0))).mul(0.32)
    .add(sin(step.mul(1.13).add(wpos.z.mul(8.0))).mul(0.18));
  const stretch = sin(step.mul(3.1).add(wpos.x.mul(21.0)).add(wpos.z.mul(13.0))).mul(0.14).add(1.0);
  const posed = vec3(wpos.x.add(lean.mul(fh)), fh.mul(stretch).add(fbase), wpos.z.add(lean.mul(fh).mul(0.4)));
  m.positionNode = select(is(PAT.FLAME), modelWorldMatrixInverse.mul(vec4(posed, 1)).xyz, positionLocal);

  m.colorNode = Fn(() => {
    // ---- light and tone
    const light = lightmap ? texture(lightmap, uv(1)).x.mul(lightScale) : float(lightScale);
    const outdoor = ink.w.oneMinus();
    const exposure = inkParams.exposure.mul(mix(float(1), inkParams.outdoorExposure, outdoor));
    const shade = clamp(light.mul(exposure), 0, 1).pow(mix(inkParams.gamma, inkParams.outdoorGamma, outdoor));
    // indoors, the light of lamps and fire at table height fades toward the high ceiling: the upper
    // walls and ceiling sink into hatching (positionWorld.y is height in metres)
    const falloff = mix(float(1), float(1).sub(smoothstep(2.2, 7.0, positionWorld.y).mul(0.45)), ink.w);
    // out of doors at night, dark things are silhouettes against the snow: never lighter than their own
    // tone (thin branches would otherwise pick up the snow's light from the lightmap)
    const value = albedo.mul(shade).mul(falloff).min(mix(float(1), albedo.mul(0.5), outdoor.mul(smoothstep(0.4, 0.2, albedo)))).toVar();
    // the sky dome: drawn by direction, not position — darkest overhead, paler toward the
    // horizon, and a glow of pale paper round the moon
    const isSky = is(PAT.SKY);
    const sdir = normalize(positionWorld.sub(cameraPosition));
    const elev = asin(clamp(sdir.y, -1, 1));
    const azim = atan(sdir.x, sdir.z);
    const glow = smoothstep(0.82, 0.997, dot(sdir, inkParams.moonDir.normalize()));
    const skyTone = mix(inkParams.skyHorizon, inkParams.skyZenith, smoothstep(0.0, 0.7, elev)).add(glow.mul(inkParams.moonGlow));
    value.assign(select(isSky, clamp(skyTone, 0, 1), value));
    value.assign(select(is(PAT.SOOT), float(0.02), value));
    // ---- the drawing's tone, as Gorey and an engraver of the Obra Dinn sort would ink it: no
    // gradual shading but a few graphic bands. Lit things are bare paper, half-tone is a scatter of
    // short strokes, shadow is a field of fine close little lines, and the deepest dark goes solid.
    // The band edges wander (world-space noise), so the light falls in gestures, not gradients.
    const wob = vnoise3(positionWorld.mul(1.3)).sub(0.5).mul(0.1).add(vnoise3(positionWorld.mul(5.1)).sub(0.5).mul(0.035));
    const t = value.add(wob.mul(select(isSky, 0.4, 1.0))).toVar();
    const artK = select(is(PAT.ATLAS), 0.45, 1.0);
    const bandLight = smoothstep(0.62, 0.56, t).mul(artK);          // a few little strokes
    const bandMid = smoothstep(0.44, 0.39, t).mul(artK);            // close fine lines
    const bandCross = smoothstep(0.16, 0.11, t).mul(artK);          // a second family, at a shallow angle
    // only things that are black in themselves (coats, ebony, soot, the night wood) go solid
    const bandSolid = smoothstep(0.1, 0.07, mix(t, value, smoothstep(0.2, 0.1, albedo))).mul(smoothstep(0.2, 0.1, albedo)).mul(select(is(PAT.ATLAS), 0.0, 1.0));

    // ---- hatch plane: world coordinates on the dominant axis of the surface normal
    const n = normalWorld.abs();
    const p = positionWorld;
    const isY = n.y.greaterThan(max(n.x, n.z));
    const isX = n.x.greaterThan(n.z);
    // out of doors, level ground is hatched in lines radiating from the eye (log-polar), as one draws
    // a field running away: their spacing on screen hardly changes with distance, so they never
    // crowd into grey. The seam (atan2 at -x) lies behind the house, toward the west.
    const rel = p.xz.sub(cameraPosition.xz);
    const polar = vec2(atan(rel.y, rel.x).mul(14.0), log2(length(rel).max(0.05)).mul(9.7));
    const groundOut = isY.and(outdoor.greaterThan(0.5)).and(isSky.not());
    const q = select(isSky, vec2(azim, elev).mul(60.0), select(groundOut, polar, select(isY, p.xz, select(isX, p.zy, p.xy)))).toVar();
    // metres per pixel, and the stroke spacing that keeps pen lines ~strokePx apart
    const fp = max(length(fwidth(q)).mul(0.7071), 1e-5).toVar();
    const BASE = 0.003;
    const lvl = log2(fp.mul(inkParams.strokePx).div(BASE)).max(0);
    const l0 = floor(lvl);
    const fade = smoothstep(0.0, 1.0, fract(lvl));
    const sp0 = exp2(l0).mul(BASE);
    const sp1 = sp0.mul(2);

    // Gorey's direction: walls and upright things in close vertical lines, floors along the boards,
    // the night sky in long horizontals. A slight per-material tilt keeps it a hand, not a machine.
    const tilt = hash(albedo.mul(997).add(pid.mul(31)).add(64)).sub(0.5).mul(0.16);
    const a0 = select(isSky, float(0), float(Math.PI / 2)).add(select(groundOut, float(0), tilt));
    const d0 = vec2(cos(a0), sin(a0));
    const a1 = a0.add(0.42);       // close to the first: deeper shadow reads denser, never as a grid
    const d1 = vec2(cos(a1), sin(a1));

    const hatchAt = (sp) => {
      // half-tone: sparse, short, broken strokes, twice as far apart
      const L1 = strokes(q, d0, sp.mul(2.0), fp, bandLight.mul(0.55).add(bandMid.mul(0.45)), float(0.11), 1, 5, 9);
      // shadow: the field of fine little lines, close together
      const L2 = strokes(q.add(vec2(0.37, 0.11).mul(sp)), d0, sp, fp, bandMid.mul(0.97), float(0.15), 2, 7, 12);
      // deeper: a second family across, short and quick
      const L3 = strokes(q, d1, sp.mul(1.1), fp, bandCross.mul(0.85), float(0.16), 3, 6, 10);
      return L1.oneMinus().mul(L2.oneMinus()).mul(L3.oneMinus()).oneMinus().max(bandSolid);
    };
    const hatch = mix(hatchAt(sp0), hatchAt(sp1), fade).toVar();
    // the ornament (wallpaper, upholstery, rug, boards, brick) is drawn only where the light leaves
    // it: under a lamp it dissolves into bare paper, which is what keeps the plate abstract
    const ornament = smoothstep(0.72, 0.42, t).mul(0.7);

    // ---- patterns and decals (ink coverage 0..1)
    const pat = texture(patterns, uv0.div(0.4)).x.oneMinus().mul(select(is(PAT.DAMASK), 1.0, 0.0))
      .add(texture(patterns, uv0.div(0.14)).y.oneMinus().mul(select(is(PAT.FLEUR), 0.9, 0.0)))
      .add(texture(patterns, uv0.div(0.32)).z.oneMinus().mul(select(is(PAT.RUG), 0.85, 0.0)))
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
    const extra = clamp(pat.add(floorInk).add(fringe).add(brick).mul(ornament).add(dec).add(art), 0, 1);

    const coverage = hatch.oneMinus().mul(extra.oneMinus()).oneMinus();
    let col = mix(color(PAPER), color(INK), coverage);

    // ---- cel-shaded fire: three flat bands that hop with each stop-motion frame
    const ft = fh.div(fsize).add(sin(step.mul(4.7).add(wpos.x.mul(30))).mul(0.06));
    const fire = select(ft.lessThan(0.32), color(FLAME_CORE), select(ft.lessThan(0.62), color(FLAME_MID), color(FLAME_TIP)));
    col = select(is(PAT.FLAME), fire, col);
    col = select(is(PAT.PAPER), color(PAPER), col);
    col = select(is(PAT.GLOW), mix(color(PAPER), vec3(1.0, 0.93, 0.78), 0.35), col);
    col = mix(col, color(PAPER), fogAmount().mul(select(isSky, 0.0, 1.0)));
    // the letter on the desk: the game's landing page, exactly as the page itself will look
    if (letter) col = select(is(PAT.LETTER), texture(letter, vec2(uv0.x, uv0.y.oneMinus())).xyz, col);
    const v = inkParams.view;
    const dbg = select(v.equal(1), vec3(value), select(v.equal(2), vec3(hatch),
      select(v.equal(3), vec3(pat.add(dec)), select(v.equal(4), vec3(floorInk), col))));
    return vec4(dbg, 1);
  })();

  // glass is drawn as an engraver draws it: only its rim, where it turns away from the eye
  const facing = abs(dot(normalView, normalize(positionView).negate()));
  m.opacityNode = select(is(PAT.GLASS), smoothstep(0.42, 0.22, facing), float(1));
  m.alphaTest = 0.5;
  return m;
}

/** Paper colour for meshes without ink data (the sky outside the window). */
export function createPaperMaterial() {
  const m = new THREE.MeshBasicNodeMaterial();
  m.colorNode = color(PAPER);
  return m;
}

/**
 * The expressive perspective: a screen-space remap (destination uv -> where to sample the render).
 * A fisheye bulge, verticals that converge upward (the room towers), and a lean and bow that change
 * from place to place. Mirrored in JS by warpUV() so presses land where they look.
 *   w = {barrel, key, lean, bow}; aspect = width / height
 */
export const warp = {
  barrel: uniform(0.0), key: uniform(0.0), lean: uniform(0.0), bow: uniform(0.0), aspect: uniform(0.56),
};
const BARREL_NORM = 0.35;
function warpNode(uvc) {
  const e = uvc.sub(0.5).mul(2);
  // screenUV runs downward; "up" is -y
  const up = e.y.negate();
  const ex = e.x.mul(warp.aspect);
  const r2 = ex.mul(ex).add(e.y.mul(e.y));
  const k = warp.barrel.mul(r2).add(1).div(warp.barrel.mul(BARREL_NORM).add(1));
  const sx = e.x.mul(k).mul(warp.key.mul(up).add(1)).add(warp.lean.mul(up)).add(warp.bow.mul(up.mul(up).sub(0.33)));
  const sy = e.y.mul(k);
  return vec2(sx, sy).mul(0.5).add(0.5);
}
/** The same remap in JS: uv in 0..1 (y down) -> uv to sample (and so to raycast). */
export function warpUV(u, v, w) {
  const ex0 = (u - 0.5) * 2, ey = (v - 0.5) * 2, up = -ey;
  const ex = ex0 * w.aspect;
  const k = (1 + w.barrel * (ex * ex + ey * ey)) / (1 + w.barrel * BARREL_NORM);
  const sx = ex0 * k * (1 + w.key * up) + w.lean * up + w.bow * (up * up - 0.33);
  return [sx * 0.5 + 0.5, ey * k * 0.5 + 0.5];
}

export function createInkPipeline(renderer, scene, camera) {
  const pipeline = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  // ids = (tone, pattern) from the per-face ink attribute, so wallpaper/plaster boundaries get a line
  // ids.z carries the fog, so outlines thin out into it along with everything else
  // (atlas art leaves its pattern id out, so a drawing straight on the plaster gets no border)
  const inkAttr = attribute('color', 'vec4');
  const idPat = select(floor(inkAttr.y.mul(32).add(0.5)).equal(PAT.ATLAS), float(0), inkAttr.y);
  scenePass.setMRT(mrt({ output, normal: packNormalToRGB(normalView), ids: vec4(inkAttr.x, idPat, fogAmount(), 1) }));
  const colorTex = scenePass.getTextureNode('output');
  const normalTex = scenePass.getTextureNode('normal');
  const idsTex = scenePass.getTextureNode('ids');
  const depthTex = scenePass.getTextureNode('depth');
  const lineWidth = uniform(1.0);
  const fadeEdge = uniform(1.0);      // 1: the drawing runs out toward the edges of the sheet

  const debug = uniform(0);   // 0 final, 1 colour, 2 edges, 3 normals, 4 ids
  pipeline.outputNode = Fn(() => {
    const dest = screenUV;
    const pix = dest.mul(screenSize);
    const uvc = warpNode(dest).toVar();
    // a drawn line: it wanders (low-frequency noise, not a ruled sine), swells and thins as the pen
    // presses and lifts, and breaks off here and there
    const wob = vec2(vnoise2(pix.div(38.0)), vnoise2(pix.div(38.0).add(vec2(41.0, 17.0)))).sub(0.5).mul(2.6)
      .add(vec2(vnoise2(pix.div(9.0).add(7.0)), vnoise2(pix.div(9.0).add(93.0))).sub(0.5).mul(0.5));
    const press = vnoise2(pix.div(55.0).add(vec2(300.0, 11.0))).mul(1.15).add(0.55);
    const px = vec2(1).div(screenSize).mul(lineWidth).mul(press);
    const at = (o, s = 1) => uvc.add(o.mul(s).add(wob).mul(px));
    const invZ = (u) => float(-1).div(perspectiveDepthToViewZ(depthTex.sample(u).x, cameraNear, cameraFar));

    const iz = invZ(at(vec2(0, 0)));
    // silhouettes get the bolder line, as a contour does
    const S = 1.7;
    const izL = invZ(at(vec2(-1, 0), S)), izR = invZ(at(vec2(1, 0), S));
    const izD = invZ(at(vec2(0, -1), S)), izU = invZ(at(vec2(0, 1), S));
    // 1/z is linear across a plane on screen, so its Laplacian is ~0 except at edges and creases
    const lap = max(abs(izL.add(izR).sub(iz.mul(2))), abs(izD.add(izU).sub(iz.mul(2)))).div(iz);
    const eDepth = smoothstep(0.012, 0.04, lap);

    const c0 = at(vec2(0, 0));
    const nC = unpackRGBToNormal(normalTex.sample(c0).xyz);
    const nDiff = (o) => dot(nC, unpackRGBToNormal(normalTex.sample(at(o)).xyz)).oneMinus();
    const eNormal = smoothstep(0.14, 0.4, max(max(nDiff(vec2(1, 0)), nDiff(vec2(-1, 0))), max(nDiff(vec2(0, 1)), nDiff(vec2(0, -1)))));

    const idC = idsTex.sample(c0).xy;
    const idDiff = (o) => length(idsTex.sample(at(o)).xy.sub(idC));
    const eIds = smoothstep(0.015, 0.04, max(max(idDiff(vec2(1, 0)), idDiff(vec2(-1, 0))), max(idDiff(vec2(0, 1)), idDiff(vec2(0, -1)))));

    // the pen lifts: short gaps along the inner lines; contours break less often
    const lift = smoothstep(0.2, 0.3, vnoise2(pix.div(14.0).add(vec2(0.0, 500.0))));
    const edge = max(eDepth.mul(lift.mul(0.6).add(0.4)), max(eNormal, eIds).mul(lift)).mul(idsTex.sample(uvc).z.oneMinus());
    const base = colorTex.sample(uvc).xyz;

    // ---- the sheet: no frame. The drawing runs out toward the edges in an irregular, sketched
    // margin; the hatching gives out first, the outlines carry on a little further
    const e = dest.sub(0.5).mul(2);
    const sq = e.x.mul(e.x).mul(e.x.mul(e.x)).add(e.y.mul(e.y).mul(e.y.mul(e.y))).pow(0.25);
    const ragged = vnoise2(dest.mul(vec2(3.0, 4.0)).add(11.0)).sub(0.5).mul(0.22)
      .add(vnoise2(dest.mul(vec2(13.0, 17.0))).sub(0.5).mul(0.09));
    const rr = sq.add(ragged);
    const inside = uvc.x.greaterThan(0).and(uvc.x.lessThan(1)).and(uvc.y.greaterThan(0)).and(uvc.y.lessThan(1));
    const m = mix(float(1), smoothstep(1.0, 0.7, rr), fadeEdge).mul(select(inside, 1.0, 0.0));
    // the strokes give out one by one: streaks the width of a pen line and a few dozen pixels long
    const lw = lineWidth.max(1);
    const streak = vnoise2(vec2(pix.x.div(lw.mul(2.2)), pix.y.div(lw.mul(48.0))).add(vec2(70.0, 3.0))).sub(0.5).mul(0.7);
    const keepHatch = smoothstep(0.5, 0.56, m.add(streak));
    const keepLine = smoothstep(0.18, 0.3, m.add(streak.mul(0.7)));
    const drawn = mix(color(PAPER), base, keepHatch);
    const final = mix(drawn, color(INK), edge.mul(keepLine).mul(0.95));
    const dbg = select(debug.equal(1), base,
      select(debug.equal(2), vec3(edge.oneMinus()),
        select(debug.equal(3), normalTex.sample(uvc).xyz,
          select(debug.equal(4), vec3(idsTex.sample(uvc).xy, 0), final))));
    return vec4(dbg, 1);
  })();

  return { pipeline, lineWidth, debug, fadeEdge };
}
