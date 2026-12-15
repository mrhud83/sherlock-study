// Tile frames into a contact sheet: node scripts/sheet.mjs <out.png> <cols> <frame.png>...
import sharp from 'sharp';
const [, , out, cols, ...files] = process.argv;
const C = Number(cols);
const metas = await Promise.all(files.map((f) => sharp(f).metadata()));
const w = metas[0].width, h = metas[0].height, R = Math.ceil(files.length / C), g = 6;
await sharp({ create: { width: C * w + (C - 1) * g, height: R * h + (R - 1) * g, channels: 3, background: '#fff' } })
  .composite(files.map((f, i) => ({ input: f, left: (i % C) * (w + g), top: Math.floor(i / C) * (h + g) })))
  .png().toFile(out);
