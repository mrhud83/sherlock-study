// Makes public/cat/somali_cat.glb from the downloaded model (art/source/somali_cat, CC BY 4.0, DreamNoms):
//   node scripts/cat-glb.mjs
import { NodeIO } from '@gltf-transform/core';
import { prune, resample, dedup } from '@gltf-transform/functions';
const io = new NodeIO();
const doc = await io.read('art/source/somali_cat/scene.gltf');
// she is drawn in ink, solid black: the painted texture is not needed
for (const t of doc.getRoot().listTextures()) t.dispose();
await doc.transform(dedup(), resample({ tolerance: 1e-4 }), prune());
await io.write('public/cat/somali_cat.glb', doc);
const r = doc.getRoot();
console.log('meshes', r.listMeshes().map(m => m.getName() + ':' + m.listPrimitives().map(p => p.getMaterial()?.getName()).join('/')).join(', '));
