import type { Point } from './navigation.ts';

// Distances and speeds belong to the simulated chart. Each clearance circle
// includes room for the hull of a passing ship.
export const giant = { x: 96, y: 84, r: 47 };
export const star = { x: 184, y: 57, r: 23 };
export const moon = { x: 256, y: 95, r: 28 };
export const ember = { x: 172, y: 148, r: 19 };
export const bodies = [giant, star, moon, ember];
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

// Reproducible four-arm galaxy. The survey expands out from the morning star.
let seed = 31;
function random() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}
export const stars = Array.from({ length: 8192 }, (_, i) => {
  const r = 18 + 1620 * random() ** 0.89;
  const angle = (i * Math.PI) / 2 + Math.log(r / 100) * 1.65 + (random() + random() - 1) * 0.72;
  const x = Math.cos(angle) * r,
    y = Math.sin(angle) * r * 0.55;
  return { x: star.x + x + y * 0.2, y: star.y + y - x * 0.18, r, size: random() ** 5, hue: random() };
}).sort((a, b) => a.r - b.r);

export function destination(p: Point) {
  for (const body of bodies) {
    if (distance(p, body) > body.r) continue;
    const angle = Math.atan2(p.y - body.y, p.x - body.x);
    return { x: body.x + (body.r + 1) * Math.cos(angle), y: body.y + (body.r + 1) * Math.sin(angle) };
  }
  return p;
}

// All views use one coordinate system. A distant destination is a real
// point in the fleet's flight plan, even outside the current viewport.
function spiral(count: number, centre: Point, radius: number, tilt: number, width: number, arms: number) {
  const c = Math.cos(tilt),
    s = Math.sin(tilt);
  return Array.from({ length: count }, (_, i) => {
    const r = radius * random() ** 0.85;
    const a = (2 * Math.PI * i) / arms + 2.6 * Math.log(1 + r / 150) + (random() + random() - 1) * 0.98;
    const u = r * Math.cos(a),
      v = r * Math.sin(a) * width;
    return {
      x: centre.x + u * c - v * s,
      y: centre.y + u * s + v * c,
      r,
      size: random() ** 5,
      hue: random(),
    };
  }).sort((a, b) => a.r - b.r);
}

function neighbour(
  name: string,
  x: number,
  y: number,
  colour: string,
  count: number,
  r: number,
  tilt: number,
  width: number,
  arms: number,
) {
  return { name, x, y, colour, stars: spiral(count, { x, y }, r, tilt, width, arms) };
}

export const galaxies = [
  { name: 'Aurora', x: star.x, y: star.y, colour: '#124746', stars },
  neighbour('Vesper', -3930, -1960, '#713c46', 7168, 1520, 0.37, 0.65, 3),
  neighbour('Meridian', 3650, -2080, '#365571', 6144, 1370, -0.47, 0.42, 2),
  neighbour('Cinder', 4340, 1870, '#9f451e', 5632, 1180, 0.24, 0.82, 3),
  neighbour('Halcyon', -3520, 2010, '#335f54', 5632, 1290, -0.25, 0.5, 2),
];
export const catalog = galaxies.flatMap((g) => g.stars);

export function nearestGalaxy(p: Point) {
  return galaxies.reduce((closest, g) => (distance(g, p) < distance(closest, p) ? g : closest));
}

export function nearestStar(p: Point, galaxy = nearestGalaxy(p)) {
  const field = galaxy.stars;
  return field.reduce((best, s) => (distance(s, p) < distance(best, p) ? s : best));
}
