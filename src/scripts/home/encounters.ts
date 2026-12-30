import type { Point } from './navigation.ts';

export type Wanderer = Point & {
  id: string;
  name: string;
  kind: 'planet' | 'star' | 'black-hole';
  radius: number;
  trail: Point[];
};

const cycle = 180 * 86400;
const tau = Math.PI * 2;

// A Kepler ellipse in the orbital plane. A whole number of revolutions per
// survey means position AND velocity agree when the 180-day clock resets.
function orbit(period: number, phase: number, eccentricity: number, axis: number) {
  const turns = Math.round(cycle / period);
  const minor = axis * Math.sqrt(1 - eccentricity ** 2);
  return (seconds: number) => {
    const t = Number.isFinite(seconds) ? seconds % cycle : 0;
    const mean = phase + tau * (((turns * t) % cycle) / cycle);
    let E = mean;
    // The eccentricities below are small (< 0.16). Four Newton steps give
    // full precision even close to periapsis. Cost is independent of age.
    for (let i = 0; i < 4; i++) E -= (E - eccentricity * Math.sin(E) - mean) / (1 - eccentricity * Math.cos(E));
    return { x: axis * (Math.cos(E) - eccentricity), y: minor * Math.sin(E) };
  };
}

type Track = Pick<Wanderer, 'id' | 'kind' | 'radius' | 'name'> & { at: (seconds: number) => Point };
function track(name: string, kind: Wanderer['kind'], radius: number, at: Track['at']): Track {
  return { id: 'rogue-' + name.toLowerCase(), name, kind, radius, at };
}

// Two projected elliptic restricted three-body systems. The hole and star
// orbit their barycentre. Low-mass planetary tracers follow the triangular
// Lagrange solutions, bending around both masses as their separation changes.
// This is the exact ideal configuration, not a numerical stability model.
function binary(
  names: [string, string, string, string],
  centre: Point,
  separation: Track['at'],
  stellarFraction: number,
  inclination: number,
  tilt: number,
) {
  const c = Math.cos(tilt),
    s = Math.sin(tilt);
  function position(along: number, normal: number) {
    return (seconds: number) => {
      const d = separation(seconds);
      const u = along * d.x - normal * d.y;
      const v = (normal * d.x + along * d.y) * inclination;
      return { x: centre.x + c * u - s * v, y: centre.y + s * u + c * v };
    };
  }
  const middle = 0.5 - stellarFraction;
  return [
    track(names[0], 'black-hole', 174, position(-stellarFraction, 0)),
    track(names[1], 'star', 128, position(1 - stellarFraction, 0)),
    track(names[2], 'planet', 108, position(middle, Math.sqrt(3) / 2)),
    track(names[3], 'planet', 100, position(middle, -Math.sqrt(3) / 2)),
  ];
}

// Two independent stellar flybys trace the inclined outer halo of Aurora.
function halo(phase: number) {
  const position = orbit(289, phase, 0.095, 2280);
  return (seconds: number) => {
    const d = position(seconds);
    return { x: 184 + 0.63 * d.x, y: 57 + d.y };
  };
}

const tracks = [
  ...binary(
    ['Acheron', 'Talitha', 'Iria', 'Orra'],
    { x: -3330, y: 25 },
    orbit(131.3, 0.62, 0.095, 1470),
    0.48,
    0.83,
    0.13,
  ),
  ...binary(
    ['Nadir', 'Azha', 'Solis', 'Thule'],
    { x: 3390, y: 44 },
    orbit(-134.8, 2.2, 0.144, 1490),
    0.496,
    0.84,
    -0.11,
  ),
  track('Merope', 'star', 142, halo(1.3)),
  track('Alula', 'star', 121, halo(4)),
];
const targets = new Map(tracks.map((t) => [t.id, t.at]));

// Pursuit needs only one position. Avoid allocating trails or walking the
// catalogue for each candidate arrival time.
export function wanderer(id: string, seconds: number): Point | undefined {
  return targets.get(id)?.(seconds);
}

export function encounters(seconds: number): Wanderer[] {
  return tracks.map(({ at, ...body }) => {
    const trail = Array.from({ length: 15 }, (_, i) => at(seconds + (i - 14)));
    return { ...body, ...trail[14], trail };
  });
}
