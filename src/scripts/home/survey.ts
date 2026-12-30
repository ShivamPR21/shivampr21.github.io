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
