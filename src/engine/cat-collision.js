import * as THREE from 'three/webgpu';

// Index the triangles around the cat's territory once. The shader material
// and winding do not matter: glass and the back of a wall are both solid.
export function catCollision(meshes, perches) {
  const area = new THREE.Box3();
  const v = new THREE.Vector3();
  for (const { at, from } of perches) {
    area.expandByPoint(v.set(at[0], at[2], -at[1]));
    if (from) area.expandByPoint(v.set(from[0], 0, -from[1]));
  }
  area.expandByScalar(2);
  const cells = new Map(), cellSize = 0.5;
  const key = (x,z) => x + ',' + z;
  const bounds = new THREE.Box3(), tri = new THREE.Triangle();
  for (const mesh of meshes) {
    const g = mesh.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    if (!bounds.copy(g.boundingBox).applyMatrix4(mesh.matrixWorld).intersectsBox(area)) continue;
    const vertices = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < vertices.length / 3; i++)
      v.fromBufferAttribute(g.attributes.position,i).applyMatrix4(mesh.matrixWorld).toArray(vertices,i*3);
    const count = g.index?.count ?? g.attributes.position.count;
    for (let i = 0; i < count; i += 3) {
      const a = (g.index ? g.index.getX(i) : i)*3;
      const b = (g.index ? g.index.getX(i+1) : i+1)*3;
      const c = (g.index ? g.index.getX(i+2) : i+2)*3;
      tri.a.fromArray(vertices,a); tri.b.fromArray(vertices,b); tri.c.fromArray(vertices,c);
      bounds.makeEmpty().expandByPoint(tri.a).expandByPoint(tri.b).expandByPoint(tri.c).intersect(area);
      if (bounds.isEmpty()) continue;
      const face = {vertices,a,b,c};
      for (let x=Math.floor(bounds.min.x/cellSize); x<=Math.floor(bounds.max.x/cellSize); x++)
        for (let z=Math.floor(bounds.min.z/cellSize); z<=Math.floor(bounds.max.z/cellSize); z++) {
          const k=key(x,z);
          if (!cells.has(k)) cells.set(k,[]);
          cells.get(k).push(face);
        }
    }
  }
  return (a,b) => {
    bounds.min.set(Math.min(a[0],b[0])-.16, Math.min(a[2],b[2])+.018, -Math.max(a[1],b[1])-.16);
    bounds.max.set(Math.max(a[0],b[0])+.16, Math.max(a[2],b[2])+.43, -Math.min(a[1],b[1])+.16);
    for(let x=Math.floor(bounds.min.x/cellSize); x<=Math.floor(bounds.max.x/cellSize); x++)
      for(let z=Math.floor(bounds.min.z/cellSize); z<=Math.floor(bounds.max.z/cellSize); z++)
        for(const f of cells.get(key(x,z)) ?? []) {
          tri.a.fromArray(f.vertices,f.a); tri.b.fromArray(f.vertices,f.b); tri.c.fromArray(f.vertices,f.c);
          if(bounds.intersectsTriangle(tri)) return true;
        }
    return false;
  };
}
