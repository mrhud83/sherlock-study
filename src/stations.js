// Where one can stand in the study, what one sees there, and what can be pressed to go there.
// Coordinates are Blender's (metres, +X east toward Baker Street, +Y north to the fireplace,
// +Z up); b() converts them to three.js (Y up).
import * as THREE from 'three/webgpu';

export const b = (x, y, z) => new THREE.Vector3(x, z, -y);

// The first four are the plates on the bottom bar; the rest are reached by pressing things.
export const STATIONS = [
  { slug: 'study', label: 'The Study', plate: true, pos: [3.2, -1.9, 1.95], at: [3.2, 5.2, 1.8], fov: 58,
    caption: 'The sitting-room, at a quarter past four. Everything in it is evidence; press whatever interests you.' },
  { slug: 'chair', label: 'The Chair', plate: true, pos: [2.3, -0.35, 1.45], at: [0.85, 2.05, 0.95], fov: 56,
    caption: 'The chair. It was, he said, quite a three-pipe problem.' },
  { slug: 'desk', label: 'The Desk', plate: true, pos: [5.08, 1.45, 1.22], at: [5.5, 1.45, 0.8], fov: 50, desk: true,
    caption: 'The desk, and a letter left on it without a stamp. Press the letter to read it.' },
  { slug: 'box', label: 'The Box', plate: true, pos: [3.4, -0.15, 1.55], at: [3.25, 2.6, 0.7], fov: 54,
    caption: 'The box, which nobody had yet contrived to open. The dial wants six figures, and patience.' },

  { slug: 'mantel', label: 'The Mantel', pos: [3.32, 2.5, 1.75], at: [3.32, 4.78, 1.58], fov: 52,
    caption: 'The Falls at Reichenbach; below them, a skull upon The Dynamics of an Asteroid. Some quarrels are only postponed.' },
  { slug: 'window', label: 'The Window', pos: [6.02, 3.25, 1.5], at: [20.4, 3.0, -1.0], fov: 58,
    caption: 'Baker Street, in a brown fog. The man under the lamp has not once looked up at this window, which is how one knows he is watching it.' },
  { slug: 'monographs', label: 'The Monographs', pos: [1.52, 3.85, 1.55], at: [1.52, 5.2, 1.42], fov: 46,
    caption: 'His own monographs: on tobacco ashes, footsteps, tattoos and ears. The index under V runs from Vampires to Vipers.' },
  { slug: 'reference', label: 'The Reference Shelf', pos: [4.88, 3.85, 1.55], at: [4.88, 5.2, 1.42], fov: 46,
    caption: 'Bradshaw, Whitaker, the Britannica from Abbots to Attica, and the Giant Rat of Sumatra, for which the world is not yet prepared.' },
  { slug: 'door', label: 'The Door', pos: [1.75, 0.3, 1.65], at: [1.55, -2.6, 1.5], fov: 58,
    caption: 'The door. There are seventeen steps up to it, which most visitors have seen but not observed.' },
  { slug: 'clock', label: 'The Clock', pos: [2.65, -1.05, 1.75], at: [2.65, -2.6, 1.65], fov: 50,
    caption: 'The clock stopped at a quarter past four, and nobody has since been permitted to wind it.' },
  { slug: 'chemistry', label: 'The Chemical Corner', pos: [1.95, -1.5, 1.75], at: [0, -1.5, 1.45], fov: 56,
    caption: 'The chemical corner, scarred with acid. The V.R. above was done in bullet-pocks, on a day when there was nothing to do.' },
  { slug: 'moor', label: 'The Moor', pos: [1.95, 0.54, 1.95], at: [0, 0.54, 2.07], fov: 44,
    caption: 'The moor, with the Grimpen Mire marked plain, and in pencil: the footprints of a gigantic hound.' },
  { slug: 'settee', label: 'The Settee', pos: [4.3, 0.2, 1.6], at: [4.3, -2.6, 1.35], fov: 58,
    caption: 'The settee, the violin, and the chimney-pots. He plays when he is thinking, and when he is not, which is worse.' },
  { slug: 'portraits', label: 'The Portraits', pos: [5.72, -0.55, 2.2], at: [5.72, -2.6, 2.36], fov: 46,
    caption: 'General Gordon and Henry Ward Beecher, newly framed by the doctor, and regarded by the detective with no interest at all.' },
  { slug: 'sideboard', label: 'The Sideboard', pos: [4.2, -1.4, 1.75], at: [6.4, -1.4, 1.6], fov: 56,
    caption: 'The gasogene and the tantalus; above them the Gloria Scott, outward bound in 1855 with a secret in her hold.' },
  { slug: 'devilsfoot', label: 'The Root', pos: [0.6, 3.7, 2.3], at: [0.6, 5.2, 2.55], fov: 40,
    caption: 'Radix pedis diaboli: the Devil’s-foot root, pressed and framed. A souvenir of Cornwall, and of very nearly dying there.' },
  { slug: 'dancing', label: 'The Dancing Men', pos: [5.8, 3.95, 2.05], at: [5.8, 5.2, 2.1], fov: 34,
    caption: 'A row of little dancing men, pinned up as one pins a butterfly. They are not, whatever the police said, a child’s drawing.' },
  { slug: 'woman', label: 'The Photograph', pos: [5.08, 1.45, 1.22], at: [5.95, 1.71, 0.88], fov: 40,
    caption: 'A photograph, propped at the corner of the desk where he can see it. To him she is always the woman.' },
];

// Boxes (Blender min/max) that send you to a station when the point you pressed lies inside one.
// The smallest box containing the point wins. `pass` boxes (window openings) also catch a press
// that goes straight through them to the street outside.
export const HOTSPOTS = [
  ['chair', [0.35, 1.2, 0], [1.6, 2.6, 1.5]], ['chair', [1.55, 1.15, 0], [1.95, 1.55, 0.72]],
  ['desk', [5.28, 0.8, 0], [6.02, 2.1, 0.97]], ['desk', [4.78, 1.18, 0], [5.36, 1.72, 1.12]],
  ['letter', [5.34, 1.33, 0.78], [5.66, 1.57, 0.83]],
  ['woman', [5.88, 1.6, 0.79], [6.04, 1.8, 0.97]],
  ['box', [2.35, 1.18, 0], [4.05, 2.12, 0.86]],
  ['mantel', [2.0, 4.1, 0], [4.45, 5.2, 2.35]],
  ['window', [6.1, 2.1, 0.6], [6.6, 3.7, 5.8], true], ['window', [6.15, 1.6, 0], [6.4, 4.45, 6.0]],
  ['monographs', [0.8, 4.75, 0], [2.27, 5.2, 4.45]],
  ['reference', [4.15, 4.75, 0], [5.62, 5.2, 4.45]],
  ['devilsfoot', [0.38, 5.08, 2.16], [0.82, 5.2, 2.94]],
  ['dancing', [5.55, 5.14, 1.92], [6.06, 5.2, 2.28]],
  ['door', [0.75, -2.75, 0], [2.25, -2.5, 3.7]], ['door', [0.1, -2.6, 0], [0.8, -1.85, 2.1]],
  ['door', [0.25, -1.85, 0], [0.6, -1.45, 1.05]],
  ['clock', [2.35, -2.6, 0], [2.95, -2.2, 2.5]],
  ['chemistry', [0, -2.4, 0], [1.25, -0.7, 1.5]], ['chemistry', [0, -2.1, 1.55], [0.05, -0.95, 2.32]],
  ['moor', [0, 0.03, 1.68], [0.07, 1.05, 2.46]],
  ['settee', [3.3, -2.6, 0], [5.3, -1.7, 1.3]], ['settee', [3.65, -2.8, 0.75], [4.95, -2.45, 4.95], true],
  ['settee', [3.1, -2.6, 0], [5.45, -2.38, 5.3]],
  ['portraits', [5.25, -2.6, 2.1], [6.2, -2.5, 2.62]],
  ['sideboard', [5.82, -2.15, 0], [6.4, -0.65, 1.45]], ['sideboard', [6.3, -1.85, 1.55], [6.4, -0.93, 2.27]],
].map(([slug, mn, mx, pass = false]) => {
  const p = b(...mn), q = b(...mx);
  const box = new THREE.Box3(p.clone().min(q), p.clone().max(q));
  const size = box.getSize(new THREE.Vector3());
  return { slug, box, pass, volume: size.x * size.y * size.z };
});

// Floor-plan obstacles the camera walks around rather than over (Blender x/y, already inflated).
export const OBSTACLES = [
  [2.15, 0.98, 4.25, 2.32],   // the centre table
  [0.3, 1.25, 1.65, 2.6],     // the wingback
];
