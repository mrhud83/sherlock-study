// The engine: renders a room as a pen-and-ink drawing and lets you walk about it.
//
//   start(room)   room = the description in src/rooms/<name>.js (see src/rooms/study.js)
//
// Mechanics, the same for every room:
//   * stations: places to stand or sit; reached by pressing things, or the quick anchors by the dial;
//   * pressing: a raycast; the smallest hotspot box containing the hit point wins ("pass" boxes,
//     such as windows, also catch presses that go straight through them);
//   * walking: the shortest way round the furniture, facing what one came to see before one gets
//     there, sitting down as a person sits (src/engine/walk.js); or walking freely with the dial
//     (touch) or W A S D (src/engine/controls.js);
//   * looking: drag all the way round (with a little momentum), scroll to zoom on a desktop;
//   * lamps: a candle lit when one arrives somewhere, its light drawn live;
//   * figures: people outside moved a frame at a time (src/engine/figures.js);
//   * portal: a sheet of paper that is a web page, pressed to enter it (src/engine/portal.js).
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createInkMaterial, createInkPipeline, inkParams, PAPER } from './ink.js';
import { createMusic } from './ambient.js';
import { createPortal } from './portal.js';
import { createFigures } from './figures.js';
import { planWalk, stepWalk, createRoam } from './walk.js';
import { createPerformance, pivoted } from './performance.js';
import { createControls } from './controls.js';
import { b } from './coords.js';

const FRAME_ASPECT = 9 / 16;           // stations are composed for portrait
const MAX_HFOV = 96;
const PITCH_LIMIT = THREE.MathUtils.degToRad(80);
const TAP_PX = 7, TAP_MS = 450;
const THINK_PITCH = 0.4;               // radians the gaze lifts while one sits thinking (the word game)

export async function start(room) {
  const BASE = import.meta.env.BASE_URL;
  const V = `?v=${__ASSET_VERSION__}`;   // cache-bust baked assets per content hash
  for (const [k, v] of Object.entries(room.ink ?? {})) {
    if (!inkParams[k]) continue;
    if (Array.isArray(v)) inkParams[k].value.set(...v); else inkParams[k].value = v;
  }

  // ---------------------------------------------------------------- renderer
  const canvas = document.querySelector('#view');
  const forceWebGL = new URLSearchParams(location.search).has('webgl');
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, forceWebGL });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.NoToneMapping;       // it's a drawing: paper is paper
  await renderer.init();
  const backend = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
  document.documentElement.dataset.backend = backend;

  const scene = new THREE.Scene();
  scene.background = PAPER.clone();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 200);
  const ink = createInkPipeline(renderer, scene, camera);

  // ---------------------------------------------------------------- load
  const loading = document.querySelector('#loading');
  const bar = loading.querySelector('.bar > i');
  const manager = new THREE.LoadingManager();
  const ktx2 = new KTX2Loader(manager).setTranscoderPath(`${BASE}basis/`).detectSupport(renderer);
  const loader = new GLTFLoader(manager).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  const texLoader = new THREE.TextureLoader(manager);
  const loadPattern = async (name, repeat = true) => {
    const t = await texLoader.loadAsync(`${BASE}ink/${name}.png${V}`);
    t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const loadImage = (src) => new Promise((resolve, reject) => {
    const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = `${BASE}${src}${V}`;
  });
  const [gltf, patterns, decals, atlas, previews] = await Promise.all([
    loader.loadAsync(`${BASE}${room.glb}${V}`, (e) => { if (e.total) bar.style.transform = `scaleX(${e.loaded / e.total})`; }),
    loadPattern('patterns'),
    loadPattern('decals', false),
    loadPattern('atlas', false),
    Promise.all((room.portal?.previews ?? []).map(async (p) => ({ ...p, img: await loadImage(p.src) }))),
  ]);
  scene.add(gltf.scene);
  gltf.scene.updateMatrixWorld(true);

  // ---------------------------------------------------------------- stations
  const STATIONS = room.stations;
  const portrait = innerWidth < innerHeight;
  STATIONS.forEach((s) => {
    if (portrait && s.portrait) Object.assign(s, s.portrait);   // a phone held upright: its own view
    s.position = b(...s.pos);
    s.atV = b(...s.at);
    const dir = s.atV.clone().sub(s.position).normalize();
    s.yaw = Math.atan2(-dir.x, -dir.z);
    s.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
  });
  const bySlug = Object.fromEntries(STATIONS.map((s, i) => [s.slug, i]));
  const HOTSPOTS = room.hotspots;
  const anchors = (room.anchors ?? []).filter((slug) => slug in bySlug);

  const view = { pos: new THREE.Vector3(), yaw: 0, pitch: 0, fov: 60, raw: false };
  const look = { yaw: 0, pitch: 0, zoom: 1 };
  let current = 0;          // the station one is at, or -1 when one has walked off on one's own
  let walk = null;
  let intro = null;

  function fovFor(stationFov, zoom) {
    const aspect = camera.aspect;
    const t = Math.tan(THREE.MathUtils.degToRad(stationFov * zoom) / 2);
    // Narrower than 9:16 keeps the composed width; wider keeps the height, with a cap.
    const v = aspect < FRAME_ASPECT ? 2 * Math.atan(t * FRAME_ASPECT / aspect) : 2 * Math.atan(t);
    const maxV = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(MAX_HFOV) / 2) / aspect);
    return THREE.MathUtils.radToDeg(Math.min(v, maxV));
  }

  // ---------------------------------------------------------------- the portal
  let renderLoop = null;
  const portalStation = room.portal ? bySlug[room.portal.station] : -1;
  const portal = room.portal ? createPortal({
    camera, canvas, view, look, ...room.portal, previews,
    anchor: gltf.scene.getObjectByName(room.portal.anchor),
    seat: () => {
      const s = STATIONS[portalStation];
      return { pos: s.position, yaw: s.yaw, pitch: s.pitch, fov: fovFor(s.fov, 1), stationFov: s.fov };
    },
    onBusy: (busy) => document.body.classList.toggle('diving', busy),
    onSleep: () => renderer.setAnimationLoop(null),
    onWake: () => renderer.setAnimationLoop(renderLoop),
    onExit: () => { look.zoom = 1; ui.select(current); },
  }) : null;

  // ---------------------------------------------------------------- materials
  const pickables = [];
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const src = o.material;
    const lightmap = src.emissiveMap ?? null;
    if (lightmap) lightmap.colorSpace = THREE.SRGBColorSpace;
    // unbaked things: the sky (EXTERIOR) takes full light; movables indoors the room's propLight;
    // people out of doors the night's unlitLight
    const movable = (room.movables ?? []).some((n) => o.name.startsWith(n));
    const unlit = o.name === 'EXTERIOR' ? 1 : movable ? room.ink?.propLight ?? 0.7 : room.ink?.unlitLight ?? 1;
    o.material = createInkMaterial({
      lightmap, lightScale: lightmap ? src.emissiveIntensity ?? 1 : unlit,
      patterns, decals, atlas, letter: portal?.texture ?? null,
    });
    src.dispose();
    pickables.push(o);
  });

  // ---------------------------------------------------------------- a candle lit on arrival
  // room.lamps: [{station, flame}] — the flame is an unbaked mesh; its light is drawn live by the ink
  const lamps = (room.lamps ?? []).map((l) => {
    const flame = pivoted(gltf.scene.getObjectByName(l.flame));
    if (!flame) return null;
    flame.visible = false;
    const pos = new THREE.Vector3();
    flame.getWorldPosition(pos); pos.y += 0.03;
    return { ...l, flame, pos, level: 0, want: 0, t0: 0 };
  }).filter(Boolean);
  function lampsFor(slug) { for (const l of lamps) { const on = l.station === slug; if (on !== !!l.want) { l.want = on ? 1 : 0; l.t0 = performance.now(); } } }
  function updateLamps(now, dt) {
    let best = null;
    for (const l of lamps) {
      const k = 1 - Math.exp(-dt / (l.want ? 0.45 : 0.5));
      l.level += (l.want - l.level) * k;
      // it simply comes up, steady, and goes down again when one leaves
      l.out = l.level;
      l.flame.visible = l.out > 0.04;
      l.flame.scale.set(1, Math.max(0.05, l.out), 1);
      if (!best || l.out > best.out) best = l;
    }
    if (best) { inkParams.lampPos.value.copy(best.pos); inkParams.lampPower.value = best.out * (best.power ?? 0.3); }
  }

  // ---------------------------------------------------------------- going to places
  let speedNow = 0, yawRate = 0, pitchRate = 0;
  const drift = { yaw: 0, pitch: 0, pos: new THREE.Vector3() };   // what is left of an arrival, dying away
  function goTo(i, { instant = false, obstacles = null } = {}) {
    const s = STATIONS[i];
    if (portal?.busy) return;
    if (perf?.active) {                                    // put the violin down first, then go
      if (!leaving) { leaving = true; perf.stop().then(() => { leaving = false; goTo(i, { instant }); }); }
      return;
    }
    if (wordsLocked()) return;
    words?.dismiss();
    intro = null;
    if (current >= 0 && i !== current && current === portalStation) portal?.depart();
    if (i === portalStation) portal?.preload();
    const fromFov = view.raw ? view.fov : fovFor(view.fov, look.zoom);
    // whatever one was looking at becomes where one is looking from
    const from = { pos: view.pos.clone().add(drift.pos), yaw: view.yaw + look.yaw + drift.yaw, pitch: view.pitch + look.pitch + drift.pitch,
      yawRate: yawRate + inertia.yaw, pitchRate: pitchRate + inertia.pitch, v: speedNow };
    inertia.yaw = inertia.pitch = 0;
    drift.yaw = drift.pitch = 0; drift.pos.set(0, 0, 0);
    current = i;
    look.yaw = look.pitch = 0; look.zoom = 1;
    lampsFor(null);
    if (instant) {
      view.pos.copy(s.position); view.yaw = s.yaw; view.pitch = s.pitch; view.fov = s.fov; view.raw = false; walk = null;
      arrive();
    } else {
      walk = planWalk(from, { pos: s.position, yaw: s.yaw, pitch: s.pitch, at: s.atV, sit: !!s.sit, stand: s.stand },
        { obstacles: obstacles ? [...room.obstacles, ...obstacles] : room.obstacles, eye: room.eye });
      walk.fromFov = fromFov;
      view.yaw = from.yaw; view.pitch = from.pitch;
    }
    ui.select(i);
  }
  function arrive() {
    const s = STATIONS[current];
    if (current === portalStation) portal?.arrive();
    lampsFor(s.slug);
    if (room.performance && current === bySlug[room.performance.station] && (pendingPerformance || s.autoplay)) perf?.start();
    pendingPerformance = false;
    if (room.wordGame && current === bySlug[room.wordGame.station]) startWords();
  }

  // ---------------------------------------------------------------- the word game (in the chair)
  // Sitting down, one reads the caption while the game loads; then the caption fades, the lamps go
  // out (the fire burns on), and the words rise. While it is played one cannot walk off: the X ends it.
  let words = null, wordsLoading = null, lightsWant = 0, thinkUp = 0;   // thinkUp: 0..1, the gaze lifted to think
  // its music, primed by the first touch or key (browsers let sound start only from one)
  const thinking = createMusic(room.wordGame?.music ? `${BASE}${room.wordGame.music}${V}` : null);
  for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => thinking.prime(), { once: true, capture: true });
  const wordsLocked = () => !!words?.playing;
  function startWords() {
    const at = current;
    wordsLoading ??= import('./wordgame.js').then(({ createWordGame }) => {
      words = createWordGame({
        canvas, ...room.wordGame, music: thinking,
        onState: (st) => {
          lightsWant = st === 'playing' ? 1 : 0;
          document.body.classList.toggle('in-words', st === 'playing');
          if (st === 'playing') { ui.hideHint(); tip.classList.remove('on'); }
        },
      });
      return words;
    });
    thinking.load();
    const read = new Promise((r) => setTimeout(r, 2600));      // long enough to read the caption
    const heard = Promise.race([thinking.ready, new Promise((r) => setTimeout(r, 7000))]);
    Promise.all([wordsLoading, read, heard, document.fonts?.ready]).then(([g]) => {
      if (current !== at || walk || g.playing) return;            // walked off meanwhile
      ui.hideCaption();
      g.begin();
    });
  }
  // walking off on one's own (the dial, or the keys)
  function wander() {
    if (wordsLocked()) return;
    words?.dismiss();
    if (current < 0 && !walk) return;
    if (portal?.busy) return;
    if (perf?.active && !leaving) { leaving = true; perf.stop().then(() => { leaving = false; }); }
    if (current === portalStation) portal?.depart();
    intro = null;
    view.yaw += look.yaw; view.pitch += look.pitch; look.yaw = look.pitch = 0;
    if (view.raw) { view.raw = false; }
    view.fov = STATIONS[current >= 0 ? current : 0].fov;
    roam.reset(walk ? speedNow : 0);
    walk = null;
    current = -1;
    lampsFor(null);
    ui.select(-1);
  }

  // ---------------------------------------------------------------- pressing things
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const grown = new THREE.Box3();
  function pick(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    camera.updateMatrixWorld();
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects(pickables, false)[0];
    const far = hit ? hit.distance : Infinity;
    let best = null;
    if (hit) {
      for (const h of HOTSPOTS) {
        if (grown.copy(h.box).expandByScalar(0.03).containsPoint(hit.point) && (!best || h.volume < best.volume)) best = h;
      }
    }
    if (!best) {
      let bestT = Infinity;
      const p = new THREE.Vector3();
      for (const h of HOTSPOTS) {
        if (!h.pass || h.box.containsPoint(camera.position)) continue;
        if (raycaster.ray.intersectBox(h.box, p)) {
          const t = p.distanceTo(raycaster.ray.origin);
          if (t < far && t < bestT) { bestT = t; best = h; }
        }
      }
    }
    return best;
  }
  function press(h) {
    if (!h) return;
    goToSlug(h.slug);
  }
  function goToSlug(slug) {
    if (room.performance && (slug === room.performance.hotspot || slug === room.performance.station)) {
      const seat = bySlug[room.performance.station];
      perf?.prime();
      if (current === seat && !walk) { if (!perf.active) perf.start(); }
      else { goTo(seat); pendingPerformance = true; }
      return;
    }
    if (room.portal && slug === room.portal.hotspot) {
      if (current === portalStation && !walk) portal.enter(); else goTo(portalStation);
      return;
    }
    const i = bySlug[slug];
    if (i !== undefined && (i !== current || walk)) goTo(i);
  }


  // ---------------------------------------------------------------- input: looking
  // Drag to look (with a little momentum when you let go); scroll to zoom on a desktop. There is no
  // pinch: on a touch screen a second finger on the drawing is ignored and the first keeps turning the
  // view. The dial's finger is its own, so one can walk with one finger and look about with another.
  const pointers = new Map();
  const inertia = { yaw: 0, pitch: 0 };
  let lead = null, down = null, dragV = { yaw: 0, pitch: 0, t: 0 };
  canvas.addEventListener('pointerdown', (e) => {
    try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() });
    if (pointers.size > 1) return;                        // a second finger: ignored
    lead = e.pointerId;
    down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 };
    inertia.yaw = inertia.pitch = 0;
    dragV = { yaw: 0, pitch: 0, t: performance.now() };
    intro = null;
    ui.hideHint();
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) { if (e.pointerType === 'mouse') hover(e); return; }
    if (portal?.busy || walk) { p.x = e.clientX; p.y = e.clientY; return; }
    const now = performance.now();
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    const dtm = Math.max(1, now - p.t) / 1000;
    p.x = e.clientX; p.y = e.clientY; p.t = now;
    if (down && e.pointerId === lead) down.moved += Math.abs(dx) + Math.abs(dy);
    if (e.pointerId === lead) {
      if (down && down.moved < TAP_PX) return;          // still might be a tap
      const k = THREE.MathUtils.degToRad(camera.fov) / canvas.clientHeight;
      look.yaw += dx * k;                                   // all the way round, if you like
      const pitch = THREE.MathUtils.clamp(view.pitch + look.pitch + dy * k, -PITCH_LIMIT, PITCH_LIMIT);
      const dp = pitch - view.pitch - look.pitch;
      look.pitch = pitch - view.pitch;
      // how fast the drag is going (smoothed), for the momentum after letting go
      const a = Math.min(1, dtm / 0.06);
      dragV.yaw += (dx * k / dtm - dragV.yaw) * a;
      dragV.pitch += (dp / dtm - dragV.pitch) * a;
      dragV.t = now;
    }
  });
  const up = (e) => {
    if (e.pointerId !== lead) { pointers.delete(e.pointerId); return; }
    const wasTap = down && pointers.size === 1 && down.moved < TAP_PX && performance.now() - down.t < TAP_MS;
    if (down && down.moved >= TAP_PX && performance.now() - dragV.t < 80) {
      inertia.yaw = THREE.MathUtils.clamp(dragV.yaw, -4, 4) * 0.55;
      inertia.pitch = THREE.MathUtils.clamp(dragV.pitch, -3, 3) * 0.4;
    }
    pointers.delete(e.pointerId); lead = null;
    if (wasTap && e.type === 'pointerup' && !portal?.busy) press(pick(e.clientX, e.clientY));
    down = null;
  };
  // Safari ignores user-scalable=no: refuse its pinch gesture outright
  for (const g of ['gesturestart', 'gesturechange']) document.addEventListener(g, (e) => e.preventDefault(), { passive: false });
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    look.zoom = THREE.MathUtils.clamp(look.zoom * Math.exp(e.deltaY * 0.001), 0.55, 1.1);
  }, { passive: false });
  addEventListener('keydown', (e) => {
    if (portal?.busy || wordsLocked()) return;
    const n = Number(e.key);
    if (n >= 1 && n <= Math.min(9, anchors.length)) goToSlug(anchors[n - 1]);
  });

  // hovering with a mouse: say what a press would do
  const tip = document.createElement('p');
  tip.id = 'tip';
  document.body.append(tip);
  let hoverAt = 0;
  function labelFor(slug) {
    if (room.portal && slug === room.portal.hotspot) return current === portalStation ? 'Read the letter' : STATIONS[portalStation].label;
    if (room.performance && slug === room.performance.hotspot) return current === bySlug[room.performance.station] ? '' : STATIONS[bySlug[room.performance.station]].label;
    return bySlug[slug] === current ? '' : STATIONS[bySlug[slug]]?.label ?? '';
  }
  function hover(e) {
    const now = performance.now();
    if (now - hoverAt < 90 || portal?.busy || walk) return;
    hoverAt = now;
    const h = pick(e.clientX, e.clientY);
    const label = h ? labelFor(h.slug) : '';
    canvas.style.cursor = label ? 'pointer' : '';
    tip.textContent = label;
    tip.classList.toggle('on', !!label);
    tip.style.transform = `translate(${e.clientX + 14}px, ${e.clientY + 16}px)`;
  }
  canvas.addEventListener('pointerleave', () => { tip.classList.remove('on'); canvas.style.cursor = ''; });

  // ---------------------------------------------------------------- walking freely
  const roam = createRoam({ floor: room.floor ?? [room.bounds], obstacles: room.obstacles, eye: room.eye });
  const controls = createControls({
    anchors: anchors.map((slug) => ({ slug, label: STATIONS[bySlug[slug]].short ?? STATIONS[bySlug[slug]].label })),
    onAnchor: (slug) => goToSlug(slug),
    onStart: () => ui.hideHint(),
  });

  // ---------------------------------------------------------------- UI
  const ui = (() => {
    const box = document.querySelector('#caption');
    const text = box.querySelector('p');
    const hint = document.querySelector('#hint');
    hint.textContent = controls.coarse ? 'drag to look · the dial to walk · press a thing to go to it'
      : 'drag to look · W A S D to walk · press a thing to go to it';
    let swap = 0;
    return {
      select(i) {
        const s = STATIONS[i];
        controls.select(s?.slug ?? null);
        clearTimeout(swap);
        box.classList.remove('on');
        if (s) {
          swap = setTimeout(() => { text.textContent = s.caption; box.classList.add('on'); }, 260);
          history.replaceState(null, '', `#${s.slug}`);
        } else history.replaceState(null, '', location.pathname + location.search);
      },
      hideHint() { hint.classList.add('gone'); },
      hideCaption() { clearTimeout(swap); box.classList.remove('on'); },
    };
  })();

  // ---------------------------------------------------------------- loop
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // outlines a little under a CSS pixel wide: fine pen, not a felt tip
    ink.lineWidth.value = Math.max(0.75, renderer.getPixelRatio() * 0.55);
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  const figures = createFigures(gltf.scene, room.figures ?? []);
  // ---- lamps across the street (room.streetLights): every so often someone in a dark window lights
  // one (a stutter as it catches, then steady), and some while later puts it out again
  const sl = room.streetLights;
  const streetLit = [];
  if (sl) gltf.scene.traverse((o) => { if (o.isMesh && o.name.startsWith(sl.prefix)) { o.visible = false; streetLit.push({ o, on: 0, off: 0 }); } });
  let nextLamp = 0;
  const spread = (j) => (Math.random() * 2 - 1) * j;
  function updateStreet(t) {
    if (!streetLit.length) return;
    if (!nextLamp) nextLamp = t + sl.every * 0.4;
    if (t >= nextLamp) {
      const dark = streetLit.filter((w) => !w.on);
      if (dark.length) {
        const w = dark[Math.floor(Math.random() * dark.length)];
        w.on = t; w.off = t + sl.stay + spread(sl.jitter ?? 0);
      }
      nextLamp = t + sl.every + spread(sl.jitter ?? 0);
    }
    for (const w of streetLit) {
      if (!w.on) continue;
      if (t >= w.off) { w.on = 0; w.o.visible = false; continue; }
      const a = t - w.on;
      w.o.visible = a > 0.55 || (a > 0.12 && a < 0.28);
    }
  }
  const perf = room.performance ? createPerformance({ root: gltf.scene, names: room.performance, base: BASE }) : null;
  let leaving = false, pendingPerformance = false;

  const fromHash = bySlug[location.hash.slice(1)];
  const startAt = fromHash ?? bySlug[room.start] ?? 0;
  // ---- the way in (room.entrance): one stands outside the door; it swings open, one walks in to
  // the start, and the door swings to behind one
  const ent = room.entrance;
  const door = ent ? pivoted(gltf.scene.getObjectByName(ent.door)) : null;
  const doorBase = door ? door.quaternion.clone() : null;
  const doorQ = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  let doorAngle = 0, doorWant = 0, entering = false;
  if (ent && fromHash === undefined) {
    view.pos.copy(b(...ent.pos));
    const d = b(...ent.at).sub(view.pos).normalize();
    view.yaw = Math.atan2(-d.x, -d.z); view.pitch = Math.asin(THREE.MathUtils.clamp(d.y, -1, 1));
    view.fov = ent.fov ?? 60; view.raw = false;
    current = -1; ui.select(-1);
    entering = true;
    setTimeout(() => { doorWant = ent.open; }, ent.openAt ?? 900);
    setTimeout(() => { if (entering && current < 0 && !walk) goTo(startAt, { obstacles: ent.obstacles }); }, ent.walkAt ?? 2000);
  } else {
    goTo(startAt, { instant: true });
    if (startAt === (bySlug[room.start] ?? 0) && room.intro) intro = { t0: performance.now() + room.intro.delay, ...room.intro };
  }
  setTimeout(() => controls.show(4200), 900);   // show, once, where one can go

  let last = performance.now();
  const lastPos = new THREE.Vector3();
  let lastYaw = 0, lastPitch = 0;
  const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  renderLoop = (now) => {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    // walking off with the dial or the keys
    if (controls.active && !portal?.busy && !wordsLocked()) wander();
    if (current < 0) {
      // fold any looking about into the view: in free walking there is no station to come back to
      view.yaw += look.yaw; view.pitch += look.pitch; look.yaw = look.pitch = 0;
      const inp = controls.input;
      roam.step(view, inp, dt, inp.level);
      view.pitch = THREE.MathUtils.clamp(view.pitch, -PITCH_LIMIT, PITCH_LIMIT);
    }
    const s = STATIONS[current >= 0 ? current : 0];
    if (walk) {
      const walking = stepWalk(walk, view, now);
      const k = Math.min(1, (now - walk.start) / (walk.T * 1000));
      view.raw = true;
      view.fov = THREE.MathUtils.lerp(walk.fromFov, fovFor(s.fov, 1), ease(k));
      if (!walking) {
        // whatever little way was left dies away, rather than being jumped
        if (walk.residual) { drift.yaw += walk.residual.yaw; drift.pitch += walk.residual.pitch; drift.pos.add(walk.residual.pos); }
        walk = null;
        view.raw = false; view.fov = s.fov;
        arrive();
      }
    }
    // momentum after a drag: the look carries on a little and slows
    if (inertia.yaw || inertia.pitch) {
      look.yaw += inertia.yaw * dt;
      const pitch = THREE.MathUtils.clamp(view.pitch + look.pitch + inertia.pitch * dt, -PITCH_LIMIT, PITCH_LIMIT);
      look.pitch = pitch - view.pitch;
      const f = Math.exp(-dt / 0.32);
      inertia.yaw *= f; inertia.pitch *= f;
      if (Math.abs(inertia.yaw) + Math.abs(inertia.pitch) < 0.01) inertia.yaw = inertia.pitch = 0;
    }
    if (intro && now > intro.t0) {
      // look round in a small clockwise circle (up, to the right, down, to the left), easing out from
      // the view and back into it
      const k = Math.min(1, (now - intro.t0) / intro.duration);
      const r = Math.sin(Math.PI * k) ** 1.5, th = 2 * Math.PI * ease(k);
      look.yaw = -intro.yaw * r * Math.sin(th);
      look.pitch = intro.pitch * r * Math.cos(th);
      if (k >= 1) { look.yaw = look.pitch = 0; intro = null; }
    }
    // how the eye is moving (so a new walk can carry on at the same pace and turn)
    if (dt > 0) {
      speedNow = Math.hypot(view.pos.x - lastPos.x, view.pos.z - lastPos.z) / dt;
      yawRate = Math.atan2(Math.sin(view.yaw - lastYaw), Math.cos(view.yaw - lastYaw)) / dt;
      pitchRate = (view.pitch - lastPitch) / dt;
    }
    lastPos.copy(view.pos); lastYaw = view.yaw; lastPitch = view.pitch;
    // the lamps going out for the word game, and coming back on
    inkParams.dim.value += (lightsWant - inkParams.dim.value) * (1 - Math.exp(-dt / (lightsWant ? 0.7 : 0.9)));
    if (Math.abs(inkParams.dim.value - lightsWant) < 0.002) inkParams.dim.value = lightsWant;
    // while thinking, the eyes lift toward the ceiling, slowly, and come down again after
    thinkUp += (lightsWant - thinkUp) * (1 - Math.exp(-dt / 1.1));
    words?.update(dt);
    figures.update(now / 1000);
    updateStreet(now / 1000);
    updateLamps(now, dt);
    if (door) {
      if (entering && -view.pos.z > ent.closeAfterY) { entering = false; doorWant = 0; }
      doorAngle += (doorWant - doorAngle) * (1 - Math.exp(-dt / 0.5));
      door.quaternion.copy(doorBase).premultiply(doorQ.setFromAxisAngle(UP, doorAngle));
    }
    const fd = Math.exp(-dt / 0.3);
    drift.yaw *= fd; drift.pitch *= fd; drift.pos.multiplyScalar(fd);
    // no idle sway: a still camera keeps the pen strokes still
    camera.position.copy(view.pos).add(drift.pos);
    camera.rotation.set(view.pitch + look.pitch + drift.pitch + THINK_PITCH * thinkUp, view.yaw + look.yaw + drift.yaw, 0, 'YXZ');
    camera.fov = view.raw ? view.fov : fovFor(view.fov, look.zoom);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    portal?.update();
    perf?.update(now);
    ink.pipeline.render();
  };
  renderer.setAnimationLoop(renderLoop);

  loading.classList.add('done');
  setTimeout(() => loading.remove(), 800);
  console.info(`[${room.name}] ${backend}`);
  window.__study = { renderer, scene, camera, goTo, goToSlug, inkParams, ink, view, look, portal, STATIONS, pick, figures, perf, controls, lamps,
    get walk() { return walk; }, get current() { return current; }, get words() { return words; } };
}
