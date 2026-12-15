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

import { outsideFloor, groundHeight, stairRoute } from './baker-stairs.js';
import { addBakerStairs } from './baker-stair-mesh.js';

// Where one can stand (or sit), what one looks at, and the few words shown at the top.
// sit: true places are seats: one walks to `stand` at standing height, turns round, and sits.
const STATIONS = [
  { slug: 'entry', label: 'The Study', pos: [1.235, -1.796, 1.749], at: [4.04, 2.344, 1.79], fov: 68,   // fitted to the reference plate (scripts/compare.mjs)
    // on a phone (portrait), further left: the whole fireplace, and a little of the window
    portrait: { at: [4.56, 4.37, 1.3], fov: 66 },
    caption: 'Welcome home.' },
  { slug: 'study', label: 'The Study', pos: [3.2, -1.9, 1.95], at: [3.2, 5.2, 1.8], fov: 58,
    caption: 'Welcome home.' },
  { slug: 'chair', label: 'The Chair', short: 'Chair', pos: [1.04, 3.52, 1.22], at: [3.46, 1.83, 0.95], fov: 60, sit: true, stand: [1.57, 3.15],
    caption: 'Connect three words, while you can.' },
  { slug: 'desk', label: 'The Desk', short: 'Conclusion', pos: [5.24, 0.5, 1.22], at: [5.76, 0.5, 0.8], fov: 54, desk: true,
    caption: 'Write your theory of the case for the world to behold.' },
  { slug: 'box', label: 'The Clues', short: 'Clues', pos: [3.22, 0.82, 1.6], at: [3.22, 1.72, 0.64], fov: 50,
    caption: 'The clues: the box, six figures on its dial, and the note left with it. Look closely.' },
  { slug: 'mantel', label: 'The Mantel', pos: [3.2, 2.45, 1.75], at: [3.2, 4.78, 1.62], fov: 52,
    caption: 'This very room, hung crooked over the fire; the skull, the candle, the clock. The cat thinks it is hers.' },
  { slug: 'window', label: 'The Window', pos: [6.02, 3.25, 1.5], at: [20.4, 3.0, -1.0], fov: 58,
    caption: 'Baker Street, after eight. Across the way, the lamps are coming on.' },
  { slug: 'monographs', label: 'The Monographs', pos: [1.95, 4.05, 1.55], at: [1.52, 5.2, 1.42], fov: 46,
    caption: 'Your monographs: on tobacco ash, and the index, Vampires to Vipers.' },
  { slug: 'reference', label: 'The Reference Shelf', pos: [4.88, 3.85, 1.55], at: [4.88, 5.2, 1.42], fov: 46,
    caption: 'Bradshaw, for the trains. The Giant Rat of Sumatra, for another day.' },
  // the door: one walks up to it, it swings open onto the landing, and one goes down and out into the street
  { slug: 'door', label: 'The Door', pos: [1.5, -1.75, 1.62], at: [1.5, -4.2, 1.2], fov: 62, through: 'street', throughAfter: 1300,
    caption: 'Seventeen steps down to Baker Street. Most visitors never count them.' },
  { slug: 'street', label: 'Baker Street', pos: [8.4, -0.6, -2.63], at: [20.4, 1.4, -2.2], fov: 60,
    caption: 'Baker Street, and the fog coming down. Someone is waiting under the lamp.' },
  { slug: 'clock', label: 'The Clock', pos: [2.65, -1.05, 1.75], at: [2.65, -2.6, 1.65], fov: 50,
    caption: 'Stopped at a quarter past four. Nobody may wind it.' },
  { slug: 'chemistry', label: 'The Chemical Corner', short: 'Chemistry', pos: [1.95, -1.5, 1.75], at: [0, -1.5, 1.45], fov: 56,
    caption: 'Retort, spirit lamp and vials: the coal-tar experiment, still running.' },
  { slug: 'moor', label: 'The Moor', pos: [1.9, 1.97, 1.95], at: [0, 1.97, 2.12], fov: 44,
    caption: 'Dartmoor, the Mire marked plain. In pencil, a hound’s footprints.' },
  { slug: 'settee', label: 'The Settee', pos: [4.12, -1.3, 1.22], at: [4.1, -2.08, 0.58], fov: 46,
    caption: 'The violin, left on the settee. Press it to play.' },
  { slug: 'violin', label: 'The Violin', pos: [4.78, -2.12, 1.14], at: [3.0, 4.78, 1.35], fov: 56, sit: true, stand: [4.7, -1.3], autoplay: true,
    caption: 'On the settee, facing the fire: Bach, in D minor.' },
  { slug: 'backwindow', label: 'The Side Window', pos: [4.62, -1.8, 1.78], at: [3.9, -14.0, -1.4], fov: 60,
    caption: 'The mews by moonlight. A cat on the scullery roof keeps watch.' },
  { slug: 'portraits', label: 'The Portraits', pos: [5.72, -0.85, 2.2], at: [5.72, -2.6, 2.36], fov: 46,
    caption: 'Gordon and Beecher, framed by the doctor. You never look at them.' },
  { slug: 'corner', label: 'The Corner Window', pos: [5.45, -1.75, 1.62], at: [18.0, -4.6, -0.6], fov: 58,
    caption: 'Down Baker Street, toward the park. The fog is coming in.' },
  { slug: 'devilsfoot', label: 'The Root', pos: [1.1, 4.45, 2.2], at: [0.6, 5.2, 2.55], fov: 40,
    caption: 'The Devil’s-foot root, pressed and framed. A souvenir of Cornwall.' },
  { slug: 'dancing', label: 'The Dancing Men', pos: [5.8, 3.95, 2.05], at: [5.8, 5.2, 2.1], fov: 34,
    caption: 'The dancing men. Not, whatever the police say, a child’s drawing.' },
  { slug: 'woman', label: 'The Photograph', pos: [5.24, 0.5, 1.22], at: [6.2, 0.67, 0.88], fov: 40,
    caption: 'Her photograph, where you can see it. Always the woman.' },
  { slug: 'hall', label: 'The Hall', pos: [-0.75, 0.55, 1.62], at: [-4.6, 0.5, 1.25], fov: 56,
    caption: 'The hall, and at the end of it the dining room, candles lit.' },
  { slug: 'dining', label: 'The Dining Room', pos: [-4.0, 0.55, 1.62], at: [-7.4, 0.55, 0.85], fov: 58,
    caption: 'Dinner for six, laid and waiting. Nobody has come down.' },
];

// Boxes (Blender min/max) that send you to a station when the point you pressed lies inside one.
// The smallest box containing the point wins. `pass` boxes (window openings) also catch a press
// that goes straight through them to the street outside.
const HOTSPOTS = [
  ['chair', [0.35, 2.85, 0], [1.7, 4.25, 1.5]], ['chair', [0.88, 2.52, 0], [1.34, 2.96, 1.05]],
  ['desk', [5.45, -0.45, 0], [6.4, 1.45, 1.4]], ['desk', [4.94, 0.22, 0], [5.52, 0.78, 1.12]],
  ['desk', [6.3, 0.05, 1.68], [6.4, 0.95, 2.38]],
  ['letter', [5.6, 0.39, 0.78], [5.92, 0.61, 0.83]],
  ['woman', [6.14, 0.58, 0.79], [6.3, 0.76, 0.97]],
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
  ['moor', [0, 1.45, 1.72], [0.07, 2.5, 2.52]],
  ['hall', [-4.62, -0.5, 0], [0.06, 1.6, 3.7]], ['dining', [-9.6, -2.4, 0], [-4.58, 3.5, 4.6], true],
  ['violin', [3.62, -2.4, 0.5], [4.55, -1.8, 0.72]],
  ['settee', [3.3, -2.6, 0], [5.3, -1.7, 1.3]], ['backwindow', [3.65, -2.8, 0.75], [4.95, -2.45, 4.95], true],
  ['backwindow', [3.1, -2.6, 1.3], [5.45, -2.38, 5.3]],
  ['portraits', [5.25, -2.6, 2.1], [6.2, -2.5, 2.62]],
  ['corner', [6.1, -2.35, 0.75], [6.6, -1.15, 4.95], true], ['corner', [6.15, -2.55, 0], [6.4, -1.0, 5.4]],
].map(([slug, mn, mx, pass = false]) => {
  const p = b(...mn), q = b(...mx);
  const box = new THREE.Box3(p.clone().min(q), p.clone().max(q));
  const size = box.getSize(new THREE.Vector3());
  return { slug, box, pass, volume: size.x * size.y * size.z };
});

// Floor-plan obstacles one walks round (Blender x/y, already inflated), and the floor one can walk on.
const OBSTACLES = [
  { rect: [2.15, 0.98, 4.25, 2.32] },    // the centre table, with the box on it
  { rect: [0.3, 2.85, 1.72, 4.3] },      // the wingback, by the fire
  { rect: [0.84, 2.46, 1.38, 3.0] },     // its side table
  { rect: [0.3, 1.35, 0.68, 2.58] },     // the cabinet under the moor
  { rect: [3.3, -2.6, 5.3, -1.65] },     // the settee
  { rect: [0.0, -2.4, 0.95, -0.7] },     // the chemistry table
  { rect: [-0.3, -2.7, 0.3, 0.12] },     // the west wall, either side of the hall door
  { rect: [-0.3, 0.88, 0.3, 5.3] },
  { rect: [5.38, -0.5, 6.5, 1.58] },    // the desk, between the two east windows
  { rect: [5.3, -2.6, 5.92, -1.95] },    // the little table at the settee's end
  { rect: [-0.6, -2.95, 1.22, -2.4] },    // the south wall, either side of the door to the landing
  { rect: [1.78, -2.95, 6.7, -2.4] },
  { rect: [-2.62, 1.02, -1.38, 1.5] },   // the hall table
  { rect: [4.95, 0.2, 5.55, 0.8] },      // the desk chair
  { rect: [4.45, 3.35, 5.05, 3.95] },    // the side chair by the right bookcase
  { rect: [5.65, 4.1, 6.05, 4.5] },      // the floor lamp
  { rect: [1.8, 4.03, 2.3, 4.53] },      // the coal scuttle
  { rect: [4.05, 4.23, 4.55, 4.73] },    // the tall urn by the hearth
];
const FLOOR = [[0.3, -2.3, 6.1, 4.85], [-0.4, 0.12, 0.4, 0.88], [-4.35, -0.2, -0.25, 1.3], [1.1, -2.75, 1.9, -2.2], [0.45, -4.25, 2.65, -2.7]];

// Outside: the lit windows across Baker Street, and a cat on a scullery roof in the mews.
// The people in the windows act little scenes on a loop (src/engine/figures.js).
const FIGURES = [
  { name: 'Cat_Wall', idle: { sway: 0.0, fps: 2, look: 0.5 } },
  // a couple, talking: he holds forth, she listens and then answers him
  { name: 'Sil_Husband', arm: 'Sil_Husband_Arm', act: { facing: -1, cycle: 11, keys: [
    [0, { arm: 1.0, lean: 0.03 }], [0.9, { arm: 0.55 }], [1.7, { arm: 1.25, lean: 0.05 }], [2.8, { arm: 0.15, lean: 0.0 }],
    [5.2, { arm: 0.1, lean: 0.06 }], [5.8, { lean: 0.0 }], [6.4, { lean: 0.06 }], [7.0, { lean: 0.0 }], [9.6, { arm: 0.2 }], [11, { arm: 1.0, lean: 0.03 }] ] } },
  { name: 'Sil_Wife', arm: 'Sil_Wife_Arm', act: { facing: 1, cycle: 11, keys: [
    [0, { arm: 0.05, lean: 0 }], [2.4, { lean: 0.05 }], [3.0, { lean: 0 }], [4.6, { arm: 0.9, lean: 0.04 }], [5.4, { arm: 0.45 }],
    [6.2, { arm: 1.05 }], [7.4, { arm: 0.6, lean: 0.02 }], [8.6, { arm: 0.05, lean: 0 }], [11, { arm: 0.05 }] ] } },
  // a woman pouring out for an old man, who drinks
  { name: 'Sil_Pourer', arm: 'Sil_Pourer_Arm', act: { facing: -1, cycle: 9, keys: [
    [0, { arm: 0.25, lean: 0 }], [1.4, { arm: 1.2, lean: 0.14 }], [3.4, { arm: 1.25, lean: 0.15 }], [4.6, { arm: 0.25, lean: 0 }], [9, { arm: 0.25, lean: 0 }] ] } },
  { name: 'Sil_OldMan', arm: 'Sil_OldMan_Arm', act: { facing: 1, cycle: 9, keys: [
    [0, { arm: 0.6, lean: 0 }], [4.8, { arm: 0.6 }], [5.8, { arm: 2.1, lean: -0.05 }], [7.0, { arm: 2.1, lean: -0.05 }], [8.0, { arm: 0.6, lean: 0 }], [9, { arm: 0.6 }] ] } },
  // upstairs, a man pacing with his hands behind him, stopping, turning, pacing back
  { name: 'Sil_Pacer', arm: 'Sil_Pacer_Arm', act: { facing: 1, cycle: 10, keys: [
    [0, { a: -0.2, flip: 1, arm: -0.35 }], [3.2, { a: 0.2 }], [4.4, { a: 0.2, flip: -1 }], [5, { a: 0.2 }], [8.2, { a: -0.2 }], [9.4, { a: -0.2, flip: 1 }], [10, { a: -0.2 }] ] } },
];

export default {
  name: 'The Detective’s Study',
  glb: 'study.glb',
  stations: STATIONS,
  // the study door swings open, out onto the landing, as one comes up to it
  door: { name: 'StudyDoor', open: -1.5, at: [1.5, -2.6, 1.2], near: 1.5 },
  start: 'entry',                          // just inside the shut door, looking across to the far corner
  // the quick places, slid out in a stack on the right
  anchors: ['chair', 'box', 'chemistry', 'desk'],
  hotspots: HOTSPOTS,
  obstacles: OBSTACLES,
  figures: FIGURES,
  // dark windows across the street where, now and then, someone lights a lamp, and later puts it out
  streetLights: { prefix: 'StreetLit_', every: 20, stay: 20, jitter: 6 },
  floor: [...FLOOR, ...outsideFloor],
  groundHeight, stairRoute, addArchitecture: addBakerStairs,
  movables: ['Violin', 'BoxLamp', 'StudyDoor'],
  // a candle on a tall stick by the box, lit when one comes to look at the clues (its light drawn live)
  lamps: [{ station: 'box', flame: 'BoxLamp_Flame', power: 0.42 }],
  // the word game, in the chair by the fire: five sets of three words that belong together, and a few
  // words that belong with nothing (src/engine/wordgame.js)
  wordGame: {
    station: 'chair',
    introTitle: 'A train of thought',
    intro: 'Words will drift up out of the dark. Find the three that belong together and press each in turn to join them. Some are only there to mislead.',
    sets: [
      { name: 'the fire', words: ['ember', 'kindling', 'ash'] },
      { name: 'poison', words: ['arsenic', 'vial', 'dose'] },
      { name: 'the sea', words: ['mast', 'anchor', 'tide'] },
      { name: 'the violin', words: ['bow', 'string', 'rosin'] },
      { name: 'the clock', words: ['pendulum', 'chime', 'hour'] },
    ],
    music: 'audio/thinking.m4a',           // Satie, Gymnopédie no. 1 (see README)
    decoys: ['glove', 'umbrella', 'raven', 'ledger', 'spectacles', 'thimble', 'cobweb', 'bonnet', 'satchel', 'pigeon', 'button', 'turnip'],
  },
  performance: { hotspot: 'violin', station: 'violin', instrument: 'Violin', bow: 'Violin_Bow', audio: 'audio/violin.mp3' },
  eye: 1.62,
  // on first arrival, a slow look round from left to right, each place one can go lit in turn, its
  // name above it (src/engine/tour.js); without a tour, a small clockwise circle
  intro: { delay: 1400, duration: 8000, yaw: 0.24, pitch: 0.11 },
  tour: [
    { slug: 'chair', label: 'The Chair', boxes: [[[0.3, 2.8, 0.03], [1.75, 4.3, 2.3]], [[0.86, 2.48, 0.03], [1.38, 3.0, 0.8]]] },
    { slug: 'box', label: 'The Clues', boxes: [[[2.36, 1.18, 0.03], [4.06, 2.14, 1.08]]] },
    { slug: 'desk', label: 'The Desk', boxes: [[[5.42, -0.5, 0.03], [6.37, 1.5, 1.5]], [[4.9, 0.18, 0.03], [5.56, 0.82, 1.14]]] },
  ],
  // the cat, and the places she likes (Blender x, y, z of where she sits; face: which way, degrees
  // from east; from: where she jumps up from; disturbedBy: the stations that send her off)
  cat: {
    // the model: "Somali Cat Animated ver 1.2" by DreamNoms, CC BY 4.0 (art/source/somali_cat)
    model: 'cat/somali_cat.glb',
    start: 'mantel', startPose: 'arch', startFace: 180, startHold: 9,
    perches: [
      { name: 'mantel', at: [3.12, 4.63, 1.5], face: -90, from: [3.1, 4.05], disturbedBy: ['mantel'], poses: ['sit', 'loaf', 'groom'], weight: 1.2 },
      { name: 'chair', at: [1.04, 3.5, 0.6], face: -35, from: [1.62, 3.05], disturbedBy: ['chair'], poses: ['sit', 'loaf', 'sleep', 'groom'], weight: 1.4, linger: 1.6 },
      { name: 'desk', at: [5.7, 1.04, 0.83], face: 180, from: [5.05, 1.18], disturbedBy: ['desk', 'woman', 'letter'], poses: ['sit', 'loaf', 'groom'] },
      { name: 'hearth', at: [3.02, 4.42, 0.05], face: -90, disturbedBy: ['mantel'], poses: ['loaf', 'sleep', 'sit', 'groom'], weight: 1.3, linger: 1.5 },
      { name: 'sill', at: [6.32, 2.9, 0.65], face: 90, along: true, from: [5.85, 2.9], disturbedBy: ['window'], poses: ['sit', 'loaf'] },
      { name: 'settee', at: [3.66, -2.16, 0.56], face: 90, from: [3.7, -1.5], disturbedBy: ['settee'], poses: ['loaf', 'sleep', 'sit'], near: 0.5 },
      { name: 'rug', at: [2.0, 2.45, 0.012], face: 20, poses: ['sit', 'loaf', 'groom', 'sleep'] },
      { name: 'floor', at: [4.75, 2.05, 0.012], face: 160, poses: ['sit', 'groom', 'loaf'], weight: 0.6 },
    ],
    // what she walks on, where it is not the floor (x0, y0, x1, y1, height): the rug, the hearth
    surfaces: [[1.0, 0.45, 5.2, 3.35, 0.012], [2.3, 4.28, 4.1, 4.66, 0.05]],
  },
  // night: deep shadow indoors with lit pools kept bright; outside darker still, a little mist, and
  // the moon low in the south-west (its direction from the room, three.js axes)
  ink: { strokePx: 5.1, wash: 0.27, washBase: 0.08, washGrain: 0.22, hatchFrom: 0.22,
    exposure: 1.25, gamma: 1.05, outdoorExposure: 1.2, outdoorGamma: 1.7, fogNear: 10, fogFar: 120, fogMax: 0.22, fogMin: 0.0,
    firePos: [3.2, 0.4, -4.83], fireFlicker: 0.16,
    // what the books are lit by (three.js axes, strength): the piano lamp, the candle on the mantel by
    // the skull (it lights the left-hand case, as the lamp does the right), the cabinet lamp, and the
    // fire (last: it wavers)
    bookLight0: [5.85, 1.45, -4.3, 0.9], bookLight1: [2.6, 1.75, -4.3, 0.7], bookLight2: [0.26, 1.4, -1.95, 0.6],
    bookLight3: [3.2, 0.5, -4.55, 0.85],
    unlitLight: 0.36, propLight: 0.62, skyZenith: 0.06, skyHorizon: 0.2, moonGlow: 0.6, moonDir: [-0.224, 0.419, 0.88] },
  portal: {
    anchor: 'GAME_LETTER', station: 'desk', hotspot: 'letter',
    url: 'https://mrhud83.github.io/dead-giveaway/', title: 'Dead Giveaway', back: 'Back to the study',
    pageColor: '#eee8dc',
    previews: [{ src: 'ink/game_portrait.png', aspect: 390 / 844 }, { src: 'ink/game_landscape.png', aspect: 1440 / 900 }],
  },
};
