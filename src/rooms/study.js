// The Detective's Study: everything the engine needs to know about this room.
//   stations  where one can stand, what one looks at, and what it says
//   hotspots  boxes that send you to a station when you press inside them
//   obstacles furniture one walks round (and glances down at) rather than through
//   figures   the people outside and what they are doing
//   portal    the letter on the desk, which is a web page
//   ink       look settings for this room (night outside)
// Coordinates are Blender's (metres, +X east toward Baker Street, +Y north to the fireplace, +Z up).
import * as THREE from 'three/webgpu';
import { b } from '../engine/coords.js';

// The first four are the plates on the bottom bar; the rest are reached by pressing things.
const STATIONS = [
  { slug: 'study', label: 'The Study', plate: true, pos: [3.2, -1.9, 1.95], at: [3.2, 5.2, 1.8], fov: 58,
    caption: 'The sitting-room, at a quarter past four in the morning. Everything in it is evidence; press whatever interests you.' },
  { slug: 'chair', label: 'The Chair', plate: true, pos: [2.3, -0.35, 1.45], at: [0.85, 2.05, 0.95], fov: 56,
    caption: 'The chair. It was, he said, quite a three-pipe problem.' },
  { slug: 'desk', label: 'The Desk', plate: true, pos: [5.08, 1.45, 1.22], at: [5.5, 1.45, 0.8], fov: 50, desk: true, warp: { barrel: 0, key: 0, lean: 0, bow: 0 },
    caption: 'The desk, and a letter left on it without a stamp. Press the letter to read it.' },
  { slug: 'box', label: 'The Box', plate: true, pos: [3.4, -0.15, 1.55], at: [3.25, 2.6, 0.7], fov: 54,
    caption: 'The box, which nobody had yet contrived to open. The dial wants six figures, and patience.' },

  { slug: 'mantel', label: 'The Mantel', pos: [3.32, 2.78, 1.72], at: [3.32, 4.78, 1.56], fov: 56,
    caption: 'The Falls at Reichenbach. Beneath them a skull, resting on The Dynamics of an Asteroid: alas, poor Professor — he knew him, Watson.' },
  { slug: 'window', label: 'The Window', pos: [6.02, 3.25, 1.5], at: [20.4, 3.0, -1.0], fov: 58,
    caption: 'The fields under snow, and the moon on them. The man standing out by the wall has not once looked away from this window.' },
  { slug: 'monographs', label: 'The Monographs', pos: [1.52, 3.85, 1.55], at: [1.52, 5.2, 1.42], fov: 46,
    caption: 'His monograph upon tobacco ashes, a hundred and forty varieties, and the commonplace index, Volume V: Vampires to Vipers.' },
  { slug: 'reference', label: 'The Reference Shelf', pos: [4.88, 3.85, 1.55], at: [4.88, 5.2, 1.42], fov: 46,
    caption: 'Bradshaw, for the trains, and The Giant Rat of Sumatra, a story for which the world is not yet prepared.' },
  { slug: 'door', label: 'The Door', pos: [1.75, 0.3, 1.65], at: [1.55, -2.6, 1.5], fov: 58,
    caption: 'The door. There are seventeen steps up to it, which most visitors have seen but not observed.' },
  { slug: 'clock', label: 'The Clock', pos: [2.65, -1.05, 1.75], at: [2.65, -2.6, 1.65], fov: 50,
    caption: 'The clock stopped at a quarter past four, and nobody has since been permitted to wind it.' },
  { slug: 'chemistry', label: 'The Chemical Corner', pos: [1.95, -1.5, 1.75], at: [0, -1.5, 1.45], fov: 56,
    caption: 'The chemical corner: a retort over the spirit lamp, a rack of vials, and the plate he works from — his researches into the coal-tar derivatives.' },
  { slug: 'moor', label: 'The Moor', pos: [1.95, 0.54, 1.95], at: [0, 0.54, 2.07], fov: 44,
    caption: 'The moor, with the Grimpen Mire marked plain, and in pencil: the footprints of a gigantic hound.' },
  { slug: 'settee', label: 'The Settee', pos: [4.12, -1.3, 1.22], at: [4.1, -2.08, 0.58], fov: 46,
    caption: 'The violin, left on the settee: a Stradivarius, bought from a broker in the Tottenham Court Road for fifty-five shillings. Press it to play.' },
  { slug: 'violin', label: 'The Violin', pos: [4.78, -2.12, 1.14], at: [3.0, 4.78, 1.35], fov: 56,
    caption: 'Seated on the settee, facing the fire, he plays: slow, in a minor key, for nobody in particular.' },
  { slug: 'backwindow', label: 'The Side Window', pos: [4.62, -1.8, 1.78], at: [3.9, -14.0, -1.4], fov: 60,
    caption: 'The country to the south, white and very cold. The cat on the garden wall has been watching the house for an hour.' },
  { slug: 'portraits', label: 'The Portraits', pos: [5.72, -0.55, 2.2], at: [5.72, -2.6, 2.36], fov: 46,
    caption: 'General Gordon and Henry Ward Beecher, newly framed by the doctor, and regarded by the detective with no interest at all.' },
  { slug: 'sideboard', label: 'The Sideboard', pos: [4.2, -1.4, 1.75], at: [6.4, -1.4, 1.6], fov: 56,
    caption: 'The gasogene and the tantalus; above them the Gloria Scott, outward bound in 1855 with a secret in her hold.' },
  { slug: 'devilsfoot', label: 'The Root', pos: [0.6, 3.7, 2.3], at: [0.6, 5.2, 2.55], fov: 40,
    caption: 'Radix pedis diaboli: the Devil’s-foot root, pressed and framed. A souvenir of Cornwall, and of very nearly dying there.' },
  { slug: 'dancing', label: 'The Dancing Men', pos: [5.8, 3.95, 2.05], at: [5.8, 5.2, 2.1], fov: 34,
    caption: 'A row of little dancing men, pinned up as one pins a butterfly. They are not, whatever the police said, a child’s drawing.' },
  { slug: 'woman', label: 'The Photograph', pos: [5.08, 1.45, 1.22], at: [5.95, 1.71, 0.88], fov: 40, warp: { barrel: 0.08, key: 0.04, lean: 0, bow: 0 },
    caption: 'A photograph, propped at the corner of the desk where he can see it. To him she is always the woman.' },
];

// Boxes (Blender min/max) that send you to a station when the point you pressed lies inside one.
// The smallest box containing the point wins. `pass` boxes (window openings) also catch a press
// that goes straight through them to the street outside.
const HOTSPOTS = [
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
  ['violin', [3.62, -2.4, 0.5], [4.55, -1.8, 0.72]],
  ['settee', [3.3, -2.6, 0], [5.3, -1.7, 1.3]], ['backwindow', [3.65, -2.8, 0.75], [4.95, -2.45, 4.95], true],
  ['backwindow', [3.1, -2.6, 1.3], [5.45, -2.38, 5.3]],
  ['portraits', [5.25, -2.6, 2.1], [6.2, -2.5, 2.62]],
  ['sideboard', [5.82, -2.15, 0], [6.4, -0.65, 1.45]], ['sideboard', [6.3, -1.85, 1.55], [6.4, -0.93, 2.27]],
].map(([slug, mn, mx, pass = false]) => {
  const p = b(...mn), q = b(...mx);
  const box = new THREE.Box3(p.clone().min(q), p.clone().max(q));
  const size = box.getSize(new THREE.Vector3());
  return { slug, box, pass, volume: size.x * size.y * size.z };
});

// Floor-plan obstacles one walks around (Blender x/y, already inflated), and the height to glance at.
const OBSTACLES = [
  { rect: [2.15, 0.98, 4.25, 2.32], height: 0.62 },   // the centre table, with the box on it
  { rect: [0.3, 1.25, 1.65, 2.6], height: 0.9 },      // the wingback
  { rect: [3.3, -2.6, 5.3, -1.65], height: 0.55 },    // the settee
  { rect: [0.0, -2.4, 0.95, -0.7], height: 0.85 },    // the chemistry table
];

const FIGURES = [
  { name: 'Person_Watcher', idle: { sway: 0.02, fps: 3, look: 0.12 } },
  { name: 'Cat_Wall', idle: { sway: 0.0, fps: 2, look: 0.5 } },
];

export default {
  name: 'The Detective’s Study',
  glb: 'study.glb',
  stations: STATIONS,
  plates: ['study', 'chair', 'desk', 'box'],
  hotspots: HOTSPOTS,
  obstacles: OBSTACLES,
  figures: FIGURES,
  bounds: [0.3, -2.3, 6.1, 4.85],          // the floor one can walk on (Blender x0, y0, x1, y1)
  movables: ['Violin'],
  performance: { hotspot: 'violin', station: 'violin', instrument: 'Violin', bow: 'Violin_Bow', audio: 'audio/violin.mp3' },
  eye: 1.62,
  // the drawing's perspective, pushed: a fisheye swell, the room towering (verticals converging
  // upward), and a lean and a bow that differ from place to place
  warp: { barrel: 0.22, key: 0.16, lean: 0.06, bow: 0.07 },
  // a slow, small glance left and right on first arrival
  intro: { delay: 1200, duration: 7000, amplitude: 0.26 },
  // night: deep shadow indoors with lit pools kept bright; outside darker still, a little mist, and
  // the moon low in the south (its direction from the room, three.js axes)
  ink: { exposure: 1.5, gamma: 1.35, outdoorExposure: 1.2, outdoorGamma: 1.5, fogNear: 10, fogFar: 120, fogMax: 0.1, fogMin: 0.0,
    unlitLight: 0.36, propLight: 0.62, skyZenith: 0.1, skyHorizon: 0.3, moonGlow: 0.6, moonDir: [0.194, 0.227, 0.954] },
  portal: {
    anchor: 'GAME_LETTER', station: 'desk', hotspot: 'letter',
    url: 'https://mrhud83.github.io/dead-giveaway/', title: 'Dead Giveaway', back: 'Back to the study',
    pageColor: '#eee8dc',
    previews: [{ src: 'ink/game_portrait.png', aspect: 390 / 844 }, { src: 'ink/game_landscape.png', aspect: 1440 / 900 }],
  },
};
