// A single drawing of the study floor. Coordinates run from the west wall
// to the windows and from the fireplace to the study door.
import * as THREE from 'three/webgpu';

const sheet = document.createElement('canvas');
sheet.width = 1024;
sheet.height = 1280;
const pen = sheet.getContext('2d');
pen.fillStyle = '#ffffff';
pen.fillRect(0, 0, sheet.width, sheet.height);
pen.fillStyle = '#000000';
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

// Store the additional board lines in the green channel so the rug can
// occlude them while keeping its own corner and fringe in the red channel.
pen.globalCompositeOperation = 'darken';
pen.strokeStyle = '#ff00ff';
pen.lineWidth = 2.1;
pen.lineCap = 'round';
const boards = new Path2D([
  'M0 195 Q116 196 241 194 M258 194 Q384 193 477 194',
  'M327 194 Q328 215 327 251 M329 251 Q537 249 764 251',
  'M625 322 Q809 320 1024 322 M831 322 L831 381',
  'M14 439 Q179 437 385 438 M78 438 L78 492',
  'M474 497 Q635 496 823 498 M842 498 L1023 497',
  'M22 635 Q111 633 239 634 M98 634 L98 692',
  'M746 695 Q886 694 1021 696',
  'M0 816 Q198 813 441 815 M463 815 Q588 816 690 814',
  'M373 815 L374 873 M229 874 Q488 872 711 875',
  'M524 964 Q744 962 951 964 M706 963 L707 1024',
  'M20 1066 Q170 1064 332 1065 M338 1065 L339 1128',
  'M34 1197 Q280 1194 539 1197 M558 1197 Q726 1196 851 1197',
].join(' '));
pen.stroke(boards);
pen.lineWidth = 1.45;
pen.stroke(new Path2D([
  'M151 418 Q178 418 196 411 Q215 404 239 409',
  'M201 413 Q214 406 225 410 Q219 414 207 414',
  'M718 670 Q752 673 790 666',
  'M86 849 Q122 842 163 845 M151 849 Q173 847 197 848',
  'M521 933 Q558 936 585 928 Q602 923 622 925',
  'M588 932 Q600 925 610 929 Q603 932 593 932',
  'M743 1161 Q778 1157 810 1159',
].join(' ')));
export const floorDrawing = new THREE.CanvasTexture(sheet);
floorDrawing.flipY = false;
