// Line-art tiles for the room's big surfaces, drawn after the close-up reference sheet:
//   node scripts/build-surfaces.mjs   ->  public/ink/surfaces.png (2048², one tile per channel)
//   R  floorboards   1.28 m tile: eight 0.16 m boards, grain wrapping round knots, butt joints with
//                    nail pairs, a few scratches
//   G  wallpaper     0.40 m tile: a ruled stripe band and a column of pendant motifs and rosettes
//   B  rug field     0.48 m tile: pale palmettes and vines on a dark stippled ground
//   A  rug border    0.20 m tile: a rosette band, four-fold so it reads the same along either side
// White = paper, black = ink. Sampled at world scale by the viewer's ink shader (src/engine/ink.js).
import sharp from 'sharp';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = 'public/ink', SIZE = 2048;
mkdirSync(OUT, { recursive: true }); mkdirSync('art', { recursive: true });
let seed = 977;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const r = (a, b) => a + rnd() * (b - a);
const f = (n) => n.toFixed(1);
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#fff"/>${body}</svg>`;
const poly = (pts, w, extra = '') => `<path d="M${pts.map(([x, y]) => `${f(x)},${f(y)}`).join(' L')}" fill="none" stroke="#000" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;

// ------------------------------------------------------------------ floorboards (2048 px = 1.28 m)
function floorTile() {
  const S = 2048, BW = 256;
  let s = '';
  for (let b = 0; b < 8; b++) {
    const x0 = b * BW;
    // a knot in some boards, kept clear of the tile's top and bottom so it never cuts
    const knot = rnd() < 0.6 ? { x: x0 + r(70, 186), y: r(260, S - 260), R: r(22, 38) } : null;
    // grain: long lines down the board, waving gently (periodic over the tile), parting round the knot
    const n = 10 + Math.floor(r(0, 4));
    for (let k = 0; k < n; k++) {
      const base = x0 + 12 + (k + r(0.2, 0.8)) * (BW - 24) / n;
      const A = r(2, 7), ph = r(0, 6.28), cyc = 1 + Math.floor(r(0, 3));
      let seg = [];
      const w = r(1.4, 2.6);
      for (let y = -8; y <= S + 8; y += 14) {
        let x = base + A * Math.sin((y / S) * 6.283 * cyc + ph);
        if (knot) {
          const dx = x - knot.x, dy = y - knot.y, d = Math.hypot(dx, dy) + 1e-3;
          x += (dx / d) * knot.R * 1.6 * Math.exp(-((d / (knot.R * 2.2)) ** 2));
        }
        seg.push([Math.min(x0 + BW - 6, Math.max(x0 + 6, x)), y]);
        // the pen lifts now and then
        if (rnd() < 0.035 && seg.length > 4) { s += poly(seg, w); seg = []; y += r(10, 60); }
      }
      if (seg.length > 1) s += poly(seg, w);
    }
    if (knot) {
      for (let q = 0; q < 4; q++) {
        const k = 1 - q * 0.22;
        s += `<ellipse cx="${f(knot.x)}" cy="${f(knot.y)}" rx="${f(knot.R * 0.55 * k)}" ry="${f(knot.R * 1.15 * k)}" fill="none" stroke="#000" stroke-width="${f(2.2 - q * 0.3)}"/>`;
      }
      s += `<ellipse cx="${f(knot.x)}" cy="${f(knot.y)}" rx="${f(knot.R * 0.16)}" ry="${f(knot.R * 0.34)}" fill="#000"/>`;
    }
    // butt joints, staggered board to board, each with a pair of nails either side
    const joints = [r(0, S)];
    if (rnd() < 0.5) joints.push((joints[0] + r(700, 1300)) % S);
    for (const jy of joints) {
      s += `<path d="M${x0},${f(jy)} L${x0 + BW},${f(jy)}" stroke="#000" stroke-width="5"/>`;
      s += `<path d="M${x0},${f(jy + 5)} L${x0 + BW},${f(jy + 5)}" stroke="#000" stroke-width="1.6"/>`;
      for (const dy of [-26, 30]) for (const nx of [x0 + 46, x0 + BW - 46]) {
        s += `<circle cx="${nx}" cy="${f(jy + dy)}" r="7" fill="#fff" stroke="#000" stroke-width="3"/><circle cx="${nx}" cy="${f(jy + dy)}" r="2.2" fill="#000"/>`;
      }
    }
    // the seam: a dark gap and the lit edge of the next board
    s += `<rect x="${x0}" y="-10" width="6" height="${S + 20}" fill="#000"/><path d="M${x0 + 10},0 L${x0 + 10},${S}" stroke="#000" stroke-width="1.4"/>`;
  }
  // scratches: a few short strokes across the grain
  for (let k = 0; k < 9; k++) {
    const x = r(40, S - 40), y = r(40, S - 40), a = r(-1.1, -0.4) + (rnd() < 0.5 ? 0 : 1.5), L = r(60, 170);
    s += `<path d="M${f(x)},${f(y)} q${f(Math.cos(a) * L * 0.5 + 6)},${f(Math.sin(a) * L * 0.5)} ${f(Math.cos(a) * L)},${f(Math.sin(a) * L)}" fill="none" stroke="#000" stroke-width="${f(r(1.2, 2))}" stroke-linecap="round"/>`;
  }
  return svg(S, S, s);
}

// ------------------------------------------------------------------ wallpaper (1024 px = 0.40 m)
function pendant() {   // the drop motif: an ogee frame, a solid leaf inside, scrolls, a finial above
  const half = `
    <path d="M0,-150 C60,-112 108,-44 100,26 C93,86 44,126 0,148" fill="none" stroke="#000" stroke-width="7"/>
    <path d="M0,-118 C44,-86 70,-36 64,18 C58,62 30,92 0,108" fill="none" stroke="#000" stroke-width="2.5"/>
    <path d="M0,-150 C26,-186 70,-186 66,-156 C63,-136 42,-140 46,-154" fill="none" stroke="#000" stroke-width="5" stroke-linecap="round"/>
    <path d="M100,26 C142,30 156,82 126,98 C106,108 96,88 110,82" fill="none" stroke="#000" stroke-width="5" stroke-linecap="round"/>
    <path d="M60,-70 C84,-84 100,-70 92,-54" fill="none" stroke="#000" stroke-width="3" stroke-linecap="round"/>`;
  const leaf = `<path d="M0,-66 C40,-26 48,34 0,96 C-48,34 -40,-26 0,-66 Z" fill="#000"/>
    <path d="M0,-50 L0,86" stroke="#fff" stroke-width="3"/>
    ${[-30, -6, 18, 42].map((y) => `<path d="M0,${y} L18,${y - 14} M0,${y} L-18,${y - 14}" stroke="#fff" stroke-width="2.2"/>`).join('')}
    <path d="M0,-200 L14,-182 L0,-164 L-14,-182 Z" fill="#000"/><circle cx="0" cy="-222" r="7" fill="#000"/>
    <path d="M0,150 C14,162 16,182 0,198 C-16,182 -14,162 0,150 Z" fill="#000"/>`;
  return `<g>${half}<g transform="scale(-1,1)">${half}</g>${leaf}</g>`;
}
function wallRosette() {
  let s = '';
  for (let i = 0; i < 8; i++) s += `<ellipse cx="0" cy="-24" rx="9" ry="18" transform="rotate(${i * 45})" fill="none" stroke="#000" stroke-width="3.5"/>`;
  return `<g>${s}<circle r="9" fill="#000"/><circle cx="0" cy="-62" r="5" fill="#000"/><circle cx="0" cy="62" r="5" fill="#000"/></g>`;
}
function wallTile() {
  const S = 1024;
  let s = '';
  // the stripe band, centred on the tile's edge so it wraps: strong rules, thin rules, close ruling
  for (const cx of [0, S]) {
    for (const d of [-150, 150]) s += `<path d="M${cx + d},0 L${cx + d},${S}" stroke="#000" stroke-width="6"/>`;
    for (const d of [-136, 136]) s += `<path d="M${cx + d},0 L${cx + d},${S}" stroke="#000" stroke-width="2.4"/>`;
    for (let d = -124; d <= 124; d += 8.5) s += `<path d="M${f(cx + d)},0 L${f(cx + d)},${S}" stroke="#000" stroke-width="1.7"/>`;
  }
  // the motif column: pendants, rosettes between them, a light ruling behind
  for (let x = 170; x <= S - 170; x += 15) s += `<path d="M${x},0 L${x},${S}" stroke="#000" stroke-width="0.9" opacity="0.55"/>`;
  for (const y of [256]) s += `<rect x="372" y="${y - 236}" width="280" height="450" fill="#fff"/><g transform="translate(512,${y}) scale(1.05)">${pendant()}</g>`;
  for (const y of [-256, 768, 1280]) s += `<circle cx="512" cy="${y}" r="76" fill="#fff"/><g transform="translate(512,${y}) scale(1.1)">${wallRosette()}</g>`;
  return svg(S, S, s);
}

// ------------------------------------------------------------------ rug field (1024 px = 0.48 m)
function palmette(scale = 1) {
  let s = '';
  for (let i = 0; i < 8; i++) {
    s += `<path transform="rotate(${i * 45})" d="M0,-18 C22,-44 24,-86 0,-112 C-24,-86 -22,-44 0,-18 Z" fill="#fff" stroke="#000" stroke-width="4"/>`;
    s += `<path transform="rotate(${i * 45})" d="M0,-34 L0,-92" stroke="#000" stroke-width="2"/>`;
  }
  for (let i = 0; i < 8; i++) s += `<circle transform="rotate(${i * 45 + 22.5})" cx="0" cy="-70" r="7" fill="#000"/>`;
  return `<g transform="scale(${scale})">${s}<circle r="30" fill="#fff" stroke="#000" stroke-width="5"/><circle r="12" fill="#000"/></g>`;
}
function rugTile() {
  const S = 1024;
  let s = '';
  // the ground: dense stipple over a close ruling, so the field reads dark
  for (let k = -S; k < 2 * S; k += 9) s += `<path d="M${k},0 L${k + S},${S}" stroke="#000" stroke-width="2"/>`;
  for (let i = 0; i < 9000; i++) s += `<circle cx="${f(r(0, S))}" cy="${f(r(0, S))}" r="${f(r(1.2, 2.6))}" fill="#000"/>`;
  // vines between the motifs, drawn pale with an inked edge, with leaves along them
  const vine = (pts) => {
    const [p0, p1, p2, p3] = pts; const d = `M${p0[0]},${p0[1]} C${p1[0]},${p1[1]} ${p2[0]},${p2[1]} ${p3[0]},${p3[1]}`;
    return `<path d="${d}" fill="none" stroke="#000" stroke-width="20" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round"/>`;
  };
  const vines = [[[0, 0], [180, 120], [300, 380], [512, 512]], [[S, 0], [844, 120], [724, 380], [512, 512]],
    [[0, S], [180, 904], [300, 644], [512, 512]], [[S, S], [844, 904], [724, 644], [512, 512]],
    [[512, 0], [420, 160], [600, 300], [512, 512]], [[0, 512], [160, 420], [300, 600], [512, 512]]];
  for (const v of vines) s += vine(v);
  for (let i = 0; i < 26; i++) {
    const x = r(60, S - 60), y = r(60, S - 60), a = r(0, 180);
    s += `<ellipse cx="${f(x)}" cy="${f(y)}" rx="26" ry="10" transform="rotate(${f(a)} ${f(x)} ${f(y)})" fill="#fff" stroke="#000" stroke-width="3"/>`;
  }
  for (const [x, y, k] of [[512, 512, 1.5], [0, 0, 1.1], [S, 0, 1.1], [0, S, 1.1], [S, S, 1.1], [512, 0, 0.7], [512, S, 0.7], [0, 512, 0.7], [S, 512, 0.7]]) {
    s += `<g transform="translate(${x},${y})">${palmette(k)}</g>`;
  }
  return svg(S, S, s);
}

// ------------------------------------------------------------------ rug border (512 px = 0.20 m)
function borderTile() {
  const S = 512;
  let s = '';
  for (let i = 0; i < 1600; i++) s += `<circle cx="${f(r(0, S))}" cy="${f(r(0, S))}" r="${f(r(1, 2))}" fill="#000"/>`;
  // a lattice on the diagonals joining the rosettes, leaves along it
  for (const [a, b] of [[[0, 0], [S, S]], [[S, 0], [0, S]]]) {
    s += `<path d="M${a[0]},${a[1]} L${b[0]},${b[1]}" stroke="#000" stroke-width="16"/><path d="M${a[0]},${a[1]} L${b[0]},${b[1]}" stroke="#fff" stroke-width="9"/>`;
  }
  for (const [x, y] of [[128, 128], [384, 128], [128, 384], [384, 384]]) {
    for (const rot of [45, 135]) s += `<ellipse cx="${x}" cy="${y}" rx="34" ry="12" transform="rotate(${rot} ${x} ${y})" fill="#fff" stroke="#000" stroke-width="3"/>`;
  }
  for (const [x, y, k] of [[256, 256, 0.95], [0, 0, 0.75], [S, 0, 0.75], [0, S, 0.75], [S, S, 0.75]]) s += `<g transform="translate(${x},${y})">${palmette(k)}</g>`;
  return svg(S, S, s);
}

const sources = { floor: floorTile(), wallpaper: wallTile(), rugfield: rugTile(), rugborder: borderTile() };
for (const [k, v] of Object.entries(sources)) writeFileSync(`art/${k}.svg`, v);
const gray = async (s) => sharp(Buffer.from(s), { density: 96 * SIZE / 1024 })
  .resize(SIZE, SIZE, { fit: 'fill', kernel: 'lanczos3' }).flatten({ background: '#fff' }).greyscale().raw().toBuffer();
const ch = await Promise.all(Object.values(sources).map(gray));
const out = Buffer.alloc(SIZE * SIZE * 4);
for (let i = 0; i < SIZE * SIZE; i++) for (let c = 0; c < 4; c++) out[i * 4 + c] = ch[c][i];
await sharp(out, { raw: { width: SIZE, height: SIZE, channels: 4 } }).png({ compressionLevel: 9 }).toFile(`${OUT}/surfaces.png`);
// a preview sheet of the four tiles, for checking by eye
const prev = await Promise.all(ch.map((c) => sharp(c, { raw: { width: SIZE, height: SIZE, channels: 1 } }).resize(700, 700).png().toBuffer()));
await sharp({ create: { width: 2818, height: 700, channels: 3, background: '#fff' } })
  .composite(prev.map((b, i) => ({ input: b, left: i * 706, top: 0 }))).png().toFile('build/shots/surfaces_preview.png');
console.log(`${OUT}/surfaces.png`);
