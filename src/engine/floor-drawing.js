// A single drawing of the study floor. Coordinates run from the west wall
// to the windows and from the fireplace to the study door.
import * as THREE from 'three/webgpu';

const sheet = document.createElement('canvas');
sheet.width = 1024;
sheet.height = 1280;
const pen = sheet.getContext('2d');
pen.fillStyle = '#ffffff';
pen.fillRect(0, 0, sheet.width, sheet.height);
pen.fillStyle = '#292321';
const marks = [
  // Two broken board joints in the open strip by the settee.
  'M112 965 Q257 961 351 964 Q259 965 154 966 Z',
  'M389 964 Q435 961 457 962 L416 965 Z',
  'M659 1129 C718 1128 775 1125 861 1127 Q781 1129 675 1130 Z',
  // A knot with a scarcely attached return stroke.
  'M283 1006 Q306 997 322 1002 Q306 1000 292 1006 Z',
  'M302 1007 Q310 1001 315 1004 Q314 1007 302 1007 Z',
  // The near corner of the rug: one long curve, a dry gap, three loose threads.
  'M168 626 Q170 689 166 746 Q166 755 183 755 L277 757 Q220 758 174 757 Q161 757 163 748 Z',
  'M312 757 Q356 755 383 757 L321 758 Z',
  'M168 744 Q156 741 152 744 Q156 740 168 742 Z',
  'M168 749 Q154 746 150 750 Q155 745 168 747 Z',
  'M174 753 Q170 760 167 761 L172 752 Z',
];
for (const mark of marks) pen.fill(new Path2D(mark));
export const floorDrawing = new THREE.CanvasTexture(sheet);
floorDrawing.flipY = false;
