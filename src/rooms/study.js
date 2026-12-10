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

// Where one can stand (or sit), what one looks at, and the few words shown at the top.
// sit: true places are seats: one walks to `stand` at standing height, turns round, and sits.
const STATIONS = [
  { slug: 'study', label: 'The Study', pos: [3.2, -1.9, 1.95], at: [3.2, 5.2, 1.8], fov: 58,
    caption: 'The sitting-room, a quarter past four in the morning. Press whatever interests you.' },
  { slug: 'chair', label: 'The Chair', short: 'Chair', pos: [1.04, 3.52, 1.22], at: [3.46, 1.83, 0.95], fov: 60, sit: true, stand: [1.57, 3.15],
    caption: 'His chair, by the fire, turned to the room. Here, presently, a game of word association: say the first word that comes.' },
  { slug: 'desk', label: 'The Desk', short: 'Conclusion', pos: [5.08, 1.45, 1.22], at: [5.5, 1.45, 0.8], fov: 50, desk: true,
    caption: 'An unstamped letter on the desk. Press it to read.' },
  { slug: 'box', label: 'The Clues', short: 'Clues', pos: [3.22, 0.82, 1.6], at: [3.22, 1.72, 0.64], fov: 50,
    caption: 'The clues: the box, six figures on its dial, and the note left with it. Look closely.' },
  { slug: 'mantel', label: 'The Mantel', pos: [3.32, 2.78, 1.72], at: [3.32, 4.78, 1.56], fov: 56,
    caption: 'The Falls at Reichenbach, over the fire. He does not speak of them.' },
  { slug: 'window', label: 'The Window', pos: [6.02, 3.25, 1.5], at: [20.4, 3.0, -1.0], fov: 58,
    caption: 'Baker Street, after four. Across the way, some are still up.' },
  { slug: 'monographs', label: 'The Monographs', pos: [1.95, 4.05, 1.55], at: [1.52, 5.2, 1.42], fov: 46,
    caption: 'His monographs: on tobacco ash, and the index, Vampires to Vipers.' },
  { slug: 'reference', label: 'The Reference Shelf', pos: [4.88, 3.85, 1.55], at: [4.88, 5.2, 1.42], fov: 46,
    caption: 'Bradshaw, for the trains. The Giant Rat of Sumatra, for another day.' },
  { slug: 'door', label: 'The Door', pos: [1.75, 0.3, 1.65], at: [1.55, -2.6, 1.5], fov: 58,
    caption: 'Seventeen steps up to this door. Most visitors never count them.' },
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
  { slug: 'portraits', label: 'The Portraits', pos: [5.72, -0.55, 2.2], at: [5.72, -2.6, 2.36], fov: 46,
    caption: 'Gordon and Beecher: framed by the doctor, ignored by the detective.' },
  { slug: 'corner', label: 'The Corner Window', pos: [5.45, -1.75, 1.62], at: [18.0, -4.6, -0.6], fov: 58,
    caption: 'Down Baker Street, toward the park. Not a cab in sight at this hour.' },
  { slug: 'sideboard', label: 'The Sideboard', pos: [4.3, -0.25, 1.75], at: [6.4, -0.25, 1.6], fov: 56,
    caption: 'The gasogene and the tantalus, under the Gloria Scott.' },
  { slug: 'devilsfoot', label: 'The Root', pos: [1.1, 4.45, 2.2], at: [0.6, 5.2, 2.55], fov: 40,
    caption: 'The Devil’s-foot root, pressed and framed. A souvenir of Cornwall.' },
  { slug: 'dancing', label: 'The Dancing Men', pos: [5.8, 3.95, 2.05], at: [5.8, 5.2, 2.1], fov: 34,
    caption: 'The dancing men. Not, whatever the police say, a child’s drawing.' },
  { slug: 'woman', label: 'The Photograph', pos: [5.08, 1.45, 1.22], at: [5.95, 1.71, 0.88], fov: 40,
    caption: 'Her photograph, where he can see it. Always the woman.' },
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
  ['moor', [0, 1.45, 1.72], [0.07, 2.5, 2.52]],
  ['hall', [-4.62, -0.5, 0], [0.06, 1.6, 3.7]], ['dining', [-9.6, -2.4, 0], [-4.58, 3.5, 4.6], true],
  ['violin', [3.62, -2.4, 0.5], [4.55, -1.8, 0.72]],
  ['settee', [3.3, -2.6, 0], [5.3, -1.7, 1.3]], ['backwindow', [3.65, -2.8, 0.75], [4.95, -2.45, 4.95], true],
  ['backwindow', [3.1, -2.6, 1.3], [5.45, -2.38, 5.3]],
  ['portraits', [5.25, -2.6, 2.1], [6.2, -2.5, 2.62]],
  ['sideboard', [5.82, -1.0, 0], [6.4, 0.5, 1.45]], ['sideboard', [6.3, -0.7, 1.55], [6.4, 0.22, 2.27]],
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
  { rect: [0.84, 2.46, 1.38, 3.0] },     // its side table and reading lamp
  { rect: [0.3, 1.35, 0.68, 2.58] },     // the cabinet under the moor
  { rect: [3.3, -2.6, 5.3, -1.65] },     // the settee
  { rect: [0.0, -2.4, 0.95, -0.7] },     // the chemistry table
  { rect: [-0.3, -2.7, 0.3, 0.12] },     // the west wall, either side of the hall door
  { rect: [-0.3, 0.88, 0.3, 5.3] },
  { rect: [5.75, -1.05, 6.5, 0.6] },     // the sideboard, between the two east windows
  { rect: [-0.6, -2.95, 1.22, -2.4] },    // the south wall, either side of the door to the landing
  { rect: [1.78, -2.95, 6.7, -2.4] },
  { rect: [-2.62, 1.02, -1.38, 1.5] },   // the hall table
  { rect: [-4.2, 0.95, -3.6, 1.5] },     // the hat-stand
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
  start: 'violin',                         // one walks in and sits on the settee, the violin playing
  // the way in: on the landing, facing the study door; it swings open, one walks in, it swings to
  entrance: { door: 'StudyDoor', pos: [1.5, -3.95, 1.62], at: [1.5, 0.0, 1.45], fov: 60, open: 1.45,
    openAt: 1100, walkAt: 2200, closeAfterY: -1.2, obstacles: [{ rect: [0.7, -2.62, 1.15, -1.3] }] },
  // the quick places, slid out in a stack on the right
  anchors: ['chair', 'box', 'chemistry', 'desk'],
  hotspots: HOTSPOTS,
  obstacles: OBSTACLES,
  figures: FIGURES,
  floor: FLOOR,
  movables: ['Violin', 'BoxLamp', 'StudyDoor'],
  // a candle on a tall stick by the box, lit when one comes to look at the clues (its light drawn live)
  lamps: [{ station: 'box', flame: 'BoxLamp_Flame', power: 0.42 }],
  performance: { hotspot: 'violin', station: 'violin', instrument: 'Violin', bow: 'Violin_Bow', audio: 'audio/violin.mp3' },
  eye: 1.62,
  // a slow, small glance left and right on first arrival
  intro: { delay: 1200, duration: 7000, amplitude: 0.26 },
  // night: deep shadow indoors with lit pools kept bright; outside darker still, a little mist, and
  // the moon low in the south-west (its direction from the room, three.js axes)
  ink: { exposure: 1.25, gamma: 1.05, outdoorExposure: 1.7, outdoorGamma: 1.7, fogNear: 10, fogFar: 120, fogMax: 0.22, fogMin: 0.0,
    firePos: [3.2, 0.4, -4.83], fireFlicker: 0.1,
    // what the books are lit by (three.js axes, strength): the piano lamp, the chair's reading lamp,
    // the cabinet lamp, and the fire (last: it wavers)
    bookLight0: [5.85, 1.45, -4.3, 0.9], bookLight1: [1.11, 0.91, -2.74, 1.1], bookLight2: [0.26, 1.4, -1.95, 0.6],
    bookLight3: [3.2, 0.5, -4.55, 0.65],
    unlitLight: 0.36, propLight: 0.62, skyZenith: 0.12, skyHorizon: 0.36, moonGlow: 0.6, moonDir: [-0.224, 0.419, 0.88] },
  portal: {
    anchor: 'GAME_LETTER', station: 'desk', hotspot: 'letter',
    url: 'https://mrhud83.github.io/dead-giveaway/', title: 'Dead Giveaway', back: 'Back to the study',
    pageColor: '#eee8dc',
    previews: [{ src: 'ink/game_portrait.png', aspect: 390 / 844 }, { src: 'ink/game_landscape.png', aspect: 1440 / 900 }],
  },
};
