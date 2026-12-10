import { defineConfig } from 'vite';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// Content hash of the baked assets, appended to their URLs so a browser never pairs new code
// with a stale cached GLB or pattern texture (GitHub Pages serves max-age=600).
const hash = (files) => {
  const h = createHash('sha256');
  for (const f of files) h.update(readFileSync(f));
  return h.digest('hex').slice(0, 10);
};

export default defineConfig({
  base: './',   // relative, so the build works under https://<user>.github.io/<repo>/
  define: {
    __ASSET_VERSION__: JSON.stringify(hash(['public/study.glb', 'public/ink/patterns.png', 'public/ink/decals.png', 'public/ink/atlas.png', 'public/ink/game_portrait.png', 'public/ink/game_landscape.png'])),
  },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  esbuild: { target: 'es2022' },
});
