// Walking freely, and the quick ways to places.
//
//   * On a touch screen, a small dial at the bottom middle: press it and slide your finger the way
//     you want to go. Up is forward, down is back; sliding to either side walks that way and turns
//     you toward it. Another finger can look about on the drawing at the same time.
//   * On a desktop, W A S D (or the arrow keys) walk, and the mouse looks.
//   * Either way, the few places one goes to most (the same little boxes the mouse shows on hover)
//     slide out in a stack at the right while one walks, and slide away a few seconds after one
//     stops. On a desktop they also come out, and stay out, while the mouse is down by them.
//
//   const c = createControls({ anchors: [{slug, label}], onAnchor(slug), onStart() });
//   each frame: c.input -> {fwd, side, turn, level}, c.active
// the dial turns and steps sideways gently (a thumb swings wide); the keys turn at the full rate
const VMAX = 1.25, SIDE = 0.3, TURN = 1.25, DIAL_TURN = 0.72, DEAD = 0.14, HIDE_MS = 3200;

export function createControls({ anchors, onAnchor, onStart }) {
  const coarse = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && !matchMedia('(hover: hover)').matches);
  const root = document.createElement('div');
  root.id = 'controls';
  root.className = coarse ? 'touch' : 'desk';
  // the quick places: one stack, right-justified at the right-hand edge
  const stack = document.createElement('div');
  stack.className = 'anchors';
  anchors.forEach((a, i) => {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.textContent = a.label; btn.dataset.slug = a.slug;
    btn.style.setProperty('--i', String(i));
    btn.addEventListener('click', (e) => { e.stopPropagation(); onAnchor(a.slug); show(); });
    stack.append(btn);
  });
  const dial = document.createElement('div');
  dial.id = 'dial';
  dial.setAttribute('role', 'slider');
  dial.setAttribute('aria-label', 'Walk: press and slide the way you want to go');
  // a ring drawn by hand (slightly out of round, the stroke not quite closing), four ticks, the knob
  dial.innerHTML = `<svg viewBox="-50 -50 100 100" aria-hidden="true">
    <path class="ring" d="M -2 -41.5 C 22 -42.5 41.8 -24 41 1 C 40.4 23.5 22.5 41.6 -1 41 C -24 40.5 -41.5 22 -41 -1.5 C -40.6 -22.6 -24.5 -40.8 -0.5 -41.8" />
    <path class="tick" d="M 0 -36 L 0 -30 M 36 0 L 30 0 M 0 36 L 0 30 M -36 0 L -30 0" />
    <path class="arrow" d="M -4 -24 L 0 -28.5 L 4 -24" />
    <g class="knob"><circle r="11.5" /><circle class="dot" r="2.2" /></g>
  </svg>`;
  root.append(dial, stack);
  document.body.append(root);
  const knob = dial.querySelector('.knob');

  // ---- the anchors: out while walking, away a few seconds after
  let hideTimer = 0;
  function show(ms = HIDE_MS) {
    root.classList.add('open');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { if (!held && !hovering) root.classList.remove('open'); }, ms);
  }
  function hold() { root.classList.add('open'); clearTimeout(hideTimer); }

  // ---- the dial
  const input = { fwd: 0, side: 0, turn: 0, level: 0 };
  const stick = { x: 0, y: 0 };
  let held = null, hovering = false;
  const R = 38;
  function setStick(e) {
    const r = dial.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let x = (e.clientX - cx) / (r.width / 100), y = (e.clientY - cy) / (r.width / 100);
    const m = Math.hypot(x, y);
    if (m > R) { x *= R / m; y *= R / m; }
    knob.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    stick.x = x / R; stick.y = -y / R;
  }
  dial.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    try { dial.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
    held = e.pointerId;
    dial.classList.add('held');
    setStick(e); hold(); onStart?.();
  });
  dial.addEventListener('pointermove', (e) => { if (e.pointerId === held) setStick(e); });
  const release = (e) => {
    if (e.pointerId !== held) return;
    held = null; stick.x = stick.y = 0;
    dial.classList.remove('held');
    knob.setAttribute('transform', 'translate(0 0)');
    show();
  };
  dial.addEventListener('pointerup', release);
  dial.addEventListener('pointercancel', release);

  // ---- keys
  const keys = new Set();
  const MAP = { KeyW: 'f', ArrowUp: 'up', KeyS: 'b', ArrowDown: 'down', KeyA: 'l', KeyD: 'r', ArrowLeft: 'left', ArrowRight: 'right', KeyQ: 'tl', KeyE: 'tr' };
  addEventListener('keydown', (e) => {
    const k = MAP[e.code];
    if (!k || e.metaKey || e.ctrlKey || e.altKey || document.body.classList.contains('diving')) return;
    if (e.target.closest?.('input, textarea')) return;
    e.preventDefault();
    if (!keys.size) onStart?.();
    keys.add(k); hold();
  });
  addEventListener('keyup', (e) => { const k = MAP[e.code]; if (k) { keys.delete(k); if (!keys.size) show(); } });
  addEventListener('blur', () => keys.clear());
  // on a desktop the anchors also come out when the mouse goes down near them, and stay while it is there
  if (!coarse) {
    const near = (e) => {
      const r = stack.getBoundingClientRect();
      return e.clientX > Math.min(r.left, innerWidth - 220) - 90 && e.clientY > Math.min(r.top, innerHeight - 180) - 70;
    };
    addEventListener('mousemove', (e) => {
      const now = near(e);
      if (now && !hovering) { hovering = true; hold(); } else if (!now && hovering) { hovering = false; show(1400); }
    });
    document.documentElement.addEventListener('mouseleave', () => { if (hovering) { hovering = false; show(1400); } });
  }

  return {
    coarse,
    root,
    get active() { return held !== null || ['f','b','l','r','tl','tr'].some(k => keys.has(k)); },
    get lookX() { return Number(keys.has('right')) - Number(keys.has('left')); },
    get lookY() { return Number(keys.has('up')) - Number(keys.has('down')); },
    get input() {
      let fwd = 0, side = 0, turn = 0, level = 0;
      if (held !== null) {
        const m = Math.hypot(stick.x, stick.y);
        const k = Math.max(0, (Math.min(1, m) - DEAD) / (1 - DEAD));
        if (k > 0) {
          const th = Math.atan2(stick.x, stick.y);                // 0 forward, + to the right
          const s = Math.sin(th), c = Math.cos(th);
          fwd = c * k * VMAX;
          side = s * k * VMAX * SIDE;
          turn = -s * k * DIAL_TURN * (c < 0 ? 0.6 : 1);        // turn (gently) toward the way one slides
          level = c < -0.25 ? Math.min(1, -c * 1.4) : 0;        // backing away: level the gaze
        }
      }
      if (keys.has('f')) fwd += VMAX;
      if (keys.has('b')) { fwd -= VMAX * 0.8; level = 1; }
      if (keys.has('l')) side -= VMAX * 0.7;
      if (keys.has('r')) side += VMAX * 0.7;
      if (keys.has('tl')) turn += TURN;
      if (keys.has('tr')) turn -= TURN;
      Object.assign(input, { fwd, side, turn, level });
      return input;
    },
    show,
    /** mark the anchor for where one is (or none) */
    select(slug) {
      root.querySelectorAll('.anchors button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.slug === slug)));
    },
  };
}
