# The Detective's Study

An explorable pen-and-ink drawing of a tall Victorian study, in four plates. It is built with
Blender, gltf-transform, Vite and three.js (WebGPU with a WebGL2 fallback), and deployed to GitHub Pages.

## Pipeline

```
scripts/build-ink-art.mjs     -> art/*.svg, public/ink/patterns.png, public/ink/decals.png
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

Small oddities fill out the scene: a skull on the mantel, a black urn, a bell jar, a bare-tree picture, and the puzzle box with its dial.
There is no south wall: the room is staged like a set and every camera faces north.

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
- **Plate III, the desk:** the camera sits down in the desk chair and looks at the letter (the
  `GAME_LETTER` empty). "Dead Giveaway" is written on it while the game loads in a hidden iframe.
  Once it has loaded, the homepage is printed onto the letter with a CSS homography, and the camera comes down until
  the page exactly fills the window. Then the game takes over full screen, with "Back to the study".
  The load waits at most 10 s, and `?game=<url>` overrides the game URL for testing.
- **Outline pass:** a `RenderPipeline` pass with MRT (colour, normals, ink ids). It draws lines
  where 1/z has curvature (depth edges and creases), where normals turn, or where tone or pattern
  changes. A paper-grain layer goes on last.
- Four plates composed for portrait 9:16. The camera holds still when idle, so the strokes do too. Wider screens keep the vertical framing, with the horizontal
  FOV capped at 96°. Drag to look about, pinch or scroll to zoom. Keys 1-4 and the arrow keys switch plates,
  and `#study`, `#chair`, `#desk` and `#box` deep-link to one. `?webgl` forces the WebGL2 backend.
- Debug: `__study.ink.debug.value` (1 colour, 2 edges, 3 normals, 4 ids) and
  `__study.inkParams.view.value` (1 tone, 2 hatch, 3 patterns, 4 floorboards).

The original greybox (`blender/build_study.py`, `sherlock_study_greybox.blend`) is kept for reference.
