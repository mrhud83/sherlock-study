// Copy the Basis Universal transcoder from three.js into public/ so KTX2Loader can fetch it.
import { cpSync, mkdirSync } from 'node:fs';
mkdirSync('public/basis', { recursive: true });
for (const f of ['basis_transcoder.js', 'basis_transcoder.wasm']) {
  cpSync(`node_modules/three/examples/jsm/libs/basis/${f}`, `public/basis/${f}`);
}
