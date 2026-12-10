# The Detective's Study

An explorable pen-and-ink drawing of a tall Victorian study. Press anything in the drawing to go and look at it. It is built with
Blender, gltf-transform, Vite and three.js (WebGPU with a WebGL2 fallback), and deployed to GitHub Pages.

## Pipeline

```
scripts/build-ink-art.mjs     -> art/*.svg, public/ink/patterns.png, public/ink/decals.png
scripts/build-atlas.mjs       -> art/atlas/*.svg, art/atlas.json, public/ink/atlas.png  (labelled art)
blender/build_study_ink.py    -> blender/study_ink.blend                       (the room)
blender/bake_and_export.py    -> build/full/study_raw.glb + lightmaps            (Cycles bake, Metal GPU)
scripts/compress.mjs          -> public/study.glb                                (meshopt + KTX2, fails over 10 MB)
vite build                    -> dist/                                           (GitHub Pages)
```

```bash
npm install
npm run assets   # art + scene + bake + compress, about 3 minutes on an M1 Max
npm run dev
```

CI does not run Blender. It builds from the committed `public/study.glb` and `public/ink/*.png`.

### The room (`blender/build_study_ink.py`)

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

**Outside the east window** is Baker Street, one flight below the floor. Across the road is a terrace of tall brick
houses with a tobacconist's, lodgings to let and a gas lamp with a watcher under an umbrella; a hansom waits at
the kerb. It is baked into its own atlas, and the viewer fogs it with distance.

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

### Viewer (`src/ink.js`, `src/main.js`)

- **Ink material:** baked light × surface tone sets the hatching density. Hatching is made of
  hand-drawn pen strokes: short, broken dashes that wander, bend and taper. They are laid in world space on each
  surface's dominant plane but kept about 3 px apart at any distance, by cross-fading two
  power-of-two spacings, so they neither shimmer nor turn to moiré. Light tones get sparse, gappy
  strokes; darker tones add crossing layers; the darkest go solid. Damask, fleur upholstery, rug sprigs,
  floorboards, fringe and the decals are inked on top.
- **Fire:** the only colour. Flat cel-shaded bands, posed in world space, hopping between
  stop-motion frames at 6 fps.
- **Plate III, the desk:** the camera sits down in the desk chair and looks at the letter (the `GAME_LETTER`
  empty). The game starts loading as soon as you head for the desk.
  - Once it has loaded, its homepage lies on the letter, mapped there with a CSS homography every frame. It sits
    at window size and in its own colours, so pressing it is one continuous zoom: nothing about the page changes
    except its transform.
  - At the end the transform is dropped and the game has the window. "Back to the study" plays the same move in
    reverse, and the game keeps its state.
  - `?game=<url>` overrides the game URL for testing.
- **Outline pass:** a `RenderPipeline` pass with MRT (colour, normals, ink ids). It draws lines
  where 1/z has curvature (depth edges and creases), where normals turn, or where tone or pattern
  changes. A paper-grain layer goes on last.
- **Stations (`src/stations.js`):** eighteen viewpoints, composed for portrait 9:16. The four plates are on the
  bottom bar; you reach the rest by pressing things. A press is raycast against the scene. The smallest hotspot
  box that contains the hit point wins, and window openings also catch presses that pass through them.
- **Moving between stations:** the camera walks a short path found on a visibility graph round the centre table
  and the wingback, rather than through them. Each station has its own caption.
- **Looking around:** drag to look all the way round, pinch or scroll to zoom. On first load the camera glances
  left, then right, and comes back. The camera holds still when idle, so the strokes do too.
- **Keys and links:** keys 1-4 and the arrow keys switch plates. Every station deep-links by slug (`#mantel`,
  `#window`, `#monographs`…). `?webgl` forces the WebGL2 backend.
- Debug: `__study.ink.debug.value` (1 colour, 2 edges, 3 normals, 4 ids) and
  `__study.inkParams.view.value` (1 tone, 2 hatch, 3 patterns, 4 floorboards).

The original greybox (`blender/build_study.py`, `sherlock_study_greybox.blend`) is kept for reference.
