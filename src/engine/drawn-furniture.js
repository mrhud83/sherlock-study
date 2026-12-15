// Forms are drawn in a 100-unit square. Each path is a closed pen shape;
// its changing width comes from the two sides of the drawing.
import * as THREE from 'three/webgpu';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { color, mix } from 'three/tsl';
import { inkParams } from './ink.js';

const ink = '#30282b', paper = '#f8f2e5', grey = '#c4b4a6', red = '#985444';
const chairBack = [
  [ink,'M4 98 Q11 78 4 57 Q-3 38 7 29 Q16 23 19 37 Q22 15 51 2 Q78 18 84 38 Q91 22 97 31 Q103 40 95 57 L91 98Z'],
  [red,'M16 86 Q25 65 19 47 Q21 17 52 5 Q81 22 82 51 Q78 70 86 85 Q53 79 16 86Z'],
  [paper,'M21 52 Q19 23 49 10 Q24 27 21 52Z'],
  [ink,'M53 49 Q60 43 66 44 L57 47 L53 55Z'],
];
const chairFront = [
  [ink,'M3 9 Q-2 0 9 0 Q18 0 17 12 L16 22 Q49 28 83 20 L85 8 Q85 -2 95 2 Q105 7 97 19 L94 51 L90 95 L85 98 L86 55 Q50 62 17 55 L10 100 L6 99 L8 51Z'],
  [red,'M15 30 Q47 34 87 26 L87 44 Q53 50 15 45Z'],
];
const sofaBack = [
  [ink,'M1 99 Q5 56 3 40 Q3 29 8 32 Q14 42 15 53 C24 52 29 23 43 19 Q48 16 51 2 Q54 14 60 17 C74 17 77 49 87 46 Q92 22 97 30 Q100 34 98 52 L97 99Z'],
  [grey,'M8 90 L10 47 Q17 69 29 41 Q40 18 51 12 Q66 20 75 41 Q85 62 94 43 L94 88Z'],
  [ink,'M31 55 Q39 42 44 40 Q38 47 31 55Z'],
];
const sofaFront = [
  [ink,'M2 9 Q-1 -3 5 1 Q10 5 9 21 Q48 27 91 18 Q90 2 96 0 Q103 1 98 17 L96 48 L94 99 L92 99 L91 52 Q63 45 51 57 Q31 49 10 55 L7 98 L4 100 L5 51Z'],
  [grey,'M10 32 Q52 38 91 26 L90 40 Q51 45 10 45Z'],
];
const skull = [
  [ink,'M6 46 C-3 14 21 0 48 4 C76 2 86 21 86 45 L81 60 L95 70 L85 72 L80 89 L68 83 L63 95 L51 88 L46 78 Q16 81 17 63Z'],
  [paper,'M9 45 C4 19 21 7 47 7 Q77 6 82 39 L77 59 L88 69 L78 69 L73 80 L62 76 L54 81 L45 71 Q18 76 20 58Z'],
  [ink,'M40 46 Q49 35 63 43 Q61 59 52 61 Q41 62 40 46Z M69 55 L73 43 Q80 40 78 49 L75 56Z M66 59 L72 68 L62 67Z'],
];

const seat = [[ink,'M2 7 Q32 -1 96 3 L100 92 Q62 102 1 97Z'],[grey,'M4 9 Q44 2 94 7 L96 89 Q46 97 4 92Z']];
export function drawFurniture(scene, pickables) {
  const loader = new SVGLoader(), mats = new Map();
  function plate(parent, paths, x,y,z,w,h, horizontal=false) {
    const group = new THREE.Group();
    parent.add(group); group.position.set(x,y,z);
    if(horizontal) group.rotation.x = -Math.PI/2;
    for(const [i,[tone,path]] of paths.entries()) {
      const data=loader.parse('<svg xmlns="http://www.w3.org/2000/svg"><path d="'+path+'"/></svg>');
      const shapes = data.paths[0].subPaths.map(outline => {
        const shape = new THREE.Shape();
        shape.curves = outline.curves;
        return shape;
      });
      const g = new THREE.ShapeGeometry(shapes);
      g.scale(w/100,-h/100,1); g.translate(-w/2,h/2,i*0.0012);
      const c=new Float32Array(g.attributes.position.count*4);
      for(let j=0;j<c.length;j+=4){ c[j]=0.65; c[j+3]=1; }
      g.setAttribute('color',new THREE.BufferAttribute(c,4));
      if(!mats.has(tone)) {
        const m=new THREE.MeshBasicNodeMaterial({side:THREE.DoubleSide});
        m.colorNode=mix(color(tone),color('#352e33'),inkParams.dim.mul(0.86)); mats.set(tone,m);
      }
      group.add(new THREE.Mesh(g,mats.get(tone)));
    }
    return group;
  }
  const chair=new THREE.Group();chair.position.set(1,0,-3.55);chair.rotation.y=55*Math.PI/180;scene.add(chair);
  plate(chair,chairBack,0,1.22,-0.30,1.02,1.47);
  plate(chair,seat,0,0.60,0,0.83,0.75,true);
  plate(chair,chairFront,0,0.37,0.36,0.96,0.74);
  const wing = [[ink,'M2 3 Q20 8 31 40 Q37 59 50 58 L87 56 Q100 54 99 64 L93 73 L88 99 L83 99 L81 77 L17 79 L12 99 L8 99 L10 73Z'],
    [red,'M8 11 Q21 23 28 45 Q33 63 48 62 L90 59 L89 68 Q46 73 16 73Z']];
  for (const side of [-.42,.42]) plate(chair,wing,side,.81,0,.8,1.59).rotation.y=-Math.PI/2;
  const sofa=new THREE.Group();sofa.position.set(4.30,0,2.14);sofa.rotation.y=Math.PI;scene.add(sofa);
  plate(sofa,sofaBack,0,.77,-.32,1.85,.9);
  plate(sofa,seat,0,.56,0,1.73,.73,true);
  plate(sofa,sofaFront,0,.35,.34,1.88,.70);
  const head=new THREE.Group();head.position.set(2.62,1.5,-4.62);head.rotation.y=-.31;scene.add(head);
  plate(head,skull,0,.135,0,.22,.27);

  // Clip the original baked triangles by their owning prop's local bounds.
  // The uncut original geometry remains the raycast and collision surface.
  scene.updateMatrixWorld(true);
  const bounds=[[chair,[-.54,-.03,-.61],[.54,2.22,.56]],
    [sofa,[-1,-.03,-.49],[1,1.46,.49]],[head,[-.19,.001,-.21],[.19,.37,.21]]]
    .map(([group,lo,hi])=>({inverse:group.matrixWorld.clone().invert(), box:new THREE.Box3(new THREE.Vector3(...lo),new THREE.Vector3(...hi))}));
  for(const mesh of pickables) {
    if(!mesh.name.startsWith('BAKED')) continue;
    const g=mesh.geometry, p=g.attributes.position;
    const tags=new Uint8Array(p.count), v=new THREE.Vector3(), transform=new THREE.Matrix4();
    let touched=false;
    bounds.forEach(({inverse,box},k)=>{
      transform.multiplyMatrices(inverse,mesh.matrixWorld);
      if(!g.boundingBox)g.computeBoundingBox();
      if(!g.boundingBox.clone().applyMatrix4(transform).intersectsBox(box))return;
      for(let j=0;j<p.count;j++)if(box.containsPoint(v.fromBufferAttribute(p,j).applyMatrix4(transform))){tags[j]|=1<<k;touched=true;}
    });
    if(!touched)continue;
    const keep=[],n=g.index?.count??p.count;
    for(let i=0;i<n;i+=3){
      const a=g.index?g.index.getX(i):i,b=g.index?g.index.getX(i+1):i+1,c=g.index?g.index.getX(i+2):i+2;
      if(!(tags[a]&tags[b]&tags[c]))keep.push(a,b,c);
    }
    if(keep.length===n)continue;
    const shell=mesh.clone(false), cut=new THREE.BufferGeometry();
    for(const [name,attribute] of Object.entries(g.attributes))cut.setAttribute(name,attribute);
    cut.setIndex(keep);shell.geometry=cut;mesh.parent.add(shell);mesh.visible=false;
  }
}
