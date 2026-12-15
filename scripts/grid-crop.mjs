// A close crop of an image with a labelled pixel grid, for reading off where things are.
//   node scripts/grid-crop.mjs <img> <left> <top> <w> <h> [scale=4] [out=build/shots/grid.png]
import sharp from 'sharp';
const [, , img, l, t, w, h, k = 4, out = 'build/shots/grid.png'] = process.argv;
const [L, T, Wd, Ht, K] = [l, t, w, h, k].map(Number);
const base = await sharp(img).extract({ left: L, top: T, width: Wd, height: Ht }).resize(Wd * K, Ht * K, { kernel: 'nearest' }).png().toBuffer();
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Wd * K}" height="${Ht * K}">`;
const step = Wd > 160 ? 20 : 10;
for (let x = Math.ceil(L / step) * step; x < L + Wd; x += step) {
  const X = (x - L) * K;
  svg += `<line x1="${X}" y1="0" x2="${X}" y2="${Ht * K}" stroke="${x % (step * 5) ? '#00c8ff' : '#ff2050'}" stroke-width="1" opacity="0.7"/>`;
  svg += `<text x="${X + 2}" y="12" font-size="11" fill="#ff2050" font-family="Helvetica">${x}</text>`;
}
for (let y = Math.ceil(T / step) * step; y < T + Ht; y += step) {
  const Y = (y - T) * K;
  svg += `<line x1="0" y1="${Y}" x2="${Wd * K}" y2="${Y}" stroke="${y % (step * 5) ? '#00c8ff' : '#ff2050'}" stroke-width="1" opacity="0.7"/>`;
  svg += `<text x="2" y="${Y - 2}" font-size="11" fill="#ff2050" font-family="Helvetica">${y}</text>`;
}
svg += '</svg>';
await sharp(base).composite([{ input: Buffer.from(svg) }]).png().toFile(out);
