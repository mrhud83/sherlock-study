// Pen-and-ink rendering for the study.
//
//  * createInkMaterial(): unlit node material. Baked light x surface tone picks a hatching
//    density (up to three crossing layers of slightly wobbly pen lines, laid in world space on
//    the surface's dominant plane). Patterns (damask, fleur, rug sprigs, floorboards, fringe)
//    and decals (pictures, puzzle box faces, the note) are drawn as ink on top.
//  * createInkPipeline(): post pass that draws outlines wherever depth, surface orientation
//    or material changes, then lays paper grain over everything.
//
// Per-face data comes from the GLB colour attribute: (albedo, pattern / 32, emit, 1).
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, uv, texture, vec2, vec3, vec4, float, color, uniform, positionWorld, normalWorld,
  positionLocal, fwidth, fract, abs, min, max, clamp, mix, smoothstep, select, sin, floor, dot,
  time, mrt, output, normalView, packNormalToRGB, unpackRGBToNormal, pass, screenUV, screenSize,
  perspectiveDepthToViewZ, cameraNear, cameraFar, hash, length,
} from 'three/tsl';

export const PAT = {
  PLAIN: 0, DAMASK: 1, FLEUR: 2, RUG: 3, FLOOR: 4, BOOK: 5, FLAME: 6, PAPER: 7,
  TREE: 8, BOTANICAL: 9, BOX_FRONT: 10, BOX_TOP: 11, NOTE: 12, FRINGE: 13, GLOW: 14,
};
const linear = (hex) => new THREE.Color(hex);           // sRGB hex -> linear working colour
export const PAPER = linear('#f2ece0');
export const INK = linear('#1d1915');
const FLAME_CORE = linear('#fbefc2');
const FLAME_EDGE = linear('#e9b85a');

export const inkParams = {
  exposure: uniform(1.15),       // baked light -> 0..1 shade
  spacing: uniform(0.011),       // hatch spacing in metres
  view: uniform(0),              // debug: 0 final, 1 value, 2 hatch, 3 patterns, 4 floor
};

/** Coverage (0..1) of one family of parallel pen lines, antialiased, fading to flat tone when sub-pixel. */
const lines = (coord, spacing, coverage) => {
  const c = coord.div(spacing);
  const f = fract(c);
  const dist = min(f, f.oneMinus()).mul(2);              // 0 on a line centre, 1 midway
  const aa = fwidth(c).mul(1.5).add(1e-4);
  // (WGSL/Metal leave smoothstep undefined when low >= high, so never pass reversed edges)
  const ink = smoothstep(coverage.sub(aa), coverage.add(aa), dist).oneMinus();
  return mix(ink, coverage, smoothstep(0.3, 0.75, fwidth(c)));
};

export function createInkMaterial({ lightmap, lightScale = 1, patterns, decals }) {
  const m = new THREE.MeshBasicNodeMaterial();
  const ink = attribute('color', 'vec4');
  const albedo = ink.x;
  const pid = floor(ink.y.mul(32).add(0.5));
  const is = (id) => pid.equal(id);
  const uv0 = uv(0);

  // flames lick: sway the flame vertices a little
  const flameSway = sin(time.mul(4.2).add(positionLocal.y.mul(14)).add(positionLocal.z.mul(9)))
    .mul(positionLocal.y.sub(0.22).max(0)).mul(0.07);
  m.positionNode = positionLocal.add(vec3(select(is(PAT.FLAME), flameSway, 0.0), 0, 0));

  m.colorNode = Fn(() => {
    // ---- light and tone
    const light = lightmap ? texture(lightmap, uv(1)).x.mul(lightScale) : float(1);
    const shade = clamp(light.mul(inkParams.exposure), 0, 1).pow(0.6);
    const value = albedo.mul(shade).toVar();
    const dark = value.oneMinus();

    // ---- hatch plane: world coordinates on the dominant axis of the surface normal
    const n = normalWorld.abs();
    const p = positionWorld;
    const isY = n.y.greaterThan(max(n.x, n.z));
    const isX = n.x.greaterThan(n.z);
    const planar = select(isY, p.xz, select(isX, p.zy, p.xy)).toVar();
    const wob = vec2(sin(planar.y.mul(23.0).add(planar.x.mul(3.1))), sin(planar.x.mul(19.0).add(planar.y.mul(2.7)))).mul(0.0018);
    const q = planar.add(wob);
    const sp = inkParams.spacing;
    const l1 = lines(dot(q, vec2(0.7071, 0.7071)), sp, clamp(dark.sub(0.1).div(0.5), 0, 1).mul(0.5));
    const l2 = lines(dot(q, vec2(0.7071, -0.7071)), sp.mul(1.05), clamp(dark.sub(0.42).div(0.38), 0, 1).mul(0.5));
    const l3 = lines(q.y, sp.mul(0.8), clamp(dark.sub(0.72).div(0.22), 0, 1).mul(0.62));
    let hatch = l1.oneMinus().mul(l2.oneMinus()).mul(l3.oneMinus()).oneMinus();
    hatch = max(hatch, smoothstep(0.93, 0.99, dark));       // pitch black where it should be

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
    // floorboards: seams between 0.16 m boards, staggered butt joints, long grain strokes
    const board = floor(uv0.x.div(0.16));
    const seam = lines(uv0.x, 0.16, float(0.035));
    const joint = lines(uv0.y.add(hash(board).mul(2.4)), 2.4, float(0.004));
    const grain = lines(uv0.x.add(sin(uv0.y.mul(1.7).add(board.mul(3.7))).mul(0.012)), 0.019, float(0.16));
    const floorInk = max(max(seam, joint), grain.mul(0.8)).mul(select(is(PAT.FLOOR), 1.0, 0.0));
    const fringe = lines(uv0.x, 0.012, float(0.4)).mul(select(is(PAT.FRINGE), 1.0, 0.0));
    const extra = clamp(pat.add(dec).add(floorInk).add(fringe), 0, 1);

    const coverage = hatch.oneMinus().mul(extra.oneMinus()).oneMinus();
    let col = mix(color(PAPER), color(INK), coverage);

    // ---- unhatched specials
    const flameT = clamp(uv0.y.sub(0.2).div(0.5), 0, 1);
    col = select(is(PAT.FLAME), mix(color(FLAME_CORE), color(FLAME_EDGE), flameT), col);
    col = select(is(PAT.PAPER), color(PAPER), col);
    col = select(is(PAT.GLOW), mix(color(PAPER), vec3(1.0, 0.93, 0.78), 0.35), col);
    const v = inkParams.view;
    const dbg = select(v.equal(1), vec3(value), select(v.equal(2), vec3(hatch), select(v.equal(3), vec3(pat.add(dec)), select(v.equal(4), vec3(floorInk), col))));
    return vec4(dbg, 1);
  })();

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
  scenePass.setMRT(mrt({ output, normal: packNormalToRGB(normalView), ids: vec4(attribute('color', 'vec4').xy, 0, 1) }));
  const colorTex = scenePass.getTextureNode('output');
  const normalTex = scenePass.getTextureNode('normal');
  const idsTex = scenePass.getTextureNode('ids');
  const depthTex = scenePass.getTextureNode('depth');
  const lineWidth = uniform(1.0);

  const debug = uniform(0);   // 0 final, 1 colour, 2 edges, 3 normals, 4 ids
  pipeline.outputNode = Fn(() => {
    const uvc = screenUV;
    // a slow wobble so lines look drawn, not ruled
    const wob = vec2(sin(uvc.y.mul(83.0).add(uvc.x.mul(7.0))), sin(uvc.x.mul(71.0).add(uvc.y.mul(5.0)))).mul(0.6);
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

    const edge = max(max(eDepth, eNormal), eIds);
    const base = colorTex.sample(uvc).xyz;
    const inked = mix(base, color(INK), edge.mul(0.95));

    // paper: fine grain plus soft mottling
    const pix = uvc.mul(screenSize);
    const grain = hash(floor(pix.x).add(floor(pix.y).mul(1931.0))).sub(0.5).mul(0.05);
    const mott = sin(uvc.x.mul(9.0).add(sin(uvc.y.mul(7.0)))).mul(sin(uvc.y.mul(11.0))).mul(0.015);
    const final = inked.mul(float(1).add(grain).add(mott));
    const dbg = select(debug.equal(1), base,
      select(debug.equal(2), vec3(edge.oneMinus()),
        select(debug.equal(3), normalTex.sample(uvc).xyz,
          select(debug.equal(4), vec3(idsTex.sample(uvc).xy, 0), final))));
    return vec4(dbg, 1);
  })();

  return { pipeline, lineWidth, debug };
}
