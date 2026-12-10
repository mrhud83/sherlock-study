// Rooms are modelled in Blender (metres, +X east, +Y north, +Z up); three.js is Y-up.
import * as THREE from 'three/webgpu';
export const b = (x, y, z) => new THREE.Vector3(x, z, -y);
