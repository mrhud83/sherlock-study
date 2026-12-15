// Compress the baked GLB: meshopt geometry + KTX2 textures.
//   node scripts/compress.mjs <in.glb> <out.glb>
// Lightmaps (LM_*) -> UASTC + Zstd, anything else (colour) -> ETC1S.
// Uses the Basis Universal wasm encoder (ktx2-encoder) so no KTX-Software install is needed.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { ktx2 } from 'ktx2-encoder/gltf-transform';
import sharp from 'sharp';
import { statSync } from 'node:fs';

const [, , src, dst] = process.argv;
if (!src || !dst) throw new Error('usage: compress.mjs <in.glb> <out.glb>');
const LIMIT = 10 * 1024 * 1024;

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

const doc = await io.read(src);

const imageDecoder = async (buf) => {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8Array(data) };
};
const common = { imageDecoder, generateMipmap: true, isSetKTX2SRGBTransferFunc: true };
const isLightmap = /^LM_/;

// Lightmaps that can be smaller than they were baked (the street is seen from afar, in fog).
const DOWNSCALE = { LM_Shell: 1600, LM_Furniture: 1472, LM_FireplaceBuiltins: 704, LM_Hall: 512, LM_Street: 736, LM_Props: 784 };
for (const t of doc.getRoot().listTextures()) {
  const size = DOWNSCALE[t.getName()];
  if (!size) continue;
  t.setImage(new Uint8Array(await sharp(Buffer.from(t.getImage())).resize(size, size, { kernel: 'lanczos3' }).png().toBuffer()));
  console.log(`  ${t.getName()} -> ${size}px`);
}
// The street is seen at night through a steep tone curve, which makes the bake's low-frequency noise
// read as blotches. Light out there is broad pools and long shadows, so soften it a little.
const SOFTEN = { LM_Street: 2.2, LM_Shell: 0.8 };
for (const t of doc.getRoot().listTextures()) {
  const sigma = SOFTEN[t.getName()];
  if (!sigma) continue;
  t.setImage(new Uint8Array(await sharp(Buffer.from(t.getImage())).blur(sigma).png().toBuffer()));
  console.log(`  ${t.getName()} softened (sigma ${sigma})`);
}

await doc.transform(
  dedup(),
  // keep TEXCOORD_0 (it feeds the ink shader, not a material slot) and empty nodes (stations, GAME_LETTER)
  prune({ keepAttributes: true, keepIndices: true, keepLeaves: true }),
  weld(),
  ktx2({ ...common, pattern: isLightmap, isUASTC: true, needSupercompression: true,
         uastcLDRQualityLevel: 2 }),
  ktx2({ ...common, isUASTC: false, qualityLevel: 192, compressionLevel: 2 }),
  meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
);

for (const t of doc.getRoot().listTextures()) {
  console.log(`  ${t.getName().padEnd(24)} ${t.getMimeType().padEnd(11)} ${(t.getImage().byteLength / 1024).toFixed(0)} KB`);
}
await io.write(dst, doc);
const size = statSync(dst).size;
console.log(`${dst}: ${(size / 1024 / 1024).toFixed(2)} MB`);
if (size > LIMIT) {
  console.error(`FAIL: over the 10 MB budget`);
  process.exit(1);
}
