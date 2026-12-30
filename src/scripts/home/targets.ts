import { encounters, wanderer, type Wanderer } from './encounters.ts';
import { bodies, catalog, galaxies, nearestGalaxy, nearestStar, destination } from './survey.ts';
import type { Point } from './navigation.ts';

const homeNames = ['Ringed Giant', 'Morning Star', 'Red Moon', 'Ice Moon'];
const kind = { planet: 'Rogue planet', star: 'Wandering star', 'black-hole': 'Black hole' };
export const namedTargets = [
  ...bodies.map((p, i) => ({ id: 'home-' + i, group: 'Home system', name: homeNames[i], p })),
  ...encounters(0).map((obj) => ({ id: obj.id, group: kind[obj.kind], name: obj.name, p: obj })),
  ...galaxies.map((g, i) => ({ id: 'core-' + i, group: 'Galactic core', name: g.name, p: g })),
];

export function targetPosition(id: string, seconds: number): Point | undefined {
  if (id.startsWith('rogue-')) return wanderer(id, seconds);
  const p = id.startsWith('sun-') ? catalog[Number(id.slice(4))] : namedTargets.find((t) => t.id === id)?.p;
  return p && destination(p);
}

export function targetName(id: string | undefined, p: Point) {
  if (!id) return nearestGalaxy(p).name;
  if (id.startsWith('sun-')) return nearestGalaxy(p).name + ' · S' + (1 + Number(id.slice(4)));
  return namedTargets.find((t) => t.id === id)?.name ?? nearestGalaxy(p).name;
}

// Match the drawn extent of a world before testing the stars behind it.
// The same IDs are used by pointer, keyboard and the destination menu.
export function pickTarget(p: Point, unit: number, scale: number, focus: number, objects: Wanderer[]) {
  const distance = (q: Point) => Math.hypot(q.x - p.x, q.y - p.y);
  if (scale < 2) {
    const index = bodies.findIndex((body) => distance(body) < Math.max(body.r * 0.84, 9 / unit));
    if (index >= 0) return 'home-' + index;
  } else {
    if ((scale === 3 || focus === 0) && distance(bodies[1]) * unit < 14) return 'home-1';
    const near = objects.find(
      (o) =>
        distance(o) * unit <=
        Math.max(12, Math.min(o.radius * unit, 25) * (o.kind === 'black-hole' ? 1.7 : 1.05)),
    );
    if (near) return near.id;
    const core = galaxies.findIndex((g) => distance(g) * unit < 8);
    if (core >= 0) return 'core-' + core;
  }
  const s = nearestStar(p, scale === 2 ? galaxies[focus] : undefined);
  if (scale >= 2 || distance(s) * unit < 15) return 'sun-' + catalog.indexOf(s);
}
