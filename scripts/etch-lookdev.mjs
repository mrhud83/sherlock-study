// Look test: redraw one object of a render out of real engraved strokes, by image quilting.
//   node scripts/etch-lookdev.mjs
// Reads the guide passes the viewer saved (build/shots/lt_value|lt_mask|lt_normal|lt_final.png, from
// the opening view, the chair masked by glow box 0) and an engraving exemplar. Each patch of the
// object is filled with a patch of the engraving, turned so its strokes follow the form (along the
// object's contours, or upright on surfaces that face us), chosen to match the shade there and to
// run on from its neighbours, and cut into them along the seam where they agree best.
// Writes build/shots/lt_etched.png (the whole frame) and lt_compare.png (render | etched | reference).
import sharp from 'sharp';

const SH = 'build/shots/';
const EX = 'art/exemplars/wellcome_V0015252.jpg';
// parts of the exemplar that are upholstery, blanket and fur: no faces, hands or lettering
const EX_RECTS = [[900, 1700, 2250, 2550], [1950, 250, 2300, 1500], [60, 120, 700, 1350]];
const SCALE = 1.0;        // exemplar pixels per render pixel: the scan at its own size, so strokes stay crisp
const P = 40, OV = 10;    // patch size and overlap, render pixels
const CANDS = 260;

const load = async (f, ch = 1) => {
  const { data, info } = await sharp(f).removeAlpha().toColourspace(ch === 1 ? 'b-w' : 'srgb').raw().toBuffer({ resolveWithObject: true });
  return { d: data, w: info.width, h: info.height, c: info.channels };
};
const blur = (a, w, h, r) => {          // box blur twice, ~gaussian
  let src = Float32Array.from(a), tmp = new Float32Array(a.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x <= r; x++) s += src[y * w + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) { tmp[y * w + x] = s / (2 * r + 1); s += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) { src[y * w + x] = s / (2 * r + 1); s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]; } }
  }
  return src;
};

// ---- exemplar: grey 0..1, its local shade and stroke direction (structure tensor)
const ex = await load(EX);
const E = new Float32Array(ex.w * ex.h);
for (let i = 0; i < E.length; i++) E[i] = ex.d[i] / 255;
// the scan is toned paper: stretch so paper reads white and the deepest ink black
{ const s = Float32Array.from(E).sort(); const lo = s[Math.floor(s.length * 0.01)], hi = s[Math.floor(s.length * 0.995)];
  for (let i = 0; i < E.length; i++) E[i] = Math.min(1, Math.max(0, (E[i] - lo) / (hi - lo))); }
const Etone = blur(E, ex.w, ex.h, 5);
const gx = new Float32Array(E.length), gy = new Float32Array(E.length);
for (let y = 1; y < ex.h - 1; y++) for (let x = 1; x < ex.w - 1; x++) {
  const i = y * ex.w + x;
  gx[i] = E[i + 1] - E[i - 1]; gy[i] = E[i + ex.w] - E[i - ex.w];
}
const jxx = blur(gx.map((v) => v * v), ex.w, ex.h, 6), jyy = blur(gy.map((v) => v * v), ex.w, ex.h, 6), jxy = blur(gx.map((v, i) => v * gy[i]), ex.w, ex.h, 6);
// stroke direction = along the lines = perpendicular to the dominant gradient
const exAngle = (i) => 0.5 * Math.atan2(2 * jxy[i], jxx[i] - jyy[i]) + Math.PI / 2;
const exSample = (x, y) => {            // bilinear
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  if (x0 < 0 || y0 < 0 || x0 >= ex.w - 1 || y0 >= ex.h - 1) return 1;
  const i = y0 * ex.w + x0;
  return (E[i] * (1 - fx) + E[i + 1] * fx) * (1 - fy) + (E[i + ex.w] * (1 - fx) + E[i + ex.w + 1] * fx) * fy;
};
const exToneAt = (x, y) => Etone[Math.min(ex.h - 1, Math.max(0, Math.round(y))) * ex.w + Math.min(ex.w - 1, Math.max(0, Math.round(x)))];

// ---- target guides
const val = await load(SH + 'lt_value.png'), mask = await load(SH + 'lt_mask.png'), nrm = await load(SH + 'lt_normal.png', 3);
const W = val.w, H = val.h;
const M = new Uint8Array(W * H); let x0 = W, y0 = H, x1 = 0, y1 = 0;
for (let i = 0; i < W * H; i++) if (mask.d[i] > 128) { M[i] = 1; const x = i % W, y = (i / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
// shade: the object's own range stretched onto the engraving's, darker toward the shadow side
const T = new Float32Array(W * H);
{ const vs = []; for (let i = 0; i < W * H; i++) if (M[i]) vs.push(val.d[i] / 255); vs.sort((a, b) => a - b);
  const lo = vs[Math.floor(vs.length * 0.02)], hi = vs[Math.floor(vs.length * 0.98)];
  for (let i = 0; i < W * H; i++) T[i] = 0.28 + 0.62 * Math.min(1, Math.max(0, (val.d[i] / 255 - lo) / (hi - lo))); }
// the viewer's outline pass (debug view 2): ink where it is dark
const ed = await load(SH + 'lt_edges.png');
const OUTL = new Float32Array(W * H); for (let i = 0; i < W * H; i++) OUTL[i] = 1 - ed.d[i] / 255;
// each panel darkens toward its edges, as an engraver models a cushion: distance from the nearest outline
const DIST = new Float32Array(W * H).fill(1e9);
for (let i = 0; i < W * H; i++) if (!M[i] || OUTL[i] > 0.35) DIST[i] = 0;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (x > 0) DIST[i] = Math.min(DIST[i], DIST[i - 1] + 1); if (y > 0) DIST[i] = Math.min(DIST[i], DIST[i - W] + 1); }
for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; if (x < W - 1) DIST[i] = Math.min(DIST[i], DIST[i + 1] + 1); if (y < H - 1) DIST[i] = Math.min(DIST[i], DIST[i + W] + 1); }
for (let i = 0; i < W * H; i++) if (M[i]) { const k = Math.min(1, DIST[i] / 45); T[i] *= 0.62 + 0.38 * k * k * (3 - 2 * k); }
const Tb = blur(T, W, H, 3);
// stroke direction on screen: along the contours where the surface turns away, upright where it faces us
const targetAngle = (i) => {
  const nx = nrm.d[i * 3] / 127.5 - 1, ny = nrm.d[i * 3 + 1] / 127.5 - 1;
  const l = Math.hypot(nx, ny);
  if (l < 0.35) return Math.PI / 2;
  // screen y runs down in the image, view y up: the contour runs perpendicular to (nx, -ny)
  return Math.atan2(-ny, nx) + Math.PI / 2;
};

// ---- quilt
const out = new Float32Array(W * H).fill(-1);
const exPool = [];
for (const [ax, ay, bx, by] of EX_RECTS) for (let k = 0; k < 4000; k++) {
  const x = ax + Math.random() * (bx - ax), y = ay + Math.random() * (by - ay);
  exPool.push([x, y, exToneAt(x, y), exAngle(Math.round(y) * ex.w + Math.round(x))]);
}
const step = P - OV;
let placed = 0;
const buf = new Float32Array(P * P);
for (let py = y0 - OV; py < y1; py += step) for (let px = x0 - OV; px < x1; px += step) {
  // is any of this patch inside the object?
  let any = false, ang = 0, sx = 0, sy = 0, tsum = 0, tn = 0;
  for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) {
    const X = px + x, Y = py + y; if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
    const i = Y * W + X; if (!M[i]) continue;
    any = true; const a = targetAngle(i); sx += Math.cos(2 * a); sy += Math.sin(2 * a); tsum += Tb[i]; tn++;
  }
  if (!any) continue;
  ang = 0.5 * Math.atan2(sy, sx); const tmean = tsum / tn;
  // candidates near this shade, from anywhere in the pool
  let best = null, bestCost = Infinity;
  for (let c = 0; c < CANDS; c++) {
    const e = exPool[(Math.random() * exPool.length) | 0];
    if (Math.abs(e[2] - tmean) > 0.16 && c < CANDS - 20) continue;
    const rot = e[3] - ang, cr = Math.cos(rot), sr = Math.sin(rot);
    let cost = 0;
    for (let y = 0; y < P; y += 2) for (let x = 0; x < P; x += 2) {
      const X = px + x, Y = py + y; if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      const i = Y * W + X; if (!M[i]) continue;
      const u = (x - P / 2) * SCALE, v = (y - P / 2) * SCALE;
      const ex_ = e[0] + u * cr - v * sr, ey = e[1] + u * sr + v * cr;
      const tone = exToneAt(ex_, ey);
      cost += (tone - Tb[i]) ** 2 * 3;
      if (out[i] >= 0) cost += (exSample(ex_, ey) - out[i]) ** 2;
      if (cost > bestCost) break;
    }
    if (cost < bestCost) { bestCost = cost; best = [e, cr, sr]; }
  }
  const [e, cr, sr] = best;
  for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) {
    const u = (x - P / 2) * SCALE, v = (y - P / 2) * SCALE;
    buf[y * P + x] = exSample(e[0] + u * cr - v * sr, e[1] + u * sr + v * cr);
  }
  // seams: cheapest vertical path through the left overlap, horizontal through the top (Efros & Freeman)
  const cutL = new Int32Array(P).fill(0), cutT = new Int32Array(P).fill(0);
  const err = (x, y) => { const X = px + x, Y = py + y; if (X < 0 || Y < 0 || X >= W || Y >= H) return 0; const o = out[Y * W + X]; return o < 0 ? 0 : (o - buf[y * P + x]) ** 2; };
  const seam = (vertical, cut) => {
    const C = new Float32Array(P * OV);
    for (let a = 0; a < P; a++) for (let b = 0; b < OV; b++) {
      const e_ = vertical ? err(b, a) : err(a, b);
      let m = 0; if (a > 0) { m = C[(a - 1) * OV + b]; if (b > 0) m = Math.min(m, C[(a - 1) * OV + b - 1]); if (b < OV - 1) m = Math.min(m, C[(a - 1) * OV + b + 1]); }
      C[a * OV + b] = e_ + m;
    }
    let b = 0; for (let k = 1; k < OV; k++) if (C[(P - 1) * OV + k] < C[(P - 1) * OV + b]) b = k;
    for (let a = P - 1; a >= 0; a--) {
      cut[a] = b;
      if (a > 0) { let nb = b; for (const d of [-1, 1]) { const k = b + d; if (k >= 0 && k < OV && C[(a - 1) * OV + k] < C[(a - 1) * OV + nb]) nb = k; } b = nb; }
    }
  };
  seam(true, cutL); seam(false, cutT);
  for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) {
    const X = px + x, Y = py + y; if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
    const i = Y * W + X;
    if (out[i] >= 0 && (x < cutL[y] || y < cutT[x])) continue;   // keep the neighbour on its side of the seam
    out[i] = buf[y * P + x];
  }
  placed++;
}

// ---- outlines from the geometry: the silhouette and the creases, thin
const edge = new Float32Array(W * H);
for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
  const i = y * W + x; if (!M[i] && !M[i + 1] && !M[i + W]) continue;
  let e = 0;
  if (M[i] !== M[i + 1] || M[i] !== M[i + W] || M[i] !== M[i - 1] || M[i] !== M[i - W]) e = 1;
  else for (const j of [i + 1, i + W]) {
    let dot = 0; for (let k = 0; k < 3; k++) dot += (nrm.d[i * 3 + k] / 127.5 - 1) * (nrm.d[j * 3 + k] / 127.5 - 1);
    if (dot < 0.9) e = Math.max(e, Math.min(1, (0.9 - dot) * 6));
  }
  edge[i] = e;
}
for (let i = 0; i < W * H; i++) edge[i] = Math.max(edge[i] * 0.5, OUTL[i]);
const edgeB = blur(edge, W, H, 1);

// ---- composite into the frame
const fin = await load(SH + 'lt_final.png', 3);
const frame = Buffer.from(fin.d);
const PAPER = [242, 233, 214], INK = [28, 24, 20];
for (let i = 0; i < W * H; i++) {
  if (!M[i] && edgeB[i] < 0.05) continue;
  let g = M[i] ? (out[i] < 0 ? T[i] : out[i]) : frame[i * 3] / 255;
  g = g * (1 - Math.min(1, edgeB[i] * 1.6));
  for (let k = 0; k < 3; k++) frame[i * 3 + k] = Math.round(INK[k] + (PAPER[k] - INK[k]) * g);
}
await sharp(frame, { raw: { width: W, height: H, channels: 3 } }).png().toFile(SH + 'lt_etched.png');

// ---- side by side: current render | etched | reference (same framing, scaled to match)
const box = { left: Math.max(0, x0 - 30), top: Math.max(0, y0 - 30), width: Math.min(W, x1 + 30) - Math.max(0, x0 - 30), height: Math.min(H, y1 + 30) - Math.max(0, y0 - 30) };
const k = 988 / W;
const rbox = { left: Math.round(box.left * k), top: Math.round(box.top * k), width: Math.round(box.width * k), height: Math.round(box.height * k) };
const hh = 760;
const tiles = [
  await sharp(SH + 'lt_final.png').extract(box).resize({ height: hh }).png().toBuffer(),
  await sharp(SH + 'lt_etched.png').extract(box).resize({ height: hh }).png().toBuffer(),
  await sharp('art/reference/target.png').extract(rbox).resize({ height: hh }).png().toBuffer(),
];
const tw = (await sharp(tiles[0]).metadata()).width;
await sharp({ create: { width: tw * 3 + 12, height: hh, channels: 3, background: '#fff' } })
  .composite(tiles.map((b, i) => ({ input: b, left: i * (tw + 6), top: 0 }))).png().toFile(SH + 'lt_compare.png');
console.log('patches', placed, 'box', JSON.stringify(box));
