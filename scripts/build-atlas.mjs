// The labelled art of the study, packed into one greyscale atlas the ink shader samples by
// per-object rectangles: book spines, the pictures on the walls, the bullet-pocked V.R., signs
// across the street, the rooftops seen from the south window, and the letter on the desk.
//   node scripts/build-atlas.mjs  ->  public/ink/atlas.png, art/atlas.json, art/atlas/*.svg
//
// Every cell is drawn upright, as it is seen hanging on its wall (black = ink, white = paper).
// art/atlas.json maps each name to [u0, v0, u1, v1] in Blender UV convention (v up), plus the
// cell's aspect, so blender/build_study_ink.py can size and map the objects that carry it.
import sharp from 'sharp';
import { mkdirSync, writeFileSync } from 'node:fs';

const SIZE = 2048, SIZE_H = 2048, PAD = 10;   // width x height
const SERIF = "Baskerville, 'Hoefler Text', Georgia, serif";
mkdirSync('art/atlas', { recursive: true });
mkdirSync('public/ink', { recursive: true });

let seed = 1891;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const r = (a, b) => a + rnd() * (b - a);
const f = (n) => n.toFixed(1);
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const svg = (w, h, body, bg = '#fff') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
  `<rect width="${w}" height="${h}" fill="${bg}"/>${body}</svg>`;
const text = (x, y, s, size, { anchor = 'middle', italic = false, fill = '#000', ls = 0, weight = 400, rot = 0 } = {}) =>
  `<text x="${f(x)}" y="${f(y)}" ${rot ? `transform="rotate(${rot} ${f(x)} ${f(y)})"` : ''} font-family="${SERIF}" font-size="${f(size)}" ` +
  `font-weight="${weight}" ${italic ? 'font-style="italic"' : ''} letter-spacing="${ls}" text-anchor="${anchor}" fill="${fill}">${esc(s)}</text>`;

/** Wobbly hand-ruled hatching inside a clip path. */
let clipN = 0;
function hatch(clip, { x0 = 0, y0 = 0, x1, y1, gap = 6, ang = 0, w = 1.2, jitter = 1.2, cross = false, broken = 0 }) {
  const id = `c${clipN++}`;
  const lines = [];
  const L = Math.hypot(x1 - x0, y1 - y0);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const angles = cross ? [ang, ang + 70] : [ang];
  for (const a of angles) {
    const ca = Math.cos(a * Math.PI / 180), sa = Math.sin(a * Math.PI / 180);
    for (let t = -L / 2; t < L / 2; t += gap * r(0.85, 1.15)) {
      let d = '';
      let pen = false;
      for (let s = -L / 2; s <= L / 2; s += 12) {
        const px = cx + ca * s - sa * t + r(-jitter, jitter), py = cy + sa * s + ca * t + r(-jitter, jitter);
        const gapHere = broken && rnd() < broken;
        d += `${pen && !gapHere ? 'L' : 'M'}${f(px)},${f(py)} `;
        pen = !gapHere;
      }
      lines.push(`<path d="${d}" stroke="#000" stroke-width="${f(w * r(0.8, 1.2))}" fill="none" stroke-linecap="round"/>`);
    }
  }
  return `<clipPath id="${id}">${clip}</clipPath><g clip-path="url(#${id})">${lines.join('')}</g>`;
}

const cells = {};
const add = (name, w, h, body, bg) => { cells[name] = { w, h, svg: svg(w, h, body, bg) }; };

// ------------------------------------------------------------------ book spines
// Holmes's own monographs and commonplace index on the west case; reference works, the
// bookseller's disguise (British Birds, Catullus, The Holy War) and the unpublishable on the east.
const SPINES = [
  ['spine_ashes', 'On Tobacco Ashes', '', 'dark'],
  ['spine_index_v', 'Index · V', '', 'light'],
  ['spine_bradshaw', 'Bradshaw', '', 'light'],
  ['spine_rat', 'The Giant Rat of Sumatra', '', 'dark'],
];
function spine(title, sub, style) {
  const W = 84, H = 420;
  const ink = style === 'dark' ? '#fff' : '#000', bg = style === 'dark' ? '#000' : '#fff';
  let b = '';
  // raised bands and gilt rules
  for (const y of [22, 46, H - 46, H - 22]) {
    b += `<rect x="0" y="${y - 4}" width="${W}" height="8" fill="${style === 'dark' ? '#fff' : '#000'}"/>`;
    b += `<rect x="0" y="${y - 1.2}" width="${W}" height="2.4" fill="${bg}"/>`;
  }
  if (style === 'light') b += `<rect x="0" y="0" width="${W}" height="16" fill="#000"/><rect x="0" y="${H - 16}" width="${W}" height="16" fill="#000"/>`;
  // title reads top to bottom, as English spines do
  const avail = H - (sub ? 130 : 96);
  const words = title.split(' ');
  let lines = [title];
  const fit = (s, fs) => s.length * fs * 0.47 <= avail;
  if (!fit(title, 26)) {
    let best = null;
    for (let k = 1; k < words.length; k++) {
      const a = words.slice(0, k).join(' '), c = words.slice(k).join(' ');
      const m = Math.max(a.length, c.length);
      if (!best || m < best.m) best = { m, l: [a, c] };
    }
    lines = best.l;
  }
  const longest = Math.max(...lines.map((s) => s.length));
  const fs = Math.min(lines.length > 1 ? 23 : 31, avail / (longest * 0.47));
  const cx = W / 2 + (sub ? 9 : 0);
  const centre = !sub && lines.length === 1;
  const step = fs * 1.02;
  lines.forEach((s, i) => {
    const off = (i - (lines.length - 1) / 2) * step;
    b += text(cx - off + (centre ? -fs * 0.36 : fs * 0.33), H / 2, s, fs, { rot: 90, fill: ink, italic: !centre });
  });
  if (sub) {
    const sfs = Math.min(14, avail / (sub.length * 0.5));
    const sx = cx - ((lines.length - 1) / 2) * step - fs * 0.62 - 4;
    b += text(sx, H / 2, sub, sfs, { rot: 90, fill: ink, ls: 0.4 });
  }
  return { w: W, h: H, body: b, bg };
}
for (const [name, title, sub, style] of SPINES) {
  const s = spine(title, sub, style);
  add(name, s.w, s.h, s.body, s.bg);
}

// flat-lying books on the mantel: the skull rests on the Professor's treatise
function flatSpine(title, by, dark) {
  const W = 440, H = 58;
  const ink = dark ? '#fff' : '#000';
  let b = `<rect x="6" y="6" width="${W - 12}" height="${H - 12}" fill="none" stroke="${ink}" stroke-width="2"/>`;
  b += text(W / 2 - 40, H / 2 + 8, title, 24, { fill: ink, italic: true });
  b += text(W - 50, H / 2 + 6, by, 15, { fill: ink });
  return [W, H, b, dark ? '#000' : '#fff'];
}
add('mantel_asteroid', ...flatSpine('The Dynamics of an Asteroid', 'J. Moriarty', true));
add('mantel_binomial', ...flatSpine('A Treatise on the Binomial Theorem', 'J. M.', false));
add('mantel_scrapbook', ...flatSpine('Commonplace Book, 1891', '', true));

// ------------------------------------------------------------------ Reichenbach (above the mantel)
// The falls, with two small figures grappling on the ledge. The skull below sits on the
// Professor's book; neither of them went over alone.
{
  const W = 420, H = 560;
  let b = '';
  // sky
  b += hatch('<rect x="0" y="0" width="420" height="150"/>', { x1: W, y1: 150, gap: 9, w: 1, broken: 0.25 });
  // gorge walls: left and right crags, heavily hatched
  const left = 'M0,90 L60,70 L110,120 L150,110 L168,200 L150,330 L172,420 L150,560 L0,560 Z';
  const right = 'M420,60 L350,80 L300,130 L262,140 L250,230 L268,340 L246,440 L262,560 L420,560 Z';
  b += `<path d="${left}" fill="#fff" stroke="#000" stroke-width="3"/>`;
  b += hatch(`<path d="${left}"/>`, { x1: W, y1: H, gap: 4.2, ang: 62, w: 1.3, cross: true });
  b += `<path d="${right}" fill="#fff" stroke="#000" stroke-width="3"/>`;
  b += hatch(`<path d="${right}"/>`, { x1: W, y1: H, gap: 4.2, ang: 118, w: 1.3, cross: true });
  // the falling water: long vertical broken strokes, white mist at the foot
  for (let x = 170; x < 252; x += 5) {
    let d = `M${f(x + r(-2, 2))},${f(r(105, 140))}`;
    for (let y = 150; y < 470; y += 20) d += ` L${f(x + Math.sin(y * 0.03 + x) * 2)},${y}`;
    b += `<path d="${d}" stroke="#000" stroke-width="${f(r(0.6, 1.4))}" fill="none" stroke-dasharray="${f(r(20, 60))} ${f(r(6, 18))}"/>`;
  }
  b += `<ellipse cx="210" cy="480" rx="120" ry="34" fill="#fff"/>`;
  for (let i = 0; i < 40; i++) b += `<circle cx="${f(r(110, 310))}" cy="${f(r(450, 510))}" r="${f(r(1, 2.5))}" fill="#000"/>`;
  // the ledge and two figures locked together at its lip
  b += `<path d="M62,170 L150,160 L152,172 L64,182 Z" fill="#000"/>`;
  b += `<g transform="translate(128,160)">
    <path d="M-9,0 L-7,-28 L-11,-48 L-4,-50 L0,-30 L-1,0 Z" fill="#000"/>
    <circle cx="-7" cy="-56" r="6" fill="#000"/>
    <path d="M-6,-44 L10,-38" stroke="#000" stroke-width="3"/>
    <path d="M4,0 L8,-26 L14,-46 L20,-44 L16,-26 L12,0 Z" fill="#000"/>
    <circle cx="19" cy="-52" r="6" fill="#000"/>
    <path d="M14,-42 L-4,-38" stroke="#000" stroke-width="3"/>
    <rect x="14" y="-62" width="12" height="4" fill="#000"/>
  </g>`;
  b += `<rect x="0" y="520" width="420" height="40" fill="#fff"/>`;
  b += `<path d="M0,520 L420,520" stroke="#000" stroke-width="2"/>`;
  b += text(210, 548, 'Reichenbach · the fourth of May', 22, { italic: true });
  add('reichenbach', W, H, b);
}

// ------------------------------------------------------------------ the moor
{
  const W = 660, H = 480;
  let b = `<rect x="12" y="12" width="${W - 24}" height="${H - 24}" fill="none" stroke="#000" stroke-width="4"/>`;
  b += `<rect x="20" y="20" width="${W - 40}" height="${H - 40}" fill="none" stroke="#000" stroke-width="1.5"/>`;
  b += text(W / 2, 62, 'DARTMOOR', 38, { ls: 8 });
  b += text(W / 2, 88, 'with the Grimpen Mire, after the Ordnance Survey', 16, { italic: true });
  // the mire: tufts of marsh, stippled
  const mire = 'M300,250 C340,210 450,215 470,260 C490,310 430,350 360,340 C300,332 270,290 300,250 Z';
  b += `<path d="${mire}" fill="none" stroke="#000" stroke-width="1.5" stroke-dasharray="6 5"/>`;
  for (let i = 0; i < 70; i++) {
    const x = r(300, 465), y = r(232, 335);
    b += `<path d="M${f(x - 5)},${f(y)} L${f(x)},${f(y - 8)} M${f(x)},${f(y)} L${f(x)},${f(y - 10)} M${f(x + 5)},${f(y)} L${f(x)},${f(y - 8)}" stroke="#000" stroke-width="1.2"/>`;
  }
  b += text(385, 300, 'Grimpen Mire', 20, { italic: true });
  // tors: hachured hills
  for (const [x, y, name] of [[150, 170, 'High Tor'], [540, 160, 'Cleft Tor'], [170, 380, 'Black Tor'], [560, 370, 'Belliver']]) {
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * Math.PI * 2;
      b += `<path d="M${f(x + Math.cos(a) * 18)},${f(y + Math.sin(a) * 14)} L${f(x + Math.cos(a) * 32)},${f(y + Math.sin(a) * 25)}" stroke="#000" stroke-width="1.3"/>`;
    }
    b += text(x, y + 48, name, 15, { italic: true });
  }
  // houses and the road
  const house = (x, y, name, dx = 0) => `<rect x="${x - 9}" y="${y - 9}" width="18" height="18" fill="#000"/>` + text(x + dx, y + 30, name, 16);
  b += house(260, 160, 'Baskerville Hall');
  b += house(500, 420, 'Merripit House');
  b += house(110, 290, 'Lafter Hall');
  b += house(600, 260, 'Coombe Tracey', -20);
  b += `<path d="M40,420 C120,380 200,240 260,175 C320,120 420,140 520,180 C580,205 610,240 620,255" fill="none" stroke="#000" stroke-width="2" stroke-dasharray="2 6" stroke-linecap="round"/>`;
  b += `<path d="M260,176 C300,220 300,250 320,262" fill="none" stroke="#000" stroke-width="2" stroke-dasharray="2 6" stroke-linecap="round"/>`;
  // a pencilled cross, and a note in the margin
  b += `<path d="M322,190 L340,208 M340,190 L322,208" stroke="#000" stroke-width="3"/>`;
  b += text(338, 182, 'footprints — a gigantic hound', 14, { italic: true, anchor: 'start' });
  // compass
  b += `<g transform="translate(590,90)"><path d="M0,-30 L7,0 L0,30 L-7,0 Z" fill="#000"/><path d="M-30,0 L0,-5 L30,0 L0,5 Z" fill="none" stroke="#000" stroke-width="1.5"/>${text(0, -36, 'N', 16)}</g>`;
  add('dartmoor', W, H, b);
}

// ------------------------------------------------------------------ portraits in silhouette
function profile(kind) {
  // a bust in profile, facing left. Gordon: close crop and a heavy moustache; Beecher: long
  // hair to the collar and a broad clerical chin.
  const head = kind === 'gordon'
    ? 'M128,62 C100,60 86,80 88,104 L80,124 L90,128 L86,140 L94,146 L90,156 C96,168 110,170 118,168 L122,196 C96,206 70,214 58,250 L58,290 L200,290 L200,250 C190,214 168,204 152,196 L156,170 C176,150 178,120 172,96 C166,74 150,62 128,62 Z'
    : 'M130,56 C100,54 84,78 86,104 L78,126 L88,130 L84,142 L92,148 L88,160 C94,174 108,176 120,174 L118,198 C90,208 66,218 56,252 L56,290 L202,290 L202,252 C194,220 176,204 164,198 C178,186 186,160 184,130 C184,100 174,72 152,62 C146,58 138,56 130,56 Z';
  let b = `<path d="${head}" fill="#000"/>`;
  if (kind === 'gordon') b += '<path d="M86,138 C92,146 100,146 108,140" stroke="#fff" stroke-width="2.5" fill="none"/>';
  return b;
}
for (const [name, label] of [['gordon', 'General Gordon'], ['beecher', 'Henry Ward Beecher']]) {
  const W = 260, H = 340;
  let b = `<ellipse cx="130" cy="160" rx="112" ry="140" fill="#fff" stroke="#000" stroke-width="5"/>`;
  b += `<clipPath id="ov${name}"><ellipse cx="130" cy="160" rx="106" ry="134"/></clipPath><g clip-path="url(#ov${name})">${profile(name)}</g>`;
  b += text(130, 326, label, 22, { italic: true });
  add(`portrait_${name}`, W, H, b);
}

// ------------------------------------------------------------------ the woman (cabinet photograph)
{
  const W = 230, H = 320;
  let b = `<rect x="14" y="14" width="${W - 28}" height="${H - 70}" fill="#000"/>`;
  // her figure in an evening gown, a pale shape against the studio dark
  b += `<path d="M115,52 C100,52 94,64 96,76 C92,80 90,86 94,90 C98,102 106,106 106,112 C88,118 80,130 82,150 L90,188 C78,210 64,240 56,264 L174,264 C166,240 152,210 140,188 L148,150 C150,130 142,118 124,112 C124,106 132,100 136,88 C140,72 132,52 115,52 Z" fill="#fff"/>`;
  b += `<path d="M98,58 C104,40 130,40 136,58 C132,50 102,50 98,58 Z" fill="#fff"/>`;
  b += `<path d="M96,150 C108,158 122,158 134,150" stroke="#000" stroke-width="2" fill="none"/>`;
  b += text(W / 2, H - 26, 'The Woman', 26, { italic: true });
  add('woman', W, H, b);
}

// ------------------------------------------------------------------ the dancing men
{
  const W = 420, H = 300;
  let b = '';
  seed = 1903;
  const man = (x, y, flag) => {
    const a1 = r(-1.2, 1.2), a2 = r(-1.2, 1.2), l1 = r(-0.7, 0.7), l2 = r(-0.7, 0.7);
    const arm = (a, s) => `M${x},${y - 18} L${f(x + s * 14 * Math.cos(a))},${f(y - 18 - 14 * Math.sin(a))}`;
    const leg = (a, s) => `M${x},${y} L${f(x + s * 9 + 8 * Math.sin(a))},${f(y + 18)}`;
    let g = `<circle cx="${x}" cy="${y - 30}" r="5" fill="#000"/>`;
    g += `<path d="M${x},${y - 25} L${x},${y} ${arm(a1, -1)} ${arm(a2, 1)} ${leg(l1, -1)} ${leg(l2, 1)}" stroke="#000" stroke-width="3" fill="none" stroke-linecap="round"/>`;
    if (flag) g += `<path d="M${f(x + 14 * Math.cos(a2))},${f(y - 18 - 14 * Math.sin(a2))} l0,-14 l10,5 l-10,5" fill="#000" stroke="#000" stroke-width="1.5"/>`;
    return g;
  };
  for (let row = 0; row < 4; row++) {
    const n = row === 3 ? 6 : 11;
    for (let i = 0; i < n; i++) b += man(32 + i * 36, 66 + row * 66, rnd() < 0.18);
  }
  b += text(W - 20, H - 12, 'Elrige’s, by the stable door', 15, { italic: true, anchor: 'end' });
  add('dancing', W, H, b);
}

// ------------------------------------------------------------------ a chemical plate (replaces the V.R.)
// An engraved plate of the apparatus for distilling coal-tar, after the textbooks of the day: his
// "researches into the coal-tar derivatives".
{
  const W = 560, H = 430;
  let b = `<rect x="10" y="10" width="${W - 20}" height="${H - 20}" fill="none" stroke="#000" stroke-width="3"/>`;
  b += `<rect x="18" y="18" width="${W - 36}" height="${H - 36}" fill="none" stroke="#000" stroke-width="1"/>`;
  b += text(W / 2, 52, 'PLATE IV.', 20, { ls: 4 });
  b += text(W / 2, 78, 'The Destructive Distillation of Coal-Tar', 21, { italic: true });
  // the furnace and retort (Fig. 1)
  b += `<path d="M70,330 L170,330 L170,250 L70,250 Z" fill="#fff" stroke="#000" stroke-width="2.5"/>`;
  b += hatch('<path d="M70,330 L170,330 L170,250 L70,250 Z"/>', { x0: 60, y0: 240, x1: 180, y1: 340, gap: 5, ang: 0, w: 1 });
  for (let k = 0; k < 4; k++) b += `<path d="M${85 + k * 22},300 q6,-14 0,-26 q-6,14 0,26" fill="#fff" stroke="#000" stroke-width="1.5"/>`;
  b += `<ellipse cx="120" cy="215" rx="58" ry="44" fill="#fff" stroke="#000" stroke-width="2.5"/>`;
  b += `<path d="M150,190 C210,160 270,170 330,205" fill="none" stroke="#000" stroke-width="10"/>`;
  b += `<path d="M150,190 C210,160 270,170 330,205" fill="none" stroke="#fff" stroke-width="6"/>`;
  b += hatch('<ellipse cx="120" cy="222" rx="52" ry="34"/>', { x0: 60, y0: 180, x1: 180, y1: 260, gap: 4, ang: 30, w: 0.9, cross: true });
  // the condenser in its cold-water bath, and the receiver (Fig. 2)
  b += `<rect x="300" y="190" width="120" height="70" fill="#fff" stroke="#000" stroke-width="2.5"/>`;
  b += hatch('<rect x="302" y="215" width="116" height="43"/>', { x0: 300, y0: 210, x1: 420, y1: 260, gap: 6, ang: 0, w: 0.8, broken: 0.3 });
  b += `<path d="M330,205 L440,250 L440,300" fill="none" stroke="#000" stroke-width="4"/>`;
  b += `<path d="M410,300 C405,340 420,360 440,362 C460,360 475,340 470,300 Z" fill="#fff" stroke="#000" stroke-width="2.5"/>`;
  b += hatch('<path d="M412,330 C414,350 425,358 440,359 C455,358 466,350 468,330 Z"/>', { x0: 405, y0: 325, x1: 475, y1: 362, gap: 3.5, ang: 0, w: 1 });
  // lettered parts
  for (const [x, y, l] of [[120, 352, 'A'], [120, 170, 'B'], [360, 182, 'C'], [455, 290, 'D'], [492, 345, 'E']]) b += text(x, y, l, 18, { italic: true });
  b += text(120, 388, 'Fig. 1. Retort and furnace.', 15, { italic: true });
  b += text(420, 388, 'Fig. 2. Condenser and receiver.', 15, { italic: true });
  b += text(W / 2, 410, 'A, fire;  B, retort;  C, worm in cold water;  D, tar;  E, ammoniacal liquor.', 13);
  add('chemplate', W, H, b);
}

// ------------------------------------------------------------------ the barque Gloria Scott
{
  const W = 480, H = 360;
  let b = '';
  b += hatch('<rect x="0" y="0" width="480" height="230"/>', { x1: W, y1: 230, gap: 7, w: 1, broken: 0.2 });
  b += `<path d="M110,232 L370,232 L340,262 L140,262 Z" fill="#000"/>`;
  for (const [x, h] of [[180, 170], [250, 190], [315, 150]]) {
    b += `<path d="M${x},232 L${x},${232 - h}" stroke="#000" stroke-width="4"/>`;
    for (let k = 0; k < 3; k++) {
      const y = 232 - h + 18 + k * (h / 3.4), wd = 44 - k * 4;
      b += `<path d="M${x - wd},${y} C${x - wd / 2},${y + 18} ${x + wd / 2},${y + 18} ${x + wd},${y} L${x + wd - 4},${y + 34} C${x},${y + 46} ${x},${y + 46} ${x - wd + 4},${y + 34} Z" fill="#fff" stroke="#000" stroke-width="2.5"/>`;
    }
  }
  b += `<path d="M370,232 L440,200" stroke="#000" stroke-width="3"/>`;
  // a heavy sea
  const sea = 'M0,250 C40,230 80,262 120,248 C170,230 210,270 260,252 C320,232 360,268 410,246 C440,236 460,244 480,240 L480,320 L0,320 Z';
  b += `<path d="${sea}" fill="#fff" stroke="#000" stroke-width="2.5"/>`;
  b += hatch(`<path d="${sea}"/>`, { x1: W, y1: 320, gap: 4, ang: -8, w: 1.2 });
  b += `<rect x="0" y="320" width="480" height="40" fill="#fff"/>`;
  b += text(W / 2, 348, 'The Gloria Scott, outward bound, 1855', 21, { italic: true });
  add('gloria', W, H, b);
}

// ------------------------------------------------------------------ the Devil's-foot root
{
  const W = 300, H = 620;
  let b = '';
  const stem = (t) => [150 + Math.sin(t * 2.2) * 16, 430 - t * 400];
  let d = '';
  for (let i = 0; i <= 40; i++) { const [x, y] = stem(i / 40); d += `${i ? 'L' : 'M'}${f(x)},${f(y)} `; }
  b += `<path d="${d}" stroke="#000" stroke-width="4" fill="none"/>`;
  for (let i = 3; i < 38; i += 2) {
    const t = i / 40, [x, y] = stem(t);
    const len = 84 * Math.sin(Math.PI * Math.min(1, t * 1.1)) + 10;
    for (const s of [-1, 1]) {
      const ex = x + s * len, ey = y - len * 0.5;
      b += `<path d="M${f(x)},${f(y)} Q${f(x + s * len * 0.5)},${f(y - len * 0.6)} ${f(ex)},${f(ey)} Q${f(x + s * len * 0.55)},${f(y - len * 0.15)} ${f(x)},${f(y)} Z" fill="${i % 4 === 1 ? '#000' : '#fff'}" stroke="#000" stroke-width="1.5"/>`;
    }
  }
  // the root, shaped unmistakably like a foot, toes and all
  b += `<path d="M138,430 C120,470 90,488 88,512 C86,534 118,540 160,536 C196,534 222,530 226,516 C230,500 200,494 170,486 C160,470 158,450 160,430 Z" fill="#000"/>`;
  for (const [x, y, rr] of [[230, 506, 9], [226, 524, 8], [214, 536, 7], [198, 541, 6], [182, 543, 5]]) b += `<circle cx="${x}" cy="${y}" r="${rr}" fill="#000"/>`;
  b += `<path d="M90,512 C70,520 60,540 66,560" stroke="#000" stroke-width="1.5" fill="none"/>`;
  b += `<path d="M40,570 L260,570" stroke="#000" stroke-width="1.5"/>`;
  b += text(150, 596, 'Radix pedis diaboli', 26, { italic: true });
  add('devilsfoot', W, H, b);
}

// ------------------------------------------------------------------ rooftops from the south window
{
  const W = 1024, H = 512;
  let b = '';
  b += hatch('<rect x="0" y="0" width="1024" height="300"/>', { x1: W, y1: 300, gap: 10, w: 1, broken: 0.35 });
  seed = 55;
  let roof = 'M0,512 L0,330';
  let x = 0;
  const chimneys = [];
  while (x < W) {
    const w = r(70, 150), h = r(290, 360), kind = rnd();
    if (kind < 0.5) roof += ` L${f(x)},${f(h)} L${f(x + w * 0.5)},${f(h - r(30, 60))} L${f(x + w)},${f(h)}`;
    else roof += ` L${f(x)},${f(h)} L${f(x + w)},${f(h)}`;
    if (rnd() < 0.7) chimneys.push([x + w * r(0.2, 0.8), h - r(20, 50)]);
    x += w;
  }
  roof += ` L${W},512 Z`;
  b += `<path d="${roof}" fill="#fff" stroke="#000" stroke-width="3"/>`;
  b += hatch(`<path d="${roof}"/>`, { x1: W, y1: H, gap: 4, ang: 0, w: 1.3, cross: true });
  // a spire
  b += `<path d="M700,300 L716,120 L732,300 Z" fill="#000"/><path d="M716,120 L716,96 M708,104 L724,104" stroke="#000" stroke-width="3"/>`;
  for (const [cx, cy] of chimneys) {
    b += `<rect x="${f(cx - 16)}" y="${f(cy - 40)}" width="32" height="60" fill="#000"/>`;
    for (let k = 0; k < 3; k++) b += `<rect x="${f(cx - 14 + k * 10)}" y="${f(cy - 54)}" width="7" height="16" fill="#000"/>`;
    b += `<path d="M${f(cx)},${f(cy - 58)} C${f(cx - 20)},${f(cy - 90)} ${f(cx + 30)},${f(cy - 110)} ${f(cx + 10)},${f(cy - 150)}" stroke="#000" stroke-width="1.5" fill="none" stroke-dasharray="8 6"/>`;
  }
  add('rooftops', W, H, b);
}

// ------------------------------------------------------------------ across Baker Street
add('fascia_bradley', 640, 84, `<rect x="6" y="6" width="628" height="72" fill="none" stroke="#fff" stroke-width="3"/>` +
  text(320, 56, 'BRADLEY · TOBACCONIST', 34, { fill: '#fff', ls: 2 }), '#000');
add('sign_baker', 380, 76, `<rect x="5" y="5" width="370" height="66" fill="none" stroke="#000" stroke-width="4"/>` +
  text(190, 50, 'BAKER STREET · W.', 28, { ls: 1 }));
add('sign_lodgings', 260, 120, text(130, 52, 'Apartments', 34, { italic: true }) + text(130, 92, 'to let', 26, { italic: true }));

// ------------------------------------------------------------------ the long-case clock, stopped
{
  const W = 320, H = 320, cx = 160, cy = 160;
  let b = `<circle cx="${cx}" cy="${cy}" r="150" fill="#fff" stroke="#000" stroke-width="6"/>`;
  b += `<circle cx="${cx}" cy="${cy}" r="112" fill="none" stroke="#000" stroke-width="1.5"/>`;
  const R = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  R.forEach((s, i) => {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    b += text(cx + Math.cos(a) * 128, cy + Math.sin(a) * 128 + 8, s, 22, { rot: 0 });
  });
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const l = i % 5 ? 4 : 9;
    b += `<path d="M${f(cx + Math.cos(a) * 112)},${f(cy + Math.sin(a) * 112)} L${f(cx + Math.cos(a) * (112 - l))},${f(cy + Math.sin(a) * (112 - l))}" stroke="#000" stroke-width="1.5"/>`;
  }
  // a quarter past four
  const hand = (frac, len, w) => {
    const a = frac * Math.PI * 2 - Math.PI / 2;
    return `<path d="M${cx},${cy} L${f(cx + Math.cos(a) * len)},${f(cy + Math.sin(a) * len)}" stroke="#000" stroke-width="${w}" stroke-linecap="round"/>`;
  };
  b += hand((4 + 15 / 60) / 12, 62, 7) + hand(15 / 60, 98, 4) + `<circle cx="${cx}" cy="${cy}" r="8" fill="#000"/>`;
  b += text(cx, cy + 58, 'Tempus fugit', 15, { italic: true });
  add('clockface', W, H, b);
}

// ------------------------------------------------------------------ the Matilda Briggs (the hall)
// A great dark painting of a storm: a ship heeled over under a breaking wave, lightning splitting
// the sky, and a lighthouse on its rock that cannot help her.
{
  const W = 560, H = 430, SEA = 250;
  let b = '';
  // the sky: dense cross-hatching, paler in a ragged break in the cloud
  b += hatch(`<rect x="0" y="0" width="${W}" height="${SEA + 20}"/>`, { x1: W, y1: SEA + 20, gap: 3.0, ang: 24, w: 1.35, cross: true });
  const rift = 'M282,46 C300,30 322,40 336,28 C356,16 376,34 398,24 C420,18 440,36 462,40 C478,46 470,58 452,60 C436,70 414,62 398,72 C380,80 364,66 346,74 C326,82 304,70 290,66 C276,60 274,52 282,46 Z';
  b += `<path d="${rift}" fill="#fff"/>`;
  b += hatch(`<path d="${rift}"/>`, { x1: W, y1: 90, gap: 7, ang: 14, w: 0.8, broken: 0.35 });
  // lightning: a broad white fork from the break down to the sea, outlined in black
  const bolt = 'M384,64 L396,66 L376,118 L392,120 L356,178 L370,180 L330,252 L338,190 L326,188 L350,132 L336,130 Z';
  b += `<path d="${bolt}" fill="#fff" stroke="#000" stroke-width="2"/>`;
  b += `<path d="M352,150 L326,172 L318,196" stroke="#fff" stroke-width="3" fill="none"/>`;
  // the rock and the lighthouse, its beam a pale wedge reaching for the ship
  b += `<path d="M560,${SEA - 16} L470,${SEA - 6} L452,${SEA + 30} L560,${SEA + 40} Z" fill="#000"/>`;
  b += `<path d="M502,${SEA - 100} L270,${SEA - 132} L276,${SEA - 92} Z" fill="#fff" opacity="0.8"/>`;
  b += `<path d="M500,${SEA - 92} L493,${SEA - 92} L483,${SEA - 8} L522,${SEA - 8} L511,${SEA - 92} Z" fill="#fff" stroke="#000" stroke-width="2.5"/>`;
  for (const y of [SEA - 70, SEA - 44, SEA - 20]) b += `<path d="M${485 + (SEA - y) * 0.02},${y} L${519 - (SEA - y) * 0.02},${y}" stroke="#000" stroke-width="7"/>`;
  b += `<rect x="492" y="${SEA - 108}" width="20" height="16" fill="#fff" stroke="#000" stroke-width="2"/>`;
  b += `<path d="M488,${SEA - 108} L502,${SEA - 122} L516,${SEA - 108} Z" fill="#000"/>`;
  // the sea: a heavy swell, black and cross-hatched
  const swell = `M0,${SEA} C60,${SEA - 20} 110,${SEA + 18} 170,${SEA + 4} C240,${SEA - 14} 300,${SEA + 22} 380,${SEA + 6} C440,${SEA - 6} 500,${SEA + 24} 560,${SEA + 14} L560,${H - 40} L0,${H - 40} Z`;
  b += `<path d="${swell}" fill="#fff" stroke="#000" stroke-width="2.5"/>`;
  b += hatch(`<path d="${swell}"/>`, { x1: W, y1: H, gap: 3.0, ang: -6, w: 1.4, cross: true });
  // a great wave rearing up behind the ship, lighter than the sky, white along its curling lip
  const wave = `M0,${SEA + 60} C20,${SEA - 40} 60,${SEA - 120} 130,${SEA - 150} C180,${SEA - 170} 236,${SEA - 160} 258,${SEA - 128} ` +
    `C240,${SEA - 140} 214,${SEA - 136} 204,${SEA - 118} C222,${SEA - 120} 236,${SEA - 108} 230,${SEA - 96} ` +
    `C180,${SEA - 110} 120,${SEA - 70} 92,${SEA + 10} C80,${SEA + 50} 60,${SEA + 80} 0,${SEA + 90} Z`;
  b += `<path d="${wave}" fill="#fff" stroke="#000" stroke-width="3"/>`;
  b += hatch(`<path d="${wave}"/>`, { x1: 260, y1: SEA + 90, y0: SEA - 170, gap: 5.5, ang: 62, w: 1.2 });
  b += `<path d="M130,${SEA - 150} C180,${SEA - 170} 236,${SEA - 160} 258,${SEA - 128} C240,${SEA - 140} 214,${SEA - 136} 204,${SEA - 118} C190,${SEA - 136} 160,${SEA - 142} 130,${SEA - 136} Z" fill="#fff"/>`;
  for (let i = 0; i < 70; i++) {
    const t = r(0, 1), x = 120 + t * 150 + r(-10, 30), y = SEA - 150 - Math.sin(t * Math.PI) * 18 + r(-34, 14);
    b += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r(0.8, 2.6))}" fill="#fff" stroke="#000" stroke-width="0.6"/>`;
  }
  // the ship, in front of the wave, heeled hard over, masts raking, sails torn and streaming
  b += `<g transform="translate(205,${SEA + 2}) rotate(-22)">
    <path d="M-90,0 L90,0 L70,30 L-74,30 Z" fill="#000"/>
    <path d="M-34,0 L-34,-132 M32,0 L32,-114 M74,0 L110,-34" stroke="#000" stroke-width="4.5"/>
    <path d="M-34,-120 C-8,-112 4,-90 -10,-68 L-34,-70 Z" fill="#fff" stroke="#000" stroke-width="2.2"/>
    <path d="M-34,-62 C-2,-56 12,-34 -2,-14 L-34,-16 Z" fill="#fff" stroke="#000" stroke-width="2.2"/>
    <path d="M32,-106 C58,-100 72,-88 94,-96 C78,-82 62,-78 50,-66 L32,-68 Z" fill="#fff" stroke="#000" stroke-width="2.2"/>
    <path d="M32,-58 C52,-56 60,-44 74,-50 C64,-38 52,-32 46,-20 L32,-22 Z" fill="#fff" stroke="#000" stroke-width="2.2"/>
    <path d="M-34,-132 L-90,0 M32,-114 L90,0 M-34,-132 L32,-114" stroke="#000" stroke-width="1.1"/>
  </g>`;
  // spray across her bows, and flecks of foam on the swell
  for (let i = 0; i < 40; i++) b += `<circle cx="${f(r(130, 320))}" cy="${f(r(SEA - 30, SEA + 16))}" r="${f(r(0.8, 2.2))}" fill="#fff" stroke="#000" stroke-width="0.5"/>`;
  for (let i = 0; i < 26; i++) {
    const x = r(10, 540), y = r(SEA + 24, H - 50);
    b += `<path d="M${f(x)},${f(y)} c8,-5 16,-5 24,0" stroke="#fff" stroke-width="1.8" fill="none"/>`;
  }
  b += `<rect x="0" y="${H - 40}" width="${W}" height="40" fill="#fff"/>`;
  b += `<path d="M0,${H - 40} L${W},${H - 40}" stroke="#000" stroke-width="2"/>`;
  b += text(W / 2, H - 13, 'The Matilda Briggs, lost with all hands', 21, { italic: true });
  add('matilda', W, H, b);
}
// ------------------------------------------------------------------ pack
const names = Object.keys(cells).sort((a, b) => cells[b].h - cells[a].h);
let x = PAD, y = PAD, rowH = 0;
const rects = {};
for (const n of names) {
  const c = cells[n];
  if (x + c.w + PAD > SIZE) { x = PAD; y += rowH + PAD * 2; rowH = 0; }
  c.x = x; c.y = y;
  x += c.w + PAD * 2; rowH = Math.max(rowH, c.h);
  if (y + c.h > SIZE_H) throw new Error(`atlas overflow at ${n} y=${y}`);
  rects[n] = { rect: [c.x / SIZE, 1 - (c.y + c.h) / SIZE_H, (c.x + c.w) / SIZE, 1 - c.y / SIZE_H], aspect: c.w / c.h };
}
const layers = await Promise.all(names.map(async (n) => {
  const c = cells[n];
  writeFileSync(`art/atlas/${n}.svg`, c.svg);
  return { input: await sharp(Buffer.from(c.svg), { density: 96 }).resize(c.w, c.h).png().toBuffer(), left: c.x, top: c.y };
}));
await sharp({ create: { width: SIZE, height: SIZE_H, channels: 3, background: '#ffffff' } })
  .composite(layers).greyscale().png({ compressionLevel: 9 }).toFile('public/ink/atlas.png');
writeFileSync('art/atlas.json', JSON.stringify(rects, null, 1));
console.log(`public/ink/atlas.png: ${names.length} cells, used to y=${y + rowH}`);
