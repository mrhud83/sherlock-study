import { defineConfig } from 'vite';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

// Content hash of the baked assets, appended to their URLs so a browser never pairs new code
// with a stale cached GLB or pattern texture (GitHub Pages serves max-age=600).
const hash = (files) => {
  const h = createHash('sha256');
  for (const f of files) h.update(readFileSync(f));
  return h.digest('hex').slice(0, 10);
};

// Dev only: the page can POST a rendered frame to /__shot?name=x, written to build/shots/x.png, so a
// render can be laid beside the reference and checked (scripts/compare.mjs).
const shots = {
  name: 'shots',
  configureServer(server) {
    server.middlewares.use('/__shot', (req, res) => {
      const name = (new URL(req.url, 'http://x').searchParams.get('name') || 'shot').replace(/[^\w.-]/g, '_');
      const parts = [];
      req.on('data', (c) => parts.push(c));
      req.on('end', () => {
        const url = Buffer.concat(parts).toString();
        mkdirSync('build/shots', { recursive: true });
        writeFileSync(`build/shots/${name}.png`, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
        res.end('ok');
      });
    });
  },
};

export default defineConfig({
  plugins: [shots],
  base: './',   // relative, so the build works under https://<user>.github.io/<repo>/
  define: {
    __ASSET_VERSION__: JSON.stringify(hash(['public/study.glb', 'public/ink/patterns.png', 'public/ink/decals.png', 'public/ink/atlas.png', 'public/ink/game_portrait.png', 'public/ink/game_landscape.png'])),
  },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  esbuild: { target: 'es2022' },
});
