// Generate the ink-drawing pattern and decal textures used by the viewer's ink shader.
//   node scripts/build-ink-art.mjs   ->  public/ink/patterns.png, public/ink/decals.png
//
// patterns.png (tiling, sampled at world scale)   decals.png (0..1 UVs on specific faces)
//   R  damask wallpaper  (0.55 m tile)               R  framed bare-tree picture   (4:3)
//   G  upholstery fleur  (0.14 m tile)               G  botanical print            (1:2)
//   B  rug sprig         (0.32 m tile)               B  puzzle box front           (620x200)
//   A  handwritten note  (decal, 0..1)               A  puzzle box top             (620x240)
// White = paper, black = ink. Each source is drawn in its target aspect and stretched to a
// square so that the 0..1 face UVs map it back undistorted.
import sharp from 'sharp';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = 'public/ink';
const SIZE = 1024;
mkdirSync(OUT, { recursive: true });
mkdirSync('art', { recursive: true });

// deterministic PRNG
let seed = 221;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const r = (a, b) => a + rnd() * (b - a);
const f = (n) => n.toFixed(1);

const svg = (w, h, body, bg = '#fff') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
  `<rect width="${w}" height="${h}" fill="${bg}"/>${body}</svg>`;

// ------------------------------------------------------------------ damask (512 tile)
function damaskMotif() {
  const half = `
    <path d="M0,-160 C38,-132 72,-86 64,-30 C58,20 26,58 6,118" fill="none" stroke="#000" stroke-width="7"/>
    <path d="M0,-118 C26,-92 30,-50 0,-8 Z" fill="#000"/>
    <path d="M0,0 C26,-18 54,-38 48,-74 C34,-52 18,-30 0,0 Z" fill="#000"/>
    <path d="M4,14 C34,10 62,-6 84,-36 C70,-6 44,18 4,26 Z" fill="#000"/>
    <path d="M14,52 C54,30 92,46 88,82 C84,108 56,106 60,86 C63,72 78,74 76,84" fill="none" stroke="#000" stroke-width="6" stroke-linecap="round"/>
    <path d="M0,118 C20,126 34,146 20,170 C12,152 4,140 0,134 Z" fill="#000"/>
    <path d="M64,-30 C92,-44 116,-30 112,-6 C108,12 90,12 90,0" fill="none" stroke="#000" stroke-width="5" stroke-linecap="round"/>
    <circle cx="96" cy="44" r="6" fill="#000"/>
    <circle cx="40" cy="-150" r="5" fill="#000"/>
    <path d="M0,-176 C10,-186 10,-196 0,-206 C-10,-196 -10,-186 0,-176 Z" fill="#000"/>`;
  return `<g>${half}<g transform="scale(-1,1)">${half}</g></g>`;
}
function rosette() {
  let s = '';
  for (let i = 0; i < 8; i++) {
    s += `<path transform="rotate(${i * 45})" d="M0,-6 C10,-16 8,-30 0,-38 C-8,-30 -10,-16 0,-6 Z" fill="#000"/>`;
  }
  return `<g>${s}<circle r="7" fill="#fff" stroke="#000" stroke-width="4"/></g>`;
}
const T = 512;
const damask = svg(T, T, [
  ...[[0, 0], [T, 0], [0, T], [T, T], [T / 2, T / 2]].map(([x, y]) => `<g transform="translate(${x},${y}) scale(0.95)">${damaskMotif()}</g>`),
  ...[[T / 2, 0], [T / 2, T], [0, T / 2], [T, T / 2]].map(([x, y]) => `<g transform="translate(${x},${y})">${rosette()}</g>`),
].join(''));

// ------------------------------------------------------------------ upholstery fleur (256 tile)
function fleur() {
  const half = `
    <path d="M0,-34 C8,-22 9,-8 0,6 Z" fill="#000"/>
    <path d="M2,0 C10,-16 26,-20 30,-6 C32,4 22,8 18,2 C24,0 22,-8 16,-6 C10,-4 6,2 2,6 Z" fill="#000"/>
    <rect x="0" y="6" width="12" height="5" fill="#000"/>
    <path d="M0,11 C6,18 6,26 0,32 Z" fill="#000"/>`;
  return `<g>${half}<g transform="scale(-1,1)">${half}</g></g>`;
}
const fleurTile = svg(256, 256,
  [[64, 64], [192, 192], [-64, 192], [320, 64], [64, 320], [192, -64]]
    .map(([x, y]) => `<g transform="translate(${x},${y}) scale(1.05)">${fleur()}</g>`).join(''));

// ------------------------------------------------------------------ rug field (256 tile)
// An oriental field, as the plate has it: a lattice of lozenges, a rosette at each crossing, a stepped
// flower in each lozenge, the ground between closely ruled, so the rug reads darker than the boards.
const rugRosette = (x, y, r) => {
  let g = `<circle cx="${x}" cy="${y}" r="${r * 0.32}" fill="#000"/>`;
  for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4, px = x + Math.cos(a) * r * 0.68, py = y + Math.sin(a) * r * 0.68;
    g += `<ellipse cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" rx="${(r * 0.26).toFixed(1)}" ry="${(r * 0.14).toFixed(1)}" transform="rotate(${(a * 180 / Math.PI).toFixed(0)} ${px.toFixed(1)} ${py.toFixed(1)})" fill="#000"/>`;
  }
  return g;
};
const rugFlower = (x, y) => `<path d="M${x},${y - 22} L${x + 8},${y - 8} L${x + 22},${y} L${x + 8},${y + 8} L${x},${y + 22} L${x - 8},${y + 8} L${x - 22},${y} L${x - 8},${y - 8} Z" fill="none" stroke="#000" stroke-width="4"/>
  <path d="M${x},${y - 9} L${x + 9},${y} L${x},${y + 9} L${x - 9},${y} Z" fill="#000"/>`;
let rugBody = '';
// the ground: a close diagonal ruling
for (let k = -256; k < 512; k += 7) rugBody += `<path d="M${k},0 L${k + 256},256" stroke="#000" stroke-width="1.6"/>`;
// the lattice: lozenges 128 across, drawn as double lines with white between
for (const off of [0, 128, 256]) {
  rugBody += `<path d="M${off - 128},128 L${off},0 L${off + 128},128 L${off},256 Z" fill="none" stroke="#000" stroke-width="12"/>`;
  rugBody += `<path d="M${off - 128},128 L${off},0 L${off + 128},128 L${off},256 Z" fill="none" stroke="#fff" stroke-width="5"/>`;
}
for (const [x, y] of [[0, 0], [256, 0], [0, 256], [256, 256], [128, 128], [0, 128], [256, 128], [128, 0], [128, 256]]) {
  if ((x + y) % 256 === 0) rugBody += `<circle cx="${x}" cy="${y}" r="24" fill="#fff"/>` + rugRosette(x, y, 24);
}
for (const [x, y] of [[128, 64], [128, 192], [64, 128], [192, 128]]) rugBody += `<circle cx="${x}" cy="${y}" r="28" fill="#fff"/>` + rugFlower(x, y);
const rugTile = svg(256, 256, rugBody);

// ------------------------------------------------------------------ handwritten note (decal)
// A sheet of small copperplate: a date, a page of notes in a close hand, a word or two struck out,
// a signature. Drawn small, so that across the room it reads as writing, not as zigzags.
const NOTE_LINES = [
  'Mud upon the left boot, of a reddish tint, not',
  'found in town nearer than the Brixton road. The',
  'right boot clean. He came, then, by cab, and',
  'walked the last of it, and in some hurry.',
  'The cuff frayed at the wrist: a clerk, or one',
  'who writes a great deal. Ink on the second',
  'finger, violet, of the kind sold in Holborn.',
  'Asked the hour twice, and did not wait for',
  'an answer. Watch-chain, but no watch. Pawned?',
  'Enquire at Jabez Wilson. The letter in his',
  'pocket had been opened and resealed with a',
  'different wax: the first was red, this brown.',
  'Tobacco: ash of a coarse shag, not his own.',
  'The window at the back left unfastened,',
  'or so the maid says. She is lying about',
  'the hour, though perhaps not about the rest.',
  'Three facts, then, and a fourth that will not',
  'sit with them. Find where it does belong,',
  'and the rest will follow. Wire to Lestrade:',
  'nothing to the papers until Thursday next.',
  'Query: who keeps the key to the cellar?',
  'Query: why was the clock stopped?',
];
function noteSvg() {
  const s0 = seed;
  const out = noteBody();
  // leave the random sequence where the old zigzag note left it, so the pictures drawn after it are unchanged
  seed = s0;
  for (let i = 0; i < 9; i++) { let x = 50; const end = i === 8 ? 220 : r(380, 450); while (x < end) { x += r(6, 14); r(3, 9); rnd(); } }
  return out;
}
function noteBody() {
  const W = 500, H = 560;
  const font = "'Snell Roundhand', 'Savoye LET', 'Apple Chancery', cursive";
  const t = (x, y, str, size, rot = 0, extra = '') =>
    `<text x="${f(x)}" y="${f(y)}" font-family="${font}" font-size="${size}" fill="#000" stroke="#000" stroke-width="0.45"` +
    ` transform="rotate(${rot.toFixed(2)} ${f(x)} ${f(y)})"${extra}>${str}</text>`;
  let s = t(W - 44, 46, 'Baker St., Tuesday', 16, -0.6, ' text-anchor="end"');
  const top = 82, lh = 19.2;
  NOTE_LINES.forEach((line, i) => {
    const y = top + i * lh;
    const x = 40 + r(0, 6) + (i === 0 || i === 16 ? 18 : 0);
    s += t(x, y, line, 15.5, r(-0.7, 0.5));
    // a word struck out, here and there
    if (rnd() < 0.18) {
      const x0 = x + r(40, 260), w = r(26, 60);
      s += `<path d="M${f(x0)},${f(y - 4)} L${f(x0 + w)},${f(y - 5.5)}" stroke="#000" stroke-width="1.3"/>`;
    }
  });
  const yEnd = top + NOTE_LINES.length * lh + 22;
  s += t(W - 150, yEnd, 'S. H.', 22, -3);
  s += `<path d="M${W - 158},${f(yEnd + 7)} C${W - 120},${f(yEnd + 14)} ${W - 90},${f(yEnd + 2)} ${W - 64},${f(yEnd + 9)}" fill="none" stroke="#000" stroke-width="1.4"/>`;
  return svg(W, H, s);
}

// ------------------------------------------------------------------ bare tree picture (640x480)
function branch(x, y, len, ang, w, depth, out) {
  if (depth === 0 || len < 4) return;
  const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
  const bend = r(-0.25, 0.25);
  const cx = (x + x2) / 2 + Math.cos(ang + Math.PI / 2) * len * bend;
  const cy = (y + y2) / 2 + Math.sin(ang + Math.PI / 2) * len * bend;
  out.push(`<path d="M${f(x)},${f(y)} Q${f(cx)},${f(cy)} ${f(x2)},${f(y2)}" stroke="#000" stroke-width="${f(w)}" fill="none" stroke-linecap="round"/>`);
  const n = depth > 5 ? 2 : (rnd() < 0.5 ? 2 : 3);
  for (let i = 0; i < n; i++) {
    branch(x2, y2, len * r(0.62, 0.8), ang + r(-0.65, 0.65), Math.max(0.8, w * 0.68), depth - 1, out);
  }
}
function treeSvg() {
  const out = [];
  // sky: sparse horizontal hatching, denser toward the top
  for (let y = 20; y < 300; y += 7) {
    if (rnd() < 0.25 + (300 - y) / 600) {
      const x0 = r(10, 200), x1 = x0 + r(120, 420);
      out.push(`<path d="M${f(x0)},${f(y)} L${f(Math.min(630, x1))},${f(y + r(-1, 1))}" stroke="#000" stroke-width="1.2"/>`);
    }
  }
  // ground: a low hill with dense hatching
  out.push('<path d="M0,360 C160,330 420,350 640,340 L640,480 L0,480 Z" fill="#fff"/>');
  for (let y = 350; y < 480; y += 5) {
    out.push(`<path d="M0,${f(y + 8)} C200,${f(y - 6)} 420,${f(y + 4)} 640,${f(y)}" stroke="#000" stroke-width="${f(1 + (y - 350) / 60)}" fill="none"/>`);
  }
  out.push('<path d="M0,360 C160,330 420,350 640,340" stroke="#000" stroke-width="3" fill="none"/>');
  seed = 7;
  branch(250, 352, 70, -Math.PI / 2 + 0.05, 13, 8, out);
  seed = 19;
  branch(470, 346, 34, -Math.PI / 2 - 0.08, 6, 6, out);
  return svg(640, 480, out.join(''));
}

// ------------------------------------------------------------------ botanical print (300x600)
function botanicalSvg() {
  const out = [];
  const stem = (t) => [150 + Math.sin(t * 2.2) * 18, 560 - t * 500];
  let d = '';
  for (let i = 0; i <= 40; i++) {
    const [x, y] = stem(i / 40);
    d += `${i ? 'L' : 'M'}${f(x)},${f(y)} `;
  }
  out.push(`<path d="${d}" stroke="#000" stroke-width="4" fill="none"/>`);
  for (let i = 2; i < 38; i++) {
    const t = i / 40, [x, y] = stem(t);
    const len = 115 * Math.sin(Math.PI * Math.min(1, t * 1.1)) + 12;
    for (const s of [-1, 1]) {
      const ex = x + s * len, ey = y - len * 0.45;
      out.push(`<path d="M${f(x)},${f(y)} Q${f(x + s * len * 0.5)},${f(y - len * 0.55)} ${f(ex)},${f(ey)} Q${f(x + s * len * 0.55)},${f(y - len * 0.2)} ${f(x)},${f(y)} Z" fill="${i % 3 ? '#000' : '#fff'}" stroke="#000" stroke-width="1.5"/>`);
    }
  }
  out.push('<path d="M60,585 L240,585" stroke="#000" stroke-width="2"/>');
  return svg(300, 600, out.join(''));
}

// ------------------------------------------------------------------ puzzle box faces
function boxFrontSvg() {
  const W = 620, H = 200;
  const digits = '037419';
  let cells = '';
  for (let i = 0; i < 6; i++) {
    const x = 70 + i * 34;
    cells += `<rect x="${x}" y="72" width="30" height="56" fill="#fff" stroke="#000" stroke-width="3"/>`;
    cells += `<text x="${x + 15}" y="114" font-family="Georgia, 'Times New Roman', serif" font-size="40" text-anchor="middle" fill="#000">${digits[i]}</text>`;
  }
  let knurl = '';
  for (let i = 0; i < 4; i++) knurl += `<rect x="${388 + i * 8}" y="80" width="4" height="40" fill="#fff"/>`;
  const body = `
    <rect x="14" y="14" width="${W - 28}" height="${H - 28}" fill="none" stroke="#fff" stroke-width="4"/>
    <rect x="62" y="64" width="${6 * 34 + 4}" height="72" fill="#fff"/>
    ${cells}
    <rect x="320" y="94" width="150" height="12" fill="none" stroke="#fff" stroke-width="4"/>
    ${knurl}
    <circle cx="540" cy="88" r="17" fill="#fff"/>
    <path d="M530,94 L550,94 L558,138 L522,138 Z" fill="#fff"/>
    <circle cx="540" cy="88" r="7" fill="#000"/>
    <path d="M537,92 L543,92 L546,126 L534,126 Z" fill="#000"/>`;
  return svg(W, H, body, '#000');
}
function boxTopSvg() {
  const W = 620, H = 240;
  const star = (x, y, s) => `<path d="M${x},${y - s} L${x + s * 0.45},${y} L${x},${y + s} L${x - s * 0.45},${y} Z" fill="#fff"/>`;
  const body = `
    <rect x="18" y="18" width="${W - 36}" height="${H - 36}" rx="16" fill="none" stroke="#fff" stroke-width="4"/>
    <rect x="80" y="62" width="${W - 160}" height="${H - 124}" rx="58" fill="none" stroke="#fff" stroke-width="6"/>
    <rect x="96" y="76" width="${W - 192}" height="${H - 152}" rx="44" fill="none" stroke="#fff" stroke-width="2"/>
    ${star(W / 2, H / 2, 20)}${star(W / 2 - 70, H / 2, 10)}${star(W / 2 + 70, H / 2, 10)}
    ${star(46, H / 2, 9)}${star(W - 46, H / 2, 9)}`;
  return svg(W, H, body, '#000');
}

// ------------------------------------------------------------------ rasterise + pack
const sources = {
  damask, fleur: fleurTile, rug: rugTile, note: noteSvg(),
  tree: treeSvg(), botanical: botanicalSvg(), boxFront: boxFrontSvg(), boxTop: boxTopSvg(),
};
for (const [k, v] of Object.entries(sources)) writeFileSync(`art/${k}.svg`, v);

const gray = async (s) => sharp(Buffer.from(s), { density: 192 })
  .resize(SIZE, SIZE, { fit: 'fill', kernel: 'lanczos3' })
  .flatten({ background: '#fff' }).greyscale().raw().toBuffer();

async function pack(names, file) {
  const ch = await Promise.all(names.map((n) => gray(sources[n])));
  const out = Buffer.alloc(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) for (let c = 0; c < 4; c++) out[i * 4 + c] = ch[c][i];
  await sharp(out, { raw: { width: SIZE, height: SIZE, channels: 4 } }).png({ compressionLevel: 9 }).toFile(`${OUT}/${file}`);
  console.log(`${OUT}/${file}`);
}
await pack(['damask', 'fleur', 'rug', 'note'], 'patterns.png');
await pack(['tree', 'botanical', 'boxFront', 'boxTop'], 'decals.png');
