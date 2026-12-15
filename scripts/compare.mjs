// Lay a render beside the reference, so the two can be checked against each other.
//   node scripts/compare.mjs [shot=build/shots/entry.png] [ref=art/reference/target.png]
// Writes build/shots/compare.png (side by side), compare_edges.png (the reference's lines in red over the
// render, to check the camera), compare_<region>.png (close crops of each part, side by side), and
// prints a grid of tone (mean, 0 black..255 paper) and texture (local contrast: how much ink is laid
// down in fine lines) for the reference and the render.
import sharp from 'sharp';

const [, , shotPath = 'build/shots/entry.png', refPath = 'art/reference/target.png'] = process.argv;
const out = (n) => `build/shots/${n}.png`;
const ref = sharp(refPath);
const { width: W, height: H } = await ref.metadata();
const shot = sharp(shotPath).resize(W, H, { fit: 'fill', kernel: 'lanczos3' }).removeAlpha();

const grey = async (img) => (await img.clone().greyscale().raw().toBuffer());
const refG = await grey(ref), shotG = await grey(shot);

// side by side, with a gutter
const gut = 12;
await sharp({ create: { width: W * 2 + gut, height: H, channels: 3, background: '#ffffff' } })
  .composite([{ input: await ref.clone().png().toBuffer(), left: 0, top: 0 },
              { input: await shot.clone().png().toBuffer(), left: W + gut, top: 0 }])
  .png().toFile(out('compare'));

// the reference's strong lines (a Sobel threshold) in red over the render, greyed
const edges = Buffer.alloc(W * H * 4);
for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
  const g = (dx, dy) => refG[(y + dy) * W + x + dx];
  const gx = -g(-1, -1) - 2 * g(-1, 0) - g(-1, 1) + g(1, -1) + 2 * g(1, 0) + g(1, 1);
  const gy = -g(-1, -1) - 2 * g(0, -1) - g(1, -1) + g(-1, 1) + 2 * g(0, 1) + g(1, 1);
  if (Math.hypot(gx, gy) > 520) { const i = (y * W + x) * 4; edges[i] = 230; edges[i + 3] = 255; }
}
await sharp(await shot.clone().greyscale().linear(0.55, 110).png().toBuffer())
  .composite([{ input: await sharp(edges, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer() }])
  .png().toFile(out('compare_edges'));

// close crops: [left, top, width, height] in the reference's pixels
const REGIONS = {
  fireplace: [262, 280, 180, 220], mantel: [262, 160, 180, 200], leftcase: [100, 60, 170, 420],
  rightcase: [415, 80, 120, 380], window: [600, 0, 150, 440], painting: [820, 230, 150, 120],
  desk: [700, 380, 288, 230], table: [320, 440, 270, 140], chair: [0, 300, 210, 280], rug: [60, 520, 700, 153],
};
for (const [n, [l, t, w, h]] of Object.entries(REGIONS)) {
  const k = 3;
  const a = await ref.clone().extract({ left: l, top: t, width: w, height: h }).resize(w * k, h * k, { kernel: 'lanczos3' }).png().toBuffer();
  const c = await sharp(await shot.clone().png().toBuffer()).extract({ left: l, top: t, width: w, height: h }).resize(w * k, h * k, { kernel: 'lanczos3' }).png().toBuffer();
  await sharp({ create: { width: w * k * 2 + gut, height: h * k, channels: 3, background: '#ffffff' } })
    .composite([{ input: a, left: 0, top: 0 }, { input: c, left: w * k + gut, top: 0 }]).png().toFile(out(`compare_${n}`));
}

// tone and texture on a grid
const GX = 8, GY = 5;
const stats = (g) => {
  const cells = [];
  for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
    const x0 = Math.floor(i * W / GX), x1 = Math.floor((i + 1) * W / GX), y0 = Math.floor(j * H / GY), y1 = Math.floor((j + 1) * H / GY);
    let s = 0, n = 0, d = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1 - 1; x++) { const v = g[y * W + x]; s += v; n++; d += Math.abs(v - g[y * W + x + 1]); }
    cells.push([s / n, d / n]);
  }
  return cells;
};
const A = stats(refG), B = stats(shotG);
const row = (cells, k) => cells.map((c) => String(Math.round(c[k])).padStart(4)).join('');
console.log('tone (ref | render | render - ref)');
for (let j = 0; j < GY; j++) {
  const a = A.slice(j * GX, (j + 1) * GX), bb = B.slice(j * GX, (j + 1) * GX);
  console.log(row(a, 0), ' |', row(bb, 0), ' |', bb.map((c, i) => String(Math.round(c[0] - a[i][0])).padStart(4)).join(''));
}
console.log('texture: fine-line contrast (ref | render)');
for (let j = 0; j < GY; j++) console.log(row(A.slice(j * GX, (j + 1) * GX), 1), ' |', row(B.slice(j * GX, (j + 1) * GX), 1));
const mean = (c, k) => c.reduce((s, x) => s + x[k], 0) / c.length;
console.log(`overall tone ref ${mean(A, 0).toFixed(1)} render ${mean(B, 0).toFixed(1)}; texture ref ${mean(A, 1).toFixed(1)} render ${mean(B, 1).toFixed(1)}`);
const mae = A.reduce((s, a, i) => s + Math.abs(a[0] - B[i][0]), 0) / A.length;
// tone contrast: how far cells stand from the mean (a flat render has little)
const spread = (c) => { const m = mean(c, 0); return Math.sqrt(c.reduce((s, x) => s + (x[0] - m) ** 2, 0) / c.length); };
console.log(`cell tone error ${mae.toFixed(1)}; tone spread ref ${spread(A).toFixed(1)} render ${spread(B).toFixed(1)}`);
