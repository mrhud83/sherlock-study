// The word game in the chair: connect three words.
//
//   As the lamps go out, the words fade in below and drift up into the dark, each on a small inked
//   plaque, and come to rest in mid-air, scattered about the view, hovering a little.
//
//   * Tap a word: its plaque turns pale, the word dark (chosen).
//   * Tap a word that belongs with it: that one turns too. A third that belongs with both: the three
//     glide together, glow, and are gone; the count at the bottom goes up.
//   * Tap one that does not belong: the chosen ones go back, and each recedes a little from the
//     front, smaller and dimmer (still easy to read and to press). Wrong a third time, a word fades
//     away.
//   * Hold a word and drag it: it moves where you take it, and the others give way before it like
//     the like poles of magnets, settling where they are pushed to.
//   * When no three are left that can be connected, the round is over.
//
//   const g = createWordGame({ canvas, sets, decoys, music, onState, instructions });   music: from ambient.js
//   g.begin()      a round: the sets not yet connected, with a few fresh decoys among them
//   g.close()      snap out of it (the X)
//   g.dismiss()    put away the closing message (one has moved)
//   g.update(dt)   each frame
//   onState(s)     'playing' | 'over' | 'idle'
//
// Everything is in screen pixels: a word's place, the place it rests at (`home`), and its size.

const NUMBER = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];
const rand = (a, b) => a + Math.random() * (b - a);
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const easeOut = (x) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;
const MAX_WORDS = 21;
const TAP_PX = 7;
// how far a word recedes with each wrong guess (scale, opacity); the third takes it away
const RECEDE = [[1, 1], [0.86, 0.84], [0.74, 0.7]];

export function createWordGame({ canvas, sets, decoys, decoysPerRound = 3, music, onState, onConnect, instructions }) {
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
  let words = [], state = 'idle', t = 0, roundMade = 0, usedDecoys = new Set();
  let selected = [];
  let drag = null;                        // {w, id, dx, dy, x0, y0, moved, px, py}

  // ---------------------------------------------------------------- the view
  let W = 1, H = 1, cardBottom = 0;
  const measure = () => {
    const width = canvas.clientWidth || innerWidth, height = canvas.clientHeight || innerHeight;
    if (width !== W || height !== H) {
      W = width; H = height;
      if (cardBottom) cardBottom = instructions.getBoundingClientRect().bottom + 12;
    }
  };
  const safe = () => ({ x0: 10, x1: W - 10, y0: Math.max(74,cardBottom), y1: H - 66 });
  const keepIn = (w, x, y) => {
    const s = safe(), hw = w.w / 2, hh = w.h / 2;
    return [Math.min(s.x1 - hw, Math.max(s.x0 + hw, x)), Math.min(s.y1 - hh, Math.max(s.y0 + hh, y))];
  };

  // where each word comes to rest: scattered (best of many tries), never overlapping
  function layout(list) {
    const s = safe(), placed = [];
    for (const w of list) {
      let best = null, bestScore = -Infinity;
      for (let k = 0; k < 60; k++) {
        const x = rand(s.x0 + w.w / 2, s.x1 - w.w / 2), y = rand(s.y0 + w.h / 2, s.y1 - w.h / 2);
        let score = Infinity;
        for (const p of placed) {
          const gx = Math.abs(x - p.x) - (w.w + p.w) / 2, gy = Math.abs(y - p.y) - (w.h + p.h) / 2;
          score = Math.min(score, Math.max(gx, gy * 1.6));
        }
        if (score > bestScore) { bestScore = score; best = { x, y }; }
      }
      placed.push({ ...best, w: w.w, h: w.h });
      w.hx = best.x; w.hy = best.y;
    }
  }

  // ---------------------------------------------------------------- a round
  function begin() {
    instructions?.classList.add('on');
    cardBottom = instructions ? instructions.getBoundingClientRect().bottom + 12 : 0;
    measure();
    result.classList.remove('on');
    for (const w of words) w.el.remove();
    words = []; selected = []; roundMade = 0; t = 0; drag = null;
    if (solved.size >= sets.length) solved.clear();               // all done before: start afresh
    const open = sets.map((s, i) => ({ ...s, i })).filter((s) => !solved.has(s.i));
    let pool = decoys.filter((d) => !usedDecoys.has(d));          // fresh decoys each round, while any are left
    if (pool.length < decoysPerRound) { usedDecoys = new Set(); pool = decoys.slice(); }
    const these = shuffle(pool.slice()).slice(0, decoysPerRound);
    these.forEach((d) => usedDecoys.add(d));
    const list = shuffle([...open.flatMap((s) => s.words.map((x) => ({ word: x, set: s.i }))), ...these.map((x) => ({ word: x, set: -1 }))])
      .slice(0, MAX_WORDS);
    words = list.map((x, i) => {
      const el = document.createElement('button');
      el.type = 'button'; el.className = 'word';
      el.innerHTML = `<span>${x.word}</span>`;
      field.append(el);
      const w = { ...x, el, strikes: 0, phase: rand(0, 6.28), born: 0.15 + i * 0.16 + rand(0, 0.3),
        x: 0, y: 0, vx: 0, vy: 0, hx: 0, hy: 0, w: 0, h: 0, state: 'wait',
        scale: 0.82, scaleTo: 1, alpha: 0, alphaTo: 1, lift: 0 };
      el.addEventListener('pointerdown', (e) => grab(e, w));
      el.addEventListener('click', (e) => { e.stopPropagation(); if (e.detail === 0) press(w); });   // the keyboard
      return w;
    });
    for (const w of words) { w.w = w.el.offsetWidth; w.h = w.el.offsetHeight; }
    layout(words);
    for (const w of words) {
      // from below, a little to one side, drifting up to rest
      w.x = w.hx + rand(-30, 30);
      w.y = H + w.h + rand(20, 140) + (w.hy / H) * 120;
      w.vy = -rand(40, 80);
    }
    countEl.querySelector('b').textContent = String(solved.size);
    root.classList.add('on');
    setState('playing');
    music.play();
  }

  function hideInstructions() { instructions?.classList.remove('on'); cardBottom = 0; }
  function setState(s) { if (s !== 'playing') hideInstructions(); state = s; root.classList.toggle('playing', s === 'playing'); onState?.(s); }

  // ---------------------------------------------------------------- holding, dragging, tapping
  const pressable = (w) => w.state === 'rise' || w.state === 'rest';
  function grab(e, w) {
    e.preventDefault(); e.stopPropagation();
    if (state !== 'playing' || !pressable(w) || drag) return;
    try { w.el.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
    drag = { w, id: e.pointerId, dx: e.clientX - w.x, dy: e.clientY - w.y, x0: e.clientX, y0: e.clientY, moved: false, px: w.x, py: w.y };
  }
  addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < TAP_PX) return;
    if (!drag.moved) { drag.moved = true; drag.w.el.classList.add('held'); drag.w.state = 'rest'; }
    [drag.px, drag.py] = keepIn(drag.w, e.clientX - drag.dx, e.clientY - drag.dy);
  });
  const letGo = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { w, moved } = drag;
    drag = null;
    w.el.classList.remove('held');
    if (moved) { w.hx = w.x; w.hy = w.y; w.vx *= 0.3; w.vy *= 0.3; }    // it rests where it is put
    else if (e.type === 'pointerup') press(w);
  };
  addEventListener('pointerup', letGo);
  addEventListener('pointercancel', letGo);

  function press(w) {
    if (state !== 'playing' || !pressable(w)) return;
    if (cardBottom) hideInstructions();
    if (selected.includes(w)) { deselect(w); return; }
    if (!selected.length) { select(w); return; }
    const set = selected[0].set;
    if (set >= 0 && w.set === set) {
      select(w);
      if (selected.length === 3) connect(selected.slice());
      return;
    }
    // it does not belong: the chosen ones go back, each a little further from the front
    for (const s of selected.slice()) { deselect(s); strike(s); }
    w.el.classList.remove('nudge'); void w.el.offsetWidth; w.el.classList.add('nudge');
    check();
  }
  function select(w) { selected.push(w); w.el.classList.add('chosen'); }
  function deselect(w) { selected = selected.filter((s) => s !== w); w.el.classList.remove('chosen'); }
  function strike(w) {
    w.strikes++;
    if (w.strikes >= 3) { w.state = 'fade'; w.fadeAt = t; w.el.classList.add('gone'); return; }
    [w.scaleTo, w.alphaTo] = RECEDE[w.strikes];
    w.el.classList.toggle('far', w.strikes >= 1);
  }
  function connect(three) {
    selected = [];
    solved.add(three[0].set); roundMade++;
    onConnect?.(sets[three[0].set].name);
    // they glide together, a little above where they met, and glow
    const cx = three.reduce((a, w) => a + w.x, 0) / 3, cy = three.reduce((a, w) => a + w.y, 0) / 3;
    const total = three.reduce((a, w) => a + w.w, 0) + 16;
    let x = cx - total / 2;
    for (const w of three) {
      w.state = 'solved'; w.solvedAt = t; w.from = [w.x, w.y];
      w.gx = x + w.w / 2; w.gy = Math.min(Math.max(cy - 10, safe().y0 + w.h), safe().y1 - w.h);
      x += w.w + 8;
      w.el.classList.remove('chosen', 'far'); w.el.classList.add('chosen', 'glow');
    }
    // keep the line of three on screen
    const s = safe(), left = three[0].gx - three[0].w / 2, right = three[2].gx + three[2].w / 2;
    const shift = left < s.x0 ? s.x0 - left : right > s.x1 ? s.x1 - right : 0;
    for (const w of three) w.gx += shift;
    countEl.querySelector('b').textContent = String(solved.size);
    countEl.classList.remove('tick'); void countEl.offsetWidth; countEl.classList.add('tick');
    check();
  }
  // the round is over when no set is left whole among the words still floating
  function check() {
    const alive = words.filter(w => w.state === 'wait' || pressable(w));
    const left = sets.some((s, i) => !solved.has(i) && alive.filter((w) => w.set === i).length === 3);
    if (left) return;
    setTimeout(() => {
      // whatever is left fades, drifting up toward the ceiling
      for (const w of words.filter(pressable)) { w.state = 'leave'; w.leaveAt = t; w.el.classList.remove('chosen'); }
      setState('over');
      music.stop(4200);
      setTimeout(() => { if (state === 'over') showResult(); }, 1400);
    }, 1100);
  }
  function showResult() {
    const all = solved.size, n = sets.length;
    const N = (k) => NUMBER[k] ?? String(k);
    const said = root.querySelector('.said'), line = root.querySelector('.line');
    if (all >= n) {
      said.textContent = `All ${N(n)} connections made.`;
      line.textContent = 'Watson has entered the anatomical connection in the casebook.';
    } else {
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
    for (const w of words) if (w.state !== 'gone') { w.state = 'leave'; w.leaveAt = t; w.fast = true; }
    result.classList.remove('on');
    selected = []; drag = null;
    setState('idle');
    music.stop(1800);
    setTimeout(() => { if (state === 'idle') root.classList.remove('on'); }, 900);
  }
  function dismiss() {
    if (state !== 'over') return;
    result.classList.remove('on');
    setState('idle');
    setTimeout(() => { if (state === 'idle') root.classList.remove('on'); }, 700);
  }

  // ---------------------------------------------------------------- each frame
  function update(dt) {
    if (!root.classList.contains('on')) return;
    measure();
    t += dt;
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    for (let k = 0; k < steps; k++) {
      // (rising words pass freely between the others: only words at rest push one another)
      const floating = words.filter((w) => w.state === 'rest');
      // like poles of magnets: words push one another apart when they come close, never touching;
      // the push grows quickly as they near, and fades to nothing a little way off
      const push = new Map(floating.map((w) => [w, [0, 0]]));
      for (let i = 0; i < floating.length; i++) {
        for (let j = i + 1; j < floating.length; j++) {
          const a = floating[i], b = floating[j];
          const ax = (a.w * a.scale + b.w * b.scale) / 2 + 14, ay = (a.h * a.scale + b.h * b.scale) / 2 + 12;
          const dx = (b.x - a.x) / ax, dy = (b.y - a.y) / ay;
          const r = Math.hypot(dx, dy);
          if (r >= 1.15) continue;
          const f = 2600 * (1.15 - r) ** 2 / Math.max(r, 0.05);
          const fx = dx * f, fy = dy * f * 0.8;
          push.get(a)[0] -= fx; push.get(a)[1] -= fy;
          push.get(b)[0] += fx; push.get(b)[1] += fy;
        }
      }
      for (const w of words) {
        if (w.state === 'wait') { if (t >= w.born) w.state = 'rise'; else continue; }
        if (w.state === 'gone') continue;
        if (drag?.w === w && drag.moved) {
          // held: follows the finger closely but not rigidly
          const k2 = 1 - Math.exp(-h / 0.045);
          const nx = w.x + (drag.px - w.x) * k2, ny = w.y + (drag.py - w.y) * k2;
          w.vx = (nx - w.x) / h; w.vy = (ny - w.y) / h; w.x = nx; w.y = ny;
          continue;
        }
        let ax = 0, ay = 0;
        if (pressable(w)) {
          // toward its resting place (no overshoot), hovering there a little
          const bob = w.state === 'rest' ? 1 : 0.4;
          const hx = w.hx + Math.sin(t * 0.41 + w.phase) * 2.2 * bob;
          const hy = w.hy + Math.sin(t * 0.33 + w.phase * 1.7) * 3.2 * bob;
          const kk = 3.2, c = 3.4;
          ax = (hx - w.x) * kk - w.vx * c;
          ay = (hy - w.y) * kk - w.vy * c;
          if (w.state === 'rise') ax += Math.sin((t - w.born) * 1.7 + w.phase) * 14;      // a slow sway as it rises
          if (w.state === 'rise' && Math.hypot(w.hx - w.x, w.hy - w.y) < 6) w.state = 'rest';
          const [px, py] = push.get(w) ?? [0, 0];
          ax += px; ay += py;
          // pushed aside, a word stays where it was pushed to
          if (Math.hypot(px, py) > 40 && w.state === 'rest') {
            const rel = 1 - Math.exp(-h / 0.12);
            w.hx += (w.x - w.hx) * rel; w.hy += (w.y - w.hy) * rel;
          }
        } else if (w.state === 'leave' || w.state === 'fade') {
          ay = -(w.fast ? 60 : 26) - w.vy * 1.5; ax = -w.vx * 1.5;
        }
        if (w.state !== 'solved') {
          w.vx += ax * h; w.vy += ay * h;
          w.x += w.vx * h; w.y += w.vy * h;
        }
        if (pressable(w) && w.state === 'rest') {
          const [x, y] = keepIn(w, w.x, w.y);
          if (x !== w.x) { w.x = x; w.vx = 0; } if (y !== w.y) { w.y = y; w.vy = 0; }
          const [hx, hy] = keepIn(w, w.hx, w.hy); w.hx = hx; w.hy = hy;
        }
      }
    }
    // draw
    for (const w of words) {
      if (w.state === 'wait' || w.state === 'gone') continue;
      let alpha = w.alphaTo * smooth((t - w.born) / 1.3);
      let extra = 1;
      if (w.state === 'solved') {
        // glide together (quick, eased), glow, then lift a little and fade
        const a = t - w.solvedAt;
        const g = easeOut(a / 0.42);
        w.x = w.from[0] + (w.gx - w.from[0]) * g;
        w.y = w.from[1] + (w.gy - w.from[1]) * g - 14 * smooth((a - 0.75) / 0.55);
        extra = 1 + 0.08 * Math.sin(Math.PI * smooth((a - 0.3) / 0.6));
        alpha = 1 - smooth((a - 0.85) / 0.5);
        w.scale = 1;
        if (a > 1.4) { w.state = 'gone'; w.el.remove(); continue; }
      } else {
        w.scale += (w.scaleTo - w.scale) * (1 - Math.exp(-dt / 0.35));
        if (w.state === 'leave') alpha *= 1 - smooth((t - w.leaveAt) / (w.fast ? 0.7 : 1.8));
        if (w.state === 'fade') alpha *= 1 - smooth((t - w.fadeAt) / 0.9);
        if ((w.state === 'leave' || w.state === 'fade') && alpha <= 0.002) { w.state = 'gone'; w.el.remove(); continue; }
      }
      const held = drag?.w === w && drag.moved;
      w.lift += ((held ? 1 : 0) - w.lift) * (1 - Math.exp(-dt / 0.12));
      const sc = w.scale * extra * (1 + 0.06 * w.lift);
      w.el.style.transform = `translate(${(w.x - w.w / 2).toFixed(1)}px, ${(w.y - w.h / 2).toFixed(1)}px) scale(${sc.toFixed(4)})`;
      w.el.style.opacity = alpha.toFixed(3);
      w.el.style.zIndex = held ? '3' : w.state === 'solved' ? '2' : w.strikes ? '0' : '1';
    }
  }

  return {
    begin, close, dismiss, update,
    get state() { return state; },
    get playing() { return state === 'playing'; },
    get solved() { return [...solved]; },
  };
}
