// Floor plan in Blender metres. The last tread meets the near pavement.
const top = 2.8, count = 17, tread = 0.3, rise = 0.25;
const foot = top + count * tread, pavement = -count * rise;
const center = -3.56;
export const stairs = { top, foot, count, tread, rise, center };
export const outsideFloor = [
  [2.5, center - 0.58, foot + 0.24, center + 0.58],
  [foot, -13, 17, 16],
];

export function groundHeight(x, y) {
  if (x >= foot) return x < 9 ? pavement : -4.4;
  if (y > -2.8 || x <= top) return 0;
  return -Math.min(count, (x - top) / tread) * rise;
}

// Cross each portal in order. Only the indoor leg needs furniture avoidance.
const gates = [[1.5, -2.33], [1.5, center], [top, center], [foot + 0.24, center]];
function zone([x, y]) {
  if (x >= foot) return 4;
  if (x >= top && y < -2.8) return 3;
  if (y >= -2.33) return 0;
  if (y > -3.12) return 1;
  return x < top ? 2 : 3;
}
export function stairRoute(a, b, obstacles, route) {
  const first = zone(a), last = zone(b);
  if (first > last) return stairRoute(b, a, obstacles, route).reverse();
  if (first === last) return first === 0 ? route(a, b, obstacles) : [a, b];
  const portals = gates.slice(first, last);
  const start = first === 0 ? route(a, portals[0], obstacles) : [a, portals[0]];
  return [...start, ...portals.slice(1), b];
}
