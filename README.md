# The Detective's Study

An explorable pen-and-ink drawing of a tall Victorian study. Press anything in the drawing to go and look at it. It is built with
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
- `stations` (where to stand or sit, what to look at, the caption), `anchors` (the quick places stacked at
  the right) and `start` (where one begins).
- `hotspots` (boxes you press), `obstacles` (furniture and wall ends one walks round) and `floor` (the
  rectangles one may walk on, rooms and doorways).
- `figures` (who walks where, who waits and fidgets, who acts a little scene in a lit window).
- `lamps` (a candle lit when one arrives somewhere; its light is drawn live, not baked).
- `portal` (a sheet of paper that is a web page), `intro` (the first look round), `wordGame` (the sets of
  words and the decoys for the game in the chair) and `ink` (exposure, the night outside, fog).
- A station may carry `portrait: { at, fov }`, used instead when the window is taller than it is wide.

The engine modules:
- `app.js`: loading, pressing, looking (with momentum), lamps, the loop.
- `walk.js`: walking to a place by the shortest way, facing it before arriving, sitting down; and free walking.
- `controls.js`: the dial (touch screens), W A S D (desktops), and the quick places that slide out beside it.
- `figures.js`: stop-motion people, moving a few held frames a second.
- `wordgame.js`: the word game in the chair (loaded only when you first sit there).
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
- **Over the mantel:** the Falls at Reichenbach, with two figures grappling on the ledge. Unanswered letters are pinned to the mantel by a jack-knife, beside a Persian
  slipper of shag.
- **Elsewhere on the walls:** the Devil's-foot root (*Radix pedis diaboli*), the dancing men, a map of Dartmoor
  with the Grimpen Mire (over the cabinet by the hall door), a plate on coal-tar over the chemistry table, and the *Gloria Scott*
  over the gasogene.
- **On the shelves:** legible spines of the monographs (tobacco ashes, footprints, tattoos, ears, Lassus, bees),
  the commonplace index, Bradshaw, Whitaker, the Britannica *Abbots – Attica*, and *The Giant Rat of Sumatra*.

It is a quarter past eight in the evening. The lamps and the fire light the room, and the moon is low in the
south-west. (The long-case clock has stopped at a quarter past four.)

**The portraits** of General Gordon (Samuel Cousins' mezzotint) and Henry Ward Beecher (J. C. Buttre's 1870
engraving) and the Vernet are photographs of public-domain works from Wikimedia Commons (`art/source/`).

**Outside the east window** is Baker Street at night, one flight below the floor.
- Across the road is a terrace of tall brick houses with a few windows still lit, a tobacconist's, lodgings to
  let, and a covered passage with a lamp burning at its far end.
- In three of the lit windows people are seen only as their shapes against the light, acting on a loop a few
  held frames a second: a couple talking, a woman pouring out for an old man, a man pacing upstairs.
- The lit windows show their light without throwing a glow on the brick round them.
- Every twenty seconds or so someone in one of four dark windows lights a lamp (a stutter as it catches, then
  steady) and puts it out again about twenty seconds later (`room.streetLights`; the panes are `StreetLit_*`,
  unbaked, laid over the dark glass).

**Through the doorway in the west wall** a long papered hall, with a hall table under Claude-Joseph
Vernet's *A Shipwreck in Stormy Seas* in a gilt frame (his grandmother was the sister of Vernet, the French artist), leads to the dining room, where a table is laid for six under a lit candelabrum.

**Out of the corner window** (east wall, south) one looks down Baker Street. Between it and the big window
stands the desk, a big pedestal desk against the wall, under the *Gloria Scott*: piles of books leaning every
way, one open, one face down, drifts of papers and letters, a rolled chart, the inkwell, the photograph, a
candle and a lamp, and in the clear space before the chair the letter that is the way into the game. The
papers are written over in a small copperplate hand (notes on a case, a word or two struck out, initialled);
the same hand is on every note in the room (`patterns.png`, alpha). A low fill light with a narrow spread lays
the lamp's light on the desk top without lighting the wall behind it.

**By the settee**, at its east end, a little round table with a cup, an ashtray and a book.

**Outside the study door** is the landing: a gas jet turned low, a hall chair, and the stair going down into
the dark past a turned newel.

**Out of the side window** a yard wall and a cobbled mews lead to the backs of the next street. There are
sculleries, drainpipes and a lit stair window, a constable on his beat, a cat on a scullery roof, and the moon
above.

The outdoors is baked into its own atlas, lit by the moon, the gas lamps and the lit windows. The viewer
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

- **Ink material:** baked light × surface tone sets the hatching density. Hatching is made of
  hand-drawn pen strokes: short, broken dashes that wander, bend and taper. They are laid in world space on each
  surface's dominant plane but kept about 3 px apart at any distance, by cross-fading two
  power-of-two spacings, so they neither shimmer nor turn to moiré. Light tones get sparse, gappy
  strokes; darker tones add crossing layers; the darkest go solid. Damask, fleur upholstery, rug sprigs,
  floorboards, fringe and the decals are inked on top.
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
- **Outline pass:** a `RenderPipeline` pass with MRT (colour, normals, ink ids). It draws lines
  where 1/z has curvature (depth edges and creases), where normals turn, or where tone or pattern
  changes. A paper-grain layer goes on last.
- **The page:** the drawing fills the window. What you are looking at is named on a small slip at the top.
- **Stations (`src/rooms/study.js`):** twenty-two viewpoints, composed for portrait 9:16. You reach them by
  pressing things, or by the quick places beside the dial. A press is raycast against the scene. The smallest
  hotspot box that contains the hit point wins, and window openings also catch presses that pass through them.
- **Moving between stations:** you walk there by the shortest way, stepping round only what is in the way
  (furniture, the walls either side of a doorway), on rounded corners, at eye height.
  - You turn toward the way out as you begin, slowly, to walk, and look where you are going. As soon as the
    thing you came to see is roughly ahead, you look at it, so you arrive already facing it.
  - If it lies off to the side of the way you came, you turn toward it over the last metre or so, the shorter
    way round, as you slow down.
  - Seats (the chair, the settee): you walk to the spot in front at standing height without glancing round at
    the seat, begin to turn the shorter way as you slow, and begin to sit while still finishing the turn, so it
    is one movement. The head dips a little as you sit.
  - Angles follow a critically damped spring behind an aim that never turns faster than about 75°/s, stepped
    finely so it behaves the same at any frame rate. Walks slow right down to rest rather than stopping short, and
    whatever little turn is left on arrival dies away smoothly instead of being snapped. A new press mid-walk
    carries on at the same speed and turn.
- **Walking freely:** on a touch screen, a small dial at the bottom: press and slide the way you want to go.
  Up is forward, down is back, and either side walks that way and turns you toward it. Backing away levels
  your gaze. A second finger can look about at the same time. The dial turns and steps sideways gently. On a desktop, W A S D
  walk, the arrow keys or Q and E turn, and the mouse looks. While you walk, the quick places (Chair, Clues,
  Chemistry, Conclusion) slide out in a right-justified stack at the right and slide back a few seconds after
  you stop; on a desktop they also come out, and stay, while the mouse is down near them. Pressing one walks
  you there.
- **Looking around:** drag to look all the way round; let go mid-drag and the view carries on a little and
  slows. Scroll to zoom on a desktop; there is no pinch on a touch screen, where a second finger on the
  drawing is ignored so it never fights the turning. The camera holds still when idle, so the strokes do too.
- **People:** they move a frame at a time, like stop motion. Walkers pace to and fro and pause to look about;
  waiters shift their weight and turn their heads; the people in the windows act their scenes from keyframes
  (an arm, a lean, a step along, which way they face).
- **The clues (the box):** you stand over the table looking down at the box and the note. A candle on a tall
  stick beside it comes up, steady, and lights the box and the table from where it stands (its light is drawn
  live, falling off with distance and turning away from faces that face away); it goes out when you leave.
- **The chair:** a tall wingback by the fire, turned to the room, with a side table at its right hand (a book
  on it, no lamp: the fire lights it). Under the Dartmoor map by the hall door stands a chest of four drawers
  with its lamp.
- **The word game (in the chair, `src/engine/wordgame.js`):** sitting down, you read "Connect three words,
  while you can." while the game and its music load. Then the caption fades, your gaze lifts toward the
  ceiling, and the lamps go out: indoors only the fire lights the room (`ink.dim`: the light left is the
  fire's share of the bake, the candles and lamp-glass go dark), while the street outside stays as it was.
  The dial, the quick places and pressing the room are put away; the X at the top right ends the game.
  - The music is Satie's *Gymnopédie no. 1* (1888), played by Robin Alciatore, a public-domain recording from
    Musopen on Wikimedia Commons
    (https://commons.wikimedia.org/wiki/File:Erik_Satie_-_gymnopedies_-_la_1_ere._lent_et_douloureux.ogg),
    converted to AAC for `public/audio/thinking.m4a`. It fades in as the lamps go out and out as they come
    back (`src/engine/ambient.js`, through Web Audio so the fades work on iOS too).
  - The words fade in below and drift up into the dark, each on a small inked plaque (a dark ground, a fine
    cream double rule, the word in plain lowercase), and come to rest in mid-air, hovering a little.
  - Tap a word and its plaque turns pale, the word dark. A second and third word that belong with it turn
    too; the three glide together into a row, glow, a light passes along them, and they are gone, and the
    count at the bottom goes up (1 / 5). A word that does not belong sends the chosen ones back, each
    receding a little further from the front, smaller and dimmer, but still easy to read and press; a word
    wrong a third time fades away.
  - Hold a word to drag it about. The others give way before it like the like poles of magnets, and stay
    where they are pushed to; the word rests where you let it go.
  - When no set of three is left whole, the round ends: what is left drifts away, the lamps come back on, and
    a message in the middle says how many you made, with Play again under it. Moving anywhere puts it away.
    Play again brings back only the sets not yet made, with fresh decoys among them.
  - The words are in `wordGame` in `src/rooms/study.js`: five sets of three and a pool of decoys.
- **The start:** you stand just inside the shut door, looking across the room to the far right-hand corner
  (station `entry`); on a phone held upright, further left, so the whole fireplace and a little of the window
  are in view. After a moment you look round once in a small clockwise circle (up, right, down, left) and
  come back to rest. The engine can still begin on the landing and walk in (`room.entrance`: the door swings
  open, you walk in, it swings to behind you), but the study no longer uses it.
- **The violin** (`src/engine/performance.js`): you sit on the settee facing the fire, the violin
  playing (from your first touch or key, as browsers require). Press it later and you sit there again. It plays `public/audio/violin.mp3` if present; otherwise a synthesised
  stand-in (`music.js`). Going anywhere else lays it back.
- **Firelight:** the fire's baked light on what is near it, and facing it (the hearth, the breast, the walls
  either side), wavers with the flames' own frames (`ink.firePos`, `ink.fireFlicker`).
- **Books:** each volume carries its own number (the bake gives every connected box one), so each is hatched
  its own way (along the spine or across, a little askew), has its own leather, and some pale ones carry
  inked raised bands and a label. Books are shaded live by the lights that would reach them (`ink.bookLight0-3`:
  the piano lamp, the desk lamp, the cabinet lamp, the fire): each falls off with distance and turns
  away from spines facing away, so the rows brighten toward a lamp and sink into hatching away from it. Tall folios, squat duodecimos, flat stacks and the odd
  volume leaning into a gap break up the rows.
- **Flames** (the fire, the candle, the lamps, the gas jets): each carries its own base and height in its UVs, so
  the same stop-motion animation works at any size.
- **Glass** (lamp chimneys, the bell jar, lanterns, the chemistry glassware) is drawn as an engraver draws it, by
  its rim only, so flames show through.
- **No solid black:** as in Gorey's plates, the darkest things are the most densely crossed lines, up to five
  families, with the pen pressing harder, and paper still showing between them.
- **Height fall-off:** indoors, the upper walls and the ceiling, far from lamps and fire at table height, sink
  into hatching.
- **Tone:** separate tone curves indoors (`gamma`) and out (`outdoorGamma`, `outdoorExposure`) deepen the
  shadows while keeping lamp pools, lit windows and moonlight bright. Only truly black materials go solid;
  everything else stays cross-hatched, so its form reads even in deep shadow.
- **Sky:** an inward-facing dome hatched by direction (pattern `SKY`): darkest overhead, paler at the horizon,
  with a pale glow round the moon (`moonDir`).
- **Lines:** outlines are a little under a CSS pixel wide. Hatching that would crowd closer than about two and a
  half pixels on screen (a road seen edge-on, say) is drawn as its average tone, so there is no moiré.
- **Keys and links:** the number keys go to the quick places. Every station deep-links by slug (`#mantel`,
  `#window`, `#monographs`…). `?webgl` forces the WebGL2 backend.
- Debug: `__study.ink.debug.value` (1 colour, 2 edges, 3 normals, 4 ids) and
  `__study.inkParams.view.value` (1 tone, 2 hatch, 3 patterns, 4 floorboards).

The original greybox (`blender/build_study.py`, `sherlock_study_greybox.blend`) is kept for reference.

## Credits

- The violin is J. S. Bach, Partita No. 2 in D minor (BWV 1004), Allemanda, solo violin, recorded in the MAT
  Listening Room, QMUL, London (2013). It was published on Wikimedia Commons under CC0 1.0
  (https://commons.wikimedia.org/wiki/File:Bach_Partita_2_-_Allemanda_-_18-04-2013.ogg, via archive.org). It
  was converted to MP3 for `public/audio/violin.mp3`.
- The cat is based on "Somali Cat Animated ver 1.2"
  (https://sketchfab.com/3d-models/somali-cat-animated-ver-12-e185c3fd92b64c32b4515a32b29252fc) by DreamNoms
  (https://sketchfab.com/DreamNoms), licensed under CC BY 4.0. Its textures were removed and it is drawn as a
  black ink silhouette, with extra poses added on its skeleton.
- The skulls are "Skull" (ScatteringSkull) by Vladimir Petkovic, from the Khronos glTF Sample Assets, CC0 1.0.
