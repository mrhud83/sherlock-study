import * as THREE from 'three/webgpu';

// Loose sheets are baked into the props atlas. Recover each A4 rectangle's
// two edge directions in world metres, after mesh quantization transforms.
export function alignLoosePages(meshes) {
  const points = Array.from({length:3}, () => new THREE.Vector3());
  const edges = Array.from({length:3}, () => new THREE.Vector3());
  const normal = new THREE.Vector3(), across = new THREE.Vector3();
  for (const mesh of meshes) {
    const g = mesh.geometry, {color, position, uv} = g.attributes;
    if (!color || !uv) continue;
    let mapped;
    for (let i=0, n=g.index?.count ?? position.count; i<n; i+=3) {
      const a = g.index ? g.index.getX(i) : i;
      if (Math.round(color.getY(a)*32) !== 12) continue;
      const ids = [a, g.index ? g.index.getX(i+1) : i+1, g.index ? g.index.getX(i+2) : i+2];
      ids.forEach((id,j) => points[j].fromBufferAttribute(position,id).applyMatrix4(mesh.matrixWorld));
      edges.forEach((v,j) => v.subVectors(points[(j+1)%3],points[j]));
      normal.crossVectors(edges[0],edges[1]).normalize();
      if (normal.y < .70) continue;
      const side = edges.find(v=>Math.abs(v.length()-.21)<.005);
      const top = edges.find(v=>Math.abs(v.length()-.297)<.005);
      if (!side || !top) continue;
      top.normalize();
      if ((Math.abs(top.z)>Math.abs(top.x) ? -top.z : top.x)<0) top.negate();
      across.crossVectors(top, normal).normalize();
      const u=points.map(v=>v.dot(across)), v=points.map(p=>p.dot(top));
      const x=Math.min(...u), y=Math.min(...v);
      if (!mapped) {
        mapped = new THREE.Float32BufferAttribute(new Float32Array(uv.count*2),2);
        for(let j=0;j<uv.count;j++) mapped.setXY(j,uv.getX(j),uv.getY(j));
      }
      ids.forEach((id,j)=>mapped.setXY(id,(u[j]-x)/(Math.max(...u)-x),(v[j]-y)/(Math.max(...v)-y)));
    }
    if (mapped) g.setAttribute('uv',mapped);
  }
}
