# The Detective's Study

An explorable pen-and-ink drawing of a tall Victorian study, sketched straight onto the sheet (the
`sketchbook` branch: a looser, Gorey-like hand with a pushed perspective and the country outside). Press anything in the drawing to go and look at it. It is built with
Blender, gltf-transform, Vite and three.js (WebGPU with a WebGL2 fallback), and deployed to GitHub Pages.

## Pipeline

```
scripts/build-ink-art.mjs     -> art/*.svg, public/ink/patterns.png, public/ink/decals.png
scripts/build-atlas.mjs       -> art/atlas/*.svg, art/atlas.json, public/ink/atlas.png  (labelled art)
blender/rooms/study.py        -> blender/study_ink.blend    (the room, built on blender/ink_kit.py)
blender/bake_and_export.py    -> build/full/study_raw.glb + lightmaps            (Cycles bake, Metal GPU)
scripts/compress.mjs          -> public/study.glb                                (meshopt + KTX2, fails over 10 MB)
vite build                    -> dist/                                           (GitHub Pages)
```

```bash
npm install
npm run assets   # art + scene + bake + compress, about 6 minutes on an M1 Max
npm run dev
```

CI does not run Blender. It builds from the committed `public/study.glb` and `public/ink/*.png`.

## A system for rooms

The study is one room built on a kit meant for more rooms. A new room is two files.

**`blender/rooms/<room>.py`** builds the geometry with `blender/ink_kit.py`:
- `begin(W, D, H, S, collections)` and `finish(out)`.
- A shared ink palette `M`, and geometry helpers: `box`, `lathe`, `cyl`, `rod`, `turned_rod`, `sphere`,
  `prism`, `slab_*`, `arch_outline`, `boolean`, `face_material`, `join`.
- Labelled art from the atlas: `art`, `framed`.
- Furniture: `side_chair` (splayed legs that meet the rail, with stretchers), `floor_lamp`, `curtain_x` and
  `curtain_y`, the `violin` and its `violin_bow`.
- Outdoors: `Facade` with `window` and `terrace` (fronts or backs, with an optional covered passage), and
  `gas_lamp`.
- Gorey people (`person`: gent, lady or constable, in long fur-trimmed coats with striped scarves, pale egg
  faces and dot eyes) and a `cat`.
- Lights: `point_light`, `area_light`, `sun_light`, `world_light`.

The bake script groups meshes into lightmap atlases by collection. Objects in `People` are exported whole and
unbaked, with their origin at their feet, so the viewer can move them. `Occluder_*` boxes only cast shadows
in the bake and are not exported.

**`src/rooms/<room>.js`** describes the room to the engine in `src/engine/`:
- `stations` (where to stand, what to look at, the caption) and `plates` (the bottom bar).
- `hotspots` (boxes you press) and `obstacles` (furniture one walks round, with the height to glance down at).
- `figures` (who walks where, who waits and fidgets).
- `portal` (a sheet of paper that is a web page), `intro` (the first glance round) and `ink` (exposure, the
  night outside, fog).

The engine modules:
- `app.js`: loading, pressing, looking, the loop.
- `walk.js`: eye-height walking round obstacles, the head turned the way one goes and glancing down at what
  one steps round.
- `figures.js`: stop-motion people, moving a few held frames a second.
- `portal.js`: the page on the paper and the zoom into it.
- `ink.js`: the pen-and-ink shader and the outline pass.

### The room (`blender/rooms/study.py`)

The proportions are exaggerated on purpose:
- a 7 m ceiling;
- a tall arched window with heavy velvet curtains;
- a damask chimney breast running to the top of the frame;
- bookcases 4.3 m tall;
- spindly turned legs, and a black wingback with claw feet and a fringed throw.

The room is complete on all four sides, so you can turn all the way round. The south wall has the door (with a
fanlight, coat-stand and stick-stand), a long-case clock stopped at a quarter past four, a second arched window
over the chimney-pots, a settee with the violin, and two silhouettes.

Everything on the walls means something:
- **Over the mantel:** the Falls at Reichenbach, with two figures grappling on the ledge. Below it, the skull rests on
  *The Dynamics of an Asteroid*. Unanswered letters are pinned to the mantel by a jack-knife, beside a Persian
  slipper of shag.
- **Elsewhere on the walls:** the Devil's-foot root (*Radix pedis diaboli*), the dancing men, a map of Dartmoor
  with the Grimpen Mire, a V.R. in bullet-pocks over the acid-scarred chemistry table, and the *Gloria Scott*
  over the gasogene.
- **On the shelves:** legible spines of the monographs (tobacco ashes, footprints, tattoos, ears, Lassus, bees),
  the commonplace index, Bradshaw, Whitaker, the Britannica *Abbots – Attica*, and *The Giant Rat of Sumatra*.

It is a quarter past four in the morning. The lamps and the fire light the room, and the moon is low in the
south-west.

**Outside both windows** is open country under snow, one flight below the floor, lit by a low moon.
- Fields fall away from the house, ruled across by dry-stone walls capped with snow, to hills at the horizon.
- Spindly bare trees, black pine woods on the hills, a church spire to the south-east, and a cottage with one
  window still lit and its smoke going straight up in the cold.
- A man in a top hat stands out by the wall and watches the window; a cat sits on the garden-wall pier.

The outdoors is baked into its own atlas, lit by the moon and the cottage candle. The viewer
darkens it for night and fogs it a little with distance.

Art with text or pictures lives in one greyscale atlas. Each object names its cell (`o["atlas"]`), and the bake
maps that face's 0..1 UVs into the cell's rectangle from `art/atlas.json`.

Each material carries `ink_albedo` (paper 1 … ink 0) and `ink_pattern`, a pattern id shared with
`src/ink.js`.

### Bake (`blender/bake_and_export.py`)

- Bakes **light only**: every surface is a neutral grey diffuse, using Cycles DIFFUSE direct + indirect
  without the colour term, at 128 spp. The atlases are denoised with OpenImageDenoise through the compositor.
- Writes per-face ink data into a float colour attribute `Ink` = (albedo, pattern/32, emit, 1).
- UV map `UVMap` holds world-scale planar coordinates for patterns, or 0..1 per face for decals.
  `Lightmap` is Smart UV Project packed per atlas: Shell and Furniture at 2048, FireplaceBuiltins and Props at 1024.
  The island margin is about 4 texels. A 0.02 margin collapses the thousands of book and leg islands to zero
  size, and the script reports any collapsed faces.
- Joins meshes per atlas: five draw calls including the paper sky. Exports normals for the outline pass, plus
  the cameras (with a `vfov_deg` extra) and `STA_*` station empties.

### Viewer (`src/engine/`, `src/rooms/study.js`)

- **Ink material:** no gradual shading. Baked light × surface tone (with a wandering, world-space noise on
  it so light falls in gestures) is cut into a few graphic bands: lit things are bare paper; half-tone is a
  scatter of short strokes; shadow is a field of fine, close little lines; deeper shadow adds one crossing
  family; the deepest dark goes solid ink. Walls and upright things are hatched in vertical lines, floors along
  the boards, the sky in long horizontals. Strokes are kept a few pixels apart at any distance by cross-fading
  two power-of-two spacings. Ornament (damask, fleur, rug, boards, brick) is drawn only where the light leaves
  it, so a lamp's pool dissolves it to paper. Labelled art and decals are always drawn.
- **Fire:** the only colour. Flat cel-shaded bands, posed in world space, hopping between
  stop-motion frames at 6 fps.
- **Plate III, the desk:** the camera sits down in the desk chair and looks at the letter (the `GAME_LETTER`
  empty).
  - The letter is always drawn with the game's real landing page on it, in the page's own colour. It is a
    capture in `public/ink/game_*.png`, laid out the way the live page will be for this window, so it reads the
    same from across the room as close to.
  - The game starts loading as soon as you head for the desk.
  - Once it has loaded, its homepage lies on the letter, mapped there with a CSS homography every frame. It sits
    at window size and in its own colours, so pressing it is one continuous zoom: nothing about the page changes
    except its transform.
  - At the end the transform is dropped and the game has the window. "Back to the study" plays the same move in
    reverse, and the game keeps its state.
  - `?game=<url>` overrides the game URL for testing.
- **Outline pass:** a `RenderPipeline` pass with MRT (colour, normals, ink ids). It draws lines where 1/z has
  curvature (depth edges and creases), where normals turn, or where tone or pattern changes. The lines wander
  (low-frequency screen noise), swell and thin with pen pressure, break off here and there, and contours are
  drawn bolder than inner lines.
- **The sheet:** there is no frame. The drawing runs out toward the edges in an irregular margin: the hatching
  gives out stroke by stroke first, the outlines a little further. One paper grain (CSS) lies over the whole page.
- **Perspective:** a screen-space remap (`warp` in `ink.js`, mirrored by `warpUV()` for presses): a fisheye
  swell, verticals converging upward so the room towers, and a lean and bow that differ from station to station
  (`room.warp`, a station's own `warp` overrides). It eases between stations and is flat at the desk, so the
  letter still lines up with the live page.
- **Stations (`src/rooms/study.js`):** nineteen viewpoints, composed for portrait 9:16. The four plates are on
  the bottom bar; you reach the rest by pressing things. A press is raycast against the scene. The smallest
  hotspot box that contains the hit point wins, and window openings also catch presses that pass through them.
- **Moving between stations:** directly, by the shortest way round the centre table, the wingback, the settee
  and the chemistry table, on rounded corners. The view makes one smooth turn the short way round, over the
  same time as the walk (on a longer walk it leans a little toward the way one is going mid-way). Both start
  at the speed they had, if the move interrupted another, and come to rest together: about 1.5 m/s at most,
  about 110°/s for a half-turn.
- **Looking around:** drag to look all the way round, pinch or scroll to zoom. On first load the camera looks a
  little to the left, then a little to the right, and settles. The camera holds still when idle, so the strokes
  do too.
- **People:** they move a frame at a time, like stop motion. Walkers pace to and fro and pause to look about;
  waiters shift their weight and turn their heads.
- **The violin** (`src/engine/performance.js`): press it and you sit on the settee facing the fire; the violin
  and bow leave the cushion and it plays. It plays `public/audio/violin.mp3` if present; otherwise a synthesised
  stand-in (`music.js`). Going anywhere else lays it back.
- **Flames** (the fire, the candle, the lamps, the gas jets): each carries its own base and height in its UVs, so
  the same stop-motion animation works at any size.
- **Glass** (lamp chimneys, the bell jar, lanterns, the chemistry glassware) is drawn as an engraver draws it, by
  its rim only, so flames show through.
- **Height fall-off:** indoors, the upper walls and the ceiling, far from lamps and fire at table height, sink
  into hatching.
- **Tone:** separate tone curves indoors (`gamma`) and out (`outdoorGamma`, `outdoorExposure`) deepen the
  shadows while keeping lamp pools, lit windows and moonlight bright. Only truly black materials go solid;
  everything else stays cross-hatched, so its form reads even in deep shadow.
- **Sky:** an inward-facing dome hatched by direction (pattern `SKY`): darkest overhead, paler at the horizon,
  with a pale glow round the moon (`moonDir`).
- **Lines:** outlines are a little under a CSS pixel wide. Hatching that would crowd closer than about two and a
  half pixels on screen (a road seen edge-on, say) is drawn as its average tone, so there is no moiré.
- **Keys and links:** keys 1-4 and the arrow keys switch plates. Every station deep-links by slug (`#mantel`,
  `#window`, `#monographs`…). `?webgl` forces the WebGL2 backend.
- Debug: `__study.ink.debug.value` (1 colour, 2 edges, 3 normals, 4 ids) and
  `__study.inkParams.view.value` (1 tone, 2 hatch, 3 patterns, 4 floorboards).

The original greybox (`blender/build_study.py`, `sherlock_study_greybox.blend`) is kept for reference.

## Credits

- The violin is J. S. Bach, Partita No. 2 in D minor (BWV 1004), Allemanda, solo violin, recorded in the MAT
  Listening Room, QMUL, London (2013). It was published on Wikimedia Commons under CC0 1.0
  (https://commons.wikimedia.org/wiki/File:Bach_Partita_2_-_Allemanda_-_18-04-2013.ogg, via archive.org). It
  was converted to MP3 for `public/audio/violin.mp3`.
