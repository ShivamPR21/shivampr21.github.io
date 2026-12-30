import { plotCourse, type Point } from './navigation.ts';
import { bodies, destination, stars } from './survey.ts';

export const bunker = { x: 320, y: 226 };
export const hullRadius = 11;
const separation = 2 * hullRadius;
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const offset = (p: Point, v: Point, scale = 1) => ({ x: p.x + v.x * scale, y: p.y + v.y * scale });
const zero = { x: 0, y: 0 };
const targets = stars.filter(
  (p) =>
    p.x > 18 &&
    p.x < 315 &&
    p.y > 20 &&
    p.y < 162 &&
    distance(p, { x: 270, y: 157 }) > 42 &&
    bodies.every((body) => distance(body, p) > body.r + 8),
);

export type Ship = {
  id: number;
  at: Point;
  path: Point[];
  heading: number;
  trail: Point[];
  thrust: number;
  avoiding: boolean;
  velocity: Point;
  arrivals: number;
};

type Flight = Ship & {
  phase: 'launch' | 'survey' | 'exit';
  target: Point;
  nextPlan: number;
  dodge: number;
  cruise: number;
  checkpoint: Point;
  checkIn: number;
  via?: Point;
};

// Leave a small margin to let the autopilot turn under gravity. Keep the actual
// start and finish outside the planning circles, even on a mid-turn diversion.
function course(a: Point, b: Point, via?: Point): Point[] {
  if (via) return [...course(a, via), ...course(via, b)];
  const circles = bodies.map((c) => ({
    ...c,
    r: Math.min(c.r + 3, distance(c, a), distance(c, b)),
  }));
  return plotCourse(a, b, circles).slice(1);
}

function assign(ship: Flight, target: Point, phase: Flight['phase']) {
  ship.phase = phase;
  ship.target = target;
  ship.checkpoint = ship.at;
  ship.checkIn = 3;
  ship.via = undefined;
  ship.path = course(ship.at, target);
  ship.nextPlan = 0.25;
}

// Two hulls cannot pass abreast in the channel between the giant and the star.
// If progress stalls, the newer launch yields into the nearest open sector.
function yieldCourse(ship: Flight, ships: Flight[]) {
  if (!ships.some((other) => other.id < ship.id && distance(ship.at, other.at) < 43)) return;
  let best = -Infinity;
  for (let i = 0; i < 16; i++) {
    const angle = (i * Math.PI) / 8;
    const p = offset(ship.at, { x: Math.cos(angle), y: Math.sin(angle) }, 45);
    if (p.x < 5 || p.x > 329 || p.y < 2 || p.y > 183) continue;
    const room = Math.min(
      ...bodies.map((c) => distance(p, c) - c.r),
      ...ships.map((s) => distance(p, s.at) - separation),
    );
    if (room > best && room > 2) {
      best = room;
      ship.via = p;
      ship.nextPlan = 0;
    }
  }
}

// Recheck the closest approach of two moving hulls over the next 1.8 seconds.
// Turn on opposite sides of the relative velocity, favouring the side on which
// the ships would already pass. In a head-on tie both pilots bear right.
function sidestep(a: Flight, b: Flight, av: Point, bv: Point) {
  const dx = b.at.x - a.at.x,
    dy = b.at.y - a.at.y;
  const vx = 0.65 * (a.velocity.x - b.velocity.x) + 0.35 * (av.x - bv.x);
  const vy = 0.65 * (a.velocity.y - b.velocity.y) + 0.35 * (av.y - bv.y);
  const speed = Math.hypot(vx, vy);
  if (speed < 0.01) return;
  const time = (dx * vx + dy * vy) / (speed * speed);
  if (time < 0 || time > 1.8) return;
  const miss = (dx * vy - dy * vx) / speed;
  if (Math.abs(miss) >= separation + 9) return;
  const turn = ((miss < -1 ? -1 : 1) * (separation + 9 - Math.abs(miss))) / (speed * (0.6 + time));
  av.x -= vy * turn;
  av.y += vx * turn;
  bv.x += vy * turn;
  bv.y -= vx * turn;
  a.dodge = b.dodge = 0.45;
  a.nextPlan = b.nextPlan = 0;
}

function preferred(ship: Flight) {
  const p = ship.path[0] ?? ship.target;
  const d = distance(ship.at, p);
  const speed = Math.min(ship.cruise, 2.8 * distance(ship.at, ship.via ?? ship.target));
  return offset(zero, offset(p, ship.at, -1), speed / Math.max(0.01, d));
}

function accelerate(ship: Flight, desired: Point, dt: number) {
  const v = ship.velocity;
  const force = offset(desired, v, -1);
  const power = Math.min(5, 95 / Math.max(0.001, Math.hypot(force.x, force.y)));
  ship.thrust = Math.min(1, (Math.hypot(force.x, force.y) * power) / 95);
  let next = offset(v, force, power * dt);
  for (const c of bodies) {
    const d = distance(ship.at, c);
    next = offset(next, offset(c, ship.at, -1), (16 * c.r * c.r * dt) / (d * d * d));
  }
  return next;
}

// Restrict closing speed to leave braking room along the line of centres.
// Peers share corrections equally. Planets stay fixed.
function brake(p: Point, v: Point, q: Point, radius: number, w?: Point) {
  const gap = distance(p, q) - radius;
  const nx = (p.x - q.x) / (gap + radius),
    ny = (p.y - q.y) / (gap + radius);
  const closing = ((w?.x ?? 0) - v.x) * nx + ((w?.y ?? 0) - v.y) * ny;
  const correction = (closing - 2.4 * gap) / (w ? 2 : 1);
  if (correction <= 1e-6) return false;
  v.x += correction * nx;
  v.y += correction * ny;
  if (w) {
    w.x -= correction * nx;
    w.y -= correction * ny;
  }
  return true;
}

export class Fleet {
  readonly ships: Flight[] = [];
  autoLaunch = true;
  arrivals = 0;
  departures = 0;
  private nextId = 1;
  private launchIn = 4;
  get capacity() {
    return 8;
  }
  get avoiding() {
    return this.ships.filter((ship) => ship.avoiding).length;
  }

  constructor() {
    this.launch();
    // Open on a running simulation, including the actual ascent trails.
    this.step(4);
    this.step(4);
    this.step(3);
  }

  launch() {
    if (this.ships.length >= this.capacity || this.ships.some((s) => distance(s.at, bunker) < 34))
      return false;
    const id = this.nextId++;
    const target = { x: 257 + ((id * 17) % 27), y: 148 + ((id * 9) % 11) };
    this.ships.push({
      id,
      at: { ...bunker },
      velocity: { ...zero },
      heading: Math.atan2(target.y - bunker.y, target.x - bunker.x),
      path: [target],
      trail: [{ ...bunker }],
      thrust: 0,
      avoiding: false,
      arrivals: 0,
      phase: 'launch',
      target,
      nextPlan: 0,
      dodge: 0,
      cruise: 22 + ((id * 5) % 7),
      checkpoint: bunker,
      checkIn: 3,
    });
    return true;
  }

  route(p: Point) {
    const lead = this.ships[0];
    if (!lead || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
    assign(lead, destination(p), 'survey');
    return true;
  }

  private advance(ship: Flight) {
    if (ship.phase === 'survey') {
      this.arrivals++;
      ship.arrivals++;
    }
    if (ship.arrivals >= 1 + (ship.id % 2)) {
      const exit =
        ship.id % 3
          ? { x: -100, y: 20 + ((ship.id * 71) % 132) }
          : { x: 30 + ((ship.id * 67) % 270), y: -100 };
      assign(ship, exit, 'exit');
      return;
    }
    const start = ship.id * 53 + 154 + ship.arrivals * 73;
    for (let i = 0; i < targets.length; i++) {
      const p = targets[(start + i * 17) % targets.length];
      if (distance(p, ship.at) < 110 || this.ships.some((s) => distance(s.target, p) < 35)) continue;
      assign(ship, { x: p.x, y: p.y }, 'survey');
      return;
    }
    assign(ship, targets[start % targets.length], 'survey');
  }

  step(seconds: number) {
    if (!Number.isFinite(seconds) || seconds <= 0) return;
    // Bound both the numerical step and catch-up work after a suspended tab.
    const elapsed = Math.min(seconds, 4);
    const count = Math.ceil(elapsed * 40);
    for (let i = 0; i < count; i++) this.tick(elapsed / count);
  }

  private tick(dt: number) {
    const ships = this.ships;
    if (this.autoLaunch && (this.launchIn -= dt) <= 1e-9 && this.launch()) this.launchIn = 4;

    for (const s of ships) {
      s.dodge -= dt;
      s.nextPlan -= dt;
      // Crossing the gate clears the launch corridor for the following ship.
      if (s.phase === 'launch' ? s.at.y <= 160 || s.at.x <= 258 : distance(s.at, s.target) < 2)
        this.advance(s);
      s.checkIn -= dt;
      if (s.via && (s.checkIn <= 0 || distance(s.at, s.via) < 5)) {
        s.via = undefined;
        s.nextPlan = 0;
      }
      if (s.checkIn <= 0) {
        if (distance(s.checkpoint, s.at) < 18) yieldCourse(s, ships);
        s.checkpoint = s.at;
        s.checkIn = 3;
      }
      if (s.nextPlan <= 0) {
        s.path = course(s.at, s.target, s.via);
        s.nextPlan = 0.25;
      }
      while (s.path.length > 1 && distance(s.at, s.path[0]) < 6) s.path.shift();
    }
    const desired = ships.map(preferred);
    for (let i = 0; i < ships.length; i++) {
      for (let j = i + 1; j < ships.length; j++) sidestep(ships[i], ships[j], desired[i], desired[j]);
    }
    const velocities = ships.map((s, i) => accelerate(s, desired[i], dt));
    for (let pass = 0; pass < 10; pass++) {
      let changed = false;
      ships.forEach((s, i) => {
        for (const c of bodies) if (brake(s.at, velocities[i], c, c.r + 1)) changed = true;
        for (let j = i + 1; j < ships.length; j++) {
          if (brake(s.at, velocities[i], ships[j].at, separation + 1, velocities[j])) {
            changed = true;
            s.dodge = ships[j].dodge = 0.45;
          }
        }
      });
      if (!changed) break;
    }
    for (let i = ships.length - 1; i >= 0; i--) {
      const s = ships[i];
      s.velocity = velocities[i];
      s.at = offset(s.at, s.velocity, dt);
      s.avoiding = s.dodge > 0 || Boolean(s.via);
      if (Math.hypot(s.velocity.x, s.velocity.y) > 0.2) s.heading = Math.atan2(s.velocity.y, s.velocity.x);
      // Plot the short evasive leg before the remaining transfer, then reacquire
      // the destination from the actual position on the next guidance update.
      if (s.avoiding && distance(s.at, s.target) > 25 && Math.hypot(s.velocity.x, s.velocity.y) > 1) {
        const turn = offset(s.at, s.velocity, 0.35);
        s.path = [turn, ...course(turn, s.target, s.via)];
        s.nextPlan = 0;
      }
      if (distance(s.at, s.trail[0]) > 1.5) {
        s.trail.unshift(s.at);
        if (s.trail.length > 24) s.trail.pop();
      }
      if (s.at.x < -22 || s.at.y < -36 || s.at.x > 354 || s.at.y > 245) {
        ships.splice(i, 1);
        this.departures++;
      }
    }
  }
}
