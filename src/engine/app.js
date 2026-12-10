// The engine: renders a room as a pen-and-ink drawing and lets you walk about it.
//
//   start(room)   room = the description in src/rooms/<name>.js (see src/rooms/study.js)
//
// Mechanics, the same for every room:
//   * stations: places to stand; the plates on the bottom bar, the rest reached by pressing things;
//   * pressing: a raycast; the smallest hotspot box containing the hit point wins ("pass" boxes,
//     such as windows, also catch presses that go straight through them);
//   * walking: round the furniture at eye height, looking where one goes (src/engine/walk.js);
//   * looking: drag all the way round, pinch or scroll to zoom; a glance round on first arrival;
//   * figures: people outside moved a frame at a time (src/engine/figures.js);
//   * portal: a sheet of paper that is a web page, pressed to enter it (src/engine/portal.js).
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createInkMaterial, createInkPipeline, inkParams, PAPER, warp, warpUV } from './ink.js';
import { createPortal } from './portal.js';
import { createFigures } from './figures.js';
import { planWalk, stepWalk } from './walk.js';
import { createPerformance } from './performance.js';
import { b } from './coords.js';

const FRAME_ASPECT = 9 / 16;           // stations are composed for portrait
const MAX_HFOV = 96;
const PITCH_LIMIT = THREE.MathUtils.degToRad(80);
const TAP_PX = 7, TAP_MS = 450;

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
  const roman = (n) => [['X', 10], ['IX', 9], ['V', 5], ['IV', 4], ['I', 1]]
    .reduce((acc, [s, v]) => { while (n >= v) { acc += s; n -= v; } return acc; }, '');
  STATIONS.forEach((s, i) => {
    s.numeral = roman(i + 1);
    s.position = b(...s.pos);
    const dir = b(...s.at).sub(s.position).normalize();
    s.yaw = Math.atan2(-dir.x, -dir.z);
    s.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
    // each place has its own lean and bow to the drawing (a hash of its name), unless it says otherwise
    const W = room.warp ?? { barrel: 0, key: 0, lean: 0, bow: 0 };
    let h = 0;
    for (const ch of s.slug) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const r1 = ((h % 1000) / 1000) * 2 - 1, r2 = (((h >>> 10) % 1000) / 1000) * 2 - 1;
    s.warp = { barrel: W.barrel, key: W.key, lean: W.lean * r1, bow: W.bow * r2, ...(s.warp ?? {}) };
  });
  const WARP_KEYS = ['barrel', 'key', 'lean', 'bow'];
  const warpNow = { barrel: 0, key: 0, lean: 0, bow: 0, aspect: 0.56 };
  const setWarp = (w) => { for (const k of WARP_KEYS) { warpNow[k] = w[k]; warp[k].value = w[k]; } };
  const bySlug = Object.fromEntries(STATIONS.map((s, i) => [s.slug, i]));
  const HOTSPOTS = room.hotspots;
  const plates = room.plates.map((slug) => bySlug[slug]);

  const view = { pos: new THREE.Vector3(), yaw: 0, pitch: 0, fov: 60, raw: false };
  const look = { yaw: 0, pitch: 0, zoom: 1 };
  let current = 0;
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

  function goTo(i, { instant = false } = {}) {
    const s = STATIONS[i];
    if (portal?.busy) return;
    if (perf?.active) {                                    // put the violin down first, then go
      if (!leaving) { leaving = true; perf.stop().then(() => { leaving = false; goTo(i, { instant }); }); }
      return;
    }
    intro = null;
    if (STATIONS[current] && i !== current && current === portalStation) portal?.depart();
    if (i === portalStation) portal?.preload();
    const fromFov = view.raw ? view.fov : fovFor(view.fov, look.zoom);
    const from = { pos: view.pos.clone(), yaw: view.yaw + look.yaw, pitch: view.pitch + look.pitch };
    current = i;
    look.yaw = look.pitch = 0; look.zoom = 1;
    const fromWarp = { ...warpNow };
    if (instant) {
      setWarp(s.warp);
      view.pos.copy(s.position); view.yaw = s.yaw; view.pitch = s.pitch; view.fov = s.fov; view.raw = false; walk = null;
      if (i === portalStation) portal?.arrive();
    } else {
      walk = planWalk(from, { pos: s.position, yaw: s.yaw, pitch: s.pitch },
        { obstacles: room.obstacles, eye: room.eye, v0: walk ? speedNow : 0, w0: walk ? yawRate : 0 });
      walk.fromFov = fromFov;
      walk.fromWarp = fromWarp;
      view.yaw = from.yaw; view.pitch = from.pitch;
    }
    ui.select(i);
  }

  // ---------------------------------------------------------------- pressing things
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const grown = new THREE.Box3();
  function pick(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    // the drawing is warped on the page: press where the thing is drawn
    const [su, sv] = warpUV((clientX - r.left) / r.width, (clientY - r.top) / r.height, warpNow);
    ndc.set(su * 2 - 1, -sv * 2 + 1);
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
    if (room.performance && h.slug === room.performance.hotspot) {
      const seat = bySlug[room.performance.station];
      perf?.prime();
      if (current === seat && !walk) { if (!perf.active) perf.start(); }
      else { goTo(seat); pendingPerformance = true; }
      return;
    }
    if (room.portal && h.slug === room.portal.hotspot) {
      if (current === portalStation && !walk) portal.enter(); else goTo(portalStation);
      return;
    }
    const i = bySlug[h.slug];
    if (i !== current || walk) goTo(i);
  }

  // ---------------------------------------------------------------- input
  const pointers = new Map();
  let pinch0 = 0, zoom0 = 1, down = null;
  canvas.addEventListener('pointerdown', (e) => {
    try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    down = pointers.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 } : null;
    if (pointers.size === 2) {
      const [a, c] = [...pointers.values()];
      pinch0 = Math.hypot(a.x - c.x, a.y - c.y); zoom0 = look.zoom;
    }
    intro = null;
    ui.hideHint();
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) { if (e.pointerType === 'mouse') hover(e); return; }
    if (portal?.busy || walk || (perf?.active && !perf.playing)) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (down) down.moved += Math.abs(dx) + Math.abs(dy);
    if (pointers.size === 1) {
      if (down && down.moved < TAP_PX) return;          // still might be a tap
      const k = THREE.MathUtils.degToRad(camera.fov) / canvas.clientHeight;
      look.yaw += dx * k;                                   // all the way round, if you like
      const pitch = THREE.MathUtils.clamp(view.pitch + look.pitch + dy * k, -PITCH_LIMIT, PITCH_LIMIT);
      look.pitch = pitch - view.pitch;
    } else if (pointers.size === 2) {
      const [a, c] = [...pointers.values()];
      const d = Math.hypot(a.x - c.x, a.y - c.y);
      if (pinch0 > 0) look.zoom = THREE.MathUtils.clamp(zoom0 * pinch0 / d, 0.55, 1.1);
    }
  });
  const up = (e) => {
    const wasTap = down && pointers.size === 1 && down.moved < TAP_PX && performance.now() - down.t < TAP_MS;
    pointers.delete(e.pointerId); pinch0 = 0;
    if (wasTap && e.type === 'pointerup' && !portal?.busy) press(pick(e.clientX, e.clientY));
    down = null;
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    look.zoom = THREE.MathUtils.clamp(look.zoom * Math.exp(e.deltaY * 0.001), 0.55, 1.1);
  }, { passive: false });
  window.addEventListener('keydown', (e) => {
    if (portal?.busy) return;
    const n = Number(e.key);
    if (n >= 1 && n <= plates.length) goTo(plates[n - 1]);
    const at = plates.indexOf(current);
    if (e.key === 'ArrowRight') goTo(plates[(at + 1) % plates.length]);
    if (e.key === 'ArrowLeft') goTo(plates[(at + plates.length - 1) % plates.length]);
  });

  // hovering with a mouse: say what a press would do
  const tip = document.createElement('p');
  tip.id = 'tip';
  document.body.append(tip);
  let hoverAt = 0;
  function hover(e) {
    const now = performance.now();
    if (now - hoverAt < 90 || portal?.busy || walk) return;
    hoverAt = now;
    const h = pick(e.clientX, e.clientY);
    const isPortal = h && room.portal && h.slug === room.portal.hotspot;
    const label = !h ? '' : isPortal ? (current === portalStation ? 'Read the letter' : STATIONS[portalStation].label)
      : bySlug[h.slug] === current ? '' : STATIONS[bySlug[h.slug]].label;
    canvas.style.cursor = label ? 'pointer' : '';
    tip.textContent = label;
    tip.classList.toggle('on', !!label);
    tip.style.transform = `translate(${e.clientX + 14}px, ${e.clientY + 16}px)`;
  }
  canvas.addEventListener('pointerleave', () => { tip.classList.remove('on'); canvas.style.cursor = ''; });

  // ---------------------------------------------------------------- UI
  const ui = (() => {
    const nav = document.querySelector('#stations');
    const caption = document.querySelector('#caption');
    const plateNo = document.querySelector('#plate-no');
    const hint = document.querySelector('#hint');
    const buttons = plates.map((i) => {
      const s = STATIONS[i];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.innerHTML = `<span class="n">${s.numeral}</span><span class="l">${s.label}</span>`;
      btn.addEventListener('click', () => goTo(i));
      nav.append(btn);
      return [i, btn];
    });
    return {
      select(i) {
        buttons.forEach(([j, btn]) => btn.setAttribute('aria-pressed', String(i === j)));
        caption.textContent = STATIONS[i].caption;
        plateNo.textContent = `Plate ${STATIONS[i].numeral}`;
        history.replaceState(null, '', `#${STATIONS[i].slug}`);
      },
      hideHint() { hint.classList.add('gone'); },
    };
  })();

  // ---------------------------------------------------------------- loop
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    warp.aspect.value = warpNow.aspect = w / h;
    // a loaded pen: outlines about a CSS pixel, swelling to nearly two
    ink.lineWidth.value = Math.max(1.0, renderer.getPixelRatio() * 0.85);
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  const figures = createFigures(gltf.scene, room.figures ?? []);
  const perf = room.performance ? createPerformance({ root: gltf.scene, names: room.performance, base: BASE }) : null;
  let leaving = false, pendingPerformance = false;

  const startAt = bySlug[location.hash.slice(1)] ?? 0;
  goTo(startAt, { instant: true });
  if (startAt === 0 && room.intro) intro = { t0: performance.now() + room.intro.delay, ...room.intro };

  let last = performance.now();
  let speedNow = 0, yawRate = 0, lastYaw = 0;
  const lastPos = new THREE.Vector3();
  const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  renderLoop = (now) => {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    const s = STATIONS[current];
    if (walk) {
      const walking = stepWalk(walk, view, now);
      const k = Math.min(1, (now - walk.start) / walk.dur);
      view.raw = true;
      view.fov = THREE.MathUtils.lerp(walk.fromFov, fovFor(s.fov, 1), ease(k));
      const wk = {};
      for (const key of WARP_KEYS) wk[key] = THREE.MathUtils.lerp(walk.fromWarp[key], s.warp[key], ease(k));
      setWarp(wk);
      if (!walking) {
        walk = null;
        view.raw = false; view.fov = s.fov; setWarp(s.warp);
        if (current === portalStation) portal?.arrive();
        if (pendingPerformance && room.performance && current === bySlug[room.performance.station]) perf?.start();
        pendingPerformance = false;
      }
    }
    if (intro && now > intro.t0) {
      // look a little to the left, then a little to the right, then settle back
      const k = Math.min(1, (now - intro.t0) / intro.duration);
      look.yaw = intro.amplitude * Math.sin(2 * Math.PI * ease(k));
      if (k >= 1) { look.yaw = 0; intro = null; }
    }
    // how fast the eye is moving over the floor (so a new walk can carry on at the same pace)
    speedNow = dt > 0 ? Math.hypot(view.pos.x - lastPos.x, view.pos.z - lastPos.z) / dt : 0;
    yawRate = dt > 0 ? Math.atan2(Math.sin(view.yaw - lastYaw), Math.cos(view.yaw - lastYaw)) / dt : 0;
    lastPos.copy(view.pos); lastYaw = view.yaw;
    figures.update(now / 1000);
    // no idle sway: a still camera keeps the pen strokes still
    camera.position.copy(view.pos);
    camera.rotation.set(view.pitch + look.pitch, view.yaw + look.yaw, 0, 'YXZ');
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
  window.__study = { renderer, scene, camera, goTo, inkParams, ink, view, look, portal, STATIONS, pick, figures, perf, warp, warpNow };
}
