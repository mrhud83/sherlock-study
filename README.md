# The Study

A mobile-first web viewer for a baked 3D greybox of a Victorian study, built with Vite and three.js.

## Pipeline

```
blender/build_study.py         -> blender/sherlock_study_greybox.blend   (greybox source)
blender/bake_and_export.py     -> build/full/study_raw.glb + lightmaps     (Cycles bake, Metal GPU)
scripts/compress.mjs           -> public/study.glb                         (meshopt + KTX2)
vite build                     -> dist/                                    (deployed to GitHub Pages)
```

```bash
npm install
npm run bake        # ~20 s on an M1 Max; needs Blender 5.3 at /Applications/Blender 5.app
npm run compress    # fails if the GLB is over 10 MB
npm run dev
```

CI does not run Blender. It builds from the committed `public/study.glb`, so re-run `bake` and
`compress` and commit the GLB after changing the scene.

### Bake (`blender/bake_and_export.py`)

- Removes `Atmosphere_Volume_PREVIEWONLY` and `Window_Glass`. Light shafts and dust are done on the web side.
- Realises bevels and parenting, then joins meshes into four atlases: **Shell** (shell and window,
  2048), **FireplaceBuiltins** (1024), **Furniture** (2048) and **Props** (1024). That's one draw call per atlas.
- Culls faces nobody can see (outer faces of the shell, undersides resting on the floor), then adds a
  `Lightmap` UV (Smart UV Project, island margin 0.02) and repacks it.
- Bakes Cycles `COMBINED` with direct and indirect diffuse, transmission and emission, and no glossy,
  at 128 samples on the Metal GPU. It then denoises each atlas with OpenImageDenoise via the compositor.
- Metals are baked as dielectrics of the same colour. With glossy excluded they would otherwise come out black.
- Each atlas is scaled into 0-1 and stored as sRGB. The material emits the texture, with an emission
  strength that restores the HDR range (capped at 4, so lamp hotspots clip).
- Exports a GLB with the four cameras, the existing empties and `STA_*` station empties at each camera's look-at target.
  Normals are not exported (unlit).
- The sky and tree cards outside the window are exported with flat emissive colours instead of being baked.

`--quick` bakes at 16 samples and 1/4 resolution, for testing the pipeline.

### Compression (`scripts/compress.mjs`)

meshopt geometry. KTX2 via the Basis Universal wasm encoder (`ktx2-encoder`), so KTX-Software
doesn't need to be installed. Lightmaps (`LM_*`) use UASTC + Zstd, and any colour textures use ETC1S.
Every baked atlas is a lightmap, so all four are UASTC.

## Viewer

- `WebGPURenderer`, which falls back to WebGL2 automatically (`?webgl` forces the fallback). AgX tone mapping at
  exposure 2 (Blender's +1 stop), pixel ratio capped at 2.
- Baked materials are replaced by unlit `MeshBasicNodeMaterial`s.
- Four stations from the Blender cameras. Each is composed for 9:16: narrower screens keep the horizontal
  framing, and wider ones keep the vertical framing with the horizontal FOV capped at 100°.
- Drag to look around (±38° yaw, ±24° pitch) and pinch or scroll to zoom. Keys 1-4 and the arrow keys
  switch stations, and `#overview`, `#thinkingchair`, `#desk` and `#puzzlebox` deep-link to one.
- Light shafts: each pixel raymarches the beam volume (the window rectangle swept along the sun direction),
  clipped against the scene depth buffer and masked by the glazing bars.
- Dust: instanced sprites, mostly seeded inside the beam and lit by the same window mask.
