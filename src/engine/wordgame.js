// The word game in the chair: connect three words.
//
//   Thoughts rise from the bottom of the view like embers from the fire, drifting up and away toward
//   the ceiling (in perspective: they shrink and slow as they go), bump gently into one another, and
//   come to rest scattered about the view, a few a little nearer than the rest. Each is a bubble of
//   glass lit by the fire, with its word in it.
//
//   * Press a word: its bubble turns dark, the word pale.
//   * Press a word that belongs with it: that one turns too. A third that belongs with both: the three
//     glow, fade, and the count at the bottom goes up.
//   * Press one that does not belong: the word(s) you had chosen go back, a size larger. A word that
//     is wrong twice pops.
//   * When no three are left that can be connected, the round is over.
//
//   const g = createWordGame({ camera, canvas, sets, decoys, warp, onState });
//   g.begin()      a round: the sets not yet connected, with a few fresh decoys among them
//   g.close()      snap out of it (the X)
//   g.dismiss()    put away the closing message (one has moved)
//   g.update(dt)   each frame
//   onState(s)     'playing' | 'over' | 'idle'
//
// Bubbles are simulated in the camera's own space (metres: x right, y up, z ahead), then projected.
// They are kept apart on screen, not in depth, so a word is never hidden behind another.
import { BUBBLES } from './ink.js';

const NUMBER = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];
const rand = (a, b) => a + Math.random() * (b - a);
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

export function createWordGame({ camera, canvas, sets, decoys, decoysPerRound = 3, warp, onState }) {
  const root = document.createElement('div');
  root.id = 'words';
  root.innerHTML = `
    <div class="field"></div>
    <button class="close" type="button" aria-label="Snap out of it">&times;</button>
    <p class="count" aria-live="polite"><b>0</b>&thinsp;/&thinsp;${sets.length}</p>
    <div class="result" role="status"><p class="said"></p><p class="line"></p><button type="button" class="again">Play again</button></div>`;
  document.body.append(root);
  const field = root.querySelector('.field');
  const countEl = root.querySelector('.count');
  const result = root.querySelector('.result');
  root.querySelector('.close').addEventListener('click', (e) => { e.stopPropagation(); close(); });
  root.querySelector('.again').addEventListener('click', (e) => { e.stopPropagation(); begin(); });

  const solved = new Set();               // sets connected, in any round
  let bubbles = [], state = 'idle', t = 0, roundMade = 0, overAt = 0, usedDecoys = new Set();
  let selected = [];

  // ---------------------------------------------------------------- the view
  let W = 1, H = 1, f = 1;
  function measure() {
    W = canvas.clientWidth || innerWidth; H = canvas.clientHeight || innerHeight;
    f = (H / 2) / Math.tan((camera.fov * Math.PI / 180) / 2);
  }
  const safe = () => {
    const top = 72, bottom = 64, side = 10;
    return { x0: side, x1: W - side, y0: top, y1: H - bottom };
  };
  const project = (b) => ({ px: W / 2 + (b.x / b.z) * f, py: H / 2 - (b.y / b.z) * f, r: (b.rw / b.z) * f });

  // where each bubble comes to rest: scattered, best-candidate, nearer ones a little larger
  function layout(list) {
    const s = safe();
    const area = (s.x1 - s.x0) * (s.y1 - s.y0);
    const R = Math.max(30, Math.min(60, Math.sqrt((area * 0.34) / (list.length * Math.PI))));
    const placed = [];
    for (const b of list) {
      b.tz = Math.random() < 0.22 ? rand(1.32, 1.5) : rand(1.62, 2.05);      // some nearer than the rest
      const rpx = R * (1.82 / b.tz) * rand(0.94, 1.06);
      b.rw = (rpx * b.tz) / f;
      let best = null, bestScore = -Infinity;
      for (let k = 0; k < 40; k++) {
        const px = rand(s.x0 + rpx, s.x1 - rpx), py = rand(s.y0 + rpx, s.y1 - rpx);
        let score = Infinity;
        for (const p of placed) score = Math.min(score, Math.hypot(px - p.px, py - p.py) - rpx - p.r);
        if (score > bestScore) { bestScore = score; best = { px, py }; }
      }
      placed.push({ ...best, r: rpx });
      b.tx = ((best.px - W / 2) * b.tz) / f;
      b.ty = (-(best.py - H / 2) * b.tz) / f;
    }
  }

  // ---------------------------------------------------------------- a round
  function begin() {
    measure();
    result.classList.remove('on');
    for (const b of bubbles) b.el.remove();
    bubbles = []; selected = []; roundMade = 0; t = 0;
    if (solved.size >= sets.length) solved.clear();               // all done before: start afresh
    const open = sets.map((s, i) => ({ ...s, i })).filter((s) => !solved.has(s.i));
    // decoys: fresh ones each round, while there are any not yet used
    let pool = decoys.filter((d) => !usedDecoys.has(d));
    if (pool.length < decoysPerRound) { usedDecoys = new Set(); pool = decoys.slice(); }
    const these = shuffle(pool.slice()).slice(0, decoysPerRound);
    these.forEach((d) => usedDecoys.add(d));
    const words = shuffle([...open.flatMap((s) => s.words.map((w) => ({ word: w, set: s.i }))), ...these.map((w) => ({ word: w, set: -1 }))])
      .slice(0, BUBBLES);
    bubbles = words.map((w, i) => {
      const el = document.createElement('button');
      el.type = 'button'; el.className = 'bubble';
      el.innerHTML = `<span>${w.word}</span>`;
      field.append(el);
      const b = { ...w, el, strikes: 0, grow: 1, growTo: 1, phase: rand(0, 6.28), born: i * 0.26 + rand(0, 0.35),
        x: 0, y: 0, z: 1, vx: 0, vy: 0, vz: 0, state: 'wait', alpha: 0, entered: false };
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); press(b); });
      el.addEventListener('click', (e) => { e.stopPropagation(); if (e.detail === 0) press(b); });   // the keyboard
      return b;
    });
    layout(bubbles);
    for (const b of bubbles) {
      // start below the view, nearer and a little to one side, and rise
      b.z = b.tz * 0.72;
      const r0 = (b.rw / b.z) * f;
      b.x = b.tx * 0.72 + rand(-0.12, 0.12);
      b.y = -((H / 2 + r0 * 1.3 + rand(0, 60)) * b.z) / f;
      b.vy = rand(0.25, 0.4);
    }
    countEl.querySelector('b').textContent = String(solved.size);
    root.classList.add('on', 'playing');
    setState('playing');
  }

  function setState(s) { state = s; root.classList.toggle('playing', s === 'playing'); onState?.(s); }

  // ---------------------------------------------------------------- pressing
  const live = () => bubbles.filter((b) => b.state === 'rise' || b.state === 'rest');
  function press(b) {
    if (state !== 'playing' || !(b.state === 'rise' || b.state === 'rest')) return;
    if (selected.includes(b)) { deselect(b); return; }
    if (!selected.length) { select(b); return; }
    const set = selected[0].set;
    if (set >= 0 && b.set === set) {
      select(b);
      if (selected.length === 3) connect(selected.slice());
      return;
    }
    // it does not belong: what was chosen goes back, a size larger; wrong twice, it pops
    for (const s of selected.slice()) { deselect(s); strike(s); }
    b.el.classList.add('nudge'); setTimeout(() => b.el.classList.remove('nudge'), 360);
    check();
  }
  function select(b) { selected.push(b); b.el.classList.add('chosen'); }
  function deselect(b) { selected = selected.filter((s) => s !== b); b.el.classList.remove('chosen'); }
  function strike(b) {
    b.strikes++;
    if (b.strikes >= 2) {
      b.state = 'pop'; b.el.classList.add('pop'); b.popAt = t;
      setTimeout(() => b.el.remove(), 520);
    } else {
      b.growTo = 1.24; b.el.classList.add('struck');
    }
  }
  function connect(three) {
    selected = [];
    solved.add(three[0].set); roundMade++;
    const cx = three.reduce((a, b) => a + b.x, 0) / 3, cy = three.reduce((a, b) => a + b.y, 0) / 3;
    for (const b of three) {
      b.state = 'solved'; b.solvedAt = t; b.el.classList.remove('chosen'); b.el.classList.add('glow');
      b.gx = cx; b.gy = cy + 0.06;
      setTimeout(() => b.el.remove(), 2200);
    }
    countEl.querySelector('b').textContent = String(solved.size);
    countEl.classList.remove('tick'); void countEl.offsetWidth; countEl.classList.add('tick');
    check();
  }
  // the round is over when no set is left whole among the words still floating
  function check() {
    const alive = live();
    const left = sets.some((s, i) => !solved.has(i) && alive.filter((b) => b.set === i).length === 3);
    if (left) return;
    overAt = t;
    setTimeout(() => {
      // whatever is left drifts away up toward the ceiling
      for (const b of live()) { b.state = 'leave'; b.leaveAt = t; b.el.classList.remove('chosen'); }
      setState('over');
      setTimeout(() => { if (state === 'over') showResult(); }, 1400);
    }, 900);
  }
  function showResult() {
    const all = solved.size, n = sets.length;
    const said = root.querySelector('.said'), line = root.querySelector('.line');
    if (all >= n) {
      said.textContent = `All ${NUMBER[n] ?? n} connections made.`;
      line.textContent = 'Every thread in hand. Now to put the case together.';
    } else {
      const N = (k) => NUMBER[k] ?? String(k);
      const made = roundMade === 1 ? 'one connection' : `${N(roundMade)} connections`;
      said.textContent = all > roundMade ? `You made ${made} this time: ${N(all)} of ${N(n)} in all.`
        : roundMade === 0 ? 'No connections this time.' : `You made ${N(roundMade)} of ${N(n)} connections.`;
      line.textContent = all === 0 ? 'Nothing yet, but the fire is still lit. Sit a while, and look again.'
        : all >= n - 1 ? 'One thread short. The case is almost within reach.'
          : 'Each thread pulls the case a little closer to the light.';
    }
    result.classList.add('on');
  }

  function close() {
    if (state === 'idle') return;
    for (const b of bubbles) if (b.state !== 'gone') { b.state = 'leave'; b.leaveAt = t; b.fast = true; }
    result.classList.remove('on');
    selected = [];
    setState('idle');
    setTimeout(() => { if (state === 'idle') root.classList.remove('on'); }, 900);
  }
  function dismiss() {
    if (state !== 'over') return;
    result.classList.remove('on');
    setState('idle');
    setTimeout(() => { if (state === 'idle') root.classList.remove('on'); }, 700);
  }

  // ---------------------------------------------------------------- each frame
  const warpData = new Float32Array(BUBBLES * 4);
  function update(dt) {
    if (!root.classList.contains('on')) return;
    measure();
    t += dt;
    const s = safe();
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    for (let k = 0; k < steps; k++) {
      for (const b of bubbles) {
        if (b.state === 'wait') { if (t >= b.born) b.state = 'rise'; else continue; }
        if (b.state === 'gone' || b.state === 'pop') continue;
        const age = t - b.born;
        let ax = 0, ay = 0, az = 0;
        if (b.state === 'rise' || b.state === 'rest') {
          // toward its resting place, softly (a little under-damped: a gentle overshoot and settle),
          // wavering like an ember as it goes, and never quite still
          const wob = b.state === 'rise' ? 1 : 0.35;
          const tx = b.tx + Math.sin(t * 0.37 + b.phase) * 0.018;
          const ty = b.ty + Math.sin(t * 0.29 + b.phase * 1.7) * 0.014;
          const kk = 1.25, c = 1.7;
          ax = (tx - b.x) * kk - b.vx * c + Math.sin(age * 1.9 + b.phase) * 0.07 * wob;
          ay = (ty - b.y) * kk - b.vy * c + Math.sin(age * 2.6 + b.phase * 2) * 0.03 * wob;
          az = (b.tz - b.z) * 0.6 - b.vz * 1.3;
          if (b.state === 'rise' && Math.hypot(b.tx - b.x, b.ty - b.y) < 0.03) b.state = 'rest';
        } else if (b.state === 'solved') {
          // glow, then draw together and fade, rising a little
          const a = t - b.solvedAt;
          const pull = smooth((a - 0.5) / 1.2);
          ax = (b.gx - b.x) * 2.2 * pull - b.vx * 2;
          ay = (b.gy - b.y) * 2.2 * pull - b.vy * 2 + 0.03;
          az = -b.vz;
        } else if (b.state === 'leave') {
          // up and away, toward the ceiling, and further off
          ay = (b.fast ? 0.9 : 0.35) - b.vy * 0.6;
          az = 0.4 - b.vz * 0.5;
          ax = Math.sin(t * 1.3 + b.phase) * 0.03 - b.vx * 0.8;
        }
        b.vx += ax * h; b.vy += ay * h; b.vz += az * h;
        b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
        b.z = Math.max(0.6, b.z);
      }
      // kept apart on screen: a soft bounce when two touch
      const act = bubbles.filter((b) => b.state === 'rise' || b.state === 'rest');
      const P = act.map((b) => { const p = project(b); p.r *= b.grow; return p; });
      for (let i = 0; i < act.length; i++) {
        for (let j = i + 1; j < act.length; j++) {
          const A = P[i], B = P[j];
          const dx = B.px - A.px, dy = B.py - A.py;
          const d = Math.hypot(dx, dy) || 0.01;
          const min = A.r + B.r + 5;
          if (d >= min) continue;
          const nx = dx / d, ny = dy / d, push = (min - d) * 0.5;
          const a = act[i], bb = act[j];
          // positions (screen pixels -> metres at each one's depth; screen y is down)
          a.x -= (nx * push * a.z) / f; a.y += (ny * push * a.z) / f;
          bb.x += (nx * push * bb.z) / f; bb.y -= (ny * push * bb.z) / f;
          A.px -= nx * push; A.py -= ny * push; B.px += nx * push; B.py += ny * push;
          // velocities, along the line between them, with a little bounce
          const vax = (a.vx / a.z) * f, vay = -(a.vy / a.z) * f, vbx = (bb.vx / bb.z) * f, vby = -(bb.vy / bb.z) * f;
          const vn = (vbx - vax) * nx + (vby - vay) * ny;
          if (vn < 0) {
            const J = (-(1 + 0.4) * vn) / 2;
            a.vx -= (J * nx * a.z) / f; a.vy += (J * ny * a.z) / f;
            bb.vx += (J * nx * bb.z) / f; bb.vy -= (J * ny * bb.z) / f;
          }
        }
      }
      // and kept in view, once risen into it
      act.forEach((b, i) => {
        const p = P[i];
        if (!b.entered && p.py + p.r < s.y1) b.entered = true;
        const lim = (lo, hi, v) => Math.min(hi, Math.max(lo, v));
        const px = lim(s.x0 + p.r, s.x1 - p.r, p.px);
        const py = b.entered ? lim(s.y0 + p.r, s.y1 - p.r, p.py) : Math.max(s.y0 + p.r, p.py);
        if (px !== p.px) { b.x = ((px - W / 2) * b.z) / f; b.vx *= -0.3; }
        if (py !== p.py) { b.y = (-(py - H / 2) * b.z) / f; b.vy *= -0.3; }
      });
    }
    // draw
    warpData.fill(0);
    let n = 0;
    for (const b of bubbles) {
      if (b.state === 'gone' || b.state === 'wait') { b.el.style.opacity = '0'; continue; }
      b.grow += (b.growTo - b.grow) * (1 - Math.exp(-dt / 0.18));
      const p = project(b);
      if (b.base === undefined) b.base = (b.rw / b.tz) * f;     // the element's own radius, in pixels
      let alpha = Math.min(1, (t - b.born) / 0.6);
      if (b.state === 'solved') alpha = 1 - smooth((t - b.solvedAt - 0.8) / 1.2);
      if (b.state === 'leave') alpha = 1 - smooth((t - b.leaveAt) / (b.fast ? 0.7 : 1.8));
      if (b.state === 'pop') alpha = 1;
      if (alpha <= 0.001 && (b.state === 'leave' || b.state === 'solved')) { b.state = 'gone'; b.el.remove(); continue; }
      const sc = (p.r / b.base) * b.grow;
      b.el.style.width = b.el.style.height = `${(b.base * 2).toFixed(1)}px`;
      b.el.style.transform = `translate(${(p.px - b.base).toFixed(1)}px, ${(p.py - b.base).toFixed(1)}px) scale(${sc.toFixed(4)})`;
      b.el.style.fontSize = `${Math.max(13, Math.min(21, b.base * 0.38)).toFixed(1)}px`;
      if (b.state !== 'pop') b.el.style.opacity = alpha.toFixed(3);
      if (n < BUBBLES && b.state !== 'pop' && p.py - p.r < H) {
        warpData.set([p.px / W, p.py / H, p.r * b.grow * 0.97, 0.16 * alpha], n * 4); n++;
      }
    }
    warp(warpData);
  }

  return {
    begin, close, dismiss, update,
    get state() { return state; },
    get playing() { return state === 'playing'; },
    get solved() { return [...solved]; },
  };
}
